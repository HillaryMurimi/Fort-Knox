import { createHash, randomUUID, randomInt } from "node:crypto";
import { Types, type ClientSession } from "mongoose";
import { env } from "../../config/env.js";
import { AppError } from "../../core/errors/AppError.js";
import type { AuthenticatedUser } from "../../core/types/auth.js";
import { AuthorizationService } from "../../core/authorization/authorization.service.js";
import {
  SalesAgent,
  SalesAgentRun,
  SalesAgentApproval,
  type SalesAgentRunRecord,
} from "../../database/models/SalesAgent.js";
import { SalesLead } from "../../database/models/SalesLead.js";
import { User } from "../../database/models/User.js";
import { AuditLog } from "../../database/models/AuditLog.js";
import { logger } from "../../core/logging/logger.js";
import {
  PlatformHeartbeat,
  PlatformMonitorSignal,
} from "../../database/models/PlatformMonitoring.js";
import {
  monitoringEnvironment,
  recordSignal,
} from "../../core/observability/platform-telemetry.js";
import { AuditService } from "../audit/audit.service.js";
import { assertFreshAdmin } from "../auth/admin-security.js";
import { assertSwitchEnabled } from "../platform-control/platform-control.guard.js";
import {
  SalesAgentRepository as repository,
  salesTransaction,
} from "./sales-agent.repository.js";
import { authorizeTask } from "./sales-agent.service.js";
import { isRevenueAgent, type AgentKey } from "./sales-agent.schemas.js";
import { loadRevenueReview } from "./sales-revenue-review.service.js";
import {
  recoveryClass,
  recoveryDecision,
  retryDelayMs,
  validStageTransition,
  workloadControlSchema,
  type WorkloadStage,
} from "./sales-workload.policy.js";

const hash = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
const conflict = () =>
  new AppError(
    409,
    "WORKLOAD_CHANGED",
    "Workload changed or execution ownership expired; refresh before acting",
  );
const terminal = ["COMPLETED", "CANCELLED", "FAILED"];
export type WorkloadRun = SalesAgentRunRecord;
export class SalesWorkloadService {
  static async indexes() {
    try {
      return await SalesAgentRun.collection.indexes();
    } catch (error) {
      // A new installation may not have this optional collection yet.
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === 26
      )
        return [];
      throw error;
    }
  }
  static async customerHash(leadId: Types.ObjectId) {
    const lead = await SalesLead.findById(leadId)
      .select(
        "organizationId identityState revision consentRevision consent stage mergedInto assignedTo",
      )
      .lean();
    if (!lead || lead.mergedInto)
      throw new AppError(
        409,
        "WORKLOAD_SOURCE_CHANGED",
        "Customer identity is unavailable",
      );
    return { hash: hash(lead), organizationId: lead.organizationId };
  }
  static async initialize(
    auth: AuthenticatedUser,
    agent: AgentKey,
    leadId: string,
  ) {
    assertFreshAdmin(auth);
    await this.enabled();
    const config = await repository.config(agent);
    if (!config?.enabled || config.paused)
      throw new AppError(
        409,
        "AGENT_PAUSED",
        "Enable the configured agent before supervising work",
      );
    const customer = await this.customerHash(new Types.ObjectId(leadId)),
      now = new Date();
    return {
      version: 1,
      revision: 0,
      generation: 0,
      stage: "QUEUED" as const,
      stageStartedAt: now,
      configRevision: config.revision,
      assignedTo: auth.userId,
      organizationId: customer.organizationId,
      customerHash: customer.hash,
      nextAt: now,
      deadlineAt: new Date(
        now.getTime() + env.SALES_WORKLOAD_DEADLINE_HOURS * 3600000,
      ),
      maxAttempts: env.SALES_WORKLOAD_MAX_ATTEMPTS,
      recoveryAgeMs: env.SALES_WORKLOAD_RECOVERY_MINUTES * 60000,
      stageTimeoutMs: env.SALES_WORKLOAD_STAGE_TIMEOUT_SECONDS * 1000,
    };
  }
  static async enabled() {
    await assertSwitchEnabled("SALES_WORKLOAD_SUPERVISION");
    if (env.NODE_ENV === "production") {
      const indexes = await this.indexes();
      if (
        !indexes.some(
          (i) =>
            i.name === "sales_workload_due" &&
            JSON.stringify(i.key) ===
              JSON.stringify({
                "supervision.version": 1,
                "supervision.nextAt": 1,
                _id: 1,
              }),
        ) ||
        !indexes.some(
          (i) =>
            i.name === "sales_workload_recent" &&
            JSON.stringify(i.key) ===
              JSON.stringify({
                "supervision.version": 1,
                createdAt: -1,
                _id: -1,
              }),
        )
      )
        throw new AppError(
          503,
          "SALES_INDEXES_REQUIRED",
          "Install additive workload indexes before enabling supervision",
        );
    }
  }
  static async validate(run: WorkloadRun) {
    const s = run.supervision;
    if (!s) throw conflict();
    if (
      run.status === "RUNNING" &&
      run.attempt > 1 &&
      Date.now() - run.createdAt.getTime() >= s.recoveryAgeMs
    )
      throw new AppError(
        409,
        "WORKLOAD_RECOVERY_EXPIRED",
        "Recovery window expired",
      );
    await this.enabled();
    const actor = await repository.principal(run.requestedBy);
    AuthorizationService.assertPlatformAdmin(actor);
    await authorizeTask(actor, String(run.leadId), run.agent);
    await assertSwitchEnabled("SALES_AI_RUNTIME");
    await assertSwitchEnabled(`SALES_AGENT_${run.agent}`);
    const config = await repository.config(run.agent);
    if (
      !config?.enabled ||
      config.paused ||
      config.revision !== s.configRevision
    )
      throw new AppError(
        409,
        "WORKLOAD_POLICY_CHANGED",
        "Agent policy changed; create a newly reviewed task",
      );
    if (
      !(await User.exists({
        _id: s.assignedTo,
        status: "ACTIVE",
        isPlatformAdmin: true,
      }))
    )
      throw new AppError(
        403,
        "WORKLOAD_OWNER_REVOKED",
        "Assign an active platform administrator",
      );
    if ((await this.customerHash(run.leadId)).hash !== s.customerHash)
      throw new AppError(
        409,
        "WORKLOAD_SOURCE_CHANGED",
        "Customer, consent or organization evidence changed",
      );
    if (new Date() >= s.deadlineAt)
      throw new AppError(
        409,
        "WORKLOAD_DEADLINE",
        "Workload deadline has elapsed",
      );
    if (isRevenueAgent(run.agent))
      await loadRevenueReview(actor, String(run.leadId), run.agent, {
        month: run.revenueSelection?.month,
        currency: run.revenueSelection?.currency,
      });
    return actor;
  }
  static async audit(
    run: WorkloadRun,
    event: string,
    session: ClientSession,
    metadata: Record<string, unknown> = {},
    actor = run.requestedBy,
  ) {
    // Platform-owned audit: never place privileged financial metadata in tenant audit scope.
    await AuditService.record(
      {
        actorUserId: actor,
        action: `sales.workload.${event}`,
        resourceType: "SalesAgentRun",
        resourceId: run._id,
        metadata: {
          status: run.status,
          stage: run.supervision?.stage,
          generation: run.supervision?.generation,
          attempt: run.attempt,
          ...metadata,
        },
      },
      session,
    );
    logger.info(
      {
        workloadId: String(run._id),
        event,
        stage: run.supervision?.stage,
        generation: run.supervision?.generation,
        transactionPending: true,
      },
      "Workload transition prepared; durable audit confirms commit",
    );
  }
  static fence(run: WorkloadRun, owner: string) {
    return {
      _id: run._id,
      status: "RUNNING" as const,
      leaseOwner: owner,
      leaseUntil: { $gt: new Date() },
      "supervision.generation": run.supervision?.generation,
    };
  }
  static async acquire(id: string, generation: number) {
    const owner = randomUUID();
    return salesTransaction(async (session) => {
      const now = new Date();
      const run = await SalesAgentRun.findOneAndUpdate(
        {
          _id: id,
          status: "QUEUED",
          "supervision.version": 1,
          "supervision.generation": generation,
        },
        {
          $set: {
            status: "RUNNING" as const,
            leaseOwner: owner,
            leaseUntil: new Date(now.getTime() + 90000),
            startedAt: now,
            "supervision.stage": "VALIDATING",
            "supervision.stageStartedAt": now,
            "supervision.heartbeatAt": now,
            "supervision.nextAt": new Date(now.getTime() + 90000),
          },
          $inc: { attempt: 1, "supervision.revision": 1 },
        },
        { session, returnDocument: "after" },
      );
      if (run)
        await this.audit(run, "acquired", session, {
          queueLatencyMs: Math.max(0, now.getTime() - run.createdAt.getTime()),
          ...(run.supervision?.recoveryAt
            ? {
                recoveryTimeMs:
                  now.getTime() - run.supervision.recoveryAt.getTime(),
              }
            : {}),
        });
      return run;
    });
  }
  static async checkpoint(
    run: WorkloadRun,
    owner: string,
    stage: WorkloadStage,
    session?: ClientSession,
  ) {
    if (!run.supervision) return;
    const work = async (tx: ClientSession) => {
      const current = await SalesAgentRun.findOne(
        this.fence(run, owner),
      ).session(tx);
      if (
        !current?.supervision ||
        !validStageTransition(current.supervision.stage, stage)
      ) {
        await recordSignal("WORKLOAD_STALE_WORKER");
        throw conflict();
      }
      const now = new Date();
      if (
        now.getTime() - current.supervision.stageStartedAt.getTime() >=
          current.supervision.stageTimeoutMs ||
        now >= current.supervision.deadlineAt
      )
        throw new AppError(
          409,
          "WORKLOAD_STAGE_TIMEOUT",
          "Stage execution deadline exceeded",
        );
      const changed = await SalesAgentRun.updateOne(
        {
          ...this.fence(run, owner),
          "supervision.revision": current.supervision.revision,
        },
        {
          $set: {
            "supervision.stage": stage,
            "supervision.stageStartedAt": now,
            "supervision.nextAt":
              stage === "WAITING_APPROVAL"
                ? new Date(
                    Math.min(
                      current.supervision.deadlineAt.getTime(),
                      now.getTime() + 60000,
                    ),
                  )
                : new Date(now.getTime() + 90000),
          },
          $inc: { "supervision.revision": 1 },
        },
        { session: tx },
      );
      if (!changed.modifiedCount) throw conflict();
      await this.audit(current, "stage", tx, {
        nextStage: stage,
        latencyMs: now.getTime() - current.supervision.stageStartedAt.getTime(),
      });
    };
    if (session) await work(session);
    else await salesTransaction(work);
  }
  static heartbeat(run: WorkloadRun, owner: string) {
    const abort = new AbortController();
    let pending: Promise<void> | undefined;
    const tick = async () => {
      const now = new Date();
      const result = await SalesAgentRun.updateOne(
        {
          ...this.fence(run, owner),
          "supervision.deadlineAt": { $gt: now },
          "supervision.stageStartedAt": {
            $gt: new Date(
              now.getTime() - (run.supervision?.stageTimeoutMs ?? 180000),
            ),
          },
        },
        {
          $set: {
            leaseUntil: new Date(now.getTime() + 90000),
            "supervision.heartbeatAt": now,
            "supervision.nextAt": new Date(now.getTime() + 90000),
          },
        },
      );
      if (!result.modifiedCount) {
        abort.abort();
        await recordSignal("WORKLOAD_STALE_WORKER");
      } else
        await SalesAgent.updateOne(
          { key: run.agent, leaseOwner: owner },
          { $set: { leaseUntil: new Date(now.getTime() + 180000) } },
        );
    };
    const timer = setInterval(() => {
      if (!pending)
        pending = tick()
          .catch(async () => {
            abort.abort();
            await recordSignal("WORKLOAD_HEARTBEAT_FAILED");
          })
          .finally(() => {
            pending = undefined;
          });
    }, 20000);
    timer.unref();
    return {
      signal: abort.signal,
      stop: async () => {
        clearInterval(timer);
        await pending;
      },
    };
  }
  static async fail(
    run: WorkloadRun,
    owner: string | undefined,
    error: unknown,
    expired = false,
  ) {
    const code =
      error instanceof AppError
        ? error.code
        : error instanceof Error
          ? error.name
          : "UNKNOWN_FAILURE";
    return salesTransaction(async (session) => {
      const current = await SalesAgentRun.findOne({
        _id: run._id,
        status: "RUNNING" as const,
        leaseOwner: owner,
        "supervision.generation": run.supervision?.generation,
        ...(expired
          ? { leaseUntil: { $lte: new Date() } }
          : { leaseUntil: { $gt: new Date() } }),
      }).session(session);
      if (!current?.supervision) return { skipped: true };
      const s = current.supervision,
        now = new Date();
      const decision = recoveryDecision({
        stage: s.stage,
        code,
        attempt: current.attempt,
        maxAttempts: s.maxAttempts,
        createdAt: current.createdAt,
        deadlineAt: s.deadlineAt,
        recoveryAgeMs: s.recoveryAgeMs,
        now,
      });
      const retry = decision === "RETRY";
      current.status = retry
        ? "RETRY_SCHEDULED"
        : decision === "POLICY_DENIED"
          ? "BLOCKED"
          : "ESCALATED";
      current.errorCode = code;
      s.failureClass = decision;
      s.revision++;
      s.generation++;
      s.recoveryAt = now;
      s.nextAt = retry
        ? new Date(
            now.getTime() +
              retryDelayMs(current.attempt, randomInt(1001) / 1000),
          )
        : s.deadlineAt;
      if (!retry) s.escalatedAt = now;
      current.set("leaseOwner", undefined);
      current.set("leaseUntil", undefined);
      await current.save({ session });
      await this.audit(current, expired ? "lease_expired" : "failed", session, {
        code,
        decision,
        recoveryClass: recoveryClass(s.stage),
        nextAt: s.nextAt,
      });
      return { status: current.status, code };
    });
  }
  static async control(auth: AuthenticatedUser, id: string, raw: unknown) {
    assertFreshAdmin(auth);
    const input = workloadControlSchema.parse(raw),
      digest = hash(input);
    return salesTransaction(async (session) => {
      const run = await SalesAgentRun.findOne({
        _id: id,
        "supervision.version": 1,
      }).session(session);
      if (!run?.supervision)
        throw new AppError(
          404,
          "AGENT_RUN_NOT_FOUND",
          "Workload not accessible",
        );
      const s = run.supervision;
      if (s.lastCommandId === input.commandId) {
        if (s.lastCommandHash !== digest) throw conflict();
        return { status: run.status, revision: s.revision, replayed: true };
      }
      if (s.revision !== input.revision || terminal.includes(run.status))
        throw conflict();
      const unsafe = recoveryClass(s.stage) === "EXTERNAL_OUTCOME_UNKNOWN";
      const waiting = s.stage === "WAITING_APPROVAL";
      if (input.action === "RESUME" || input.action === "RETRY") {
        if (
          !(
            input.action === "RESUME" ? ["PAUSED"] : ["RETRY_SCHEDULED"]
          ).includes(run.status) ||
          unsafe ||
          (!waiting &&
            (run.attempt >= s.maxAttempts ||
              Date.now() - run.createdAt.getTime() >= s.recoveryAgeMs)) ||
          (input.action === "RETRY" && s.nextAt > new Date())
        )
          throw conflict();
        await this.validate(run);
        if (waiting) {
          if (
            !(await SalesAgentApproval.exists({
              runId: run._id,
              generation: run.attempt,
              status: "PENDING",
              expiresAt: { $gt: new Date() },
            }).session(session))
          )
            throw conflict();
          run.status = "AWAITING_APPROVAL";
          s.nextAt = new Date(
            Math.min(s.deadlineAt.getTime(), Date.now() + 60000),
          );
        } else {
          run.status = "QUEUED";
          s.stage = "QUEUED";
          s.stageStartedAt = new Date();
          s.nextAt = new Date();
          s.generation++;
          await repository.enqueue(
            run._id,
            run.requestedBy,
            `supervised:${s.generation}`,
            session,
            s.generation,
          );
        }
      } else if (input.action === "PAUSE") {
        if (
          ![
            "QUEUED",
            "RUNNING",
            "RETRY_SCHEDULED",
            "AWAITING_APPROVAL",
          ].includes(run.status)
        )
          throw conflict();
        run.status = unsafe ? "ESCALATED" : "PAUSED";
        s.failureClass = unsafe ? "OUTCOME_UNKNOWN" : "PAUSED";
        s.generation++;
      } else if (input.action === "REASSIGN") {
        if (
          !(await User.exists({
            _id: input.assignedTo,
            status: "ACTIVE",
            isPlatformAdmin: true,
          }).session(session))
        )
          throw new AppError(
            403,
            "WORKLOAD_ASSIGNMENT_DENIED",
            "Only an active platform administrator can own this workload",
          );
        s.assignedTo = new Types.ObjectId(input.assignedTo);
      } else if (input.action === "CLOSE") {
        if (!["ESCALATED", "BLOCKED"].includes(run.status)) throw conflict();
        run.status = "FAILED";
        s.resolvedAt = new Date();
        s.resolution = input.reason;
      } else {
        run.status =
          input.action === "ESCALATE" || unsafe ? "ESCALATED" : "CANCELLED";
        s.failureClass = unsafe ? "OUTCOME_UNKNOWN" : input.action;
        s.generation++;
        if (run.status === "ESCALATED") s.escalatedAt = new Date();
      }
      s.revision++;
      s.lastCommandId = input.commandId;
      s.lastCommandHash = digest;
      if (input.action !== "REASSIGN") {
        run.set("leaseOwner", undefined);
        run.set("leaseUntil", undefined);
        if (!(waiting && ["PAUSE", "RESUME"].includes(input.action)))
          await SalesAgentApproval.updateMany(
            { runId: run._id, status: "PENDING" },
            { $set: { status: "CANCELLED" } },
            { session },
          );
      }
      if (terminal.includes(run.status)) run.completedAt = new Date();
      await run.save({ session });
      await this.audit(
        run,
        `control.${input.action.toLowerCase()}`,
        session,
        {
          reason: input.reason,
          assignedTo: s.assignedTo,
          revision: s.revision,
          cancellationCannotRecallProvider: unsafe,
        },
        auth.userId,
      );
      return {
        status: run.status,
        revision: s.revision,
        cancellationCannotRecallProvider: unsafe,
      };
    });
  }
  static async scan() {
    // Recovery inspection remains available with execution disabled. No scans of tenant data.
    if (
      env.NODE_ENV === "production" &&
      !(await this.indexes()).some(
        (i) =>
          i.name === "sales_workload_due" &&
          JSON.stringify(i.key) ===
            JSON.stringify({
              "supervision.version": 1,
              "supervision.nextAt": 1,
              _id: 1,
            }),
      )
    )
      return { inspected: 0, indexesRequired: true };
    const now = new Date();
    const runs = await SalesAgentRun.find({
      "supervision.version": 1,
      "supervision.nextAt": { $lte: now },
      status: {
        $in: [
          "QUEUED",
          "RUNNING",
          "RETRY_SCHEDULED",
          "AWAITING_APPROVAL",
          "PAUSED",
        ],
      },
    })
      .sort({ "supervision.nextAt": 1, _id: 1 })
      .limit(25);
    for (const run of runs) {
      if (!run.supervision) continue;
      if (run.status === "RUNNING") {
        if (run.leaseUntil && run.leaseUntil <= now)
          await this.fail(
            run,
            run.leaseOwner ?? undefined,
            new AppError(503, "WORKLOAD_LEASE_EXPIRED", "Lease expired"),
            true,
          );
        continue;
      }
      await salesTransaction(async (session) => {
        const current = await SalesAgentRun.findOne({
          _id: run._id,
          status: run.status,
          "supervision.revision": run.supervision!.revision,
        }).session(session);
        if (!current?.supervision) return;
        const s = current.supervision;
        const expiredApproval =
          s.stage === "WAITING_APPROVAL" &&
          (await SalesAgentApproval.exists({
            runId: current._id,
            status: "PENDING",
            expiresAt: { $lte: now },
          }).session(session));
        if (now >= s.deadlineAt || expiredApproval) {
          current.status = "ESCALATED";
          s.failureClass = "DEADLINE_EXCEEDED";
          s.escalatedAt = now;
          s.generation++;
          await SalesAgentApproval.updateMany(
            { runId: current._id, status: "PENDING" },
            { $set: { status: "EXPIRED" } },
            { session },
          );
        } else if (current.status === "RETRY_SCHEDULED") {
          if (
            current.attempt >= s.maxAttempts ||
            now.getTime() - current.createdAt.getTime() >= s.recoveryAgeMs
          ) {
            current.status = "ESCALATED";
            s.failureClass =
              current.attempt >= s.maxAttempts
                ? "RETRIES_EXHAUSTED"
                : "DEADLINE_EXCEEDED";
            s.escalatedAt = now;
          }
          try {
            if (current.status === "RETRY_SCHEDULED")
              await this.validate(current);
          } catch (error) {
            current.status = "BLOCKED";
            s.failureClass = "POLICY_DENIED";
            current.errorCode =
              error instanceof AppError
                ? error.code
                : "WORKLOAD_VALIDATION_FAILED";
            s.escalatedAt = now;
          }
          if (current.status === "RETRY_SCHEDULED") {
            current.status = "QUEUED";
            s.stage = "QUEUED";
            s.stageStartedAt = now;
            await repository.enqueue(
              current._id,
              current.requestedBy,
              `supervised:${s.generation}`,
              session,
              s.generation,
            );
          }
        } else if (current.status === "QUEUED") {
          const delivery = await repository.delivery(
            current._id,
            s.generation,
            session,
          );
          if (delivery?.status === "DEAD_LETTER") {
            current.status = "ESCALATED";
            s.failureClass = "DELIVERY_EXHAUSTED";
            current.errorCode = "WORKLOAD_DELIVERY_EXHAUSTED";
            s.escalatedAt = now;
            s.generation++;
          } else {
            // Atomic outbox already exists. Re-upsert only the same generation, never duplicate or reset a Job.
            await repository.enqueue(
              current._id,
              current.requestedBy,
              s.generation === 0 ? "initial" : `supervised:${s.generation}`,
              session,
              s.generation,
            );
          }
        }
        s.nextAt = new Date(
          Math.min(s.deadlineAt.getTime(), now.getTime() + 60000),
        );
        s.revision++;
        await current.save({ session });
        await this.audit(current, "recovery.inspected", session, {
          outcome: current.status,
          failureClass: s.failureClass,
          ...(current.status !== run.status &&
          ["ESCALATED", "BLOCKED"].includes(current.status)
            ? { decision: s.failureClass, code: current.errorCode }
            : {}),
        });
      });
    }
    return { inspected: runs.length };
  }
  static async overview(auth: AuthenticatedUser) {
    AuthorizationService.assertPlatformAdmin(auth);
    const now = new Date(),
      from = new Date(now.getTime() - 86400000);
    const [runs, events, signals, worker] = await Promise.all([
      SalesAgentRun.find({ "supervision.version": 1 })
        .sort({ createdAt: -1, _id: -1 })
        .limit(1001)
        .select(
          "status leaseUntil attempt supervision.stageStartedAt supervision.maxAttempts supervision.nextAt",
        )
        .lean()
        .maxTimeMS(5000),
      AuditLog.find({
        resourceType: "SalesAgentRun",
        occurredAt: { $gte: from },
        action: {
          $in: [
            "sales.workload.acquired",
            "sales.workload.stage",
            "sales.workload.failed",
            "sales.workload.lease_expired",
            "sales.workload.recovery.inspected",
            "sales.workload.control.escalate",
            "sales.workload.control.pause",
            "sales.workload.control.cancel",
          ],
        },
      })
        .sort({ occurredAt: -1 })
        .limit(2001)
        .select("action metadata")
        .lean()
        .maxTimeMS(5000),
      PlatformMonitorSignal.aggregate<{ _id: string; count: number }>([
        {
          $match: {
            environment: monitoringEnvironment(),
            bucket: { $gte: from },
            kind: {
              $in: ["WORKLOAD_STALE_WORKER", "WORKLOAD_HEARTBEAT_FAILED"],
            },
          },
        },
        { $group: { _id: "$kind", count: { $sum: "$count" } } },
      ]).option({ maxTimeMS: 5000 }),
      PlatformHeartbeat.findOne({
        kind: "WORKER",
        environment: monitoringEnvironment(),
        stoppedAt: { $exists: false },
      })
        .sort({ lastAt: -1 })
        .select("lastAt")
        .lean(),
    ]);
    const sample = runs.slice(0, 1000),
      counts = new Map<string, number>(),
      history = events.slice(0, 2000);
    for (const run of sample)
      counts.set(run.status, (counts.get(run.status) ?? 0) + 1);
    const mean = (key: string) => {
      const values = history
        .map((e) => Number((e.metadata as Record<string, unknown>)[key]))
        .filter(Number.isFinite);
      return values.length
        ? Math.round(values.reduce((a, b) => a + b, 0) / values.length)
        : null;
    };
    const decisions = (decision: string) =>
      history.filter(
        (e) => (e.metadata as Record<string, unknown>).decision === decision,
      ).length;
    return {
      observedAt: now,
      counts: [...counts].map(([_id, count]) => ({ _id, count })),
      sample: { limit: 1000, complete: runs.length <= 1000 },
      health: {
        staleLeases: sample.filter(
          (r) => r.status === "RUNNING" && r.leaseUntil && r.leaseUntil <= now,
        ).length,
        recoveryBacklog: counts.get("RETRY_SCHEDULED") ?? 0,
        deadLetters: counts.get("FAILED") ?? 0,
        oldestApprovalWaitMs: Math.max(
          0,
          ...sample
            .filter((r) => r.status === "AWAITING_APPROVAL")
            .map(
              (r) => now.getTime() - r.supervision!.stageStartedAt.getTime(),
            ),
        ),
      },
      metrics: {
        from,
        complete: events.length <= 2000,
        eventLimit: 2000,
        queueLatencyMs: mean("queueLatencyMs"),
        stageLatencyMs: mean("latencyMs"),
        workerRecoveryMs: mean("recoveryTimeMs"),
        leaseExpirations: history.filter(
          (e) => e.action === "sales.workload.lease_expired",
        ).length,
        recoveryAttempts: decisions("RETRY"),
        retryExhaustion: decisions("RETRIES_EXHAUSTED"),
        escalations: history.filter(
          (e) => (e.metadata as Record<string, unknown>).status === "ESCALATED",
        ).length,
        evidenceInvalidations: history.filter((e) =>
          /EVIDENCE|SOURCE_CHANGED/.test(
            String((e.metadata as Record<string, unknown>).code ?? ""),
          ),
        ).length,
        heartbeatFailures:
          signals.find((s) => s._id === "WORKLOAD_HEARTBEAT_FAILED")?.count ??
          0,
        staleWorkerRejections:
          signals.find((s) => s._id === "WORKLOAD_STALE_WORKER")?.count ?? 0,
      },
      worker: {
        status: !worker
          ? "UNKNOWN"
          : now.getTime() - worker.lastAt.getTime() > 90000
            ? "STALE"
            : "RECENT_HEARTBEAT",
        lastAt: worker?.lastAt ?? null,
      },
    };
  }
  static async history(auth: AuthenticatedUser, id: string, page: number) {
    AuthorizationService.assertPlatformAdmin(auth);
    if (!(await SalesAgentRun.exists({ _id: id, "supervision.version": 1 })))
      throw new AppError(404, "AGENT_RUN_NOT_FOUND", "Workload not accessible");
    const items = await AuditLog.find({
      resourceType: "SalesAgentRun",
      resourceId: id,
      action: /^sales\.workload\./,
    })
      .sort({ occurredAt: -1, _id: -1 })
      .skip((page - 1) * 20)
      .limit(21)
      .select("action occurredAt actorUserId metadata")
      .lean();
    return { items: items.slice(0, 20), hasMore: items.length > 20, page };
  }
}

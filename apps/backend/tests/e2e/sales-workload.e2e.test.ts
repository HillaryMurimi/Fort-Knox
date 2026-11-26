import {
  beforeAll,
  beforeEach,
  afterAll,
  afterEach,
  describe,
  it,
  expect,
  vi,
} from "vitest";
import { randomUUID } from "node:crypto";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { User } from "../../src/database/models/User.js";
import { SalesLead } from "../../src/database/models/SalesLead.js";
import {
  SalesAgent,
  SalesAgentRun,
  SalesAgentApproval,
} from "../../src/database/models/SalesAgent.js";
import { PlatformSwitch } from "../../src/database/models/PlatformSwitch.js";
import { Job } from "../../src/database/models/Job.js";
import { AuditLog } from "../../src/database/models/AuditLog.js";
import { Notification } from "../../src/database/models/Notification.js";
import { SalesMessage } from "../../src/database/models/SalesCommunication.js";
import { BillingEvent } from "../../src/database/models/BillingEvent.js";
import { AuditService } from "../../src/modules/audit/audit.service.js";
import { SalesAgentService as agents } from "../../src/modules/sales/sales-agent.service.js";
import { SalesWorkloadService as supervisor } from "../../src/modules/sales/sales-workload.service.js";
import { SalesSuccessService } from "../../src/modules/sales/sales-success.service.js";
import { JobService } from "../../src/modules/jobs/job.service.js";
import { AppError } from "../../src/core/errors/AppError.js";
import {
  setSalesModelTestProvider,
  type SalesModelProvider,
} from "../../src/integrations/ai/sales-model.provider.js";
import { completedAdminFixture } from "../helpers/admin-assurance.js";
import { revenueReviewFixture } from "../helpers/revenue-review-fixture.js";
import type { AuthenticatedUser } from "../../src/core/types/auth.js";

describe.skipIf(!process.env.RUN_E2E)(
  "Central supervised workload transactions",
  () => {
    let mongo: MongoMemoryReplSet,
      admin: AuthenticatedUser,
      token: string,
      leadId: string,
      calls: number;
    const app = createApp(),
      base = "/api/v1/sales/success/agent-runs";
    const output = {
      summary: "Internal recorded evidence review",
      evidence: ["Retained movement"],
      confidence: "LOW" as const,
      limitation: "No contact authority",
      action: {
        tool: "REVENUE_REVIEW" as const,
        reason: "Inspect sources",
        text: "Investigate the retained cancellation internally.",
        subject: null,
        sourceUrls: [],
      },
    };
    const provider = (generate?: SalesModelProvider["generate"]) =>
      setSalesModelTestProvider({
        configured: () => true,
        generate:
          generate ??
          (async () => {
            calls++;
            return {
              output,
              model: "fixture",
              requestId: "synthetic",
              inputTokens: 50,
              outputTokens: 50,
            };
          }),
      });
    const create = () =>
      agents.create(admin, {
        agent: "RETENTION_EXPERIENCE",
        leadId,
        objective: "Review retained financial evidence",
        supervised: true,
        revenueSelection: { month: "2026-07", currency: "KES" },
        commandId: randomUUID(),
      });
    const current = async (id: string) => {
      const run = await SalesAgentRun.findById(id);
      if (!run?.supervision) throw new Error("Missing supervised fixture");
      return run;
    };
    const control = async (id: string, action: string, extra = {}) =>
      supervisor.control(admin, id, {
        action,
        revision: (await current(id)).supervision!.revision,
        commandId: randomUUID(),
        reason: "Verified operator decision",
        ...extra,
      });
    beforeAll(async () => {
      mongo = await MongoMemoryReplSet.create({
        replSet: { count: 1 },
        binary: process.env.MONGOMS_SYSTEM_BINARY
          ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY }
          : {},
      });
      await mongoose.connect(mongo.getUri());
      for (const m of [
        User,
        SalesLead,
        SalesAgent,
        SalesAgentRun,
        SalesAgentApproval,
        PlatformSwitch,
        Job,
        AuditLog,
        Notification,
        SalesMessage,
      ])
        await m.init();
    }, 180000);
    afterAll(async () => {
      await mongoose.disconnect();
      await mongo?.stop();
    });
    afterEach(() => {
      setSalesModelTestProvider(undefined);
      vi.restoreAllMocks();
    });
    beforeEach(async () => {
      for (const c of Object.values(mongoose.connection.collections))
        await c.deleteMany({});
      const user = await User.create({
        phone: "+254700009811",
        email: "supervisor@example.test",
        firstName: "Workload",
        lastName: "Admin",
        isPlatformAdmin: true,
      });
      token = await completedAdminFixture(user._id);
      admin = {
        userId: user._id,
        isPlatformAdmin: true,
        sessionId: new Types.ObjectId(),
        mfaVerifiedAt: new Date(),
        adminDualChannel: true,
        memberships: [],
      };
      leadId = (
        await SalesSuccessService.create(admin, {
          name: "Supervised customer",
          email: "workload@example.test",
          properties: 1,
          units: "50",
          challenge: "Inspect ledger",
          source: "Referral",
        })
      ).id;
      await revenueReviewFixture(leadId, admin.userId);
      for (const key of [
        "SALES_WORKLOAD_SUPERVISION",
        "SALES_ANALYTICS",
        "SALES_AI_RUNTIME",
        "SALES_APPROVALS",
        "SALES_AGENT_RETENTION_EXPERIENCE",
      ])
        await PlatformSwitch.create({
          key,
          kind: "FEATURE",
          name: key,
          description: "Disposable test",
          enabled: true,
          mode: "ON",
        });
      await agents.configure(admin, "RETENTION_EXPERIENCE", {
        revision: 0,
        enabled: true,
        paused: false,
        maxDailyRuns: 20,
        maxOutputTokens: 1500,
        maxDailyTokens: 1000000,
        dailyBudgetMicroUsd: 0,
      });
      calls = 0;
      provider();
    });
    it("executes real Job stages and records one source-bound approval without outbound", async () => {
      const run = await create();
      await JobService.runDueJobs(1);
      expect((await current(run.id)).supervision!.stage).toBe(
        "WAITING_APPROVAL",
      );
      const approval = await SalesAgentApproval.findOne({ runId: run.id });
      await agents.decide(admin, String(approval!._id), {
        decision: "APPROVE",
        payloadHash: approval!.payloadHash,
        reason: "Internal evidence reviewed",
      });
      expect((await current(run.id)).status).toBe("COMPLETED");
      expect(calls).toBe(1);
      expect(await Notification.countDocuments()).toBe(0);
      expect(await SalesMessage.countDocuments()).toBe(0);
      expect(
        (await supervisor.history(admin, run.id, 1)).items.length,
      ).toBeGreaterThanOrEqual(6);
      await expect(
        agents.decide(admin, String(approval!._id), {
          decision: "APPROVE",
          payloadHash: approval!.payloadHash,
          reason: "Internal evidence reviewed",
        }),
      ).rejects.toMatchObject({ code: "APPROVAL_CHANGED" });
    });
    it("admits only one concurrent stage owner and rejects duplicate deliveries", async () => {
      const run = await create();
      await Promise.all(
        Array.from({ length: 8 }, () => agents.execute(run.id, 0)),
      );
      expect(calls).toBe(1);
      expect(await SalesAgentApproval.countDocuments({ runId: run.id })).toBe(
        1,
      );
      expect((await current(run.id)).attempt).toBe(1);
    });
    it("rolls back run and Job creation when audit fails", async () => {
      vi.spyOn(AuditService, "record").mockRejectedValue(
        new Error("audit unavailable"),
      );
      await expect(create()).rejects.toThrow();
      expect(await SalesAgentRun.countDocuments()).toBe(0);
      expect(await Job.countDocuments()).toBe(0);
    });
    it("recovers expired read stage with a fresh generation and current financial evidence", async () => {
      const { id } = await create(),
        claim = await supervisor.acquire(id, 0);
      await supervisor.checkpoint(claim!, claim!.leaseOwner!, "CONTEXT");
      await SalesAgentRun.updateOne(
        { _id: id },
        {
          $set: { leaseUntil: new Date(0), "supervision.nextAt": new Date(0) },
        },
      );
      await supervisor.scan();
      const retry = await current(id);
      expect(retry.status).toBe("RETRY_SCHEDULED");
      expect(retry.supervision!.generation).toBe(1);
      await agents.execute(id, 0);
      expect(calls).toBe(0);
      await expect(
        supervisor.checkpoint(claim!, claim!.leaseOwner!, "PROVIDER"),
      ).rejects.toMatchObject({ code: "WORKLOAD_CHANGED" });
      await SalesAgentRun.updateOne(
        { _id: id },
        { $set: { "supervision.nextAt": new Date(0) } },
      );
      await supervisor.scan();
      await JobService.runDueJobs(5);
      expect((await current(id)).status).toBe("AWAITING_APPROVAL");
      expect(calls).toBe(1);
    });
    it.each(["PROVIDER", "REVALIDATING"] as const)(
      "never replays interrupted %s",
      async (stage) => {
        const { id } = await create(),
          claim = await supervisor.acquire(id, 0);
        await supervisor.checkpoint(claim!, claim!.leaseOwner!, "CONTEXT");
        await supervisor.checkpoint(claim!, claim!.leaseOwner!, "PROVIDER");
        if (stage === "REVALIDATING")
          await supervisor.checkpoint(claim!, claim!.leaseOwner!, stage);
        await SalesAgentRun.updateOne(
          { _id: id },
          {
            $set: {
              leaseUntil: new Date(0),
              "supervision.nextAt": new Date(0),
            },
          },
        );
        await supervisor.scan();
        expect((await current(id)).supervision!.failureClass).toBe(
          "OUTCOME_UNKNOWN",
        );
        await expect(control(id, "RETRY")).rejects.toMatchObject({
          code: "WORKLOAD_CHANGED",
        });
        await expect(control(id, "RESUME")).rejects.toMatchObject({
          code: "WORKLOAD_CHANGED",
        });
        await JobService.runDueJobs(4);
        expect(calls).toBe(0);
        await control(id, "CLOSE");
        expect((await current(id)).status).toBe("FAILED");
      },
    );
    it("quarantines provider timeout without a second charge attempt", async () => {
      provider(async () => {
        calls++;
        throw new AppError(503, "AI_TIMEOUT", "Unknown response");
      });
      const { id } = await create();
      await JobService.runDueJobs(5);
      await JobService.runDueJobs(5);
      expect(calls).toBe(1);
      expect((await current(id)).status).toBe("ESCALATED");
    });
    it("rejects malicious model tools with no proposal or effect", async () => {
      provider(async () => ({
        output: {
          ...output,
          action: { ...output.action, tool: "OUTREACH_DRAFT" },
        },
        model: "test",
        requestId: "test",
        inputTokens: 1,
        outputTokens: 1,
      }));
      const { id } = await create();
      await agents.execute(id, 0);
      expect((await current(id)).status).toBe("ESCALATED");
      expect(await SalesAgentApproval.countDocuments()).toBe(0);
    });
    it("invalidates changed consent before recovery and dispatch", async () => {
      const { id } = await create();
      await SalesLead.updateOne(
        { _id: leadId },
        { $inc: { consentRevision: 1 }, $set: { consent: "OPTED_OUT" } },
      );
      await agents.execute(id, 0);
      expect((await current(id)).errorCode).toBe("WORKLOAD_SOURCE_CHANGED");
      expect(calls).toBe(0);
    });
    it.each(["revoked", "disabled", "policy"])(
      "blocks %s authority before model consumption",
      async (mode) => {
        const { id } = await create();
        if (mode === "revoked")
          await User.updateOne(
            { _id: admin.userId },
            { $set: { isPlatformAdmin: false } },
          );
        if (mode === "disabled")
          await PlatformSwitch.updateOne(
            { key: "SALES_WORKLOAD_SUPERVISION" },
            { $set: { enabled: false } },
          );
        if (mode === "policy")
          await SalesAgent.updateOne(
            { key: "RETENTION_EXPERIENCE" },
            { $inc: { revision: 1 } },
          );
        await agents.execute(id, 0);
        expect((await current(id)).status).toBe("BLOCKED");
        expect(calls).toBe(0);
      },
    );
    it("pauses and resumes source work; old generation cannot resurrect it", async () => {
      const { id } = await create();
      await control(id, "PAUSE");
      await agents.execute(id, 0);
      expect(calls).toBe(0);
      await control(id, "RESUME");
      await agents.execute(id, 0);
      expect(calls).toBe(0);
      await JobService.runDueJobs(5);
      expect(calls).toBe(1);
    });
    it("fences late model results after cancellation without claiming provider recall", async () => {
      const { id } = await create();
      provider(async () => {
        calls++;
        const result = await control(id, "CANCEL");
        expect(result).toMatchObject({
          cancellationCannotRecallProvider: true,
        });
        return {
          output,
          model: "test",
          requestId: "test",
          inputTokens: 1,
          outputTokens: 1,
        };
      });
      await agents.execute(id, 0);
      expect((await current(id)).status).toBe("ESCALATED");
      expect(await SalesAgentApproval.countDocuments()).toBe(0);
    });
    it("rejects stale control revisions and deduplicates exact command replay", async () => {
      const { id } = await create();
      const input = {
        action: "PAUSE",
        revision: 0,
        commandId: randomUUID(),
        reason: "Operator reviewed pause",
      };
      await supervisor.control(admin, id, input);
      expect(await supervisor.control(admin, id, input)).toMatchObject({
        replayed: true,
      });
      await expect(
        supervisor.control(admin, id, { ...input, commandId: randomUUID() }),
      ).rejects.toMatchObject({ code: "WORKLOAD_CHANGED" });
    });
    it("denies lower privilege assignment and records authorized reassignment", async () => {
      const { id } = await create();
      const user = await User.create({
        phone: "+254700009812",
        firstName: "Other",
        lastName: "User",
      });
      await expect(
        control(id, "REASSIGN", { assignedTo: String(user._id) }),
      ).rejects.toMatchObject({ code: "WORKLOAD_ASSIGNMENT_DENIED" });
      await User.updateOne(
        { _id: user._id },
        { $set: { isPlatformAdmin: true } },
      );
      await control(id, "REASSIGN", { assignedTo: String(user._id) });
      expect(String((await current(id)).supervision!.assignedTo)).toBe(
        String(user._id),
      );
    });
    it("blocks anonymous and tenant discovery on every supervisory read", async () => {
      const { id } = await create();
      for (const path of ["/overview", `/${id}/history`, "?supervised=true"])
        await request(app)
          .get(base + path)
          .expect(401);
      const outsider: AuthenticatedUser = {
        userId: new Types.ObjectId(),
        isPlatformAdmin: false,
        memberships: [],
      };
      await expect(supervisor.history(outsider, id, 1)).rejects.toMatchObject({
        statusCode: 403,
      });
      await expect(supervisor.overview(outsider)).rejects.toMatchObject({
        statusCode: 403,
      });
      await request(app)
        .get(base + "/overview")
        .set("Authorization", `Bearer ${token}`)
        .expect(200);
    });
    it("rolls back approval and audit together", async () => {
      const { id } = await create();
      await agents.execute(id, 0);
      const approval = await SalesAgentApproval.findOne({ runId: id });
      vi.spyOn(AuditService, "record").mockRejectedValue(
        new Error("Audit failed"),
      );
      await expect(
        agents.decide(admin, String(approval!._id), {
          decision: "APPROVE",
          payloadHash: approval!.payloadHash,
          reason: "Review retained sources",
        }),
      ).rejects.toThrow();
      expect((await current(id)).status).toBe("AWAITING_APPROVAL");
      expect((await SalesAgentApproval.findById(approval!._id))!.status).toBe(
        "PENDING",
      );
    });
    it("escalates exhausted leases and deadlines without amplification", async () => {
      const { id } = await create();
      const claim = await supervisor.acquire(id, 0);
      await SalesAgentRun.updateOne(
        { _id: id },
        {
          $set: {
            attempt: 3,
            leaseUntil: new Date(0),
            "supervision.nextAt": new Date(0),
          },
        },
      );
      await supervisor.scan();
      expect((await current(id)).supervision!.failureClass).toBe(
        "RETRIES_EXHAUSTED",
      );
      await agents.execute(id, 0);
      expect(calls).toBe(0);
      expect(claim!.attempt).toBe(1);
    });
    it("expires durable approval without regenerating it", async () => {
      const { id } = await create();
      await agents.execute(id, 0);
      await SalesAgentApproval.updateOne(
        { runId: id },
        { $set: { expiresAt: new Date(0) } },
      );
      await SalesAgentRun.updateOne(
        { _id: id },
        { $set: { "supervision.nextAt": new Date(0) } },
      );
      await supervisor.scan();
      expect((await current(id)).status).toBe("ESCALATED");
      expect(calls).toBe(1);
      expect((await SalesAgentApproval.findOne({ runId: id }))!.status).toBe(
        "EXPIRED",
      );
    });
    it("pauses durable approval and resumes only the same proposal without another model call", async () => {
      const { id } = await create();
      await agents.execute(id, 0);
      const approval = await SalesAgentApproval.findOne({ runId: id });
      await control(id, "PAUSE");
      await expect(
        agents.decide(admin, String(approval!._id), {
          decision: "APPROVE",
          payloadHash: approval!.payloadHash,
          reason: "Paused review denied",
        }),
      ).rejects.toMatchObject({ code: "AGENT_STATE_CHANGED" });
      await control(id, "RESUME");
      expect((await current(id)).status).toBe("AWAITING_APPROVAL");
      expect((await SalesAgentApproval.findById(approval!._id))!.status).toBe(
        "PENDING",
      );
      expect(calls).toBe(1);
    });
    it("does not reuse source-bound approval after provider proof changes", async () => {
      const { id } = await create();
      await agents.execute(id, 0);
      const approval = await SalesAgentApproval.findOne({ runId: id });
      await BillingEvent.collection.deleteMany({});
      await expect(
        agents.decide(admin, String(approval!._id), {
          decision: "APPROVE",
          payloadHash: approval!.payloadHash,
          reason: "Changed proof must fail",
        }),
      ).rejects.toMatchObject({ code: "REVENUE_EVIDENCE_INCOMPLETE" });
      expect((await SalesAgentApproval.findById(approval!._id))!.status).toBe(
        "PENDING",
      );
    });
    it("does not expose supervised workloads or approvals through delegated CRM scope", async () => {
      const { id } = await create();
      await agents.execute(id, 0);
      const delegate: AuthenticatedUser = {
        ...admin,
        isPlatformAdmin: false,
        memberships: [
          {
            organizationId: new Types.ObjectId(),
            roleIds: [],
            roles: [],
            permissions: [
              "sales.agents.read",
              "sales.agents.execute",
              "sales.leads.read",
              "sales.notes.read",
              "sales.meetings.read",
            ],
            scope: {
              allProperties: true,
              propertyIds: [],
              buildingIds: [],
              unitIds: [],
            },
          },
        ],
      };
      await SalesLead.updateOne(
        { _id: leadId },
        { $set: { assignedTo: delegate.userId } },
      );
      expect((await agents.list(delegate, {})).items).toEqual([]);
      expect((await agents.approvalList(delegate, {})).items).toEqual([]);
      await expect(agents.view(delegate, id)).rejects.toMatchObject({
        code: "AGENT_RUN_NOT_FOUND",
      });
      await expect(
        agents.control(delegate, id, {
          action: "REASSIGN",
          revision: 0,
          commandId: randomUUID(),
          reason: "Attempt scope escape",
          assignedTo: String(delegate.userId),
        }),
      ).rejects.toMatchObject({ code: "AGENT_RUN_NOT_FOUND" });
      await expect(supervisor.history(delegate, id, 1)).rejects.toMatchObject({
        code: "PLATFORM_ADMIN_REQUIRED",
      });
    });
    it("serializes cancellation against approval so no cancelled proposal executes later", async () => {
      const { id } = await create();
      await agents.execute(id, 0);
      const approval = await SalesAgentApproval.findOne({ runId: id });
      const results = await Promise.allSettled([
        control(id, "CANCEL"),
        agents.decide(admin, String(approval!._id), {
          decision: "APPROVE",
          payloadHash: approval!.payloadHash,
          reason: "Concurrent reviewed decision",
        }),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(["COMPLETED", "CANCELLED"]).toContain((await current(id)).status);
      expect(await SalesMessage.countDocuments()).toBe(0);
    });
    it("rejects forged HTTP transitions and stale revisions with live administrator assurance", async () => {
      const { id } = await create();
      await request(app)
        .post(`${base}/${id}/control`)
        .set("Authorization", `Bearer ${token}`)
        .send({
          action: "PAUSE",
          revision: 0,
          commandId: randomUUID(),
          reason: "Forged stage write",
          stage: "COMPLETED",
        })
        .expect(400);
      await request(app)
        .post(`${base}/${id}/control`)
        .set("Authorization", `Bearer ${token}`)
        .send({
          action: "PAUSE",
          revision: 99,
          commandId: randomUUID(),
          reason: "Stale stage write",
        })
        .expect(409);
      expect((await current(id)).status).toBe("QUEUED");
    });
    it("fences stale Job acknowledgement against a newer claim", async () => {
      const { id } = await create();
      provider(async () => {
        calls++;
        await Job.updateOne(
          { "payload.runId": id, status: "RUNNING" },
          { $set: { lockedBy: "new-owner" } },
        );
        return {
          output,
          model: "test",
          requestId: "test",
          inputTokens: 1,
          outputTokens: 1,
        };
      });
      const result = await JobService.runDueJobs(1);
      expect(result[0]!.status).toBe("STALE_OWNER");
      expect((await Job.findOne({ "payload.runId": id }))!.lockedBy).toBe(
        "new-owner",
      );
    });
    it("renews a live lease but aborts a worker after its ownership is revoked", async () => {
      const { id } = await create(),
        claim = await supervisor.acquire(id, 0);
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
      const heartbeat = supervisor.heartbeat(claim!, claim!.leaseOwner!);
      try {
        await vi.advanceTimersByTimeAsync(20000);
        await heartbeat.stop();
        expect(heartbeat.signal.aborted).toBe(false);
        expect((await current(id)).supervision!.heartbeatAt).toBeInstanceOf(
          Date,
        );
        const stale = supervisor.heartbeat(claim!, claim!.leaseOwner!);
        await control(id, "PAUSE");
        await vi.advanceTimersByTimeAsync(20000);
        await stale.stop();
        expect(stale.signal.aborted).toBe(true);
        expect((await current(id)).status).toBe("PAUSED");
      } finally {
        await heartbeat.stop();
        vi.useRealTimers();
      }
    });
    it("uses the additive due index and keeps recovery batches bounded", async () => {
      await create();
      const plan = await SalesAgentRun.find({
        "supervision.version": 1,
        "supervision.nextAt": { $lte: new Date() },
      })
        .sort({ "supervision.nextAt": 1, _id: 1 })
        .limit(25)
        .hint("sales_workload_due")
        .explain("executionStats");
      expect(JSON.stringify(plan)).toContain("sales_workload_due");
      const result = await supervisor.scan();
      expect(result.inspected).toBeLessThanOrEqual(25);
    });
    it("does not queue recovery after its retained age window expires", async () => {
      const { id } = await create();
      const claim = await supervisor.acquire(id, 0);
      await supervisor.fail(
        claim!,
        claim!.leaseOwner!,
        new AppError(503, "MongoNetworkError", "Temporary read failure"),
      );
      await SalesAgentRun.updateOne(
        { _id: id },
        {
          $set: {
            "supervision.recoveryAgeMs": 1,
            "supervision.nextAt": new Date(0),
          },
        },
      );
      await supervisor.scan();
      expect((await current(id)).status).toBe("ESCALATED");
      expect((await current(id)).supervision!.failureClass).toBe(
        "DEADLINE_EXCEEDED",
      );
      expect(await Job.countDocuments({ "payload.runId": id })).toBe(1);
      expect(calls).toBe(0);
      const overview = await supervisor.overview(admin);
      expect(overview.metrics.escalations).toBe(1);
      expect(overview.metrics.recoveryAttempts).toBe(1);
    });
    it("treats an absent optional collection as uninstalled indexes without hiding database errors", async () => {
      const indexes = vi.spyOn(SalesAgentRun.collection, "indexes");
      indexes.mockRejectedValueOnce(
        Object.assign(new Error("Missing collection"), { code: 26 }),
      );
      await expect(supervisor.indexes()).resolves.toEqual([]);
      indexes.mockRejectedValueOnce(new Error("Database unavailable"));
      await expect(supervisor.indexes()).rejects.toThrow(
        "Database unavailable",
      );
      indexes.mockRestore();
    });
    it("escalates an exhausted delivery Job without reviving it or invoking a provider", async () => {
      const { id } = await create();
      await Job.updateOne(
        { "payload.runId": id },
        { $set: { status: "DEAD_LETTER", attempts: 3 } },
      );
      await supervisor.scan();
      expect((await current(id)).status).toBe("ESCALATED");
      expect((await current(id)).supervision!.failureClass).toBe(
        "DELIVERY_EXHAUSTED",
      );
      await expect(control(id, "RETRY")).rejects.toMatchObject({
        code: "WORKLOAD_CHANGED",
      });
      expect(await Job.countDocuments({ "payload.runId": id })).toBe(1);
      expect((await Job.findOne({ "payload.runId": id }))!.status).toBe(
        "DEAD_LETTER",
      );
      expect(calls).toBe(0);
    });
  },
);

import { Types } from "mongoose";
import { randomUUID } from "node:crypto";
import { Job } from "../../database/models/Job.js";
import { NotificationService } from "../notifications/notification.service.js";
import { AuthorizationService } from "../../core/authorization/authorization.service.js";
import { AppError } from "../../core/errors/AppError.js";
import type { AuthenticatedUser } from "../../core/types/auth.js";
import { z } from "zod";
import type { enqueueJobSchema, jobQuerySchema } from "./job.schemas.js";
import { paginationMeta, paginationSkip } from "../../core/api/pagination.js";
type EnqueueInput = z.infer<typeof enqueueJobSchema>;
type QueryInput = z.infer<typeof jobQuerySchema>;
export class JobService {
  static async list(
    auth: AuthenticatedUser,
    organizationId: string,
    query: QueryInput,
  ) {
    const org = new Types.ObjectId(organizationId);
    AuthorizationService.assertPermission(auth, "job.view", org);
    const filter = {
      organizationId: org,
      ...(query.status ? { status: query.status } : {}),
      ...(query.type ? { type: query.type } : {}),
    };
    const total = await Job.countDocuments(filter);
    const data = await Job.find(filter)
      .sort({ priority: -1, availableAt: 1 })
      .skip(paginationSkip(query))
      .limit(query.pageSize)
      .lean();
    return { data, meta: { pagination: paginationMeta(total, query) } };
  }
  static async enqueue(auth: AuthenticatedUser, data: EnqueueInput) {
    if (data.organizationId) {
      const org = new Types.ObjectId(data.organizationId);
      AuthorizationService.assertPermission(auth, "job.manage", org);
    } else if (!auth.isPlatformAdmin)
      throw new AppError(403, "FORBIDDEN", "Organization is required");
    return Job.create({
      organizationId: data.organizationId
        ? new Types.ObjectId(data.organizationId)
        : undefined,
      type: data.type,
      payload: data.payload,
      priority: data.priority,
      availableAt: data.availableAt ?? new Date(),
      maxAttempts: data.maxAttempts,
      dedupeKey: data.dedupeKey,
      createdBy: auth.userId,
      status: "QUEUED",
    });
  }
  static async recoverExpiredLeases(leaseMinutes = 10) {
    const now = new Date(), cutoff = new Date(now.getTime() - leaseMinutes * 60000);
    const expired = { status: "RUNNING" as const, $or: [
      { leaseExpiresAt: { $lte: now } },
      { leaseExpiresAt: { $exists: false }, lockedAt: { $lte: cutoff } },
    ] };
    await Job.updateMany({ ...expired, $expr: { $gte: ['$attempts', '$maxAttempts'] } }, {
      $set: { status: 'DEAD_LETTER', deadLetteredAt: now, failedAt: now, lastError: 'Worker lease expired; attempts exhausted' },
      $unset: { lockedAt: 1, lockedBy: 1, leaseExpiresAt: 1 },
    });
    return Job.updateMany({ ...expired, $expr: { $lt: ['$attempts', '$maxAttempts'] } }, {
      $set: { status: 'QUEUED', availableAt: now, lastError: 'Worker lease expired; recovery pending domain policy' },
      $unset: { lockedAt: 1, lockedBy: 1, leaseExpiresAt: 1 },
    });
  }

  static async runDueJobs(limit = 25, workerId = randomUUID()) {
    await (await import('../sales/sales-workload.service.js')).SalesWorkloadService.scan();
    await this.recoverExpiredLeases();
    const results: Array<{ jobId: string; status: string }> = [];
    for (let i = 0; i < Math.max(0, Math.min(100, limit)); i++) {
      // A fresh token for each acquisition fences even the same worker's later claim.
      const owner = `${workerId}:${randomUUID()}`;
      const job = await Job.findOneAndUpdate(
        { status: "QUEUED", availableAt: { $lte: new Date() }, $expr: { $lt: ['$attempts', '$maxAttempts'] } },
        { $set: { status: "RUNNING", lockedAt: new Date(), lockedBy: owner,
            leaseExpiresAt: new Date(Date.now() + 600000), startedAt: new Date() }, $inc: { attempts: 1 } },
        { new: true, sort: { priority: -1, availableAt: 1 } },
      );
      if (!job) break;
      const fence = () => ({ _id: job._id, status: 'RUNNING' as const, lockedBy: owner, attempts: job.attempts, leaseExpiresAt: { $gt: new Date() } });
      let pending: Promise<unknown> | undefined;
      const timer = setInterval(() => {
        if (!pending) pending = Job.updateOne(fence(), { $set: { leaseExpiresAt: new Date(Date.now() + 600000) } }).exec().catch(() => undefined).finally(() => { pending = undefined; });
      }, 30000);
      timer.unref();
      try {
        await this.execute(job);
        const saved = await Job.updateOne(fence(), { $set: { status: 'SUCCEEDED', completedAt: new Date() }, $unset: { lockedAt: 1, lockedBy: 1, leaseExpiresAt: 1 } });
        results.push({ jobId: String(job._id), status: saved.modifiedCount ? 'SUCCEEDED' : 'STALE_OWNER' });
      } catch (error) {
        const retry = job.attempts < job.maxAttempts;
        const saved = await Job.updateOne(fence(), { $set: {
          status: retry ? 'QUEUED' : 'DEAD_LETTER',
          ...(retry ? { availableAt: new Date(Date.now() + Math.min(3600000, 2 ** job.attempts * 1000)) } : { failedAt: new Date(), deadLetteredAt: new Date() }),
          lastError: error instanceof AppError ? error.code : 'JOB_EXECUTION_FAILED',
        }, $unset: { lockedAt: 1, lockedBy: 1, leaseExpiresAt: 1 } });
        results.push({ jobId: String(job._id), status: saved.modifiedCount ? retry ? 'QUEUED' : 'DEAD_LETTER' : 'STALE_OWNER' });
      } finally { clearInterval(timer); await pending; }
    }
    return results;
  }
  private static async execute(job: {
    type: string;
    payload: unknown;
    organizationId?: Types.ObjectId | null;
  }) {
    if (['sales.lifecycle.replay', 'sales.lifecycle.scan', 'domain-event.sales-lifecycle', 'domain-event.sales-audit'].includes(job.type)) {
      const { z } = await import('zod');
      const { SalesLifecycleService } = await import('../sales/sales-lifecycle.service.js');
      if (job.type === 'sales.lifecycle.scan') { await SalesLifecycleService.scan(job.payload); return; }
      if (!job.organizationId) throw new AppError(400, 'INVALID_JOB_PAYLOAD', 'Lifecycle jobs require a bound organization');
      if (job.type === 'sales.lifecycle.replay') {
        const input = z.object({ organizationId: z.string().regex(/^[a-f\d]{24}$/i) }).strict().parse(job.payload);
        if (input.organizationId !== String(job.organizationId)) throw new AppError(403, 'INVALID_JOB_SCOPE', 'Job organization does not match payload');
        await SalesLifecycleService.batch(job.organizationId);
      } else if (job.type === 'domain-event.sales-lifecycle') {
        const input = z.object({ eventId: z.uuid() }).strict().parse(job.payload);
        await SalesLifecycleService.consume(input.eventId, job.organizationId);
      } else {
        const input = z.object({ auditId: z.string().regex(/^[a-f\d]{24}$/i) }).strict().parse(job.payload);
        await SalesLifecycleService.consumeAudit(input.auditId, job.organizationId);
      }
      return;
    }
    if (job.type === 'sales.outreach.webhook') {
      const { z } = await import('zod');
      const input = z.object({ webhookId: z.string().regex(/^[a-f\d]{24}$/i) }).strict().parse(job.payload);
      await (await import('../sales/sales-outreach-webhook.service.js')).SalesOutreachWebhookService.consume(input.webhookId);
      return;
    }
    if (job.type === 'sales.calendar.execute') {
      const { z } = await import('zod');
      const input = z.object({ meetingId: z.string().regex(/^[a-f\d]{24}$/i), commandId: z.uuid() }).strict().parse(job.payload);
      await (await import('../sales/sales-calendar.service.js')).SalesCalendarService.execute(input.meetingId, input.commandId);
      return;
    }
    if (job.type === 'sales.calendar.scan') { await (await import('../sales/sales-calendar.service.js')).SalesCalendarService.scan(job.payload); return; }
    if (job.type === 'sales.followup.scan') { await (await import('../sales/sales-followup.service.js')).SalesFollowUpService.scan(job.payload); return; }
    if (['sales.followup.wake', 'sales.followup.signal', 'sales.followup.detect'].includes(job.type)) {
      const { z } = await import('zod');
      const service = (await import('../sales/sales-followup.service.js')).SalesFollowUpService;
      if (job.type === 'sales.followup.wake') { const input = z.object({ planId: z.string().regex(/^[a-f\d]{24}$/i) }).strict().parse(job.payload); await service.wake(input.planId); }
      else if (job.type === 'sales.followup.signal') { const input = z.object({ leadId: z.string().regex(/^[a-f\d]{24}$/i) }).strict().parse(job.payload); await service.signal(input.leadId); }
      else { const input = z.object({ policyId: z.string().regex(/^[a-f\d]{24}$/i), leadId: z.string().regex(/^[a-f\d]{24}$/i) }).strict().parse(job.payload); await service.detect(input.policyId, input.leadId); }
      return;
    }
    if (job.type === 'sales.calendar.reconcile') {
      const { z } = await import('zod');
      const input = z.object({ meetingId: z.string().regex(/^[a-f\d]{24}$/i) }).strict().parse(job.payload);
      await (await import('../sales/sales-calendar.service.js')).SalesCalendarService.reconcile(input.meetingId); return;
    }
    if (job.type === 'sales.calendar.expire') {
      const { z } = await import('zod');
      const input = z.object({ meetingId: z.string().regex(/^[a-f\d]{24}$/i) }).strict().parse(job.payload);
      await (await import('../sales/sales-calendar.service.js')).SalesCalendarService.expire(input.meetingId); return;
    }
    if (job.type === 'sales.sms.webhook') {
      const { z } = await import('zod');
      const input = z.object({ webhookId: z.string().regex(/^[a-f\d]{24}$/i) }).strict().parse(job.payload);
      await (await import('../sales/sales-sms-webhook.service.js')).SalesSmsWebhookService.consume(input.webhookId);
      return;
    }
    if (job.type === 'sales.outreach.expire') {
      const { z } = await import('zod');
      const input = z.object({ messageId: z.string().regex(/^[a-f\d]{24}$/i) }).strict().parse(job.payload);
      await (await import('../sales/sales-outreach.service.js')).SalesOutreachService.expireContent(input.messageId);
      return;
    }
    if (job.type === 'sales.research.expire') {
      const { z } = await import('zod');
      const input = z.object({ runId: z.string().regex(/^[a-f\d]{24}$/i) }).strict().parse(job.payload);
      await (await import('../sales/sales-agent.service.js')).SalesAgentService.expireResearch(input.runId);
      return;
    }
    if (job.type === 'sales.agent.execute') {
      const { objectId } = await import('../sales/sales-success.schemas.js');
      const payload = z.object({ runId: objectId, generation: z.number().int().nonnegative().optional() }).strict().parse(job.payload);
      await (await import('../sales/sales-agent.service.js')).SalesAgentService.execute(payload.runId, payload.generation);
      return;
    }
    if (job.type === 'sales.autonomous.email') {
      const input = z.object({ runId: z.string().regex(/^[a-f\d]{24}$/i) }).strict().parse(job.payload);
      await (await import('../sales/sales-autonomous-email.service.js')).SalesAutonomousEmailService.process(input.runId);
      return;
    }
    if (job.type === "domain-event.onboarding-recovery") {
      const p = job.payload as { eventId?: unknown };
      if (typeof p?.eventId !== "string" || !job.organizationId)
        throw new AppError(
          400,
          "INVALID_JOB_PAYLOAD",
          "Bound event and organization required",
        );
      await (
        await import("../onboarding/onboarding-recovery.service.js")
      ).OnboardingRecoveryService.consume(p.eventId, job.organizationId);
      return;
    }
    if (job.type === "domain-event.payment-activity") {
      const p = job.payload as { eventId?: unknown };
      if (typeof p?.eventId !== "string" || !job.organizationId)
        throw new AppError(
          400,
          "INVALID_JOB_PAYLOAD",
          "Event id and organization are required",
        );
      await (
        await import("../audit/event-delivery.service.js")
      ).EventDeliveryService.consume(p.eventId, job.organizationId);
      return;
    }
    if (job.type === "notification.send") {
      const p = job.payload as { notificationId: string };
      if (!Types.ObjectId.isValid(p.notificationId))
        throw new AppError(
          400,
          "INVALID_JOB_PAYLOAD",
          "Invalid notification id",
        );
      const n = await import("../../database/models/Notification.js").then(
        (m) => m.Notification.findById(p.notificationId),
      );
      if (!n)
        throw new AppError(
          404,
          "NOTIFICATION_NOT_FOUND",
          "Notification not found",
        );
      await (
        await import("../../core/integrations/dispatcher.js")
      ).IntegrationDispatcher.sendNotification(n);
      return;
    }
    if (job.type === "intelligence.evaluate") {
      const p = job.payload as {
        organizationId: string;
        from?: string;
        to?: string;
      };
      if (!Types.ObjectId.isValid(p.organizationId))
        throw new AppError(
          400,
          "INVALID_JOB_PAYLOAD",
          "Invalid organization id",
        );
      const to = p.to ? new Date(p.to) : new Date();
      const from = p.from
        ? new Date(p.from)
        : new Date(to.getFullYear(), to.getMonth(), 1);
      await (
        await import("../command-center/command-center.service.js")
      ).CommandCenterService.evaluateOrganization(
        new Types.ObjectId(p.organizationId),
        from,
        to,
      );
      return;
    }
    if (job.type === "predictive-learning.label-outcomes") {
      const p = job.payload as { organizationId: string; horizonDays?: number };
      if (!Types.ObjectId.isValid(p.organizationId))
        throw new AppError(
          400,
          "INVALID_JOB_PAYLOAD",
          "Invalid organization id",
        );
      const { PredictiveLearningService } =
        await import("../predictive-learning/predictive-learning.service.js");
      await PredictiveLearningService.labelSystem(
        new Types.ObjectId(p.organizationId),
        new Date(),
        p.horizonDays ?? 30,
      );
      return;
    }
    if (job.type === "predictive-learning.train") {
      const p = job.payload as { organizationId: string; minSamples?: number };
      if (!Types.ObjectId.isValid(p.organizationId))
        throw new AppError(
          400,
          "INVALID_JOB_PAYLOAD",
          "Invalid organization id",
        );
      const { PredictiveLearningService } =
        await import("../predictive-learning/predictive-learning.service.js");
      await PredictiveLearningService.trainSystem(
        new Types.ObjectId(p.organizationId),
        undefined,
        p.minSamples ?? 50,
      );
      return;
    }
    if (job.type === "model-serving.monitor") {
      const p = job.payload as { organizationId: string; windowDays?: number };
      if (!Types.ObjectId.isValid(p.organizationId))
        throw new AppError(
          400,
          "INVALID_JOB_PAYLOAD",
          "Invalid organization id",
        );
      const { ModelServingService } =
        await import("../model-serving/model-serving.service.js");
      await ModelServingService.monitorSystem(
        new Types.ObjectId(p.organizationId),
        p.windowDays ?? 30,
      );
      return;
    }
    if (job.type === "decision-automation.evaluate") {
      const p = job.payload as {
        organizationId: string;
        from?: string;
        to?: string;
        trigger?: "SCHEDULED" | "JOB";
      };
      if (!Types.ObjectId.isValid(p.organizationId))
        throw new AppError(
          400,
          "INVALID_JOB_PAYLOAD",
          "Invalid organization id",
        );
      const to = p.to ? new Date(p.to) : new Date();
      const from = p.from
        ? new Date(p.from)
        : new Date(to.getTime() - 30 * 86_400_000);
      await (
        await import("../decision-automation/decision-automation.service.js")
      ).DecisionAutomationService.evaluateSystem(
        new Types.ObjectId(p.organizationId),
        { from, to, trigger: p.trigger ?? "JOB" },
      );
      return;
    }
    if (job.type === "billing.reconcile") {
      await (
        await import("../billing/billing.service.js")
      ).BillingService.reconcile();
      return;
    }
    if (job.type === "payment.provider-reconcile") {
      const p = job.payload as { paymentId: string };
      if (!Types.ObjectId.isValid(p.paymentId))
        throw new AppError(400, "INVALID_JOB_PAYLOAD", "Invalid payment id");
      await (
        await import("../integrations/integration.service.js")
      ).IntegrationService.reconcilePaymentSystem(p.paymentId);
      return;
    }
    if (job.type === "notification.dispatch_due") {
      const { Notification } =
        await import("../../database/models/Notification.js");
      const due = await Notification.find({
        status: "QUEUED",
        scheduledFor: { $lte: new Date() },
      }).limit(100);
      for (const n of due) {
        await Job.create({
          organizationId: n.organizationId,
          type: "notification.send",
          payload: { notificationId: String(n._id) },
          availableAt: new Date(),
          priority:
            n.priority === "URGENT" ? 10 : n.priority === "HIGH" ? 5 : 0,
          maxAttempts: 5,
          dedupeKey: `notification:${n._id.toString()}`,
        });
      }
      return;
    }
    throw new AppError(
      400,
      "UNKNOWN_JOB_TYPE",
      `Unsupported job type: ${job.type}`,
    );
  }
}

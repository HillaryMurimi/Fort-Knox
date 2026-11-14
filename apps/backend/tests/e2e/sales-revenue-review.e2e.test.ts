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
import { SalesActivity } from "../../src/database/models/SalesActivity.js";
import { SalesMessage } from "../../src/database/models/SalesCommunication.js";
import { Notification } from "../../src/database/models/Notification.js";
import { PlatformSwitch } from "../../src/database/models/PlatformSwitch.js";
import { Job } from "../../src/database/models/Job.js";
import { BillingEvent } from "../../src/database/models/BillingEvent.js";
import { SubscriptionMovement } from "../../src/database/models/SubscriptionMovement.js";
import { Organization } from "../../src/database/models/Organization.js";
import { OrganizationSubscription } from "../../src/database/models/OrganizationSubscription.js";
import { AuditService } from "../../src/modules/audit/audit.service.js";
import { SalesAgentService as service } from "../../src/modules/sales/sales-agent.service.js";
import { SalesSuccessService } from "../../src/modules/sales/sales-success.service.js";
import { setSalesModelTestProvider } from "../../src/integrations/ai/sales-model.provider.js";
import { completedAdminFixture } from "../helpers/admin-assurance.js";
import { revenueReviewFixture } from "../helpers/revenue-review-fixture.js";
import type { AuthenticatedUser } from "../../src/core/types/auth.js";
import type { AgentOutput } from "../../src/modules/sales/sales-agent.schemas.js";

describe.skipIf(!process.env.RUN_E2E)(
  "Evidence-bound internal revenue reviews",
  () => {
    let mongo: MongoMemoryReplSet,
      admin: AuthenticatedUser,
      leadId: string,
      token: string,
      calls: number;
    const app = createApp(),
      base = "/api/v1/sales/success";
    const output: AgentOutput = {
      summary: "Review recorded cancellation",
      evidence: ["Verified retained movement"],
      confidence: "LOW",
      limitation: "Cause and provider completeness are unknown",
      action: {
        tool: "REVENUE_REVIEW",
        text: "Investigate internally with the responsible administrator.",
        reason: "Verified cancellation without a subsequent movement",
        subject: null,
        sourceUrls: [],
      },
    };
    beforeAll(async () => {
      mongo = await MongoMemoryReplSet.create({
        replSet: { count: 1 },
        binary: process.env.MONGOMS_SYSTEM_BINARY
          ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY }
          : {},
      });
      await mongoose.connect(mongo.getUri());
      for (const model of [
        User,
        SalesLead,
        SalesAgent,
        SalesAgentRun,
        SalesAgentApproval,
        PlatformSwitch,
        Job,
        SalesActivity,
        SalesMessage,
        Notification,
      ])
        await model.init();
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
      for (const collection of Object.values(mongoose.connection.collections))
        await collection.deleteMany({});
      const user = await User.create({
        phone: "+254700009311",
        email: "review-admin@example.test",
        firstName: "Review",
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
          name: "Review customer",
          email: "review-customer@example.test",
          properties: 1,
          units: "50",
          challenge: "Inspect retained evidence",
          source: "Referral",
        })
      ).id;
      await revenueReviewFixture(leadId, admin.userId);
      for (const key of [
        "SALES_ANALYTICS",
        "SALES_AI_RUNTIME",
        "SALES_APPROVALS",
        "SALES_AGENT_REVENUE_SUPERVISOR",
        "SALES_AGENT_RETENTION_EXPERIENCE",
      ])
        await PlatformSwitch.create({
          key,
          kind: "FEATURE",
          name: key,
          description: "Disposable test policy",
          enabled: true,
          mode: "ON",
        });
      for (const key of ["REVENUE_SUPERVISOR", "RETENTION_EXPERIENCE"])
        await service.configure(admin, key, {
          revision: 0,
          enabled: true,
          paused: false,
          maxDailyRuns: 20,
          maxOutputTokens: 1500,
          maxDailyTokens: 1000000,
          dailyBudgetMicroUsd: 0,
        });
      calls = 0;
      setSalesModelTestProvider({
        configured: () => true,
        generate: async () => {
          calls++;
          return {
            output,
            requestId: "controlled-revenue-review",
            model: "controlled",
            inputTokens: 100,
            outputTokens: 100,
          };
        },
      });
    });
    const task = (overrides = {}) => ({
      agent: "RETENTION_EXPERIENCE",
      leadId,
      objective: "Review actual retained financial evidence",
      revenueSelection: { month: "2026-07", currency: "KES" },
      commandId: randomUUID(),
      ...overrides,
    });
    async function generated() {
      const run = await service.create(admin, task());
      await service.execute(run.id);
      return service.view(admin, run.id);
    }
    const approve = (view: Awaited<ReturnType<typeof generated>>) =>
      service.decide(admin, String(view.approval!._id), {
        decision: "APPROVE",
        payloadHash: view.approval!.payloadHash,
        reason: "Reviewed exact evidence and internal-only purpose",
      });
    async function noOutbound() {
      expect(await SalesMessage.countDocuments()).toBe(0);
      expect(await Notification.countDocuments()).toBe(0);
      expect(
        await Job.countDocuments({ type: { $ne: "sales.agent.execute" } }),
      ).toBe(0);
      expect(
        await SalesActivity.countDocuments({ kind: "sales.agent.note" }),
      ).toBe(0);
    }

    it("binds approved internal review to exact evidence, preserves opt-out, and replays neither approval nor jobs", async () => {
      await SalesLead.updateOne(
        { _id: leadId },
        { $set: { consent: "OPTED_OUT", optedOutAt: new Date() } },
      );
      const body = task(),
        first = await service.create(admin, body),
        replay = await service.create(admin, body);
      expect(replay.id).toBe(first.id);
      expect(await Job.countDocuments()).toBe(1);
      await service.execute(first.id);
      const view = await service.view(admin, first.id);
      expect(view.run.revenueEvidence).toMatchObject({
        consent: "OPTED_OUT",
        customerContactAuthorized: false,
        trigger: "CANCELLATION",
      });
      expect(await approve(view)).toEqual({
        status: "COMPLETED",
        dispatched: false,
      });
      await expect(approve(view)).rejects.toMatchObject({
        code: "APPROVAL_CHANGED",
      });
      expect(await service.execute(first.id)).toEqual({ skipped: true });
      expect(calls).toBe(1);
      expect(await SubscriptionMovement.countDocuments()).toBe(2);
      await noOutbound();
    });
    it.each(["proof", "identity", "currency", "open", "demo", "subscription"])(
      "rejects %s evidence before any model request",
      async (kind) => {
        let body = task();
        if (kind === "proof") await BillingEvent.collection.deleteMany({});
        if (kind === "subscription")
          await OrganizationSubscription.updateOne(
            {},
            { $set: { status: "ACTIVE" } },
          );
        if (kind === "identity")
          await SalesLead.updateOne(
            { _id: leadId },
            { $set: { identityState: "UNLINKED" } },
          );
        if (kind === "currency")
          body = task({
            revenueSelection: { month: "2026-07", currency: "USD" },
          });
        if (kind === "open")
          body = task({
            revenueSelection: { month: "2099-01", currency: "KES" },
          });
        if (kind === "demo")
          await Organization.updateMany(
            {},
            { $set: { "settings.platformDemoDataset": "PLATFORM_BI_V1" } },
          );
        await expect(service.create(admin, body)).rejects.toMatchObject({
          code:
            kind === "identity"
              ? "REVENUE_IDENTITY_REQUIRED"
              : "REVENUE_EVIDENCE_INCOMPLETE",
        });
        expect(calls).toBe(0);
        expect(await SalesAgentRun.countDocuments()).toBe(0);
        await noOutbound();
      },
    );
    it.each(["consent", "proof", "link", "switch", "agent", "revoked"])(
      "refuses approval after %s changes",
      async (kind) => {
        const view = await generated();
        expect(view.approval?.status).toBe("PENDING");
        if (kind === "consent")
          await SalesLead.updateOne(
            { _id: leadId },
            { $inc: { consentRevision: 1 }, $set: { consent: "OPTED_OUT" } },
          );
        if (kind === "proof") await BillingEvent.collection.deleteMany({});
        if (kind === "link")
          await SalesLead.updateOne(
            { _id: leadId },
            { $set: { organizationId: new Types.ObjectId() } },
          );
        if (kind === "switch")
          await PlatformSwitch.updateOne(
            { key: "SALES_ANALYTICS" },
            { $set: { enabled: false, mode: "OFF" } },
          );
        if (kind === "agent")
          await SalesAgent.updateOne(
            { key: "RETENTION_EXPERIENCE" },
            { $set: { paused: true } },
          );
        if (kind === "revoked")
          await User.updateOne(
            { _id: admin.userId },
            { $set: { isPlatformAdmin: false } },
          );
        await expect(approve(view)).rejects.toMatchObject({
          code: (
            {
              consent: "REVENUE_EVIDENCE_CHANGED",
              proof: "REVENUE_EVIDENCE_INCOMPLETE",
              link: "REVENUE_EVIDENCE_INCOMPLETE",
              switch: "SERVICE_DISABLED",
              agent: "AGENT_PAUSED",
              revoked: "PLATFORM_ADMIN_REQUIRED",
            } as Record<string, string>
          )[kind],
        });
        expect(
          (await SalesAgentApproval.findById(view.approval!._id))?.status,
        ).toBe("PENDING");
        await noOutbound();
      },
    );
    it("discards in-flight output when financial proof changes and blocks spending on an incomplete queued source", async () => {
      const first = await service.create(admin, task());
      setSalesModelTestProvider({
        configured: () => true,
        generate: async () => {
          calls++;
          await BillingEvent.collection.deleteMany({});
          return {
            output,
            requestId: "changed",
            model: "controlled",
            inputTokens: 100,
            outputTokens: 100,
          };
        },
      });
      expect(await service.execute(first.id)).toMatchObject({
        blocked: true,
        code: "REVENUE_EVIDENCE_INCOMPLETE",
      });
      expect(await SalesAgentApproval.countDocuments()).toBe(0);
      await noOutbound();
    });
    it("rolls approval and internal review back when audit fails", async () => {
      const view = await generated();
      vi.spyOn(AuditService, "record").mockRejectedValueOnce(
        new Error("controlled audit outage"),
      );
      await expect(approve(view)).rejects.toThrow("controlled audit outage");
      expect(
        (await SalesAgentApproval.findById(view.approval!._id))?.status,
      ).toBe("PENDING");
      expect((await SalesAgentRun.findById(view.run._id))?.status).toBe(
        "AWAITING_APPROVAL",
      );
      await noOutbound();
    });
    it("qualifies a paid active Supervisor review but rejects a changed current commercial snapshot", async () => {
      const customer = await SalesSuccessService.create(admin, {
        name: "Active review customer",
        email: "active-review@example.test",
        properties: 1,
        units: "50",
        challenge: "Review paid activation",
        source: "Referral",
      });
      const evidence = await revenueReviewFixture(
        customer.id,
        admin.userId,
        false,
      );
      const run = await service.create(
        admin,
        task({
          agent: "REVENUE_SUPERVISOR",
          leadId: customer.id,
          revenueSelection: { month: "2026-06", currency: "KES" },
        }),
      );
      await service.execute(run.id);
      const view = await service.view(admin, run.id);
      expect(view.run.revenueEvidence).toMatchObject({
        subscriptionState: { status: "ACTIVE" },
        trigger: "CLOSED_MONTH_REVIEW",
      });
      await OrganizationSubscription.updateOne(
        { _id: evidence.sub },
        { $set: { "metadata.commercialSnapshot.monthlyMinor": 2000000 } },
      );
      await expect(approve(view)).rejects.toMatchObject({
        code: "REVENUE_EVIDENCE_INCOMPLETE",
      });
      await noOutbound();
    });
    it("blocks a queued task before model spend when proof disappears", async () => {
      const run = await service.create(admin, task());
      await BillingEvent.collection.deleteMany({});
      expect(await service.execute(run.id)).toMatchObject({
        blocked: true,
        code: "REVENUE_EVIDENCE_INCOMPLETE",
      });
      expect(calls).toBe(0);
      expect(
        (await SalesAgent.findOne({ key: "RETENTION_EXPERIENCE" }))?.dailyRuns,
      ).toBe(0);
      await noOutbound();
    });
    it("refuses model attempts to turn a review into an outreach draft", async () => {
      setSalesModelTestProvider({
        configured: () => true,
        generate: async () => ({
          output: {
            ...output,
            action: { ...output.action, tool: "OUTREACH_DRAFT" },
          },
          requestId: "forbidden-tool",
          model: "controlled",
          inputTokens: 100,
          outputTokens: 100,
        }),
      });
      const run = await service.create(admin, task());
      await expect(service.execute(run.id)).rejects.toMatchObject({
        code: "AGENT_TOOL_DENIED",
      });
      expect(await SalesAgentApproval.countDocuments()).toBe(0);
      await noOutbound();
    });
    it("rejects tampered and expired evidence approvals and still permits explicit rejection", async () => {
      const view = await generated();
      await SalesAgentRun.updateOne(
        { _id: view.run._id },
        { $set: { "revenueEvidence.currency": "USD" } },
      );
      await expect(approve(view)).rejects.toMatchObject({
        code: "REVENUE_EVIDENCE_CHANGED",
      });
      await SalesAgentApproval.updateOne(
        { _id: view.approval!._id },
        { $set: { expiresAt: new Date(0) } },
      );
      await expect(approve(view)).rejects.toMatchObject({
        code: "APPROVAL_CHANGED",
      });
      expect(
        await service.decide(admin, String(view.approval!._id), {
          decision: "REJECT",
          payloadHash: view.approval!.payloadHash,
          reason: "Obsolete evidence must be regenerated",
        }),
      ).toEqual({ status: "REJECTED", dispatched: false });
      await noOutbound();
    });
    it("denies delegated run/view/list/approval leakage and unauthenticated HTTP; returns no-store for admins", async () => {
      const view = await generated();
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
      await expect(service.create(delegate, task())).rejects.toMatchObject({
        code: "PLATFORM_ADMIN_REQUIRED",
      });
      await expect(
        SalesSuccessService.context(delegate, leadId, {
          agent: "REVENUE_SUPERVISOR",
        }),
      ).rejects.toMatchObject({ code: "PLATFORM_ADMIN_REQUIRED" });
      await expect(
        service.view(delegate, String(view.run._id)),
      ).rejects.toMatchObject({ code: "AGENT_RUN_NOT_FOUND" });
      expect((await service.list(delegate, {})).items).toEqual([]);
      expect((await service.approvalList(delegate, {})).items).toEqual([]);
      expect(
        (await service.catalog(delegate)).agents.some(
          (a) => a.key === "REVENUE_SUPERVISOR",
        ),
      ).toBe(false);
      expect(
        (await request(app).get(base + "/agent-runs/" + view.run._id)).status,
      ).toBe(401);
      const response = await request(app)
        .get(base + "/agent-runs/" + view.run._id)
        .set("Authorization", "Bearer " + token);
      expect(response.status).toBe(200);
      expect(response.headers["cache-control"]).toBe("no-store");
    });
  },
);

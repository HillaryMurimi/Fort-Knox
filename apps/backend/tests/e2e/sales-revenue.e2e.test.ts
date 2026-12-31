import { randomUUID } from "node:crypto";
import {
  beforeAll,
  afterAll,
  beforeEach,
  describe,
  it,
  expect,
  vi,
} from "vitest";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { User } from "../../src/database/models/User.js";
import { Organization } from "../../src/database/models/Organization.js";
import { OrganizationSubscription } from "../../src/database/models/OrganizationSubscription.js";
import { OrganizationContract } from "../../src/database/models/OrganizationContract.js";
import { SubscriptionInvoice } from "../../src/database/models/SubscriptionInvoice.js";
import { BillingEvent } from "../../src/database/models/BillingEvent.js";
import { SalesRevenueTarget } from "../../src/database/models/SalesRevenueTarget.js";
import { SalesExperiment } from "../../src/database/models/SalesExperiment.js";
import { applyRehearsal } from "../../src/modules/sales/sales-experiment-rehearsal.js";
import { SubscriptionMovement } from "../../src/database/models/SubscriptionMovement.js";
import { SalesAttribution, SalesTrackingLink } from "../../src/database/models/SalesCampaign.js";
import { PlatformSwitch } from "../../src/database/models/PlatformSwitch.js";
import { AuditLog } from "../../src/database/models/AuditLog.js";
import { AuditService } from "../../src/modules/audit/audit.service.js";
import { SalesRevenueService as service } from "../../src/modules/sales/sales-revenue.service.js";
import { SalesRevenueRepository as repository } from "../../src/modules/sales/sales-revenue.repository.js";
import type { AuthenticatedUser } from "../../src/core/types/auth.js";
import { completedAdminFixture } from "../helpers/admin-assurance.js";
import { DEMO_DATASET } from "../../src/modules/platform-control/platform-business.schemas.js";
const now = new Date("2026-11-15T12:00:00Z"),
  from = new Date("2026-10-31T21:00:00Z"),
  to = new Date("2026-11-30T21:00:00Z");
const policy = {
  name: "Measured collections",
  metric: "COLLECTED_CASH",
  currency: "KES",
  period: "MONTHLY",
  periodStart: "2026-11-01",
  baselineMinor: "5000000",
  scope: "DEPARTMENT",
  pipelineCoverageBps: 30000,
};
const reason = "Administrator reviewed the documented commercial assumptions";
describe.skipIf(!process.env.RUN_E2E)(
  "Revenue evidence, target governance and HTTP isolation",
  () => {
    let mongo: MongoMemoryReplSet, admin: AuthenticatedUser, token: string;
    const app = createApp(),
      base = "/api/v1/sales/success/revenue";
    beforeAll(async () => {
      mongo = await MongoMemoryReplSet.create({
        replSet: { count: 1 },
        binary: process.env.MONGOMS_SYSTEM_BINARY
          ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY }
          : {},
      });
      await mongoose.connect(mongo.getUri("sales-revenue-test"));
      for (const model of [
        User,
        Organization,
        OrganizationSubscription,
        OrganizationContract,
        SubscriptionInvoice,
        BillingEvent,
        SalesRevenueTarget,
        SalesExperiment,
        SubscriptionMovement,
        SalesAttribution,
        PlatformSwitch,
        AuditLog,
      ])
        await model.init();
    }, 180000);
    afterAll(async () => {
      await mongoose.disconnect();
      await mongo?.stop();
    });
    beforeEach(async () => {
      for (const collection of Object.values(mongoose.connection.collections))
        await collection.deleteMany({});
      const user = await User.create({
        phone: "+254700009102",
        email: "revenue-admin@example.test",
        firstName: "Revenue",
        lastName: "Admin",
        isPlatformAdmin: true,
      });
      token = await completedAdminFixture(user._id);
      admin = {
        userId: user._id,
        isPlatformAdmin: true,
        sessionId: new Types.ObjectId(),
        adminDualChannel: true,
        mfaVerifiedAt: new Date(),
        memberships: [],
      };
      await PlatformSwitch.create({
        key: "SALES_ANALYTICS",
        kind: "FEATURE",
        name: "Revenue analytics",
        description: "Controlled test only",
        enabled: true,
        mode: "ON",
      });
    });
    // Raw fixtures deliberately exercise legacy/malformed persisted records without changing production writers.
    async function receipt(
      options: {
        currency?: string;
        paid?: boolean;
        signed?: boolean;
        demo?: boolean;
        minor?: number | null;
        monthly?: number | string;
        organizationId?: Types.ObjectId;
        subscriptionId?: Types.ObjectId;
        proofOrg?: Types.ObjectId;
        paidAt?: Date;
      } = {},
    ) {
      const organizationId = options.organizationId ?? new Types.ObjectId(),
        subscriptionId = options.subscriptionId ?? new Types.ObjectId(),
        contractId = new Types.ObjectId(),
        invoiceId = new Types.ObjectId();
      const currency = options.currency ?? "KES",
        amount = options.minor ?? 3000000,
        reference = randomUUID();
      if (!options.organizationId) {
        await Organization.collection.insertOne({
          _id: organizationId,
          name: "Test owner",
          slug: randomUUID(),
          status: "ACTIVE",
          settings: options.demo ? { platformDemoDataset: DEMO_DATASET } : {},
          onboarding: { state: "ACTIVE" },
        });
        await OrganizationSubscription.collection.insertOne({
          _id: subscriptionId,
          organizationId,
          planId: new Types.ObjectId(),
          status: "ACTIVE",
          currentPeriodEnd: new Date("2099-01-01"),
          metadata: {
            commercialSnapshot: {
              monthlyMinor: options.monthly ?? 1000000,
              currency,
            },
          },
        });
      }
      const generation =
        (await OrganizationContract.countDocuments({ organizationId })) + 1;
      await OrganizationContract.collection.insertOne({
        _id: contractId,
        organizationId,
        generation,
        status: options.signed === false ? "DRAFT" : "SIGNED",
      });
      await SubscriptionInvoice.collection.insertOne({
        _id: invoiceId,
        organizationId,
        subscriptionId,
        contractId,
        invoiceNumber: reference,
        provider: "PAYSTACK",
        providerInvoiceId: reference,
        currency,
        status: "PAID",
        total: amount / 100,
        amountPaid: amount / 100,
        ...(options.minor === null ? {} : { totalMinor: amount }),
        paidAt: options.paidAt ?? new Date("2026-11-05T10:00:00Z"),
      });
      if (options.paid !== false)
        await BillingEvent.collection.insertOne({
          eventId: reference,
          provider: "PAYSTACK",
          externalReference: reference,
          organizationId: options.proofOrg ?? organizationId,
          type: "INVOICE_PAID",
          status: "PROCESSED",
        });
      return { organizationId, subscriptionId, invoiceId };
    }
    async function credit(team: string, currency = "KES") {
      const payment = await attributedPayment(currency);
      const { claim } = payment;
      const winningLinkId = claim.evidenceLinkIds[0];
      if (!winningLinkId) throw new Error("Missing referral fixture");
      await SalesTrackingLink.collection.insertOne({
        _id: winningLinkId, campaignId: claim.referralCampaignId, leadId: claim.leadId,
        agent: "SALES_OUTREACH", tokenHash: randomUUID(),
      });
      await SalesAttribution.collection.updateMany({ organizationId: claim.organizationId }, {
        $set: { winningLinkId, creditAgent: "SALES_OUTREACH", creditTeam: team },
      });
      return payment;
    }

    it("conserves cash across currencies, campaign filters, replay and exclusive team and agent targets", async () => {
      const first = await credit("east");
      await credit("west");
      await credit("east", "USD");
      await receipt({ organizationId: first.source.organizationId, subscriptionId: first.source.subscriptionId });
      await receipt({ demo: true });
      await receipt({ paid: false });
      const kes = await repository.financials(from, to, "KES", now);
      expect(kes.cash).toEqual({ amountMinor: "9000002", count: 3 });
      expect(kes.allocation).toMatchObject({
        assigned: { amountMinor: "6000002", count: 2 },
        unassigned: { amountMinor: "3000000", count: 1 },
        credits: [
          { agent: "SALES_OUTREACH", team: "east", amountMinor: "3000001", count: 1 },
          { agent: "SALES_OUTREACH", team: "west", amountMinor: "3000001", count: 1 },
        ],
      });
      expect((await repository.financials(from, to, "KES", now)).allocation).toEqual(kes.allocation);
      const usd = await repository.financials(from, to, "USD", now);
      expect(usd.allocation?.assigned).toEqual(usd.cash);
      expect(usd.cash).toEqual({ amountMinor: "3000001", count: 1 });
      const selected = await repository.financials(from, to, "KES", now, String(first.claim.referralCampaignId));
      expect(selected.allocation?.assigned).toEqual(usd.cash);
      expect(selected.allocation?.unassigned).toEqual({ count: 1, amountMinor: "3000000" });
      for (const [scope, scopeId, actual] of [["AGENT", "SALES_OUTREACH", "6000002"], ["TEAM", "east", "3000001"], ["TEAM", "missing", null]]) {
        const target = await service.create(admin, { commandId: randomUUID(), policy: { ...policy, scope, scopeId }, reason });
        expect((await service.view(admin, target.id)).actualMinor).toBe(actual);
      }
      const result = await request(app).get(base).query({ from: "2026-11-01", to: "2026-11-30", currency: "KES" }).auth(token, { type: "bearer" });
      expect(result.status).toBe(200);
      expect(result.body.data.allocation).toEqual({
        ...kes.allocation, other: { count: 0, amountMinor: "0" },
      });
      expect(result.text).not.toContain(String(first.claim.leadId));
    });

    it.each(["foreign-link", "drift", "failed-settlement", "missing-link", "legacy"])(
      "leaves %s credit unassigned without reducing gross cash", async defect => {
        const { claim, payment, proof } = await credit("east");
        if (defect === "foreign-link") await SalesTrackingLink.updateOne({ _id: claim.evidenceLinkIds[0] }, { $set: { leadId: new Types.ObjectId() } });
        if (defect === "drift") await SalesAttribution.collection.updateOne({ _id: payment._id }, { $set: { creditTeam: "west" } });
        if (defect === "failed-settlement") await BillingEvent.updateOne({ _id: proof._id }, { $set: { "payload.currency": "USD" } });
        if (defect === "missing-link") await SalesTrackingLink.deleteMany({});
        if (defect === "legacy") await SalesAttribution.collection.updateMany({}, { $unset: { winningLinkId: 1 } });
        const result = await repository.financials(from, to, "KES", now);
        expect(result.cash.count).toBe(1);
        expect(result.allocation).toEqual({ assigned: { amountMinor: "0", count: 0 }, unassigned: result.cash, credits: [] });
      },
    );
    const experimentPath = base + "/experiments";
    const design = {
      name: "Guided setup", hypothesis: "A shorter first checklist improves paid activation.",
      audience: "Newly referred organizations", exclusions: "Existing paid accounts",
      control: "Full checklist", treatment: "Short checklist", currency: "KES",
      baselineSource: "Predeclared planning assumption", baselineBps: 1000, minimumLiftBps: 500,
      enrollmentDays: 30, stopCriteria: "Suspend on evidence loss or consent failure.",
    };
    async function secondReviewer() {
      const user = await User.create({ phone: "+254700009103", email: "second-admin@example.test",
        firstName: "Independent", lastName: "Reviewer", isPlatformAdmin: true });
      return { auth: { ...admin, userId: user._id }, access: await completedAdminFixture(user._id) };
    }
    it("requires independent exact-design review and records one decision without launching work", async () => {
      const reviewer = await secondReviewer(), input = { commandId: randomUUID(), design };
      const submit = () => request(app).post(experimentPath).auth(token, { type: "bearer" }).send(input);
      const [one, two] = await Promise.all([submit(), submit()]);
      expect([one.status, two.status]).toEqual([201, 201]);
      const { id, designHash } = one.body.data;
      expect(two.body.data).toEqual({ id, designHash });
      expect(await SalesExperiment.countDocuments()).toBe(1);
      await expect(service.propose(admin, { ...input, design: { ...design, enrollmentDays: 31 } }))
        .rejects.toMatchObject({ code: "COMMAND_CONFLICT" });
      const listing = await request(app).get(experimentPath).auth(reviewer.access, { type: "bearer" }).expect(200);
      expect(listing.body.data).toMatchObject({ page: 1, hasNext: false, items: [{
        designHash, status: "PENDING_REVIEW", canReview: true, plan: { design, perArm: 686, budgetMinor: "0", followUpDays: 30 },
      }] });
      expect(listing.text).not.toContain(input.commandId);
      expect((await service.designs(admin, {})).items[0]?.canReview).toBe(false);
      const url = experimentPath + "/" + id + "/review";
      const body = { designHash, decision: "APPROVED", reason };
      await request(app).post(url).auth(token, { type: "bearer" }).send(body).expect(403);
      await request(app).post(url).auth(reviewer.access, { type: "bearer" }).send({ ...body, designHash: "0".repeat(64) }).expect(409);
      await request(app).post(url).auth(reviewer.access, { type: "bearer" }).send(body).expect(200);
      await request(app).post(url).auth(reviewer.access, { type: "bearer" }).send(body).expect(200);
      await expect(service.reviewDesign(reviewer.auth, id, { ...body, decision: "REJECTED" }))
        .rejects.toMatchObject({ code: "DESIGN_DECIDED" });
      expect(await SalesExperiment.findById(id)).toMatchObject({ status: "APPROVED", reason, reviewedBy: reviewer.auth.userId });
      for (const action of ["proposed", "reviewed"]) {
        const logs = await AuditLog.find({ action: "sales.experiment." + action });
        expect(logs).toHaveLength(1);
        expect(JSON.stringify(logs)).not.toContain(design.hypothesis);
      }
      for (const name of ["jobs", "salesmessages", "salescampaigns", "notifications"])
        expect(await mongoose.connection.collection(name).countDocuments()).toBe(0);
    });

    it("fails closed for unauthorized, stale, malformed and disabled experiment commands", async () => {
      const input = { commandId: randomUUID(), design };
      await request(app).get(experimentPath).expect(401);
      await request(app).post(experimentPath).send(input).expect(401);
      await request(app).get(experimentPath).auth(token, { type: "bearer" }).query({ organizationId: new Types.ObjectId().toString() }).expect(400);
      const landlord = { ...admin, isPlatformAdmin: false };
      await expect(service.designs(landlord, {})).rejects.toMatchObject({ statusCode: 403 });
      await expect(service.propose(landlord, input)).rejects.toMatchObject({ statusCode: 403 });
      await expect(service.reviewDesign(landlord, String(new Types.ObjectId()), {})).rejects.toMatchObject({ statusCode: 403 });
      await expect(service.propose({ ...admin, mfaVerifiedAt: new Date(0) }, input)).rejects.toMatchObject({ code: "FRESH_AUTH_REQUIRED" });
      await expect(service.reviewDesign({ ...admin, adminDualChannel: false }, String(new Types.ObjectId()), {})).rejects.toMatchObject({ code: "FRESH_AUTH_REQUIRED" });
      for (const altered of [{ budgetMinor: "10" }, { perArm: 1 }, { treatment: "FULL   checklist" }, { minimumLiftBps: 9000 }])
        await request(app).post(experimentPath).auth(token, { type: "bearer" }).send({ ...input, design: { ...design, ...altered } }).expect(400);
      await PlatformSwitch.updateOne({ key: "SALES_ANALYTICS" }, { $set: { enabled: false, mode: "OFF" } });
      await expect(service.propose(admin, input)).rejects.toMatchObject({ code: "SERVICE_DISABLED" });
      await expect(service.designs(admin, {})).rejects.toMatchObject({ code: "SERVICE_DISABLED" });
      await expect(service.reviewDesign(admin, String(new Types.ObjectId()), {})).rejects.toMatchObject({ code: "SERVICE_DISABLED" });
      expect(await SalesExperiment.countDocuments()).toBe(0);
    });

    it("rejects changed stored evidence or lost owner privileges", async () => {
      const { auth } = await secondReviewer();
      const { id, designHash } = await service.propose(admin, { commandId: randomUUID(), design });
      const body = { decision: "APPROVED", reason, designHash };
      await User.updateOne({ _id: admin.userId }, { $set: { isPlatformAdmin: false } });
      await expect(service.reviewDesign(auth, id, body)).rejects.toMatchObject({ code: "DESIGN_OWNER_INACTIVE" });
      await SalesExperiment.collection.updateOne({ _id: new Types.ObjectId(id) }, { $set: { "plan.perArm": 1 } });
      await expect(service.reviewDesign(auth, id, body)).rejects.toMatchObject({ code: "DESIGN_CHANGED" });
      expect((await SalesExperiment.findById(id))?.status).toBe("PENDING_REVIEW");
    });

    it("rolls back on audit loss and serializes competing terminal decisions", async () => {
      const { auth } = await secondReviewer();
      const input = { commandId: randomUUID(), design };
      const audit = vi.spyOn(AuditService, "record");
      try {
        audit.mockRejectedValueOnce(new Error("Audit unavailable"));
        await expect(service.propose(admin, input)).rejects.toThrow("Audit unavailable");
        expect(await SalesExperiment.countDocuments()).toBe(0);
        const { id, designHash } = await service.propose(admin, input);
        audit.mockRejectedValueOnce(new Error("Audit unavailable"));
        await expect(service.reviewDesign(auth, id, { designHash, decision: "APPROVED", reason })).rejects.toThrow("Audit unavailable");
        expect((await SalesExperiment.findById(id))?.status).toBe("PENDING_REVIEW");
        const outcomes = await Promise.allSettled(["REJECTED", "APPROVED"].map(decision =>
          service.reviewDesign(auth, id, { designHash, decision, reason })));
        expect(outcomes.filter(o => o.status === "fulfilled")).toHaveLength(1);
        expect(outcomes.find(o => o.status === "rejected")).toMatchObject({ reason: { code: "DESIGN_DECIDED" } });
        expect(await AuditLog.countDocuments({ action: "sales.experiment.reviewed" })).toBe(1);
      } finally { audit.mockRestore(); }
    });

    async function approvedRehearsal() {
      const { auth } = await secondReviewer();
      const { id, designHash } = await service.propose(admin, { commandId: randomUUID(), design });
      await service.reviewDesign(auth, id, { designHash, decision: "APPROVED", reason });
      const assign = (expectedCount = 0) => ({ action: "ASSIGN_NEXT", commandId: randomUUID(), designHash, expectedCount });
      const stop = { action: "STOP", designHash };
      const path = experimentPath + "/" + id + "/rehearsal";
      return { id, designHash, reviewer: auth, path, assign, stop };
    }

    async function fixtures(n: number) {
      return Organization.collection.insertMany(Array.from({ length: n }, (_, i) => ({
        name: "Synthetic " + i, slug: "platform-bi-demo-" + i, status: "ACTIVE",
        settings: { platformDemoDataset: DEMO_DATASET },
      })));
    }

    it("balances server-selected demo assignments and replays the same command without identity disclosure", async () => {
      const { id, assign, path, stop } = await approvedRehearsal();
      await Organization.collection.insertMany([
        { slug: "platform-bi-demo-400", status: "ACTIVE" },
        { slug: "customer", status: "ACTIVE", settings: { platformDemoDataset: DEMO_DATASET } },
        { slug: "platform-bi-demo-401", status: "SUSPENDED", settings: { platformDemoDataset: DEMO_DATASET } },
      ]);
      const demo = await fixtures(2);
      const input = assign();
      const send = () => request(app).post(path).auth(token, { type: "bearer" }).send(input).expect(200);
      const [one, two] = await Promise.all([send(), send()]);
      expect(one.body.data).toEqual(two.body.data);
      expect(one.body.data.control + one.body.data.treatment).toBe(1);
      await expect(applyRehearsal(admin, id, { ...input, expectedCount: 1 })).rejects.toMatchObject({ code: "COMMAND_CONFLICT" });
      await expect(applyRehearsal(admin, id, assign(1))).resolves.toMatchObject({ control: 1, treatment: 1, limit: 200 });
      await expect(applyRehearsal(admin, id, assign(2))).rejects.toMatchObject({ code: "DEMO_EXHAUSTED" });
      const saved = await SalesExperiment.findById(id).lean().orFail();
      expect(saved.demoAssignments?.map(entry => String(entry.organizationId))).toEqual(Object.values(demo.insertedIds).map(String));
      expect(await AuditLog.countDocuments({ action: "sales.experiment.demo.assigned" })).toBe(2);
      const list = await request(app).get(experimentPath).auth(token, { type: "bearer" }).expect(200);
      expect(list.body.data.items[0].rehearsal).toMatchObject({ control: 1, treatment: 1, closedReason: null });
      expect(list.text).not.toContain(input.commandId);
      expect(list.text).not.toContain(String(demo.insertedIds[0]));
      expect(list.text).not.toContain("demoAssignments");
      await applyRehearsal(admin, id, stop);
      await applyRehearsal(admin, id, stop);
      expect(await AuditLog.countDocuments({ action: "sales.experiment.demo.stopped" })).toBe(1);
      expect((await send()).body.data.closedReason).toBe("STOPPED");
      await expect(applyRehearsal(admin, id, assign(2))).rejects.toMatchObject({ code: "REHEARSAL_CHANGED" });
      for (const name of ["jobs", "salesmessages", "salescampaigns", "notifications", "salesattributions"])
        expect(await mongoose.connection.collection(name).countDocuments()).toBe(0);
    });

    it("rolls back assignment and stop on audit failure and protects a slot against competing commands", async () => {
      const { id, assign, stop } = await approvedRehearsal();
      await fixtures(3);
      const audit = vi.spyOn(AuditService, "record");
      try {
        audit.mockRejectedValueOnce(new Error("Controlled audit failure"));
        await expect(applyRehearsal(admin, id, assign())).rejects.toThrow("Controlled audit failure");
        const race = await Promise.allSettled([applyRehearsal(admin, id, assign()), applyRehearsal(admin, id, assign())]);
        expect(race.filter(r => r.status === "fulfilled")).toHaveLength(1);
        expect(race.find(r => r.status === "rejected")).toMatchObject({ reason: { code: "REHEARSAL_CHANGED" } });
        audit.mockRejectedValueOnce(new Error("Controlled audit failure"));
        await expect(applyRehearsal(admin, id, stop)).rejects.toThrow("Controlled audit failure");
        const record = await SalesExperiment.findById(id).lean().orFail();
        expect(record.demoStoppedAt).toBeUndefined();
        expect(record.demoAssignments).toHaveLength(1);
      } finally { audit.mockRestore(); }
    });

    it("rejects unauthenticated, stale, forged, unapproved and disabled assignment attempts", async () => {
      const { id, path, assign } = await approvedRehearsal();
      const input = assign();
      await request(app).post(path).send(input).expect(401);
      for (const forged of [{ arm: "B" }, { organizationId: String(new Types.ObjectId()) }, { expectedCount: -1 }, { action: "LAUNCH" }])
        await request(app).post(path).auth(token, { type: "bearer" }).send({ ...input, ...forged }).expect(400);
      await expect(applyRehearsal({ ...admin, isPlatformAdmin: false }, id, input)).rejects.toMatchObject({ statusCode: 403 });
      await expect(applyRehearsal({ ...admin, mfaVerifiedAt: new Date(0) }, id, input)).rejects.toMatchObject({ code: "FRESH_AUTH_REQUIRED" });
      const pending = await service.propose(admin, { commandId: randomUUID(), design });
      await expect(applyRehearsal(admin, pending.id, { ...input, designHash: pending.designHash })).rejects.toMatchObject({ code: "DESIGN_CHANGED" });
      await expect(applyRehearsal(admin, id, { ...input, designHash: "0".repeat(64) })).rejects.toMatchObject({ code: "DESIGN_CHANGED" });
      await PlatformSwitch.updateOne({ key: "SALES_ANALYTICS" }, { $set: { enabled: false, mode: "OFF" } });
      await expect(applyRehearsal(admin, id, input)).rejects.toMatchObject({ code: "SERVICE_DISABLED" });
    });

    it.each(["review revoked", "owner revoked", "approval missing", "plan drift"])(
      "does not assign a demo organization after %s", async defect => {
        const { id, reviewer, assign } = await approvedRehearsal();
        await fixtures(1);
        if (defect === "approval missing") await AuditLog.collection.deleteOne({ action: "sales.experiment.reviewed" });
        else if (defect === "plan drift") await SalesExperiment.collection.updateOne({ _id: new Types.ObjectId(id) }, { $set: { "plan.perArm": 900 } });
        else await User.updateOne({ _id: defect === "review revoked" ? reviewer.userId : admin.userId }, { $set: { isPlatformAdmin: false } });
        await expect(applyRehearsal(defect === "owner revoked" ? reviewer : admin, id, assign()))
          .rejects.toMatchObject({ code: defect === "plan drift" ? "DESIGN_CHANGED" : "APPROVAL_UNAVAILABLE" });
        expect(await AuditLog.countDocuments({ action: "sales.experiment.demo.assigned" })).toBe(0);
      },
    );

    async function previewFixture() {
      const plan = await approvedRehearsal();
      const demo = await fixtures(2);
      const open = { action: "OPEN_PREVIEW", designHash: plan.designHash, position: 1 };
      const send = (input: object) => request(app).post(plan.path).auth(token, { type: "bearer" }).send(input);
      await send(open).expect(409);
      await applyRehearsal(admin, plan.id, plan.assign());
      await applyRehearsal(admin, plan.id, plan.assign(1));
      await send({ ...open, position: 2 }).expect(409);
      const response = await send(open).expect(200);
      expect(response.body.data).toMatchObject({ confirmedControl: 0, confirmedTreatment: 0, previewClosed: false });
      const { challenge, text, arm } = response.body.data.preview;
      const saved = await SalesExperiment.findById(plan.id).lean().orFail();
      expect(saved.demoAssignments?.[0]?.arm).toBe(arm);
      expect(text).toBe(arm === "A" ? design.control : design.treatment);
      expect(JSON.stringify(saved)).not.toContain(challenge);
      const confirm = { ...open, action: "CONFIRM_PREVIEW", challenge, displayedText: text };
      return { ...plan, demo, open, send, confirm, arm };
    }

    it("confirms the assigned text once per position without leaking the proof or creating customer activity", async () => {
      const { id, send, confirm, open, arm, stop } = await previewFixture();
      await send({ ...confirm, arm }).expect(400);
      await send({ ...confirm, displayedText: "Incorrect checklist" }).expect(409);
      await send({ ...confirm, position: 2 }).expect(409);
      await send({ ...confirm, challenge: randomUUID() }).expect(409);
      const [first, replay] = await Promise.all([send(confirm).expect(200), send(confirm).expect(200)]);
      expect(first.body.data).toEqual(replay.body.data);
      expect(first.body.data).toMatchObject({ confirmedControl: arm === "A" ? 1 : 0, confirmedTreatment: arm === "B" ? 1 : 0 });
      expect(first.body.data.preview).toBeUndefined();
      await send(open).expect(409);
      const second = (await send({ ...open, position: 2 }).expect(200)).body.data.preview;
      expect(second.arm).not.toBe(arm);
      await send({ ...confirm, position: 2, challenge: second.challenge, displayedText: second.text }).expect(200);
      await send(stop).expect(200);
      expect((await send(confirm).expect(200)).body.data).toMatchObject({ previewClosed: true, confirmedControl: 1, confirmedTreatment: 1 });
      const audits = await AuditLog.find({ resourceId: id, action: "sales.experiment.demo.preview_confirmed" }).lean();
      expect(audits).toHaveLength(2);
      expect(JSON.stringify(audits)).not.toContain(confirm.challenge);
      expect(JSON.stringify(audits)).not.toContain(confirm.displayedText);
      const list = await request(app).get(experimentPath).auth(token, { type: "bearer" }).expect(200);
      expect(list.body.data.items[0].rehearsal).toMatchObject({ confirmedControl: 1, confirmedTreatment: 1 });
      expect(list.text).not.toContain(confirm.challenge);
      expect(list.text).not.toContain("proofHash");
      for (const name of ["jobs", "salesmessages", "salescampaigns", "notifications", "salesattributions"])
        expect(await mongoose.connection.collection(name).countDocuments()).toBe(0);
    });

    it("rejects cross-session, superseded and stopped preview receipts", async () => {
      const { id, send, open, confirm, reviewer, stop } = await previewFixture();
      for (const actor of [admin, reviewer])
        await expect(applyRehearsal(actor, id, confirm)).rejects.toMatchObject({ code: "PREVIEW_CHANGED" });
      const latest = (await send(open).expect(200)).body.data.preview;
      await send(confirm).expect(409);
      await send(stop).expect(200);
      await send({ ...confirm, challenge: latest.challenge }).expect(409);
      await send(open).expect(409);
      expect(await AuditLog.countDocuments({ action: "sales.experiment.demo.preview_confirmed" })).toBe(0);
    });

    it("rejects a preview at its exact deadline even with renewed verification in the original session", async () => {
      const { id, open, confirm, send } = await previewFixture();
      const state = await applyRehearsal(admin, id, open);
      if (!state || !("preview" in state)) throw new Error("Missing preview");
      const { challenge, expiresAt } = state.preview;
      try {
        vi.setSystemTime(expiresAt);
        await send(confirm).expect(401);
        await expect(applyRehearsal({ ...admin, mfaVerifiedAt: new Date() }, id, { ...confirm, challenge }))
          .rejects.toMatchObject({ code: "PREVIEW_CHANGED" });
      } finally { vi.useRealTimers(); }
      expect(await AuditLog.countDocuments({ action: "sales.experiment.demo.preview_confirmed" })).toBe(0);
    });

    it.each(["approval", "fixture", "tampered"])("fails closed on changed preview evidence or scope (%s)", async defect => {
      const { id, demo, send, confirm } = await previewFixture();
      if (defect === "approval") await AuditLog.collection.deleteOne({ action: "sales.experiment.reviewed" });
      if (defect === "fixture") await Organization.collection.updateOne({ _id: demo.insertedIds[0] }, { $unset: { settings: 1 } });
      if (defect === "tampered") {
        await SalesExperiment.collection.updateOne({ _id: new Types.ObjectId(id) }, { $set: { "demoAssignments.0.preview.contentHash": "a".repeat(64) } });
        expect((await service.designs(admin, {})).items[0]?.rehearsal).toBeNull();
      }
      await send(confirm).expect(409);
      expect(await AuditLog.countDocuments({ action: "sales.experiment.demo.preview_confirmed" })).toBe(0);
    });

    it("rolls back a confirmation when the audit cannot commit", async () => {
      const { id, send, confirm } = await previewFixture();
      const audit = vi.spyOn(AuditService, "record").mockRejectedValueOnce(new Error("Controlled audit failure"));
      try { await send(confirm).expect(500); } finally { audit.mockRestore(); }
      const record = await SalesExperiment.findById(id).lean().orFail();
      expect(record.demoAssignments?.[0]?.preview?.confirmedAt).toBeUndefined();
      await send(confirm).expect(200);
    });

    it("closes enrollment exactly at the design deadline without opening another window", async () => {
      const { id, assign } = await approvedRehearsal();
      await fixtures(2);
      const state = await applyRehearsal(admin, id, assign());
      if (!state?.closesAt) throw new Error("Missing rehearsal deadline");
      try {
        vi.setSystemTime(state.closesAt);
        const actor = { ...admin, mfaVerifiedAt: new Date() };
        await expect(applyRehearsal(actor, id, assign(1))).rejects.toMatchObject({ code: "REHEARSAL_CHANGED" });
        expect((await service.designs(actor, {})).items[0]?.rehearsal?.closedReason).toBe("WINDOW_CLOSED");
      } finally { vi.useRealTimers(); }
    });

    const started = new Date("2026-11-01T09:30:00Z");
    const baselineQuery = { from: "2026-11-01", to: "2026-11-30", currency: "KES" };
    async function converted(currency = "KES") {
      const result = await credit("east", currency);
      const { source, invoice, claim, proof } = result;
      const { organizationId } = source;
      await Organization.collection.updateOne({ _id: organizationId }, { $set: { createdAt: started } });
      await SalesAttribution.collection.updateOne({ organizationId, milestone: "REGISTERED" },
        { $set: { sourceOccurredAt: started } });
      await SubscriptionInvoice.collection.updateOne({ _id: source.invoiceId },
        { $set: { commercialSnapshot: { monthlyMinor: 1000001, currency } } });
      await SubscriptionMovement.create({
        ...source, sequence: 1, dataset: "LIVE", kind: "ACTIVATION", currency,
        effectiveAt: invoice.paidAt, recordedAt: invoice.paidAt, invoiceId: invoice._id,
        contractId: invoice.contractId, billingEventId: proof._id,
        sourceKey: "paid:" + invoice._id, sourceReference: invoice.providerInvoiceId,
        sourceKind: "VERIFIED_PAYMENT", completeFromStart: true,
        previousMinor: "0", newMinor: "1000001", gaps: [],
      });
      await SalesAttribution.create({ ...claim, milestone: "SUBSCRIPTION_ACTIVATED",
        winningLinkId: claim.evidenceLinkIds[0], creditAgent: "SALES_OUTREACH", creditTeam: "east" });
      return result;
    }

    it("measures each verified referral once, excludes demo data and withholds small campaign samples", async () => {
      const first = await converted();
      await converted();
      await converted("USD");
      await receipt({ organizationId: first.source.organizationId, subscriptionId: first.source.subscriptionId,
        paidAt: new Date("2026-12-10") });
      const invited = Array.from({ length: 18 }, (_, i) => ({
        organizationId: new Types.ObjectId(), leadId: new Types.ObjectId(), winningLinkId: new Types.ObjectId(),
        demo: i === 17,
      }));
      const campaignId = first.claim.referralCampaignId;
      await Organization.collection.insertMany(invited.map(r => ({
        _id: r.organizationId, slug: randomUUID(), createdAt: started, status: "ACTIVE",
        settings: r.demo ? { platformDemoDataset: DEMO_DATASET } : {},
      })));
      await SalesTrackingLink.collection.insertMany(invited.map(r => ({
        _id: r.winningLinkId, campaignId, leadId: r.leadId, agent: "SALES_OUTREACH", tokenHash: randomUUID(),
      })));
      await SalesAttribution.insertMany(invited.map(r => ({
        ...r, milestone: "REGISTERED", status: "ATTRIBUTED", reason: first.claim.reason,
        journeyId: new Types.ObjectId(), creditAgent: "SALES_OUTREACH", evidenceLinkIds: [r.winningLinkId],
        firstCampaignId: campaignId, lastCampaignId: campaignId, referralCampaignId: campaignId,
        sourceOccurredAt: started, observedAt: started,
      })));
      const response = await request(app).get(base).query(baselineQuery).auth(token, { type: "bearer" }).expect(200);
      const baseline = response.body.data.experimentBaseline;
      expect(baseline).toMatchObject({ status: "BASELINE_ONLY", registrations: 20, minimumRegistrations: 20,
        winner: null, profitability: null, followUpDays: 30,
        outcomes: { payingOrganizations: 2, conversionBps: 1000, newMrrMinor: "2000002" } });
      expect(JSON.stringify(baseline)).not.toContain(String(first.source.organizationId));
      expect((await service.overview(admin, baselineQuery)).experimentBaseline).toEqual(baseline);
      expect((await service.overview(admin, { ...baselineQuery, currency: "USD" })).experimentBaseline.outcomes)
        .toEqual({ payingOrganizations: 1, conversionBps: 500, newMrrMinor: "1000001" });
      expect((await service.overview(admin, { ...baselineQuery, campaignId: String(campaignId) })).experimentBaseline)
        .toMatchObject({ status: "INSUFFICIENT_SAMPLE", registrations: 18, outcomes: null });
      expect(await AuditLog.exists({ action: "sales.revenue.viewed", "metadata.experimentStatus": "BASELINE_ONLY" })).toBeTruthy();
    });

    it.each(["foreign proof", "absent claims", "missing movement", "different campaign", "earlier invoice"])(
      "withholds referral outcomes with %s", async defect => {
        const { source, proof, claim } = await converted();
        if (defect === "foreign proof") await BillingEvent.collection.updateOne({ _id: proof._id }, { $set: { organizationId: new Types.ObjectId() } });
        if (defect === "absent claims") await SalesAttribution.collection.deleteMany({ milestone: { $ne: "REGISTERED" } });
        if (defect === "missing movement") await SubscriptionMovement.collection.deleteMany({});
        if (defect === "different campaign") await SalesTrackingLink.collection.updateOne({ _id: claim.evidenceLinkIds[0] }, { $set: { campaignId: new Types.ObjectId() } });
        if (defect === "earlier invoice") await receipt({ organizationId: source.organizationId, paidAt: new Date("2026-11-02") });
        expect((await service.overview(admin, baselineQuery)).experimentBaseline)
          .toMatchObject({ status: "EVIDENCE_CONFLICT", registrations: null, outcomes: null, winner: null, profitability: null });
      },
    );

    const reviewPath = base + "/attribution-reconciliation";
    const review = () => request(app).get(reviewPath).auth(token, { type: "bearer" });
    async function attributedPayment(currency = "KES") {
      const source = await receipt({ minor: 3000001, currency });
      const invoice = await SubscriptionInvoice.findById(source.invoiceId).lean().orFail();
      const proof = await BillingEvent.findOneAndUpdate({ organizationId: source.organizationId }, {
        $set: { processedAt: invoice.paidAt, payload: {
          invoiceId: String(invoice._id), contractId: String(invoice.contractId), currency: invoice.currency,
          totalMinor: invoice.totalMinor, privateData: "do-not-return-provider-data",
        } },
      }).orFail();
      await OrganizationSubscription.collection.updateOne({ _id: source.subscriptionId }, {
        $set: { provider: "PAYSTACK", status: "EXPIRED", currentPeriodEnd: invoice.paidAt },
      });
      const campaign = new Types.ObjectId();
      const common = {
        organizationId: source.organizationId, status: "ATTRIBUTED", reason: "CONSENTED_REFERRAL_AND_VERIFIED_OWNER",
        firstCampaignId: campaign, lastCampaignId: campaign, referralCampaignId: campaign,
        leadId: new Types.ObjectId(), journeyId: new Types.ObjectId(),
        evidenceLinkIds: [new Types.ObjectId()], observedAt: invoice.paidAt,
      };
      await SalesAttribution.create({ ...common, milestone: "REGISTERED" });
      const claim = {
        ...common, ...source, contractId: invoice.contractId, billingEventId: proof._id,
        milestone: "PAYMENT_VERIFIED", sourceOccurredAt: invoice.paidAt,
      };
      const payment = await SalesAttribution.create(claim);
      return { source, payment, claim, invoice, proof };
    }
    it("reads a fixed registration cohort without changing expired subscriptions, invoices or legacy claims on replay", async () => {
      const { claim, source, invoice } = await attributedPayment();
      await SalesAttribution.create({ ...claim, milestone: "SUBSCRIPTION_ACTIVATED", billingEventId: undefined });
      await SalesAttribution.create({ ...claim, milestone: "ONBOARDING_COMPLETED" });
      const before = await SalesAttribution.find().lean();
      const result = await review();
      expect(result.status).toBe(200);
      expect(result.headers["cache-control"]).toBe("no-store");
      expect(result.body.data.reviewCount).toBe(2);
      expect(result.body.data.items).toEqual(expect.arrayContaining([
        expect.objectContaining({ milestone: "PAYMENT_VERIFIED", status: "MATCHED", issues: [] }),
        expect.objectContaining({ milestone: "SUBSCRIPTION_ACTIVATED", billingEventId: null, issues: expect.arrayContaining(["BILLING_EVENT_LINK_MISSING", "ACTIVATION_UNCONFIRMED"]) }),
        expect.objectContaining({ milestone: "ONBOARDING_COMPLETED", issues: expect.arrayContaining(["HISTORICAL_INVENTORY_UNAVAILABLE"]) }),
      ]));
      expect(result.text).not.toContain("do-not-return-provider-data");
      expect(result.text).not.toContain(invoice.providerInvoiceId);
      expect((await review()).body.data.items).toEqual(result.body.data.items);
      expect(await AuditLog.countDocuments({ action: "sales.revenue.attribution.reviewed", actorUserId: admin.userId })).toBe(2);
      expect(await SalesAttribution.find().lean()).toEqual(before);
      expect(await SubscriptionInvoice.findById(invoice._id).lean()).toEqual(invoice);
      expect((await OrganizationSubscription.findById(source.subscriptionId).orFail()).status).toBe("EXPIRED");
    });
    it.each([
      ["amount", "SETTLEMENT_DETAILS_UNCONFIRMED"], ["currency", "SETTLEMENT_DETAILS_UNCONFIRMED"],
      ["cohort", "COHORT_CONFLICT"], ["registration", "REGISTRATION_MISSING"],
      ["late", "PROCESSING_TIME_UNCONFIRMED"], ["timestamp", "PAYMENT_TIME_CONFLICT"],
      ["event", "BILLING_EVENT_UNCONFIRMED"], ["underpaid", "PAYMENT_UNVERIFIED"],
    ])("flags conflicting %s without overwriting the claim", async (defect, issue) => {
      const { payment, proof, invoice } = await attributedPayment();
      if (defect === "amount") await BillingEvent.updateOne({ _id: proof._id }, { $set: { "payload.totalMinor": 3000000 } });
      if (defect === "currency") await BillingEvent.updateOne({ _id: proof._id }, { $set: { "payload.currency": "USD" } });
      if (defect === "late") await BillingEvent.updateOne({ _id: proof._id }, { $set: { processedAt: new Date("2099-01-01") } });
      if (defect === "event") await BillingEvent.updateOne({ _id: proof._id }, { $set: { status: "FAILED" } });
      if (defect === "registration") await SalesAttribution.collection.deleteOne({ milestone: "REGISTERED" });
      if (defect === "cohort") await SalesAttribution.collection.updateOne({ _id: payment._id }, { $set: { referralCampaignId: new Types.ObjectId() } });
      if (defect === "timestamp") await SalesAttribution.collection.updateOne({ _id: payment._id }, { $set: { sourceOccurredAt: new Date(0) } });
      if (defect === "underpaid") await SubscriptionInvoice.collection.updateOne({ _id: invoice._id }, { $set: { amountPaid: 30000.006 } });
      const before = await SalesAttribution.findById(payment._id).lean();
      const result = await service.reconcileClaims(admin, {});
      expect(result.items[0]).toMatchObject({ status: "REVIEW_REQUIRED", issues: expect.arrayContaining([issue]) });
      expect(await SalesAttribution.findById(payment._id).lean()).toEqual(before);
    });
    it("never resolves another organization's sources or returns demo claims", async () => {
      const first = await attributedPayment(), other = await attributedPayment();
      await SalesAttribution.collection.updateOne({ _id: first.payment._id }, { $set: {
        ...other.source, organizationId: first.source.organizationId,
        billingEventId: other.proof._id, contractId: other.invoice.contractId,
      } });
      const result = await review().query({ organizationId: String(first.source.organizationId) });
      expect(result.body.data.items).toHaveLength(1);
      expect(result.body.data.items[0]).toMatchObject({ invoiceId: null, billingEventId: null, issues: expect.arrayContaining([
        "INVOICE_UNAVAILABLE", "SIGNED_CONTRACT_UNCONFIRMED", "SUBSCRIPTION_UNCONFIRMED", "BILLING_EVENT_UNCONFIRMED",
      ]) });
      for (const id of [...Object.values(other.source), other.proof._id, other.invoice.contractId]) expect(result.text).not.toContain(String(id));
      await Organization.updateOne({ _id: first.source.organizationId }, { $set: { "settings.platformDemoDataset": DEMO_DATASET } });
      expect((await service.reconcileClaims(admin, { organizationId: String(first.source.organizationId) })).items).toEqual([]);
    });
    it("paginates missing-source claims and enforces authentication, validation, admin scope and the analytics switch", async () => {
      expect((await request(app).get(reviewPath)).status).toBe(401);
      await expect(service.reconcileClaims({ ...admin, isPlatformAdmin: false }, {})).rejects.toMatchObject({ statusCode: 403 });
      for (const bad of [{ after: "invalid" }, { organizationId: "invalid" }, { limit: 100000 }])
        expect((await review().query(bad)).status).toBe(400);
      const orgs = Array.from({ length: 21 }, () => ({ _id: new Types.ObjectId(), slug: randomUUID() }));
      await Organization.collection.insertMany(orgs);
      await SalesAttribution.collection.insertMany(orgs.map(org => ({
        organizationId: org._id, milestone: "PAYMENT_VERIFIED", observedAt: now,
      })));
      const first = await service.reconcileClaims(admin, {});
      expect(first.items).toHaveLength(20);
      expect(first.reviewCount).toBe(20);
      const last = await service.reconcileClaims(admin, { after: first.nextCursor });
      expect(last.nextCursor).toBeNull();
      expect(new Set([...first.items, ...last.items].map(i => i.claimId)).size).toBe(21);
      await PlatformSwitch.updateOne({ key: "SALES_ANALYTICS" }, { $set: { enabled: false, mode: "OFF" } });
      expect((await review()).status).toBe(503);
    });
    it("counts two receipts as cash but the same current subscription only once", async () => {
      const first = await receipt();
      await receipt(first);
      const result = await repository.financials(from, to, "KES", now);
      expect(result.cash).toEqual({ amountMinor: "6000000", count: 2 });
      expect(result.currentMRR).toEqual({ amountMinor: "1000000", count: 1 });
      expect(result.dailyCash).toEqual([
        { day: "2026-11-05", amountMinor: "6000000", count: 2 },
      ]);
      expect(result.campaigns).toEqual([
        { campaignId: null, amountMinor: "6000000", count: 2 },
      ]);
    });
    it("excludes unverified, unsigned, cross-org proof, demo, unsafe and legacy amounts; separates currencies", async () => {
      await receipt({ paid: false });
      await receipt({ signed: false });
      await receipt({ proofOrg: new Types.ObjectId() });
      await receipt({ demo: true });
      await receipt({ minor: null });
      await receipt({ minor: 12.5 });
      await receipt({ minor: Number.MAX_SAFE_INTEGER + 1 });
      await receipt({ currency: "USD" });
      await receipt({ paidAt: new Date("2099-01-01") });
      expect((await repository.financials(from, to, "KES", now)).cash).toEqual({
        amountMinor: "0",
        count: 0,
      });
      expect(
        (await repository.financials(from, to, "USD", now)).cash.amountMinor,
      ).toBe("3000000");
    });
    it("does not substitute catalog prices or coerce malformed recurring snapshots", async () => {
      await receipt({ monthly: "invalid" });
      await receipt({ monthly: 1.5 });
      const r = await repository.financials(from, to, "KES", now);
      expect(r.cash.count).toBe(2);
      expect(r.currentMRR.count).toBe(0);
    });
    it("counts protected renewal links but excludes metadata-only, unsigned, foreign and unsnapshotted links", async () => {
      for (const kind of ["protected", "metadata-only", "unsigned", "foreign", "no-snapshot"]) {
        const source = await receipt({ signed: kind !== "unsigned" });
        const invoice = await SubscriptionInvoice.findById(source.invoiceId).orFail();
        if (kind === "foreign") {
          await OrganizationContract.collection.updateOne({ _id: invoice.contractId }, {
            $set: { organizationId: new Types.ObjectId() },
          });
        }
        await SubscriptionInvoice.collection.updateOne({ _id: invoice._id }, {
          $unset: { contractId: 1 },
          $set: {
            ...(kind === "metadata-only"
              ? { metadata: { originContractId: String(invoice.contractId) } }
              : { originContractId: invoice.contractId }),
            ...(kind === "no-snapshot" ? {} : { commercialSnapshot: { totalMinor: invoice.totalMinor } }),
          },
        });
      }
      const result = await repository.financials(from, to, "KES", now);
      expect(result.cash).toEqual({ amountMinor: "3000000", count: 1 });
      expect(result.currentMRR).toEqual({ amountMinor: "1000000", count: 1 });
    });
    it("attributes only the registration cohort without multiplying company revenue", async () => {
      const first = await receipt(),
        campaign = new Types.ObjectId();
      await receipt();
      await SalesAttribution.collection.insertOne({
        organizationId: first.organizationId,
        milestone: "REGISTERED",
        status: "ATTRIBUTED",
        referralCampaignId: campaign,
      });
      const selected = await repository.financials(
        from,
        to,
        "KES",
        now,
        String(campaign),
      );
      expect(selected.cash.count).toBe(1);
      expect(selected.currentMRR.count).toBe(1);
      expect(
        (await repository.financials(from, to, "KES", now)).cash.count,
      ).toBe(2);
    });
    it("handles idempotent concurrent creation, changed commands, revisions and audit snapshots", async () => {
      const input = { commandId: randomUUID(), policy, reason };
      const [one, two] = await Promise.all([
        service.create(admin, input),
        service.create(admin, input),
      ]);
      expect(one.id).toBe(two.id);
      expect(await SalesRevenueTarget.countDocuments()).toBe(1);
      await expect(
        service.create(admin, { ...input, reason: reason + " changed" }),
      ).rejects.toMatchObject({ code: "COMMAND_CONFLICT" });
      await service.update(admin, one.id, {
        revision: 0,
        policy: { ...policy, baselineMinor: "6000000" },
        reason,
      });
      await expect(
        service.update(admin, one.id, { revision: 0, policy, reason }),
      ).rejects.toMatchObject({ code: "TARGET_CHANGED" });
      const audit = await AuditLog.findOne({
        action: "sales.revenue.target.updated",
      }).lean();
      expect(audit?.metadata).toMatchObject({
        before: { baselineMinor: "5000000" },
        after: { baselineMinor: "6000000" },
        revision: 1,
      });
      expect(await service.create(admin, input)).toEqual(one);
    });
    it("returns unavailable rather than invented historical/attributed actuals", async () => {
      for (const changes of [
        { metric: "NEW_MRR" },
        { metric: "RECOGNIZED_REVENUE" },
        { scope: "TEAM", scopeId: "growth" },
        { scope: "AGENT", scopeId: "CRM_INTELLIGENCE" },
        { metric: "CURRENT_MRR", periodStart: "2020-01-01" },
        { periodStart: "2099-01-01" },
      ]) {
        const target = await service.create(admin, {
          commandId: randomUUID(),
          policy: { ...policy, ...changes },
          reason,
        });
        const detail = await service.view(admin, target.id);
        expect(detail.actualMinor).toBeNull();
        expect(detail.unavailableReason).toBeTruthy();
        expect(detail.levels.every((l) => l.attainmentPercent === null)).toBe(
          true,
        );
      }
    });
    it("evaluates historical cash against its own period and currency and annualizes only current MRR", async () => {
      await receipt({ paidAt: new Date("2020-01-15T10:00:00Z") });
      await receipt({
        currency: "USD",
        paidAt: new Date("2020-01-15T10:00:00Z"),
      });
      const target = await service.create(admin, {
        commandId: randomUUID(),
        policy: { ...policy, periodStart: "2020-01-01" },
        reason,
      });
      const result = await service.view(admin, target.id);
      expect(result.actualMinor).toBe("3000000");
      expect(result.levels[0]?.attainmentPercent).toBe("60.00");
      expect(result.varianceMinor).toBe("-2000000");
      const overview = await service.overview(admin, {
        from: "2020-01-01",
        to: "2020-01-31",
        currency: "KES",
      });
      expect(overview.cash.amountMinor).toBe("3000000");
      expect(overview.currentARR.amountMinor).toBe("12000000");
    });
    it("rolls back a target revision if audit persistence fails", async () => {
      const target = await service.create(admin, {
        commandId: randomUUID(),
        policy,
        reason,
      });
      const audit = vi
        .spyOn(AuditService, "record")
        .mockRejectedValueOnce(new Error("Controlled audit failure"));
      try {
        await expect(
          service.update(admin, target.id, {
            revision: 0,
            policy: { ...policy, baselineMinor: "123" },
            reason,
          }),
        ).rejects.toThrow("Controlled audit failure");
      } finally {
        audit.mockRestore();
      }
      expect(await SalesRevenueTarget.findById(target.id)).toMatchObject({
        revision: 0,
        policy: { baselineMinor: "5000000" },
      });
    });
    it("enforces authentication, platform authority, fresh assurance, feature switch and validation", async () => {
      expect((await request(app).get(base + "/targets")).status).toBe(401);
      const landlord = {
        ...admin,
        isPlatformAdmin: false,
        memberships: [
          {
            organizationId: new Types.ObjectId(),
            role: "LANDLORD",
            permissions: ["sales.leads.read"],
            scope: { allProperties: true, propertyIds: [], buildingIds: [] },
          },
        ],
      };
      await expect(service.list(landlord, {})).rejects.toMatchObject({
        statusCode: 403,
      });
      await expect(
        service.create(
          { ...admin, mfaVerifiedAt: new Date(0) },
          { commandId: randomUUID(), policy, reason },
        ),
      ).rejects.toMatchObject({ code: "FRESH_AUTH_REQUIRED" });
      expect(
        (
          await request(app)
            .post(base + "/targets")
            .auth(token, { type: "bearer" })
            .send({
              commandId: randomUUID(),
              policy: { ...policy, baselineMinor: "0" },
              reason,
            })
        ).status,
      ).toBe(400);
      expect(
        (
          await request(app)
            .get(base)
            .auth(token, { type: "bearer" })
            .query({ from: "2026-02-01", to: "2026-01-01" })
        ).status,
      ).toBe(400);
      await PlatformSwitch.updateOne(
        { key: "SALES_ANALYTICS" },
        { $set: { enabled: false, mode: "OFF" } },
      );
      expect(
        (
          await request(app)
            .get(base + "/targets")
            .auth(token, { type: "bearer" })
        ).status,
      ).toBe(503);
      await expect(
        service.create(admin, { commandId: randomUUID(), policy, reason }),
      ).rejects.toMatchObject({ code: "SERVICE_DISABLED" });
      expect(await SalesRevenueTarget.countDocuments()).toBe(0);
    });
    it("protects historical reports and source drill-downs, excludes demo organizations and audits reads", async () => {
      const query = { from: "2026-01", to: "2026-02", currency: "KES" };
      const organization = await Organization.create({ name: 'History owner', slug: randomUUID(), status: 'ACTIVE' });
      const event = await SubscriptionMovement.create({ organizationId: organization._id, subscriptionId: new Types.ObjectId(), sequence: 1, kind: 'ACTIVATION', effectiveAt: new Date('2026-01-01'), currency: 'KES', previousMinor: '0', newMinor: '10000', sourceKey: randomUUID(), sourceKind: 'VERIFIED_PAYMENT', sourceReference: 'fixture', completeFromStart: true, dataset: 'LIVE' });
      for (const path of ['/history', '/movements', '/movements/' + event._id]) expect((await request(app).get(base + path)).status).toBe(401);
      const landlord = { ...admin, isPlatformAdmin: false, memberships: [{ organizationId: organization._id, role: 'LANDLORD', permissions: ['sales.leads.read'], scope: { allProperties: true, propertyIds: [], buildingIds: [] } }] };
      await expect(service.historical(landlord, query)).rejects.toMatchObject({ statusCode: 403 });
      await expect(service.movements(landlord, { currency: 'KES' })).rejects.toMatchObject({ statusCode: 403 });
      await expect(service.movementSource(landlord, String(event._id))).rejects.toMatchObject({ statusCode: 403 });
      const history = await request(app).get(base + '/history').auth(token, { type: 'bearer' }).query(query);
      expect(history.status, JSON.stringify(history.body)).toBe(200);
      expect(history.headers['cache-control']).toBe('no-store');
      expect(history.body.data.autonomousInterventionsEnabled).toBe(false);
      expect(history.body.data.bridges[0].closingMinor).toBeNull();
      expect(history.body.data.retentionChecks[0]).toMatchObject({
        reconciled: false, closingCustomers: null, selectedCohortsMinor: null,
      });
      expect(history.body.data.cohorts[0]).toMatchObject({
        complete: false, customers: null, grossRetainedMinor: null, lostMinor: null,
      });
      expect(history.body.data.reconciliation.counts.MOVEMENT_SOURCE_MISSING).toBe(1);
      const source = await request(app).get(base + '/movements/' + event._id).auth(token, { type: 'bearer' });
      expect(source.status).toBe(200); expect(source.body.data.event.organization).toBeUndefined();
      expect(source.body.data.invoice).toBeNull(); expect(source.headers['cache-control']).toBe('no-store');
      expect(await AuditLog.countDocuments({ action: 'sales.revenue.source.viewed' })).toBe(1);
      expect((await request(app).get(base + '/history').auth(token, { type: 'bearer' }).query({ ...query, to: '2027-02' })).status).toBe(400);
      expect((await request(app).get(base + '/movements').auth(token, { type: 'bearer' }).query({ page: -1 })).status).toBe(400);
      expect((await request(app).get(base + '/movements/invalid').auth(token, { type: 'bearer' })).status).toBe(400);
      await Organization.updateOne({ _id: organization._id }, { $set: { 'settings.platformDemoDataset': DEMO_DATASET } });
      expect((await service.movements(admin, { currency: 'KES' })).total).toBe(0);
      await expect(service.movementSource(admin, String(event._id))).rejects.toMatchObject({ statusCode: 404 });
      await PlatformSwitch.updateOne({ key: 'SALES_ANALYTICS' }, { $set: { enabled: false, mode: 'OFF' } });
      await expect(service.historical(admin, query)).rejects.toMatchObject({ code: 'SERVICE_DISABLED' });
      await expect(service.movements(admin, { currency: 'KES' })).rejects.toMatchObject({ code: 'SERVICE_DISABLED' });
      await expect(service.movementSource(admin, String(event._id))).rejects.toMatchObject({ code: 'SERVICE_DISABLED' });
    });
    it("serves evidence and audited target journeys through real authenticated HTTP", async () => {
      const created = await request(app)
        .post(base + "/targets")
        .auth(token, { type: "bearer" })
        .send({
          commandId: randomUUID(),
          policy: { ...policy, periodStart: "2020-01-01" },
          reason,
        });
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      const viewed = await request(app)
        .get(base + "/targets/" + created.body.data.id)
        .auth(token, { type: "bearer" });
      expect(viewed.status, JSON.stringify(viewed.body)).toBe(200);
      expect(viewed.body.data.actualMinor).toBe("0");
      expect(viewed.body.data.history).toHaveLength(1);
      const overview = await request(app)
        .get(base)
        .auth(token, { type: "bearer" })
        .query({ from: "2020-01-01", to: "2020-01-31" });
      expect(overview.status, JSON.stringify(overview.body)).toBe(200);
      expect(overview.body.data.currentARR.amountMinor).toBe("0");
      expect(overview.headers["cache-control"]).toBe("no-store");
      expect(overview.body.data.unavailable).toContain("Recognized revenue");
    });
  },
);

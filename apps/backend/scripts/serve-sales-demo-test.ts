import { SalesWorkloadService } from '../src/modules/sales/sales-workload.service.js';
import { AppError } from '../src/core/errors/AppError.js';
// Test-only HTTP fixture server used by the real browser verification script.
import { PlatformSwitch } from "../src/database/models/PlatformSwitch.js";
import { setOtpTestDelivery } from "../src/modules/auth/otp-delivery.js";
import { setAdminMfaTestDelivery } from "../src/modules/auth/admin-mfa.service.js";
import { contactsHash, hasDualAdminProof } from "../src/modules/auth/admin-security.js";
import { RefreshSession } from "../src/database/models/RefreshSession.js";
import { env } from "../src/config/env.js";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { createApp } from "../src/app.js";
import { User } from "../src/database/models/User.js";
import { Organization } from "../src/database/models/Organization.js";
import { DEMO_DATASET } from "../src/modules/platform-control/platform-business.schemas.js";
import { SubscriptionPlan } from "../src/database/models/SubscriptionPlan.js";
import { PlatformBrief } from "../src/database/models/PlatformBrief.js";
import { Role } from "../src/database/models/Role.js";
import { SYSTEM_ROLES } from "../src/modules/roles/role.catalog.js";
import { setSalesDeliveryTestProvider } from '../src/integrations/notifications/sales-delivery.provider.js';
import { setSalesModelTestProvider } from '../src/integrations/ai/sales-model.provider.js';
import { SalesSuccessService } from '../src/modules/sales/sales-success.service.js';
import { SalesAgentService } from '../src/modules/sales/sales-agent.service.js';
import { JobService } from '../src/modules/jobs/job.service.js';
import { Job } from '../src/database/models/Job.js';
import { SalesAgentRun } from '../src/database/models/SalesAgent.js';
import { revenueReviewFixture } from '../tests/helpers/revenue-review-fixture.js';
if (env.NODE_ENV !== "test" || !process.env.PCC_SALES_TEST_PASSWORD)
  throw new Error("This server is strictly for isolated browser tests");
await mongoose.connect(env.MONGODB_URI, { autoIndex: false });
if (!mongoose.connection.name.endsWith("-test"))
  throw new Error("Browser fixtures require an isolated -test database");
// Controlled draft-review adapter only. A browser verification must never dispatch a sales message.
Object.assign(env, { SALES_SMS_FROM: '+254700009140', SMS_FROM: '+254700009141', TWILIO_ACCOUNT_SID: 'AC' + 'a'.repeat(32), TWILIO_AUTH_TOKEN: 'controlled-browser-sms-signature-token', PUBLIC_API_URL: 'http://127.0.0.1:' + env.PORT, SALES_SMS_COST_PER_SEGMENT_MICRO_USD: 10 });
setSalesDeliveryTestProvider({ key: 'TWILIO', idempotencyHours: 0, minimumIntervalMs: 0, send: async () => { process.send?.({ type: 'PCC_TEST_SALES_DELIVERY_FORBIDDEN' }); throw new Error('BROWSER_TEST_SALES_SEND_FORBIDDEN'); } }, 'SMS');
for (const model of Object.values(mongoose.models))
  await model.createCollection();
await PlatformBrief.createIndexes();
for (const key of ["EMAIL_OTP", "SMS_OTP", "EMAIL_NOTIFICATIONS", "SMS_NOTIFICATIONS", "SALES_CAMPAIGNS", "SALES_TRACKING", "SALES_FOLLOWUPS", "SALES_ANALYTICS"]) await PlatformSwitch.create({ key, kind: "FEATURE", name: key, description: "Explicit private browser test channel policy", enabled: true, mode: "ON" });
setOtpTestDelivery(async (channel, _destination, code) => { if (!process.send) throw new Error("Private test IPC is required"); process.send({ type: "PCC_TEST_MFA_DELIVERY", channel, code }); });
await User.create({
  phone: "+254700009130",
  email: "platform-browser@example.test",
  firstName: "Browser",
  lastName: "Admin",
  isPlatformAdmin: true,
  passwordHash: await bcrypt.hash(process.env.PCC_SALES_TEST_PASSWORD, 10),
  verifiedAt: new Date(),
  emailVerifiedAt: new Date(),
  phoneVerifiedAt: new Date(),
  mfaContactsHash: contactsHash(
    "platform-browser@example.test",
    "+254700009130",
  ),
});
await User.create({
  phone: "+254700009177", email: "reviewer-browser@example.test", firstName: "Independent", lastName: "Reviewer",
  isPlatformAdmin: true, passwordHash: await bcrypt.hash(process.env.PCC_SALES_TEST_PASSWORD, 10),
  verifiedAt: new Date(), emailVerifiedAt: new Date(), phoneVerifiedAt: new Date(),
  mfaContactsHash: contactsHash("reviewer-browser@example.test", "+254700009177"),
});
await Organization.insertMany([0, 1].map(i => ({
  name: "Assignment fixture " + i, slug: "platform-bi-demo-" + i, status: "ACTIVE",
  settings: { platformDemoDataset: DEMO_DATASET },
})));
for (const key of ["CONTROL", "FORT_KNOX"])
  await SubscriptionPlan.create({
    key,
    name: key === "CONTROL" ? "Control" : "Fort Knox",
    amount: key === "CONTROL" ? 10000 : 30000,
    currency: "KES",
    billingInterval: "MONTH",
    entitlements: {
      maxProperties: -1,
      maxUnits: -1,
      maxUsers: -1,
      maxTenants: -1,
      features: key === "FORT_KNOX" ? ["security", "documents"] : ["documents"],
    },
    metadata: {
      pricingModel: "BASE_PLUS_ACTIVE_UNITS",
      includedUnits: 50,
      additionalUnitAmount: 200,
    },
  });
setAdminMfaTestDelivery(async (channel, _destination, code) => {
  if (!process.send) throw new Error("Private test IPC is required");
  process.send({ type: "PCC_TEST_MFA_DELIVERY", channel, code });
});
for (const [key, value] of Object.entries(SYSTEM_ROLES))
  await Role.create({ ...value, key, system: true, organizationId: null });
await User.create({
  phone: "+254700009131",
  email: "pilot-browser@example.test",
  firstName: "Pilot",
  lastName: "Owner",
  passwordHash: await bcrypt.hash(process.env.PCC_SALES_TEST_PASSWORD!, 10),
  verifiedAt: new Date(),
});
for (const name of [
  "User",
  "Role",
  "Organization",
  "OrganizationMembership",
  "SalesLead",
  "SalesAgent",
  "SalesAgentRun",
  "SalesAgentApproval",
  "Job",
  "SalesRevenueTarget",
  "SalesExperiment",
  "SalesDemoSession",
  "SalesValueEvent",
  "Property",
  "Building",
  "Floor",
  "Unit",
  "Tenancy",
  "RentCharge",
  "AuditLog",
  "PlatformBrief",
])
  await mongoose.models[name]!.createIndexes();
const server = createApp().listen(env.PORT, "127.0.0.1", () =>
  process.stdout.write("SALES_TEST_SERVER_READY\n"),
);
// Private parent-process commands only; no HTTP endpoint or production provider override.
let revenueFixtureLead: string | undefined;
let interruptRevenueProvider = false;
process.on('message', async (message: { type?: string; id?: string }) => {
  if (!message.id || !['PCC_TEST_REVENUE_PREPARE', 'PCC_TEST_REVENUE_WORK', 'PCC_TEST_REVENUE_INTERRUPT', 'PCC_TEST_REVENUE_UNKNOWN'].includes(message.type ?? '')) return;
  try {
    if (message.type !== 'PCC_TEST_REVENUE_PREPARE') {
      if (!revenueFixtureLead) throw new Error('Prepare the private fixture first');
      const run = await SalesAgentRun.findOne({ leadId: revenueFixtureLead, agent: 'RETENTION_EXPERIENCE', status: 'QUEUED' }).sort({ createdAt: -1 }).orFail();
      if (message.type === 'PCC_TEST_REVENUE_INTERRUPT') {
        const claim = await SalesWorkloadService.acquire(String(run._id), run.supervision!.generation);
        if (!claim) throw new Error('Workload was not acquired');
        await SalesWorkloadService.validate(claim);
        await SalesWorkloadService.checkpoint(claim, claim.leaseOwner!, 'CONTEXT');
        await SalesAgentRun.updateOne({ _id: run._id, leaseOwner: claim.leaseOwner }, { $set: { leaseUntil: new Date(0), 'supervision.nextAt': new Date(0) } });
        await SalesWorkloadService.scan();
        const recovered = await SalesAgentRun.findById(run._id);
        if (recovered?.status !== 'RETRY_SCHEDULED') throw new Error('Safe read-stage recovery was not scheduled');
        process.send?.({ type: 'PCC_TEST_REVENUE_RESULT', id: message.id, retryAt: recovered.supervision!.nextAt }); return;
      }
      interruptRevenueProvider = message.type === 'PCC_TEST_REVENUE_UNKNOWN';
      // Isolate the intended synthetic task from unrelated jobs left by earlier browser stories.
      await Job.updateOne({ type: 'sales.agent.execute', 'payload.runId': String(run._id), ...(run.supervision ? { 'payload.generation': run.supervision.generation } : {}), status: 'QUEUED' }, { $set: { priority: 1000 } });
      await JobService.runDueJobs(1);
      if ((await SalesAgentRun.findById(run._id))?.status !== (message.type === 'PCC_TEST_REVENUE_UNKNOWN' ? 'ESCALATED' : 'AWAITING_APPROVAL')) throw new Error('Revenue worker did not produce a reviewable proposal');
      process.send?.({ type: 'PCC_TEST_REVENUE_RESULT', id: message.id });
      return;
    }
    const user = await User.findOne({ email: 'platform-browser@example.test' }).orFail();
    // Reuse the session established by real browser password + dual-channel step-up.
    const proof = await RefreshSession.findOne({ userId: user._id, privileged: true, revokedAt: { $exists: false } }).sort({ createdAt: -1 }).orFail();
    if (!proof.mfaVerifiedAt) throw new Error('Browser must complete administrator verification first');
    const auth = { userId: user._id, sessionId: proof._id, isPlatformAdmin: true, adminDualChannel: hasDualAdminProof(proof), mfaVerifiedAt: proof.mfaVerifiedAt, memberships: [] };
    const lead = await SalesSuccessService.create(auth, { name: 'Revenue browser review', email: 'revenue-browser@example.test', properties: 1, units: '50', challenge: 'Controlled internal review', source: 'Browser test' });
    await revenueReviewFixture(lead.id, user._id);
    revenueFixtureLead = lead.id;
    for (const key of ['SALES_WORKLOAD_SUPERVISION', 'SALES_AI_RUNTIME', 'SALES_APPROVALS', 'SALES_AGENT_RETENTION_EXPERIENCE']) await PlatformSwitch.updateOne({ key }, { $set: { enabled: true, mode: 'ON' }, $setOnInsert: { kind: 'FEATURE', name: key, description: 'Private test only' } }, { upsert: true });
    await SalesAgentService.configure(auth, 'RETENTION_EXPERIENCE', { revision: 0, enabled: true, paused: false, maxDailyRuns: 20, maxOutputTokens: 1500, maxDailyTokens: 1000000, dailyBudgetMicroUsd: 0 });
    setSalesModelTestProvider({ configured: () => true, generate: async () => { if (interruptRevenueProvider) { interruptRevenueProvider = false; throw new AppError(503, 'AI_TIMEOUT', 'Controlled unknown provider outcome'); } return ({ output: { summary: 'Controlled internal cancellation review', evidence: ['Retained cancellation movement'], confidence: 'LOW', limitation: 'Cause and provider completeness are unknown.', action: { tool: 'REVENUE_REVIEW', reason: 'Verified cancellation', text: 'Investigate retained evidence internally; no contact or billing action.', subject: null, sourceUrls: [] } }, requestId: 'browser-revenue-review', model: 'controlled-test-only', inputTokens: 100, outputTokens: 100 }); } });
    process.send?.({ type: 'PCC_TEST_REVENUE_RESULT', id: message.id, leadId: lead.id });
  } catch (error) { process.send?.({ type: 'PCC_TEST_REVENUE_RESULT', id: message.id, error: error instanceof Error ? error.message : 'Fixture failure' }); }
});
const stop = () => {
  server.close(() => {
    void mongoose.disconnect().finally(() => process.exit(0));
  });
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);

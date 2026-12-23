import { Schema, model, type InferSchemaType, type Types } from "mongoose";
import { workloadStages } from '../../modules/sales/sales-workload.policy.js';
import {
  agentKeys,
  toolKeys,
} from "../../modules/sales/sales-agent.schemas.js";
const config = new Schema(
  {
    key: { type: String, enum: agentKeys, required: true, unique: true },
    enabled: { type: Boolean, default: false },
    paused: { type: Boolean, default: true },
    instructionVersion: { type: Number, default: 1 },
    revision: { type: Number, default: 0 },
    maxDailyRuns: { type: Number, default: 20 },
    maxOutputTokens: { type: Number, default: 1500 },
    maxDailyTokens: { type: Number, default: 50000 },
    dailyBudgetMicroUsd: { type: Number, default: 0 },
    usageDay: String,
    dailyRuns: { type: Number, default: 0 },
    reservedTokens: { type: Number, default: 0 },
    reservedMicroUsd: { type: Number, default: 0 },
    usedTokens: { type: Number, default: 0 },
    importRevision: { type: Number, default: 0 },
    leaseOwner: String,
    leaseUntil: Date,
  },
  { timestamps: true },
);
export const SalesAgent = model("SalesAgent", config);
const run = new Schema(
  {
    supervision: { type: new Schema({
      version: { type: Number, enum: [1], required: true }, revision: { type: Number, required: true, default: 0 },
      generation: { type: Number, required: true, default: 0 },
      stage: { type: String, enum: workloadStages, required: true }, stageStartedAt: { type: Date, required: true },
      configRevision: { type: Number, required: true }, assignedTo: { type: Schema.Types.ObjectId, ref: 'User', required: true },
      organizationId: { type: Schema.Types.ObjectId, ref: 'Organization' }, customerHash: { type: String, required: true },
      deadlineAt: { type: Date, required: true }, nextAt: { type: Date, required: true }, heartbeatAt: Date,
      maxAttempts: { type: Number, required: true }, recoveryAgeMs: { type: Number, required: true }, stageTimeoutMs: { type: Number, required: true },
      failureClass: String, escalatedAt: Date, recoveryAt: Date, resolvedAt: Date, resolution: { type: String, maxlength: 500 },
      lastCommandId: String, lastCommandHash: String,
    }, { _id: false, strict: 'throw' }), default: undefined },
    agent: { type: String, enum: agentKeys, required: true },
    leadId: { type: Schema.Types.ObjectId, ref: "SalesLead", required: true },
    requestedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    serviceIdentity: { type: String, required: true },
    objective: { type: String, required: true, maxlength: 2000 },
    researchQuery: { type: String, maxlength: 300 },
    calendarWindow: { type: new Schema({ representativeId: { type: String, required: true }, startsAt: { type: String, required: true }, endsAt: { type: String, required: true } }, { _id: false }), default: undefined },
    followUpId: { type: Schema.Types.ObjectId, ref: 'SalesFollowUp' },
    campaignId: { type: Schema.Types.ObjectId, ref: 'SalesCampaign' },
    campaignHash: String,
    autonomousTemplateSelected: Boolean,
    contextOrganizationId: { type: Schema.Types.ObjectId, ref: 'Organization' },
    onboardingAssignedTo: { type: Schema.Types.ObjectId, ref: 'User' },
    revenueSelection: { type: new Schema({ month: { type: String, required: true }, currency: { type: String, required: true } }, { _id: false }), default: undefined },
    revenueEvidence: Schema.Types.Mixed,
    revenueEvidenceHash: String,
    researchSources: Schema.Types.Mixed,
    researchHash: String,
    researchExpiresAt: Date,
    researchRedactedAt: Date,
    researchCostMicroUsd: Number,
    instructionVersion: { type: Number, required: true },
    status: {
      type: String,
      enum: [
        "QUEUED",
        "RUNNING",
        "AWAITING_APPROVAL",
        "COMPLETED",
        "FAILED",
        "CANCELLED",
        "BLOCKED",
        "PAUSED",
        "RETRY_SCHEDULED",
        "ESCALATED",
      ],
      default: "QUEUED",
    },
    commandId: { type: String, required: true },
    commandHash: { type: String, required: true },
    attempt: { type: Number, default: 0 },
    leaseOwner: String,
    leaseUntil: Date,
    output: Schema.Types.Mixed,
    providerRequestId: String,
    model: String,
    inputTokens: Number,
    outputTokens: Number,
    costMicroUsd: Number,
    costBasis: { type: String, enum: ["CONFIGURED_RATE_ESTIMATE", "UNKNOWN"] },
    errorCode: String,
    startedAt: Date,
    completedAt: Date,
    providerStatus: String,
  },
  { timestamps: true },
);
run.index(
  { requestedBy: 1, commandId: 1 },
  { unique: true, name: "sales_agent_command_unique" },
);
run.index({ leadId: 1, createdAt: -1 });
run.index({ status: 1, leaseUntil: 1 });
run.index({ 'supervision.version': 1, 'supervision.nextAt': 1, _id: 1 }, { name: 'sales_workload_due' });
run.index({ 'supervision.version': 1, createdAt: -1, _id: -1 }, { name: 'sales_workload_recent' });
export const SalesAgentRun = model("SalesAgentRun", run);
export type SalesAgentRunRecord = InferSchemaType<typeof run> & {
  _id: Types.ObjectId;
};
const approval = new Schema(
  {
    supervised: { type: Boolean, default: undefined },
    runId: {
      type: Schema.Types.ObjectId,
      ref: "SalesAgentRun",
      required: true,
    },
    generation: { type: Number, required: true },
    leadId: { type: Schema.Types.ObjectId, ref: "SalesLead", required: true },
    requestedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    tool: { type: String, enum: toolKeys, required: true },
    payload: { type: Schema.Types.Mixed, required: true },
    payloadHash: { type: String, required: true },
    status: {
      type: String,
      enum: [
        "PENDING",
        "APPROVED",
        "REJECTED",
        "CHANGES_REQUESTED",
        "CANCELLED",
        "EXECUTING",
        "COMPLETED",
        "FAILED",
        "EXPIRED",
      ],
      default: "PENDING",
    },
    requiredPermission: { type: String, required: true },
    risk: { type: String, enum: ["REVIEW", "HIGH"], default: "HIGH" },
    expiresAt: { type: Date, required: true },
    decisionBy: { type: Schema.Types.ObjectId, ref: "User" },
    decisionAt: Date,
    decisionReason: String,
    result: Schema.Types.Mixed,
  },
  { timestamps: true },
);
approval.index({ leadId: 1, createdAt: -1 });
approval.index({ status: 1, createdAt: 1 });
approval.index(
  { runId: 1, generation: 1 },
  { unique: true, name: "sales_agent_approval_generation_unique" },
);
export const SalesAgentApproval = model("SalesAgentApproval", approval);
export type SalesAgentApprovalRecord = InferSchemaType<typeof approval> & {
  _id: Types.ObjectId;
};

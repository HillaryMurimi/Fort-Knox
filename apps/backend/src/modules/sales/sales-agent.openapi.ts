import { z } from "zod";
import { assistanceControlSchema } from './sales-assistance.schemas.js';
import {
  agentTaskSchema,
  agentConfigurationSchema,
  approvalDecisionSchema,
  runControlSchema,
  researchImportSchema,
} from "./sales-agent.schemas.js";
const responses = {
  "200": { description: "Scoped execution or decision result" },
  "201": { description: "Durably queued execution" },
  "400": { description: "Invalid tool arguments or schema" },
  "401": { description: "Authentication required" },
  "403": {
    description:
      "Explicit permission or fresh dual-channel administrator proof required",
  },
  "404": { description: "Record not assigned or unavailable" },
  "409": { description: "State, command, payload or revision conflict" },
  "503": { description: "Provider or feature not configured/enabled" },
};
const op = (summary: string, name?: string, schema?: z.ZodType) => ({
  summary,
  responses,
  ...(name
    ? {
        parameters: [
          { name, in: "path", required: true, schema: { type: "string" } },
        ],
      }
    : {}),
  ...(schema
    ? {
        requestBody: {
          required: true,
          content: { "application/json": { schema: z.toJSONSchema(schema) } },
        },
      }
    : {}),
});
export const salesAgentPaths = {
  '/sales/success/agent-runs/overview': { get: op('Platform administrators inspect supervised workload state and actual worker heartbeat; no delegate access') },
  '/sales/success/agent-runs/{runId}/history': { get: op('Platform-only stage, recovery and assignment audit history; page query, 20 per page', 'runId') },
  '/sales/success/customers/{id}/assistance': { get: op('List scoped onboarding assistance, 20 per page; requires onboarding and notes read', 'id') },
  '/sales/success/customers/{id}/assistance/{requestId}/controls': { post: { ...op('Assigned authorized staff manage assistance; assignment requires fresh SUPER_ADMIN; completion never modifies payment or subscription', undefined, assistanceControlSchema), parameters: ['id', 'requestId'].map(name => ({ name, in: 'path', required: true, schema: { type: 'string' } })) } },
  '/sales/success/approvals/{approvalId}/import-customer': { post: op('Fresh SUPER_ADMIN imports explicitly reviewed CRM fields from an approved exact-source research proposal; consent remains UNKNOWN', 'approvalId', researchImportSchema) },
  "/sales/success/agents/{key}": {
    patch: op(
      "Fresh SUPER_ADMIN configures versioned agent policy and hard daily limits",
      "key",
      agentConfigurationSchema,
    ),
  },
  "/sales/success/agent-runs": {
    get: op("List authorized execution metadata; 20 per page"),
    post: op(
      "Queue an idempotent permission-scoped agent task. Onboarding Success requires a reviewed organization link, binds the assignment and keeps free-text objectives internal. Revenue agents require platform admin, SALES_ANALYTICS, reviewed organization link and revenueSelection with a complete closed month/currency. The revenue objective is an internal review note. The model receives a fixed task and scoped evidence. REVENUE_REVIEW cannot authorize contact or financial changes.",
      undefined,
      agentTaskSchema,
    ),
  },
  "/sales/success/agent-runs/{runId}": {
    get: op(
      "Read authorized execution and current exact-payload proposal",
      "runId",
    ),
  },
  "/sales/success/agent-runs/{runId}/control": {
    post: op(
      "Control existing tasks; supervised workloads require fresh platform administrator, revision and commandId. RETRY, REASSIGN, ESCALATE and CLOSE cannot replay unknown provider outcomes. Reassignment requires an active platform administrator ID.",
      "runId",
      runControlSchema,
    ),
  },
  "/sales/success/approvals": {
    get: op("Read bounded approval history metadata"),
  },
  "/sales/success/approvals/{approvalId}/decisions": {
    post: op(
      "Fresh SUPER_ADMIN reviews exact proposal hash; approval is not outbound delivery",
      "approvalId",
      approvalDecisionSchema,
    ),
  },
};

import { z } from "zod";
import { objectId, customerSchema } from "./sales-success.schemas.js";
export const researchImportSchema = z.object({
  payloadHash: z.string().regex(/^[a-f0-9]{64}$/), sourceUrl: z.string().url().max(1000), customer: customerSchema,
}).strict();
export const agentKeys = [
  "LEAD_RESEARCHER",
  "SALES_OUTREACH",
  "MEETING_COORDINATOR",
  "FOLLOW_UP",
  "ONBOARDING_SUCCESS",
  "CRM_INTELLIGENCE",
  "REVENUE_SUPERVISOR",
  "RETENTION_EXPERIENCE",
] as const;
export const isRevenueAgent = (key: string) => key === 'REVENUE_SUPERVISOR' || key === 'RETENTION_EXPERIENCE';
export const revenueReviewSelection = z.object({
  month: z.string().regex(/^(20[2-9][0-9]|2100)-(0[1-9]|1[0-2])$/),
  currency: z.enum(['KES', 'USD', 'NGN', 'GHS', 'ZAR']),
}).strict();
export const agentKeySchema = z.enum(agentKeys);
export type AgentKey = z.infer<typeof agentKeySchema>;
export const toolKeys = [
  "CRM_NOTE",
  "OUTREACH_DRAFT",
  "MEETING_PROPOSAL",
  "ASSISTANCE_PROPOSAL",
  "LEAD_PROPOSAL",
  "REVENUE_REVIEW",
] as const;
export const agentTools: Record<
  AgentKey,
  readonly (typeof toolKeys)[number][]
> = {
  LEAD_RESEARCHER: ["LEAD_PROPOSAL", "CRM_NOTE"],
  SALES_OUTREACH: ["OUTREACH_DRAFT"],
  MEETING_COORDINATOR: ["MEETING_PROPOSAL", "CRM_NOTE"],
  FOLLOW_UP: ["OUTREACH_DRAFT", "CRM_NOTE"],
  ONBOARDING_SUCCESS: ["ASSISTANCE_PROPOSAL", "OUTREACH_DRAFT"],
  CRM_INTELLIGENCE: ["CRM_NOTE", "ASSISTANCE_PROPOSAL"],
  REVENUE_SUPERVISOR: ["REVENUE_REVIEW"],
  RETENTION_EXPERIENCE: ["REVENUE_REVIEW"],
};
// Required nullable fields keep the provider schema strict and prohibit hidden tool arguments.
export const agentOutputSchema = z
  .object({
    summary: z.string().min(1).max(5000),
    evidence: z.array(z.string().max(1000)).max(20),
    confidence: z.enum(["HIGH", "MEDIUM", "LOW"]),
    limitation: z.string().max(2000),
    action: z
      .object({
        tool: z.enum(toolKeys),
        reason: z.string().min(1).max(2000),
        text: z.string().min(1).max(10000),
        subject: z.string().max(200).nullable(),
        sourceUrls: z.array(z.string().url().max(1000)).max(10),
      })
      .strict(),
  })
  .strict();
export type AgentOutput = z.infer<typeof agentOutputSchema>;
export const agentTaskSchema = z
  .object({
    agent: agentKeySchema,
    leadId: objectId,
    objective: z.string().trim().min(5).max(2000),
    researchQuery: z.string().trim().min(3).max(300).refine(v => !/@|\+\d{8,}/.test(v), { message: 'Research queries must not contain private contact details' }).optional(),
    calendarWindow: z.object({ representativeId: objectId, startsAt: z.iso.datetime({ offset: true }), endsAt: z.iso.datetime({ offset: true }) }).strict().refine(value => Date.parse(value.endsAt) > Date.parse(value.startsAt) && Date.parse(value.endsAt) - Date.parse(value.startsAt) <= 7 * 86400000, 'Calendar window must span at most seven days').optional(),
    campaignId: objectId.optional(),
    revenueSelection: revenueReviewSelection.optional(),
    commandId: z.uuid(),
    supervised: z.boolean().optional(),
  })
  .strict().refine(v => !v.researchQuery || v.agent === 'LEAD_RESEARCHER', { message: 'Connected research is available only to the lead researcher' }).refine(v => !v.calendarWindow || v.agent === 'MEETING_COORDINATOR', 'Calendar availability is available only to the meeting coordinator').refine(v => !v.campaignId || v.agent === 'SALES_OUTREACH', 'Campaign template selection is available only to Sales Outreach').refine(v => isRevenueAgent(v.agent) === !!v.revenueSelection, 'Revenue agents require an explicit currency and closed reporting month; other agents cannot request financial context');
export const agentConfigurationSchema = z
  .object({
    revision: z.number().int().nonnegative(),
    enabled: z.boolean(),
    paused: z.boolean(),
    maxDailyRuns: z.number().int().min(1).max(1000),
    maxOutputTokens: z.number().int().min(256).max(8000),
    maxDailyTokens: z.number().int().min(256).max(1000000),
    dailyBudgetMicroUsd: z.number().int().min(0).max(1000000000),
  })
  .strict();
export const approvalDecisionSchema = z
  .object({
    decision: z.enum(["APPROVE", "REJECT", "REQUEST_CHANGES", "CANCEL"]),
    payloadHash: z.string().regex(/^[a-f0-9]{64}$/),
    reason: z.string().trim().min(5).max(1000),
  })
  .strict();
export const runControlSchema = z
  .object({
    action: z.enum(["CANCEL", "PAUSE", "RESUME", "RETRY", "REASSIGN", "ESCALATE", "CLOSE"]),
    revision: z.number().int().nonnegative().optional(), commandId: z.uuid().optional(), assignedTo: objectId.optional(),
    reason: z.string().trim().min(5).max(1000),
  })
  .strict();
export const agentListSchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    leadId: objectId.optional(),
    supervised: z.enum(['true']).optional(),
    status: z
      .enum([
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
      ])
      .optional(),
  })
  .strict();

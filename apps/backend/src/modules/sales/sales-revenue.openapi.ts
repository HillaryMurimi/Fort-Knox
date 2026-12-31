import { z } from 'zod';
import { proposeExperiment, rehearsalCommand, reviewExperiment } from './sales-experiment.schemas.js';
import { attributionReviewQuery } from './sales-revenue.schemas.js';
import { createRevenueTargetSchema, updateRevenueTargetSchema, revenueQuerySchema, revenueTargetPageSchema, revenueHistoryQuery, revenueMovementQuery } from './sales-revenue.schemas.js';
const responses = { '200': { description: 'Evidence-scoped revenue or target result; amounts are decimal minor-unit strings, unavailable actuals are null' }, '201': { description: 'Target recorded' }, '400': { description: 'Invalid date, policy or campaign' }, '401': { description: 'Authentication required' }, '403': { description: 'Platform admin required; writes require fresh dual-channel step-up' }, '404': { description: 'Target not found' }, '409': { description: 'Command or revision conflict' }, '503': { description: 'SALES_ANALYTICS disabled or production indexes missing' } };
const op = (summary: string, body?: z.ZodType, query?: z.ZodObject, target = false) => ({ summary, tags: ['Sales revenue'], security: [{ bearerAuth: [] }], responses,
  parameters: [...(query ? Object.entries(query.shape).map(([name, schema]) => ({ in: 'query', name, required: !schema.isOptional(), schema: z.toJSONSchema(schema) })) : []), ...(target ? [{ in: 'path', name: 'targetId', required: true, schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } }] : [])],
  ...(body ? { requestBody: { required: true, content: { 'application/json': { schema: z.toJSONSchema(body) } } } } : {}),
});
export const salesRevenuePaths = {
  '/sales/success/revenue/experiments/{experimentId}/rehearsal': { post: {
    ...op('Assign a synthetic organization, preview its variant, confirm the preview or stop', rehearsalCommand),
    parameters: [{ in: 'path', name: 'experimentId', required: true, schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } }],
    description: 'Development/test only with a database ending -demo or -test. Requires fresh platform administrator verification and SALES_ANALYTICS. Returns assignment counts, confirmedControl, confirmedTreatment, previewClosed, limit, closesAt and closedReason. OPEN_PREVIEW also returns preview with position, arm, text, challenge and expiresAt. Confirm the displayed text in the same session within five minutes and before closure. No customer enrollment or exposure. Production always denies this operation.',
  } },
  '/sales/success/revenue/experiments': {
    get: { ...op('List platform experiment designs', undefined, revenueTargetPageSchema),
      description: 'Audited SUPER_ADMIN read with SALES_ANALYTICS. Returns items, page and hasNext. Up to 20 immutable proposals with server-computed sample per arm, designHash, decision and canReview. Approved designs on isolated demo databases also include aggregate rehearsal progress or null for invalid evidence.' },
    post: { ...op('Submit a zero-spend experiment design for independent review', proposeExperiment),
      responses: { ...responses, '201': { description: 'Returns id and designHash. Replaying the same command returns the original proposal.' } } },
  },
  '/sales/success/revenue/experiments/{experimentId}/review': { post: {
    ...op('Approve or reject an exact design as another platform administrator', reviewExperiment),
    parameters: [{ in: 'path', name: 'experimentId', required: true, schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } }],
    description: 'Requires SALES_ANALYTICS and fresh dual-channel step-up. Returns id and terminal status. Grants no execution, spending or enrollment authority.',
  } },
  '/sales/success/revenue/attribution-reconciliation': { get: {
    ...op('Review retained commercial attribution against original sources', undefined, attributionReviewQuery),
    description: 'Audited SUPER_ADMIN read with SALES_ANALYTICS. Up to 20 LIVE claims per snapshot in descending ID order. Pass nextCursor as after. Optional organizationId limits scope. Each item reports MATCHED or REVIEW_REQUIRED with issue codes and scoped source IDs. reviewCount covers this page only. No financial allocation, historical backfill or contact authority.',
  } },
  '/sales/success/revenue/history': { get: { ...op('Derived monthly MRR bridges and verified activation cohorts', undefined, revenueHistoryQuery), description: 'SUPER_ADMIN and SALES_ANALYTICS required. Read-only snapshot, one currency, one to twelve Nairobi calendar months. Minor-unit decimal strings; incomplete values are null with reasons. Opening + new + reactivation + expansion - contraction - churn = closing. Cohort baseline is first verified monthly recurring value per organization; gross retention caps expansion per organization. retentionChecks reconciles customer movements and earlier plus selected cohorts to closing MRR. Cohorts include lostCustomers, grossRetainedMinor, lostMinor and aboveBaselineMinor. Incomplete periods withhold original customer counts and all retention measures. Up to 100 reconciliation issues and 10,000 sources per collection; truncation fails closed. Does not certify provider completeness or authorize autonomous interventions.' } },
  '/sales/success/revenue/movements': { get: op('Immutable movement sources, 20 per page; LIVE organizations only', undefined, revenueMovementQuery) },
  '/sales/success/revenue/movements/{movementId}': { get: { ...op('Audited movement source drill-down; safe invoice, billing and webhook references'), parameters: [{ in: 'path', name: 'movementId', required: true, schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } }] } },
  '/sales/success/revenue': { get: { ...op('Current recurring revenue and period gross collections; operations are global CRM counts even when campaign filters cash', undefined, revenueQuerySchema), description: 'Qualifying paid invoices require provider event proof and a same-organization signed contract. Renewal snapshots use protected originContractId; metadata-only historical links remain excluded. The allocation field groups exclusive acquisition cash by approved agent and optional team, with assigned, unassigned, up to 20 credits and an other subtotal. Null means reconciliation unavailable. experimentBaseline reports one first verified activation per referred LIVE organization registered in the period, optionally scoped by campaign. Outcomes in the selected currency require 20 or more registrations, complete 30-day observation windows and reconciled evidence. Above 1000 registrations or with insufficient or inconsistent inputs, outcomes are null. No experimental winner or profitability is inferred. This is not provider reconciliation or recognized revenue.' } },
  '/sales/success/revenue/targets': { get: op('Paginated administrator targets (20 per page)', undefined, revenueTargetPageSchema), post: op('Idempotently record a target without changing billing', createRevenueTargetSchema) },
  '/sales/success/revenue/targets/{targetId}': { get: op('Evaluate target and show last 20 audited revisions', undefined, undefined, true), patch: op('Revise a target with optimistic concurrency and audit', updateRevenueTargetSchema, undefined, true) },
};

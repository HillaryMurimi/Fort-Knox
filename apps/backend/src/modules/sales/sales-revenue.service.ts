import { createHash } from 'node:crypto';
import { Types } from 'mongoose';
import { env } from '../../config/env.js';
import { AppError } from '../../core/errors/AppError.js';
import { AuthorizationService } from '../../core/authorization/authorization.service.js';
import type { AuthenticatedUser } from '../../core/types/auth.js';
import { RevenueTargetRepository as targets } from './sales-revenue-target.repository.js';
import { AuditService } from '../audit/audit.service.js';
import { assertFreshAdmin } from '../auth/admin-security.js';
import { assertSwitchEnabled } from '../platform-control/platform-control.guard.js';
import { businessQuery, resolveBusinessRange } from '../platform-control/platform-business.schemas.js';
import { salesTransaction } from './sales-agent.repository.js';
import { SalesRevenueRepository } from './sales-revenue.repository.js';
import { createRevenueTargetSchema, updateRevenueTargetSchema, revenueTargetPolicySchema, revenueTargetPageSchema, revenueQuerySchema, type RevenueTargetPolicy } from './sales-revenue.schemas.js';
import { targetPeriod, targetPerformance } from './sales-revenue.calculations.js';
import { growthReadiness } from './sales-growth.recommendations.js';
import { objectId } from './sales-success.schemas.js';
import { attributionReviewQuery, revenueHistoryQuery, revenueMovementQuery } from './sales-revenue.schemas.js';
import { allocationSummary, attributedActual } from './sales-cash-allocation.js';
import { attributionEvidence, referralBaseline } from './sales-attribution-reconciliation.repository.js';
import { reconcileAttribution } from './sales-attribution-reconciliation.js';
import { RevenueHistoryRepository } from './revenue-history.repository.js';
import { deriveRevenueHistory } from './revenue-history.calculations.js';
import { experiments } from './sales-experiment.repository.js';
import { demoAvailable, demoSummary } from './sales-experiment-rehearsal.js';
import { experimentPlan, proposeExperiment, reviewExperiment } from './sales-experiment.schemas.js';
import { payloadHash } from './sales-agent.service.js';

async function experimentWrite(auth: AuthenticatedUser) {
  await access(auth);
  assertFreshAdmin(auth);
  if (env.NODE_ENV !== 'production') return;
  const indexes = await experiments.indexes().catch(() => []);
  if (!indexes.some(i => i.unique && !i.sparse && !i.partialFilterExpression &&
    i.name === 'sales_experiment_command_unique' && Object.keys(i.key).length === 2 &&
    i.key.requestedBy === 1 && i.key.commandId === 1))
    throw new AppError(503, 'SALES_INDEXES_REQUIRED', 'Install sales experiment command indexes');
}

export async function assertRevenueIndexes() {
  if (env.NODE_ENV !== 'production') return;
  const indexes = await targets.indexes().catch(() => []);
  if (!indexes.some(i => i.name === 'sales_revenue_target_command_unique' && i.unique && i.key.requestedBy === 1 && i.key.commandId === 1))
    throw new AppError(503, 'SALES_INDEXES_REQUIRED', 'Install revenue target command indexes');
}
async function access(auth: AuthenticatedUser) { AuthorizationService.assertPlatformAdmin(auth); await assertSwitchEnabled('SALES_ANALYTICS'); }
const limitations = [
  'Cash is gross verified Paystack subscription collections with signed contracts and integer invoice totals; refunds, fees, taxes and recognized revenue are not reconciled here.',
  'MRR is the current paid active subscription commercial snapshot, counted once per organization. ARR is MRR multiplied by 12, not collected cash or a forecast.',
  'Missing billing proof, signed contracts or commercial snapshots are excluded. Zero means no qualifying evidence; completeness against the provider is not certified.',
  'Campaign attribution uses the retained registration cohort. Agent and team credit share a single verified acquisition payment. Renewals and unsupported claims remain unallocated.',
  'Operational counts are retained CRM records at query time, not historical stage transitions. Reply counts are correlated messages, not unique customers. Costs are configured estimates in micro-USD, not expenses.',
];
async function validateScope(policy: RevenueTargetPolicy) {
  if (policy.scope === 'CAMPAIGN' && !await targets.campaignExists(policy.scopeId!)) throw new AppError(400, 'CAMPAIGN_NOT_FOUND', 'Select an existing campaign');
}
export class SalesRevenueService {
  static async designs(auth: AuthenticatedUser, raw: unknown) {
    await access(auth);
    const { page } = revenueTargetPageSchema.parse(raw);
    const result = await experiments.list(page);
    await AuditService.record({ actorUserId: auth.userId, action: 'sales.experiment.listed', resourceType: 'SalesExperiment',
      metadata: { page, count: result.items.length } });
    const demo = demoAvailable(), now = new Date();
    return { ...result, items: result.items.map(item => ({
      _id: item._id, createdAt: item.createdAt, requestedBy: item.requestedBy, status: item.status,
      reviewedAt: item.reviewedAt, reviewedBy: item.reviewedBy, reason: item.reason,
      designHash: item.designHash, plan: item.plan,
      canReview: item.status === 'PENDING_REVIEW' && !item.requestedBy.equals(auth.userId),
      ...(demo && item.status === 'APPROVED' && { rehearsal: demoSummary(item, now) }),
    })) };
  }

  static async propose(auth: AuthenticatedUser, raw: unknown) {
    await experimentWrite(auth);
    const { commandId, design } = proposeExperiment.parse(raw);
    const plan = experimentPlan(design), requestedBy = auth.userId;
    const designHash = payloadHash({ commandId, owner: String(requestedBy), plan });
    const replay = async () => {
      const prior = await experiments.command(requestedBy, commandId);
      if (!prior) return null;
      if (prior.designHash !== designHash) throw new AppError(409, 'COMMAND_CONFLICT', 'This command already has another design');
      return { id: String(prior._id), designHash };
    };
    const prior = await replay();
    if (prior) return prior;
    try {
      return await salesTransaction(async session => {
        const [record] = await experiments.create({ requestedBy, commandId, designHash, plan }, session);
        if (!record) throw new AppError(500, 'DESIGN_WRITE_FAILED', 'Could not record experiment');
        await AuditService.record({ actorUserId: requestedBy, action: 'sales.experiment.proposed', resourceType: 'SalesExperiment',
          resourceId: record._id, metadata: { designHash, perArm: plan.perArm, version: plan.version } }, session);
        return { id: String(record._id), designHash };
      });
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 11000) {
        const prior = await replay();
        if (prior) return prior;
      }
      throw error;
    }
  }

  static async reviewDesign(auth: AuthenticatedUser, id: string, raw: unknown) {
    await experimentWrite(auth);
    objectId.parse(id);
    const { decision, designHash, reason } = reviewExperiment.parse(raw);
    return salesTransaction(async session => {
      const record = await experiments.load(id, session);
      if (!record) throw new AppError(404, 'DESIGN_NOT_FOUND', 'Experiment design not found');
      if (record.requestedBy.equals(auth.userId))
        throw new AppError(403, 'INDEPENDENT_REVIEW_REQUIRED', 'A different platform administrator must review this design');
      if (record.designHash !== designHash || payloadHash({ commandId: record.commandId, owner: String(record.requestedBy), plan: record.plan }) !== designHash)
        throw new AppError(409, 'DESIGN_CHANGED', 'The proposed design no longer matches the reviewed evidence');
      if (record.status === decision && record.reviewedBy?.equals(auth.userId) && record.reason === reason)
        return { id, status: decision };
      if (record.status !== 'PENDING_REVIEW')
        throw new AppError(409, 'DESIGN_DECIDED', 'This design has already been reviewed');
      if (decision === 'APPROVED' && !await experiments.currentOwner(record.requestedBy, session))
        throw new AppError(409, 'DESIGN_OWNER_INACTIVE', 'The proposing administrator is no longer authorized');
      if (!await experiments.decide(id, designHash, auth.userId, decision, reason, session))
        throw new AppError(409, 'DESIGN_CHANGED', 'Reload before reviewing');
      await AuditService.record({ actorUserId: auth.userId, action: 'sales.experiment.reviewed', resourceType: 'SalesExperiment',
        resourceId: record._id, metadata: { decision, designHash, requestedBy: record.requestedBy } }, session);
      return { id, status: decision };
    });
  }

  static async reconcileClaims(auth: AuthenticatedUser, raw: unknown) {
    await access(auth);
    const selection = attributionReviewQuery.parse(raw);
    const asOf = new Date();
    const { claims, nextCursor } = await attributionEvidence(asOf, selection.after, selection.organizationId);
    const items = claims.map(claim => reconcileAttribution(claim, asOf));
    const reviewCount = items.filter(item => item.status === 'REVIEW_REQUIRED').length;
    await AuditService.record({
      actorUserId: auth.userId, action: 'sales.revenue.attribution.reviewed', resourceType: 'SalesAttribution',
      metadata: { ...selection, reviewed: items.length, reviewCount },
    });
    return { asOf, items, nextCursor, reviewCount };
  }
  static async historical(auth: AuthenticatedUser, raw: unknown) {
    await access(auth);
    const selection = revenueHistoryQuery.parse(raw), now = new Date();
    const evidence = await RevenueHistoryRepository.load(selection.currency, now);
    const report = deriveRevenueHistory(evidence.events, evidence.gaps, selection.from, selection.to, selection.currency, now, evidence.truncated);
    const counts: Record<string, number> = {};
    for (const gap of evidence.gaps) counts[gap.code] = (counts[gap.code] ?? 0) + 1;
    await AuditService.record({ actorUserId: auth.userId, action: 'sales.revenue.history.viewed', resourceType: 'SubscriptionMovement', metadata: selection });
    return { ...report, reconciliation: { counts, issues: evidence.gaps.slice(0, 100), issueCount: evidence.gaps.length, issueLimit: 100, sourceLimit: evidence.limit, truncated: evidence.truncated, providerCompleteness: 'NOT_CERTIFIED', historyMutated: false }, sourceCount: evidence.events.length };
  }
  static async movements(auth: AuthenticatedUser, raw: unknown) {
    await access(auth); const q = revenueMovementQuery.parse(raw);
    const result = await RevenueHistoryRepository.movements(q.currency, q.page, q.organizationId);
    await AuditService.record({ actorUserId: auth.userId, action: 'sales.revenue.movements.viewed', resourceType: 'SubscriptionMovement', metadata: q });
    return result;
  }
  static async movementSource(auth: AuthenticatedUser, id: string) {
    await access(auth); objectId.parse(id);
    const result = await RevenueHistoryRepository.source(id);
    if (!result) throw new AppError(404, 'MOVEMENT_NOT_FOUND', 'Movement source not found');
    await AuditService.record({ actorUserId: auth.userId, action: 'sales.revenue.source.viewed', resourceType: 'SubscriptionMovement', resourceId: new Types.ObjectId(id) });
    return result;
  }
  static async overview(auth: AuthenticatedUser, raw: unknown) {
    await access(auth);
    const selection = revenueQuerySchema.parse(raw), now = new Date();
    const range = resolveBusinessRange(businessQuery.parse({ period: 'CUSTOM', from: selection.from, to: selection.to }), now);
    const [finance, operations, experimentBaseline] = await Promise.all([
      SalesRevenueRepository.financials(range.from, range.to, selection.currency, now, selection.campaignId),
      SalesRevenueRepository.operations(range.from, range.to),
      referralBaseline(range.from, range.to, selection.currency, now, selection.campaignId),
    ]);
    await AuditService.record({ actorUserId: auth.userId, action: 'sales.revenue.viewed', resourceType: 'SalesRevenue', metadata: {
      ...selection, creditRule: 'APPROVED_ACQUISITION_V1', gross: finance.cash,
      experimentRule: experimentBaseline.rule, experimentStatus: experimentBaseline.status,
      assigned: finance.allocation?.assigned ?? null, unassigned: finance.allocation?.unassigned ?? null,
    } });
    return { asOf: now, range: { from: range.from, to: range.to, timeZone: 'Africa/Nairobi' }, currency: selection.currency,
      ...finance, allocation: allocationSummary(finance.allocation), currentARR: { amountMinor: String(BigInt(finance.currentMRR.amountMinor) * 12n), count: finance.currentMRR.count },
      operations, operationsScope: 'ALL_CRM_RECORDS', growthIntelligence: growthReadiness(operations), experimentBaseline, limitations,
      unavailable: ['Historical movements and retention in this current-snapshot view (use Movement & retention history)', 'Recognized revenue', 'Net collections after refunds and fees', 'Gross margin / net profit', 'CAC / LTV', 'Monetary pipeline coverage', 'Agent / team recurring revenue attribution'],
    };
  }
  static async list(auth: AuthenticatedUser, raw: unknown) {
    await access(auth); const { page } = revenueTargetPageSchema.parse(raw);
    return targets.list(page);
  }
  static async view(auth: AuthenticatedUser, id: string) {
    await access(auth); objectId.parse(id);
    const target = await targets.view(id);
    if (!target) throw new AppError(404, 'TARGET_NOT_FOUND', 'Revenue target not found');
    const policy = revenueTargetPolicySchema.parse(target.policy), now = new Date(), period = targetPeriod(policy);
    let actualMinor: string | null = null, unavailableReason: string | null = null;
    if (['AGENT', 'TEAM'].includes(policy.scope) && policy.metric !== 'COLLECTED_CASH') unavailableReason = 'Exclusive agent and team credit covers acquisition cash only.';
    else if (['NEW_MRR', 'RECOGNIZED_REVENUE'].includes(policy.metric)) unavailableReason = 'Historical target attribution and revenue recognition are not certified. Review the separate evidence-qualified monthly bridge.';
    else if (now < period.from) unavailableReason = 'The target period has not started.';
    else if (policy.metric !== 'COLLECTED_CASH' && now >= period.to) unavailableReason = 'A historical recurring revenue snapshot is not available.';
    else {
      const finance = await SalesRevenueRepository.financials(period.from, new Date(Math.min(now.getTime(), period.to.getTime())), policy.currency, now, policy.scope === 'CAMPAIGN' ? policy.scopeId : undefined);
      if (policy.scope === 'AGENT' || policy.scope === 'TEAM') {
        actualMinor = attributedActual(finance.allocation, policy.scope, policy.scopeId);
        if (actualMinor === null) unavailableReason = finance.allocation
          ? 'No verified acquisition payment matched this assignment.'
          : 'The attribution evidence could not be reconciled for this period.';
      } else actualMinor = policy.metric === 'COLLECTED_CASH' ? finance.cash.amountMinor : String(BigInt(finance.currentMRR.amountMinor) * (policy.metric === 'CURRENT_ARR' ? 12n : 1n));
    }
    const history = await targets.history(target._id);
    await AuditService.record({ actorUserId: auth.userId, action: 'sales.revenue.target.viewed', resourceType: 'SalesRevenueTarget', resourceId: target._id,
      metadata: { revision: target.revision, actualMinor, currency: policy.currency, scope: policy.scope, metric: policy.metric } });
    return { target, period, asOf: now, ...targetPerformance(policy, actualMinor), unavailableReason, limitations, history, historyLimit: 20 };
  }
  static async create(auth: AuthenticatedUser, raw: unknown) {
    await access(auth); assertFreshAdmin(auth); await assertRevenueIndexes();
    const input = createRevenueTargetSchema.parse(raw); await validateScope(input.policy);
    const commandHash = createHash('sha256').update(JSON.stringify({ policy: input.policy, reason: input.reason })).digest('hex');
    const replay = async () => {
      const existing = await targets.command(auth.userId, input.commandId);
      if (!existing) return null;
      if (existing.commandHash !== commandHash) throw new AppError(409, 'COMMAND_CONFLICT', 'Use a new command for changed target details');
      return { id: String(existing._id) };
    };
    const prior = await replay(); if (prior) return prior;
    try {
      return await salesTransaction(async session => {
        const [target] = await targets.create({ requestedBy: auth.userId, commandId: input.commandId, commandHash, policy: input.policy }, session);
        if (!target) throw new AppError(500, 'TARGET_WRITE_FAILED', 'Could not save target');
        await AuditService.record({ actorUserId: auth.userId, action: 'sales.revenue.target.created', resourceType: 'SalesRevenueTarget', resourceId: target._id, metadata: { after: input.policy, reason: input.reason, revision: 0 } }, session);
        return { id: String(target._id) };
      });
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 11000) { const existing = await replay(); if (existing) return existing; }
      throw error;
    }
  }
  static async update(auth: AuthenticatedUser, id: string, raw: unknown) {
    await access(auth); assertFreshAdmin(auth); objectId.parse(id);
    const input = updateRevenueTargetSchema.parse(raw); await validateScope(input.policy);
    return salesTransaction(async session => {
      const target = await targets.replace(id, input.revision, input.policy, session);
      if (!target) throw new AppError(409, 'TARGET_CHANGED', 'Reload this target before editing');
      const before = revenueTargetPolicySchema.parse(target.policy);
      const revision = target.revision + 1;
      await AuditService.record({ actorUserId: auth.userId, action: 'sales.revenue.target.updated', resourceType: 'SalesRevenueTarget', resourceId: target._id, metadata: { before, after: input.policy, reason: input.reason, revision } }, session);
      return { id, revision };
    });
  }
}

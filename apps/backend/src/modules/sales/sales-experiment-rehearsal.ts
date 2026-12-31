import { randomInt, randomUUID } from 'node:crypto';
import type { ClientSession } from 'mongoose';
import { env } from '../../config/env.js';
import { AppError } from '../../core/errors/AppError.js';
import { AuthorizationService } from '../../core/authorization/authorization.service.js';
import { assertFreshAdmin } from '../auth/admin-security.js';
import { assertSwitchEnabled } from '../platform-control/platform-control.guard.js';
import { objectId } from './sales-success.schemas.js';
import type { AuthenticatedUser } from '../../core/types/auth.js';
import { AuditService } from '../audit/audit.service.js';
import { salesTransaction } from './sales-agent.repository.js';
import { payloadHash } from './sales-agent.service.js';
import { experiments } from './sales-experiment.repository.js';
import { experimentDesign, experimentPlan, maxDemoSlots, rehearsalCommand } from './sales-experiment.schemas.js';

export function rehearsalAllowed(environment: string, database: string | undefined) {
  return (environment === 'development' || environment === 'test') &&
    typeof database === 'string' && /(?:-demo|-test)$/.test(database);
}

export function demoAvailable() {
  return rehearsalAllowed(env.NODE_ENV, experiments.databaseName());
}

type Record = NonNullable<Awaited<ReturnType<typeof experiments.load>>>;
function approvedPlan(record: Record) {
  const parsed = experimentDesign.safeParse(record.plan?.design);
  if (!parsed.success || record.status !== 'APPROVED' || !record.reviewedBy ||
      record.requestedBy.equals(record.reviewedBy) || !record.reviewedAt) return null;
  const plan = experimentPlan(parsed.data);
  const digest = payloadHash({ commandId: record.commandId, owner: String(record.requestedBy), plan });
  return digest === record.designHash && payloadHash(plan) === payloadHash(record.plan) ? plan : null;
}

// Permuted pairs keep even prefixes balanced. The operator cannot choose a
// participant, change its arm or influence a second draw by replaying a command.
export function nextArm(control: number, treatment: number): 'A' | 'B' {
  if (control === treatment) return randomInt(2) === 0 ? 'A' : 'B';
  return control < treatment ? 'A' : 'B';
}

type Assignment = NonNullable<Record['demoAssignments']>[number];
const previewLifetime = 5 * 60_000;

function variant(entry: Assignment, plan: NonNullable<ReturnType<typeof approvedPlan>>, designHash: string) {
  const text = entry.arm === 'A' ? plan.design.control : plan.design.treatment;
  const contentHash = payloadHash([designHash, entry.organizationId, entry.commandId, entry.assignedAt, entry.arm, text]);
  return { text, contentHash };
}

export function demoSummary(record: Record, now: Date) {
  const plan = approvedPlan(record);
  if (!plan) return null;
  const entries = record.demoAssignments ?? [];
  const limit = Math.min(maxDemoSlots, plan.perArm * 2);
  if (!Array.isArray(entries) || entries.length > limit || !(record.reviewedAt instanceof Date)) return null;
  let previous = record.reviewedAt.getTime();
  if (!Number.isFinite(previous) || previous > now.getTime()) return null;
  const start = entries[0]?.assignedAt;
  if (entries.length && !(start instanceof Date)) return null;
  const closesAt = start ? new Date(start.getTime() + plan.design.enrollmentDays * 86400000) : null;
  const seen = new Set<string>(), commands = new Set<string>();
  let control = 0, treatment = 0;
  let confirmedControl = 0, confirmedTreatment = 0, lastPreview = 0;
  for (const entry of entries) {
    if (!(entry?.assignedAt instanceof Date)) return null;
    const time = entry.assignedAt.getTime();
    const key = String(entry.organizationId);
    if (!entry.organizationId || !entry.actorUserId || !entry.commandId || seen.has(key) || commands.has(entry.commandId) ||
        !Number.isFinite(time) || time < previous || !closesAt || time >= closesAt.getTime() || time > now.getTime()) return null;
    previous = time;
    seen.add(key);
    commands.add(entry.commandId);
    if (entry.arm === 'A') control++;
    else if (entry.arm === 'B') treatment++;
    else return null;
    if (Math.abs(control - treatment) > 1) return null;
    const preview = entry.preview;
    if (preview != null) {
      // Only the first outstanding slot can have an unconfirmed preview.
      if (confirmedControl + confirmedTreatment !== control + treatment - 1 ||
          !preview.actorUserId || !/^[a-f0-9]{64}$/.test(preview.proofHash) ||
          preview.contentHash !== variant(entry, plan, record.designHash).contentHash ||
          !(preview.issuedAt instanceof Date)) return null;
      const issued = preview.issuedAt.getTime();
      if (!Number.isFinite(issued) || issued < Math.max(time, lastPreview) ||
          issued > now.getTime() || issued >= closesAt.getTime()) return null;
      lastPreview = issued;
      if (preview.confirmedAt !== undefined) {
        if (!(preview.confirmedAt instanceof Date)) return null;
        const confirmed = preview.confirmedAt.getTime();
        if (!Number.isFinite(confirmed) || confirmed < issued || confirmed >= issued + previewLifetime ||
            confirmed > now.getTime() || confirmed >= closesAt.getTime()) return null;
        lastPreview = confirmed;
        if (entry.arm === 'A') confirmedControl++;
        else confirmedTreatment++;
      }
    }
  }
  const stop = record.demoStoppedAt;
  if (stop != null && (!(stop instanceof Date) || !Number.isFinite(stop.getTime()) ||
      stop.getTime() < Math.max(previous, lastPreview) || stop > now)) return null;
  const closedReason = record.demoStoppedAt ? 'STOPPED' : entries.length >= limit ?
    (limit === plan.perArm * 2 ? 'SAMPLE_REACHED' : 'DEMO_LIMIT') :
    closesAt && now >= closesAt ? 'WINDOW_CLOSED' : null;
  // A full assignment sample still needs its last preview.
  const previewClosed = Boolean(stop || (closesAt && now >= closesAt));
  return { control, treatment, confirmedControl, confirmedTreatment, previewClosed, limit, closesAt, closedReason };
}

async function requireApproval(record: Record, session: ClientSession) {
  if (!record.reviewedBy || !await experiments.currentOwner(record.requestedBy, session) ||
      !await experiments.currentOwner(record.reviewedBy, session) ||
      !await experiments.approval(record._id, record.reviewedBy, record.designHash, session))
    throw new AppError(409, 'APPROVAL_UNAVAILABLE', 'Both active administrators and the original review are required');
}

type PreviewCommand = Extract<ReturnType<typeof rehearsalCommand.parse>, { action: 'OPEN_PREVIEW' | 'CONFIRM_PREVIEW' }>;
async function previewVariant(auth: AuthenticatedUser, record: Record, input: PreviewCommand,
  state: NonNullable<ReturnType<typeof demoSummary>>, session: ClientSession) {
  const index = input.position - 1;
  const entry = record.demoAssignments?.[index];
  const plan = approvedPlan(record);
  const conflict = () => new AppError(409, 'PREVIEW_CHANGED', 'Reload the rehearsal and open the next available preview');
  if (!entry || !plan || !auth.sessionId || !state.closesAt) throw conflict();
  const { text, contentHash } = variant(entry, plan, record.designHash);
  const challenge = input.action === 'OPEN_PREVIEW' ? randomUUID() : input.challenge;
  const proofHash = payloadHash([record._id, input.position, contentHash, auth.userId, auth.sessionId, challenge]);
  const prior = entry.preview;
  if (input.action === 'CONFIRM_PREVIEW') {
    if (!prior || prior.proofHash !== proofHash || !prior.actorUserId.equals(auth.userId) ||
        input.displayedText !== text) throw conflict();
    if (prior.confirmedAt) return state;
  }
  if (state.previewClosed || index !== state.confirmedControl + state.confirmedTreatment) throw conflict();
  await requireApproval(record, session);
  if (!await experiments.activeDemo(entry.organizationId, session)) throw conflict();
  const now = new Date();
  const opening = input.action === 'OPEN_PREVIEW';
  const issuedAt = opening ? now : prior?.issuedAt;
  if (!issuedAt) throw conflict();
  const expiresAt = new Date(Math.min(issuedAt.getTime() + previewLifetime, state.closesAt.getTime()));
  if (now >= expiresAt) throw conflict();
  const updated = await experiments.savePreview(record._id, input.designHash, index, entry.commandId, {
    actorUserId: auth.userId, issuedAt, contentHash, proofHash, ...(!opening && { confirmedAt: now }),
  }, session);
  const summary = updated && demoSummary(updated, now);
  if (!summary) throw conflict();
  await AuditService.record({ actorUserId: auth.userId, resourceType: 'SalesExperiment', resourceId: record._id,
    action: opening ? 'sales.experiment.demo.preview_opened' : 'sales.experiment.demo.preview_confirmed',
    metadata: { designHash: record.designHash, position: input.position, arm: entry.arm, contentHash } }, session);
  return opening ? { ...summary, preview: { position: input.position, arm: entry.arm, text, challenge, expiresAt } } : summary;
}

export async function applyRehearsal(auth: AuthenticatedUser, id: string, raw: unknown) {
  AuthorizationService.assertPlatformAdmin(auth);
  await assertSwitchEnabled('SALES_ANALYTICS');
  assertFreshAdmin(auth);
  if (!demoAvailable()) throw new AppError(403, 'DEMO_ONLY', 'Assignment rehearsal requires an isolated demo database');
  objectId.parse(id);
  const input = rehearsalCommand.parse(raw);
  return salesTransaction(async session => {
    const record = await experiments.load(id, session);
    if (!record) throw new AppError(404, 'DESIGN_NOT_FOUND', 'Experiment design not found');
    const state = demoSummary(record, new Date());
    if (!state || !record.reviewedBy || record.designHash !== input.designHash)
      throw new AppError(409, 'DESIGN_CHANGED', 'Review the approved design and its assignment evidence');
    const entries = record.demoAssignments ?? [];
    if (input.action === 'STOP') {
      if (record.demoStoppedAt) return state;
      const stopped = await experiments.stopDemo(record._id, input.designHash, new Date(), session);
      if (!stopped) throw new AppError(409, 'REHEARSAL_CHANGED', 'Reload the rehearsal');
      await AuditService.record({ actorUserId: auth.userId, resourceType: 'SalesExperiment', resourceId: record._id,
        action: 'sales.experiment.demo.stopped', metadata: { designHash: input.designHash, count: entries.length } }, session);
      return demoSummary(stopped, new Date());
    }

    if (input.action !== 'ASSIGN_NEXT') return previewVariant(auth, record, input, state, session);
    const prior = entries.findIndex(entry => entry.commandId === input.commandId);
    if (prior >= 0) {
      if (prior !== input.expectedCount || !entries[prior]?.actorUserId.equals(auth.userId))
        throw new AppError(409, 'COMMAND_CONFLICT', 'Assignment command changed');
      return state;
    }
    if (input.expectedCount !== entries.length || state.closedReason)
      throw new AppError(409, 'REHEARSAL_CHANGED', 'Rehearsal closed or changed. Reload before assigning.');
    await requireApproval(record, session);
    const fixture = await experiments.nextDemo(entries.map(entry => entry.organizationId), session);
    if (!fixture) throw new AppError(409, 'DEMO_EXHAUSTED', 'No more eligible demo organizations are available');
    const arm = nextArm(state.control, state.treatment);
    const assignedAt = new Date();
    if (state.closesAt && assignedAt >= state.closesAt)
      throw new AppError(409, 'REHEARSAL_CHANGED', 'The assignment window has closed');
    const updated = await experiments.assignDemo(record._id, input.designHash, entries.length, {
      actorUserId: auth.userId, commandId: input.commandId, organizationId: fixture._id, arm, assignedAt,
    }, session);
    const result = updated && demoSummary(updated, assignedAt);
    if (!result) throw new AppError(409, 'REHEARSAL_CHANGED', 'Assignment evidence changed. Reload the rehearsal.');
    await AuditService.record({ actorUserId: auth.userId, resourceType: 'SalesExperiment', resourceId: record._id,
      action: 'sales.experiment.demo.assigned', metadata: { designHash: input.designHash, arm, position: entries.length + 1 } }, session);
    return result;
  });
}

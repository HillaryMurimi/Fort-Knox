import { randomUUID } from 'node:crypto';
import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { SalesExperiment } from '../../database/models/SalesExperiment.js';
import { payloadHash } from './sales-agent.service.js';
import { experimentDesign, experimentPlan } from './sales-experiment.schemas.js';
import { demoSummary, nextArm, rehearsalAllowed } from './sales-experiment-rehearsal.js';

const now = new Date('2026-12-30T10:00:00Z');
function approved(minimumLiftBps: number) {
  const commandId = randomUUID(), requestedBy = new Types.ObjectId();
  const plan = experimentPlan(experimentDesign.parse({
    name: 'Demo review', audience: 'Referred organizations', exclusions: 'Existing subscribers',
    hypothesis: 'Different steps improve the activation rate', control: 'Full checklist',
    treatment: 'Short checklist', baselineSource: 'Planning assumption', baselineBps: 3000,
    minimumLiftBps, currency: 'KES', enrollmentDays: 1, stopCriteria: 'Stop on evidence loss',
  }));
  const limit = Math.min(200, plan.perArm * 2);
  const record = new SalesExperiment({
    commandId, requestedBy, plan, status: 'APPROVED', reviewedAt: now, reviewedBy: new Types.ObjectId(),
    designHash: payloadHash({ commandId, owner: String(requestedBy), plan }),
    demoAssignments: Array.from({ length: limit }, (_, i) => ({
      assignedAt: now, arm: i % 2 ? 'B' : 'A', actorUserId: requestedBy, commandId: randomUUID(),
      organizationId: new Types.ObjectId(),
    })),
  }).toObject();
  return { record, limit };
}

describe('synthetic assignment controls', () => {
  it('requires both an isolated environment and a demo or test database', () => {
    for (const name of ['pcc-test', 'pcc-demo']) {
      expect(rehearsalAllowed('production', name)).toBe(false);
      expect(rehearsalAllowed('staging', name)).toBe(false);
      expect(rehearsalAllowed('development', name)).toBe(true);
      expect(rehearsalAllowed('test', name)).toBe(true);
    }
    for (const name of ['pcc', 'pcc-test-prod', 'demo', undefined])
      expect(rehearsalAllowed('development', name)).toBe(false);
  });
  it('keeps every pair balanced and every prefix within one', () => {
    let a = 0, b = 0;
    for (let i = 0; i < 200; i++) {
      if (nextArm(a, b) === 'A') a++;
      else b++;
      expect(Math.abs(a - b)).toBe((i + 1) % 2);
    }
    expect([a, b]).toEqual([100, 100]);
  });
  it('distinguishes the actual sample cap from the rehearsal ceiling', () => {
    const small = approved(5000), large = approved(50);
    expect(small.limit).toBeLessThan(200);
    expect(demoSummary(small.record, now)).toMatchObject({
      limit: small.limit, control: small.limit / 2, treatment: small.limit / 2, closedReason: 'SAMPLE_REACHED',
    });
    expect(demoSummary(large.record, now)).toMatchObject({ limit: 200, closedReason: 'DEMO_LIMIT' });
  });
  it('allows outstanding previews at the sample cap until the exact enrollment deadline', () => {
    const { record } = approved(5000);
    expect(demoSummary(record, now)).toMatchObject({ previewClosed: false, confirmedControl: 0, confirmedTreatment: 0 });
    expect(demoSummary(record, new Date(now.getTime() + 86400000))).toMatchObject({ previewClosed: true });
  });
  it('rejects duplicate, imbalanced and nonchronological assignment histories', () => {
    for (const defect of ['duplicate', 'imbalance', 'future', 'replay', 'invalidReview', 'earlyStop']) {
      const { record } = approved(5000);
      const [a, b] = record.demoAssignments ?? [];
      if (!a || !b) throw new Error('Expected an assigned pair');
      if (defect === 'duplicate') b.organizationId = a.organizationId;
      if (defect === 'imbalance') b.arm = a.arm;
      if (defect === 'future') b.assignedAt = new Date(now.getTime() + 1);
      if (defect === 'replay') b.commandId = a.commandId;
      if (defect === 'invalidReview') record.reviewedAt = new Date(NaN);
      if (defect === 'earlyStop') record.demoStoppedAt = new Date(now.getTime() - 1);
      expect(demoSummary(record, now)).toBeNull();
    }
  });
});

import { z } from 'zod';
import { minimumGrowthSample } from './sales-growth.recommendations.js';
import { revenueQuerySchema } from './sales-revenue.schemas.js';

const description = z.string().trim().min(12).max(500);
const variant = z.string().trim().min(4).max(240);
const bps = z.number().int().min(1).max(9999);

export const experimentDesign = z.object({
  name: z.string().trim().min(4).max(100),
  hypothesis: description,
  audience: description,
  exclusions: description,
  control: variant,
  treatment: variant,
  currency: revenueQuerySchema.shape.currency.removeDefault(),
  baselineSource: description,
  baselineBps: bps,
  minimumLiftBps: bps,
  enrollmentDays: z.number().int().min(1).max(90),
  stopCriteria: description,
}).strict().superRefine((design, ctx) => {
  const normalize = (s: string) => s.normalize('NFKC').replace(/\s+/g, ' ').toLowerCase();
  if (normalize(design.control) === normalize(design.treatment))
    ctx.addIssue({ code: 'custom', path: ['treatment'], message: 'Specify distinct variants' });
  if (design.baselineBps + design.minimumLiftBps >= 10000)
    ctx.addIssue({ code: 'custom', path: ['minimumLiftBps'], message: 'Expected conversion must be below 100%' });
});
export type ExperimentDesign = z.infer<typeof experimentDesign>;
export const proposeExperiment = z.object({ commandId: z.uuid(), design: experimentDesign }).strict();
export const reviewExperiment = z.object({
  designHash: z.string().regex(/^[a-f0-9]{64}$/),
  decision: z.enum(['APPROVED', 'REJECTED']),
  reason: z.string().trim().min(20).max(500),
}).strict();

export const maxDemoSlots = 200;
const position = z.number().int().min(1).max(maxDemoSlots);
const designHash = z.string().regex(/^[a-f0-9]{64}$/);
export const rehearsalCommand = z.discriminatedUnion('action', [
  z.object({ action: z.literal('OPEN_PREVIEW'), designHash, position }).strict(),
  z.object({ action: z.literal('CONFIRM_PREVIEW'), designHash, position,
    challenge: z.uuid(), displayedText: z.string().min(4).max(240) }).strict(),
  z.object({ action: z.literal('ASSIGN_NEXT'), designHash, commandId: z.uuid(),
    expectedCount: z.number().int().min(0).max(maxDemoSlots) }).strict(),
  z.object({ action: z.literal('STOP'), designHash }).strict(),
]);

export function experimentPlan(design: ExperimentDesign) {
  // Fixed-horizon, two-sided normal approximation for two independent proportions.
  // Only the planning probabilities use floating point. No currency is calculated.
  const a = design.baselineBps / 10000;
  const b = (design.baselineBps + design.minimumLiftBps) / 10000;
  const pooled = (a + b) / 2;
  const deviation = 1.95996398454 * Math.sqrt(2 * pooled * (1 - pooled))
    + 0.84162123357 * Math.sqrt(a * (1 - a) + b * (1 - b));
  const powered = Math.ceil((deviation * 10000 / design.minimumLiftBps) ** 2);
  // Retain at least ten expected events and non-events in each arm.
  const perArm = Math.max(minimumGrowthSample, powered, Math.ceil(100000 / Math.min(
    design.baselineBps, 10000 - design.baselineBps - design.minimumLiftBps,
  )));
  return {
    version: 1, design, perArm, alphaBps: 500, powerBps: 8000, allocation: 'EQUAL',
    unit: 'REFERRED_ORGANIZATION', primary: 'VERIFIED_PAID_ACTIVATION', secondary: 'NEW_MRR',
    followUpDays: 30, budgetMinor: '0', horizon: 'FIXED',
  } as const;
}

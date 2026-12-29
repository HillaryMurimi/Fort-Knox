import { describe, expect, it } from "vitest";
import { experimentDesign, experimentPlan, reviewExperiment } from "./sales-experiment.schemas.js";

const design = experimentDesign.parse({
  name: "Checklist", hypothesis: "Reducing friction will improve conversion.",
  audience: "First-time referrals", exclusions: "Existing subscribers", control: "Long checklist",
  treatment: "Short checklist", currency: "KES", baselineSource: "Assumption under review",
  baselineBps: 1000, minimumLiftBps: 500, enrollmentDays: 30, stopCriteria: "Stop on loss of evidence",
});

describe("fixed-horizon experiment planning", () => {
  it("sizes each group for a five percentage point absolute increase from ten percent", () => {
    expect(experimentPlan(design)).toMatchObject({ perArm: 686, powerBps: 8000, alphaBps: 500, budgetMinor: "0" });
    expect(experimentPlan({ ...design, minimumLiftBps: 250 }).perArm).toBeGreaterThan(686);
    expect(experimentPlan({ ...design, baselineBps: 1, minimumLiftBps: 8000 }).perArm).toBe(100000);
  });
  it("requires independent variants and bounds all proposed assumptions", () => {
    for (const patch of [{ currency: undefined }, { currency: "ABC" }, { treatment: " LONG   CHECKLIST" },
      { baselineBps: 0 }, { minimumLiftBps: 0.5 }, { minimumLiftBps: 9000 }, { enrollmentDays: 91 },
      { owner: "other" }, { status: "APPROVED" }, { spend: true }, { stopCriteria: "ok" }])
      expect(experimentDesign.safeParse({ ...design, ...patch }).success).toBe(false);
    expect(reviewExperiment.safeParse({ decision: "LAUNCH", designHash: "a".repeat(64), reason: "An unauthorized transition" }).success).toBe(false);
  });
});

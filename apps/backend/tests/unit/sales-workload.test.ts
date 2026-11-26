import { describe, expect, it } from "vitest";
import {
  recoveryClass,
  recoveryDecision,
  retryDelayMs,
  validStageTransition,
  workloadControlSchema,
  workloadStages,
} from "../../src/modules/sales/sales-workload.policy.js";
const now = new Date("2026-11-15T12:00:00Z");
const input = {
  stage: "CONTEXT" as const,
  code: "MongoNetworkError",
  attempt: 1,
  maxAttempts: 3,
  createdAt: new Date(now.getTime() - 10000),
  deadlineAt: new Date(now.getTime() + 60000),
  recoveryAgeMs: 60000,
  now,
};
describe("Supervised workload recovery policy", () => {
  it("allows only successive stages", () => {
    for (const [i, from] of workloadStages.entries())
      for (const [j, to] of workloadStages.entries())
        expect(validStageTransition(from, to)).toBe(j === i + 1);
  });
  it("retries transient source reads only", () => {
    expect(recoveryDecision(input)).toBe("RETRY");
    expect(recoveryClass("CONTEXT")).toBe("READ_ONLY_REPLAYABLE");
  });
  it.each(["PROVIDER", "REVALIDATING"] as const)(
    "quarantines %s after an unknown outcome",
    (stage) => {
      expect(recoveryDecision({ ...input, stage })).toBe("OUTCOME_UNKNOWN");
    },
  );
  it.each([
    "FORBIDDEN",
    "AGENT_ACTOR_REVOKED",
    "SERVICE_DISABLED",
    "AI_NOT_CONFIGURED",
    "REVENUE_EVIDENCE_CHANGED",
    "WORKLOAD_SOURCE_CHANGED",
    "AGENT_TOOL_DENIED",
    "APPROVAL_CHANGED",
    "ZodError",
  ])("never retries %s", (code) => {
    expect(recoveryDecision({ ...input, code })).toBe("POLICY_DENIED");
  });
  it("bounds age, deadline and attempts", () => {
    expect(recoveryDecision({ ...input, attempt: 3 })).toBe(
      "RETRIES_EXHAUSTED",
    );
    expect(recoveryDecision({ ...input, deadlineAt: now })).toBe(
      "DEADLINE_EXCEEDED",
    );
    expect(recoveryDecision({ ...input, recoveryAgeMs: 1000 })).toBe(
      "DEADLINE_EXCEEDED",
    );
  });
  it("does not regenerate durable approvals or terminal stages", () => {
    for (const stage of ["WAITING_APPROVAL", "COMPLETED"] as const)
      expect(recoveryDecision({ ...input, stage })).toBe("POLICY_DENIED");
  });
  it("bounds exponential delay and jitter", () => {
    expect(retryDelayMs(1, 0)).toBe(2000);
    expect(retryDelayMs(2, 1)).toBe(5000);
    expect(retryDelayMs(999, 999)).toBeLessThanOrEqual(301000);
  });
  it("rejects forged controls and unsupported assignment payloads", () => {
    const control = {
      action: "PAUSE",
      revision: 0,
      commandId: "f9dc1fb4-fc2a-4182-b291-d8ea672ba450",
      reason: "Reviewed operation",
    };
    expect(workloadControlSchema.safeParse(control).success).toBe(true);
    for (const payload of [
      { ...control, stage: "COMPLETED" },
      { ...control, action: "REASSIGN" },
      { ...control, revision: -1 },
      { ...control, assignedTo: "507f1f77bcf86cd799439011" },
    ])
      expect(workloadControlSchema.safeParse(payload).success).toBe(false);
  });
});

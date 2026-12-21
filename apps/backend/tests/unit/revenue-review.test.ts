import { describe, it, expect } from "vitest";
import {
  qualifyRevenueReview,
  revenueDigest,
} from "../../src/modules/sales/sales-revenue-review.service.js";
import { agentTaskSchema } from "../../src/modules/sales/sales-agent.schemas.js";
import type { MovementEvidence } from "../../src/modules/sales/revenue-history.calculations.js";
const first: MovementEvidence = {
  id: "first",
  organizationId: "org",
  subscriptionId: "sub",
  sequence: 1,
  kind: "ACTIVATION",
  currency: "KES",
  effectiveAt: "2026-06-01T00:00:00+03:00",
  recordedAt: "2026-06-01T00:00:00+03:00",
  previousMinor: "0",
  newMinor: "900719925474099301",
  paidThrough: "2099-01-01",
  completeFromStart: true,
  gaps: [],
  sourceKey: "paid:first",
  sourceKind: "VERIFIED_PAYMENT",
  sourceReference: "provider-reference",
  invoiceId: "invoice",
};
const last: MovementEvidence = {
  ...first,
  id: "last",
  sequence: 2,
  previousEventId: "first",
  kind: "CANCELLATION",
  effectiveAt: "2026-07-15T12:00:00Z",
  recordedAt: "2026-07-15T12:00:00Z",
  previousMinor: first.newMinor,
  newMinor: "0",
  sourceKey: "cancel:last",
  sourceKind: "AUTHORIZED_CANCELLATION",
};
const input = () => ({
  events: [first, last],
  gaps: [],
  truncated: false,
  organizationId: "org",
  month: "2026-07",
  currency: "KES",
  now: new Date("2026-08-02"),
  retention: true,
});
describe("qualified proposal-only revenue triggers", () => {
  it("blocks both agent reviews when another organization restarts a cohort on reactivation", () => {
    const other = [
      first,
      last,
      {
        ...first,
        sequence: 3,
        previousEventId: last.id,
        id: "again",
        effectiveAt: "2026-07-20",
        recordedAt: "2026-07-20",
      },
    ].map((e) => ({
      ...e,
      organizationId: "second",
      subscriptionId: "another",
    }));
    for (const retention of [true, false]) {
      expect(() =>
        qualifyRevenueReview({
          ...input(),
          events: [first, last, ...other],
          retention,
        }),
      ).toThrow("Reconcile the closed period");
    }
  });
  it("uses exact closed-month movements and retains source IDs without transport authority", () => {
    const result = qualifyRevenueReview(input());
    expect(result.bridge).toMatchObject({
      openingMinor: first.newMinor,
      churnedMinor: first.newMinor,
      closingMinor: "0",
      reconciled: true,
    });
    expect(result.sources.map((s) => s.id)).toEqual(["first", "last"]);
    expect(result).toMatchObject({
      customerContactAuthorized: false,
      autonomousInterventionsEnabled: false,
      financialMutationAuthorized: false,
      providerCompleteness: "NOT_CERTIFIED",
    });
    expect(JSON.stringify(result)).not.toContain("provider-reference");
    expect(revenueDigest(result)).toHaveLength(64);
  });
  it.each([
    "open",
    "truncated",
    "proof",
    "foreign",
    "chain",
    "boundary",
    "future",
    "limit",
  ])("refuses %s evidence rather than proposing inferred revenue", (kind) => {
    const data = input();
    if (kind === "open") data.month = "2026-08";
    if (kind === "truncated") data.truncated = true;
    if (kind === "proof")
      data.events = [{ ...first, gaps: ["MISSING_PROVIDER_PROOF"] }, last];
    if (kind === "foreign") data.currency = "USD";
    if (kind === "chain")
      data.events = [first, { ...last, previousEventId: "another" }];
    if (kind === "boundary")
      data.events = [{ ...first, paidThrough: "2026-07-01" }];
    if (kind === "future")
      data.events = [first, { ...last, effectiveAt: "2026-08-03" }];
    if (kind === "limit")
      data.events = Array.from({ length: 101 }, () => first);
    expect(() => qualifyRevenueReview(data)).toThrow();
  });
  it("rejects missing provider proof even when event completeFromStart is true", () => {
    expect(() =>
      qualifyRevenueReview({
        ...input(),
        gaps: [{ code: "MISSING_PROVIDER_PROOF", effectiveAt: "2026-08-01" }],
      }),
    ).toThrow();
  });
  it("does not treat a superseded churn event, no customer or an activation as retention risk", () => {
    expect(() =>
      qualifyRevenueReview({ ...input(), events: [first], month: "2026-06" }),
    ).toThrow();
    expect(() =>
      qualifyRevenueReview({ ...input(), organizationId: "foreign" }),
    ).toThrow();
    const recovered = {
      ...first,
      id: "recovered",
      sequence: 3,
      previousEventId: "last",
      kind: "REACTIVATION",
      effectiveAt: "2026-08-01",
      recordedAt: "2026-08-01",
    };
    expect(() =>
      qualifyRevenueReview({ ...input(), events: [first, last, recovered] }),
    ).toThrow();
    expect(
      qualifyRevenueReview({
        ...input(),
        events: [first],
        month: "2026-06",
        retention: false,
      }).trigger,
    ).toBe("CLOSED_MONTH_REVIEW");
  });
  it("requires explicit month/currency only for revenue agents and rejects campaign/contact escalation", () => {
    const task = {
      agent: "REVENUE_SUPERVISOR",
      leadId: "a".repeat(24),
      commandId: "b9390ccb-e831-4ca2-a029-e363f53e4005",
      objective: "Review verified evidence",
    };
    expect(agentTaskSchema.safeParse(task).success).toBe(false);
    const revenueSelection = { month: "2026-07", currency: "KES" };
    expect(
      agentTaskSchema.safeParse({ ...task, revenueSelection }).success,
    ).toBe(true);
    expect(
      agentTaskSchema.safeParse({
        ...task,
        revenueSelection,
        campaignId: "a".repeat(24),
      }).success,
    ).toBe(false);
    expect(
      agentTaskSchema.safeParse({
        ...task,
        revenueSelection,
        agent: "SALES_OUTREACH",
      }).success,
    ).toBe(false);
  });
});

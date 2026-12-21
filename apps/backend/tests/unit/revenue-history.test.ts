import { describe, it, expect } from "vitest";
import {
  deriveRevenueHistory,
  type MovementEvidence,
} from "../../src/modules/sales/revenue-history.calculations.js";
const now = new Date("2026-07-02T12:00:00Z");
function event(
  sequence: number,
  kind: string,
  at: string,
  before: string,
  after: string,
  extra: Partial<MovementEvidence> = {},
): MovementEvidence {
  return {
    id: String(sequence),
    previousEventId: sequence > 1 ? String(sequence - 1) : undefined,
    organizationId: "owner",
    subscriptionId: "subscription",
    sequence,
    kind,
    currency: "KES",
    effectiveAt: at,
    recordedAt: at,
    previousMinor: before,
    newMinor: after,
    paidThrough: "2027-01-01T00:00:00Z",
    completeFromStart: true,
    gaps: [],
    sourceKey: String(sequence),
    sourceKind: "VERIFIED_PAYMENT",
    sourceReference: String(sequence),
    ...extra,
  };
}
describe("Immutable revenue history arithmetic", () => {
  it("conserves earlier and selected cohorts through loss, return and a same-month cancellation", () => {
    const other = { organizationId: "other", subscriptionId: "other" };
    const third = { organizationId: "third", subscriptionId: "third" };
    const rows = [
      event(1, "ACTIVATION", "2025-12-05", "0", "9007199254740993"),
      event(2, "RENEWAL", "2026-01-05", "9007199254740993", "9007199254740993"),
      event(1, "ACTIVATION", "2025-12-31T21:00:00Z", "0", "101", other),
      event(2, "CONTRACTION", "2026-01-15", "101", "80", other),
      event(3, "EXPIRATION", "2026-02-01", "80", "0", other),
      event(4, "REACTIVATION", "2026-03-01", "0", "122", other),
      event(1, "ACTIVATION", "2026-01-02", "0", "99", third),
      event(2, "EXPANSION", "2026-01-20", "99", "120", third),
      event(3, "CANCELLATION", "2026-02-21", "120", "0", third),
      event(4, "CANCELLATION", "2026-02-22", "0", "0", third),
      event(1, "ACTIVATION", "2026-01-01", "0", "12345", {
        ...third,
        currency: "USD",
      }),
    ];
    const report = deriveRevenueHistory(
      rows,
      [],
      "2026-01",
      "2026-03",
      "KES",
      now,
    );
    expect(report).toEqual(
      deriveRevenueHistory(
        [...rows].reverse(),
        [],
        "2026-01",
        "2026-03",
        "KES",
        now,
      ),
    );
    expect(report.retentionChecks[0]).toMatchObject({
      openingCustomers: 1,
      newCustomers: 2,
      closingCustomers: 3,
      earlierCohortsMinor: "9007199254740993",
      selectedCohortsMinor: "200",
      closingMinor: "9007199254741193",
      reconciled: true,
    });
    expect(report.cohorts[0]).toMatchObject({
      baselineMinor: "200",
      grossRetainedMinor: "179",
      lostMinor: "21",
      aboveBaselineMinor: "21",
      retainedMinor: "200",
      grossRevenueRetentionPercent: "89.50",
      netRevenueRetentionPercent: "100.00",
    });
    expect(report.retentionChecks[1]).toMatchObject({
      churnedCustomers: 2,
      closingCustomers: 1,
      selectedCohortsMinor: "0",
    });
    expect(report.retentionChecks[2]).toMatchObject({
      newCustomers: 0,
      reactivatedCustomers: 1,
      closingCustomers: 2,
    });
    expect(report.cohorts[2]).toMatchObject({
      retainedCustomers: 1,
      lostCustomers: 1,
      baselineMinor: "200",
      grossRetainedMinor: "101",
      retainedMinor: "122",
      customerRetentionPercent: "50.00",
      grossRevenueRetentionPercent: "50.50",
      netRevenueRetentionPercent: "61.00",
    });
    const narrower = deriveRevenueHistory(
      rows,
      [],
      "2026-03",
      "2026-03",
      "KES",
      now,
    );
    expect(narrower.retentionChecks[0]).toMatchObject({
      earlierCohortsMinor: "9007199254741115",
      selectedCohortsMinor: "0",
    });
    expect(narrower.bridges[0]).toEqual(report.bridges[2]);
  });
  it.each([
    { newMinor: "0" },
    { newMinor: "0.1" },
    { newMinor: "-1" },
    { paidThrough: "invalid" },
    { kind: "UNKNOWN" },
    { effectiveAt: "invalid" },
  ])("rejects invalid openings %j", (override) => {
    const first = event(1, "ACTIVATION", "2026-01-05", "0", "100", override);
    const report = deriveRevenueHistory(
      [first],
      [],
      "2026-01",
      "2026-01",
      "KES",
      now,
    );
    expect(report.retentionChecks[0]?.reconciled).toBe(false);
    expect(report.cohorts[0]?.baselineMinor).toBeNull();
  });
  it("rejects a second subscription spliced into a customer stream", () => {
    const report = deriveRevenueHistory(
      [
        event(1, "ACTIVATION", "2026-01-01", "0", "100"),
        event(2, "RENEWAL", "2026-02-01", "100", "100", {
          subscriptionId: "foreign",
        }),
      ],
      [],
      "2026-01",
      "2026-02",
      "KES",
      now,
    );
    expect(report.cohorts[1]?.reasons).toContain("MOVEMENT_CHAIN_INVALID");
    expect(report.retentionChecks[1]?.closingCustomers).toBeNull();
  });
  it("withholds the denominator when another organization has no opening evidence", () => {
    const opening = event(1, "ACTIVATION", "2026-01-05", "0", "100");
    const report = deriveRevenueHistory(
      [opening],
      [
        {
          organizationId: "missing",
          code: "MISSING_MOVEMENT",
          effectiveAt: "2026-02-03",
        },
      ],
      "2026-01",
      "2026-02",
      "KES",
      now,
    );
    expect(report.cohorts[0]?.complete).toBe(true);
    expect(report.cohorts[1]).toMatchObject({
      complete: false,
      customers: null,
      baselineMinor: null,
      retainedMinor: null,
      customerRetentionPercent: null,
      grossRevenueRetentionPercent: null,
      netRevenueRetentionPercent: null,
    });
    expect(report.cohorts[1]?.reasons).toContain("MISSING_MOVEMENT");
  });

  it("rejects a second activation after churn even if the monetary bridge balances", () => {
    const report = deriveRevenueHistory(
      [
        event(1, "ACTIVATION", "2026-01-02", "0", "100"),
        event(2, "EXPIRATION", "2026-02-01", "100", "0"),
        event(3, "ACTIVATION", "2026-02-02", "0", "100"),
      ],
      [],
      "2026-01",
      "2026-02",
      "KES",
      now,
    );
    expect(report.bridges[1]?.reasons).toContain("MOVEMENT_TRANSITION_INVALID");
    expect(report.cohorts[1]?.retainedCustomers).toBeNull();
  });

  it("does not repair an expired term by observing another payment later", () => {
    const rows = [
      event(1, "ACTIVATION", "2026-01-02", "0", "100", {
        paidThrough: "2026-01-20",
      }),
      event(2, "RENEWAL", "2026-02-05", "100", "100"),
    ];
    const report = deriveRevenueHistory(
      rows,
      [],
      "2026-02",
      "2026-02",
      "KES",
      now,
    );
    expect(report.bridges[0]?.reasons).toContain(
      "PAID_TERM_BOUNDARY_UNRECORDED",
    );
  });

  it("does not use future recordings as evidence of an empty closed month", () => {
    const rows = [
      event(1, "ACTIVATION", "2026-01-02", "0", "100", {
        recordedAt: "2026-08-02",
      }),
    ];
    expect(
      deriveRevenueHistory(rows, [], "2026-01", "2026-01", "KES", now)
        .bridges[0]?.closingMinor,
    ).toBeNull();
  });
  it("truncates fractional retention exactly and rejects broken event links", () => {
    const rows = [
      event(1, "ACTIVATION", "2026-01-05", "0", "1000001"),
      event(2, "EXPANSION", "2026-02-05", "1000001", "1500001"),
    ];
    const result = deriveRevenueHistory(
      rows,
      [],
      "2026-01",
      "2026-02",
      "KES",
      now,
    );
    expect(
      result.cohorts.find(
        (c) => c.cohortMonth === "2026-01" && c.month === "2026-02",
      )?.netRevenueRetentionPercent,
    ).toBe("149.99");
    rows[1]!.previousEventId = "unrelated";
    expect(
      deriveRevenueHistory(rows, [], "2026-02", "2026-02", "KES", now)
        .bridges[0]?.reasons,
    ).toContain("MOVEMENT_LINK_INVALID");
  });
  it("reconciles every movement in exact minor units beyond Number precision", () => {
    const rows = [
      event(1, "ACTIVATION", "2026-01-01T00:00:00Z", "0", "9007199254740993"),
      event(
        2,
        "EXPANSION",
        "2026-02-01T00:00:00Z",
        "9007199254740993",
        "9007199254741003",
      ),
      event(
        3,
        "CONTRACTION",
        "2026-03-01T00:00:00Z",
        "9007199254741003",
        "9007199254740998",
      ),
      event(4, "CANCELLATION", "2026-04-01T00:00:00Z", "9007199254740998", "0"),
      event(5, "REACTIVATION", "2026-05-01T00:00:00Z", "0", "9007199254740993"),
      event(
        6,
        "RENEWAL",
        "2026-06-01T00:00:00Z",
        "9007199254740993",
        "9007199254740993",
      ),
    ];
    const report = deriveRevenueHistory(
      rows,
      [],
      "2026-01",
      "2026-06",
      "KES",
      now,
    );
    expect(report.bridges.every((m) => m.reconciled)).toBe(true);
    expect(report.bridges[1]).toMatchObject({
      openingMinor: "9007199254740993",
      expansionMinor: "10",
      closingMinor: "9007199254741003",
    });
    expect(report.bridges[2]?.contractionMinor).toBe("5");
    expect(report.bridges[3]?.churnedMinor).toBe("9007199254740998");
    expect(report.bridges[4]).toMatchObject({
      newMinor: "0",
      reactivationMinor: "9007199254740993",
    });
    expect(report.bridges[5]).toMatchObject({
      newMinor: "0",
      closingMinor: "9007199254740993",
    });
  });
  it("separates currencies and measures point-in-time customer, gross and net retention", () => {
    const rows = [
      event(1, "ACTIVATION", "2026-01-01T00:00:00Z", "0", "100"),
      event(2, "EXPANSION", "2026-02-01T00:00:00Z", "100", "150"),
      event(1, "ACTIVATION", "2026-01-02T00:00:00Z", "0", "100", {
        organizationId: "second",
        subscriptionId: "second",
      }),
      event(2, "CANCELLATION", "2026-02-02T00:00:00Z", "100", "0", {
        organizationId: "second",
        subscriptionId: "second",
      }),
      event(1, "ACTIVATION", "2026-01-01T00:00:00Z", "0", "999", {
        organizationId: "usd",
        currency: "USD",
      }),
    ];
    const report = deriveRevenueHistory(
      rows,
      [],
      "2026-01",
      "2026-02",
      "KES",
      now,
    );
    expect(report.bridges[1]?.closingMinor).toBe("150");
    expect(
      report.cohorts.find(
        (c) => c.cohortMonth === "2026-01" && c.month === "2026-02",
      ),
    ).toMatchObject({
      customers: 2,
      retainedCustomers: 1,
      customerRetentionPercent: "50.00",
      grossRevenueRetentionPercent: "50.00",
      netRevenueRetentionPercent: "75.00",
    });
  });
  it("fails closed for gaps, replayed sequence, missing expiry, partial periods and source caps", () => {
    const first = event(1, "ACTIVATION", "2026-01-01T00:00:00Z", "0", "100");
    for (const rows of [
      [first, first],
      [{ ...first, completeFromStart: false }],
      [{ ...first, paidThrough: "2026-01-15T00:00:00Z" }],
    ]) {
      expect(
        deriveRevenueHistory(rows, [], "2026-01", "2026-01", "KES", now)
          .bridges[0]?.closingMinor,
      ).toBeNull();
    }
    expect(
      deriveRevenueHistory(
        [first],
        [{ code: "MISSING_PROVIDER_PROOF" }],
        "2026-01",
        "2026-01",
        "KES",
        now,
      ).bridges[0]?.closingMinor,
    ).toBeNull();
    expect(
      deriveRevenueHistory([first], [], "2026-07", "2026-07", "KES", now)
        .bridges[0]?.reasons,
    ).toContain("PERIOD_NOT_CLOSED");
    expect(
      deriveRevenueHistory([first], [], "2026-01", "2026-01", "KES", now, true)
        .bridges[0]?.reasons,
    ).toContain("SOURCE_LIMIT_EXCEEDED");
  });
  it("uses Nairobi half-open month boundaries", () => {
    const first = event(1, "ACTIVATION", "2026-01-31T21:00:00Z", "0", "100");
    const report = deriveRevenueHistory(
      [first],
      [],
      "2026-01",
      "2026-02",
      "KES",
      now,
    );
    expect(report.bridges[1]).toMatchObject({
      openingMinor: "0",
      newMinor: "100",
      closingMinor: "100",
    });
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DesignReview } from "@/components/sales/sales-experiments";
import type { ExperimentRecord } from "@/lib/data/sales-revenue";
import {
  SalesRevenue,
  CashAllocation,
  ReferralBaseline,
  RevenueTargetResult,
} from "@/components/sales/sales-revenue";
import { SalesRevenueTargetForm } from "@/components/sales/sales-revenue-target-form";
import { AttributionReconciliation, AttributionResults } from "@/components/sales/sales-attribution-reconciliation";
import {
  SalesRevenueHistory,
  RevenueHistoryResults,
  RevenueMovementSource,
} from "@/components/sales/sales-revenue-history";
import type { RevenueHistory, MovementSource } from "./sales-revenue";
import {
  toMinor,
  revenueMoney,
  revenueClient,
  type TargetDetail,
} from "./sales-revenue";
const mocks = vi.hoisted(() => ({
  admin: true,
  dev: false,
  error: false,
  enabled: [] as boolean[],
  api: vi.fn().mockResolvedValue({}),
}));
vi.mock("@/lib/api", () => ({ api: mocks.api }));
vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({
    isDevMode: mocks.dev,
    user: { _id: "reviewer" },
    roles: mocks.admin ? ["SUPER_ADMIN"] : [],
    memberships: [],
  }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useQuery: (options: { enabled: boolean }) => {
    mocks.enabled.push(options.enabled);
    return {
      data: undefined,
      error: mocks.error ? new Error("SALES_ANALYTICS is disabled") : null,
      isLoading: false,
      refetch: vi.fn(),
    };
  },
}));
const detail: TargetDetail = {
  target: {
    _id: "target",
    revision: 2,
    policy: {
      name: "<script>Untrusted target</script>",
      metric: "NEW_MRR",
      currency: "KES",
      period: "MONTHLY",
      periodStart: "2026-11-01",
      baselineMinor: "50000000",
      scope: "DEPARTMENT",
      pipelineCoverageBps: 30000,
    },
  },
  actualMinor: null,
  varianceMinor: null,
  requiredPipelineMinor: "150000000",
  unavailableReason: "Historical movement evidence unavailable",
  levels: [
    { multiplier: 1, quotaMinor: "50000000", attainmentPercent: null },
    { multiplier: 3, quotaMinor: "150000000", attainmentPercent: null },
  ],
  forecast: {
    amountMinor: "60000000",
    basis: "ADMIN_ESTIMATE",
    rationale: "<b>Expected customer conversion</b>",
    attainmentPercent: "120.00",
  },
  period: { from: "2026-11-01", to: "2026-12-01" },
  asOf: "2026-11-04",
  limitations: [],
  history: [],
};
describe("Revenue UI and exact financial presentation", () => {
  it("shows the fixed design and restricts the final decision form to an independent reviewer", () => {
    const item: ExperimentRecord = {
      _id: "id", canReview: false, status: "PENDING_REVIEW", requestedBy: "author",
      createdAt: "2026-12-29T10:00:00Z", designHash: "a".repeat(64),
      plan: { version: 1, perArm: 686, budgetMinor: "0", alphaBps: 500, powerBps: 8000, followUpDays: 30,
        design: { name: "Setup", control: "Existing checklist", treatment: "Short checklist",
          currency: "KES", audience: "Referrals", exclusions: "Existing accounts",
          hypothesis: "Shorter improves conversion", baselineBps: 1000, minimumLiftBps: 500,
          enrollmentDays: 30, baselineSource: "Assumption", stopCriteria: "Stop for missing proof" } },
    };
    const render = () => renderToStaticMarkup(<DesignReview item={item} saved={vi.fn()} />);
    expect(render()).toContain("686 organizations per group");
    expect(render()).not.toContain("Record decision");
    item.canReview = true;
    expect(render()).toContain("Approve design only");
    expect(render()).toContain(item.designHash);
    item.status = "REJECTED";
    expect(render()).not.toContain("Record decision");
    item.status = "APPROVED";
    expect(render()).not.toContain("Assign next demo");
    item.rehearsal = { control: 1, treatment: 1, confirmedControl: 1, confirmedTreatment: 0, previewClosed: false, limit: 200, closesAt: null, closedReason: null };
    expect(render()).toContain("Assign next demo");
    expect(render()).toContain("2 of 200 demo slots assigned");
    expect(render()).toContain("Open next preview");
    item.rehearsal.closedReason = "SAMPLE_REACHED";
    expect(render()).toContain("Open next preview");
    expect(render()).not.toContain("Assign next demo");
    item.rehearsal.previewClosed = true;
    item.rehearsal.closedReason = "WINDOW_CLOSED";
    expect(render()).not.toContain("Open next preview");
    expect(render()).toContain("The assignment window has closed");
    expect(render()).not.toContain("Assign next demo");
    item.rehearsal = null;
    expect(render()).toContain("Rehearsal unavailable");
  });
  it("keeps withheld referral outcomes distinct from zero and preserves exact MRR", () => {
    const base = { currency: "KES" as const, minimumRegistrations: 20, followUpDays: 30, registrations: 20 };
    const outcomes = { payingOrganizations: 1, conversionBps: 500, newMrrMinor: "9999999999999990" };
    const html = renderToStaticMarkup(<ReferralBaseline baseline={{ ...base, status: "BASELINE_ONLY", outcomes }} />);
    expect(html).toContain("KES 99,999,999,999,999.90");
    expect(html).toContain("5.00%");
    for (const status of ["FOLLOW_UP_OPEN", "INSUFFICIENT_SAMPLE", "LIMIT_EXCEEDED", "EVIDENCE_CONFLICT"] as const) {
      const withheld = renderToStaticMarkup(<ReferralBaseline baseline={{ ...base, status, outcomes }} />);
      expect(withheld.match(/Withheld/g)).toHaveLength(3);
      expect(withheld).not.toContain("5.00%");
    }
    expect(renderToStaticMarkup(<ReferralBaseline baseline={undefined} />)).toContain("Referral evidence unavailable");
  });
  beforeEach(() => {
    mocks.admin = true;
    mocks.dev = false;
    mocks.error = false;
    mocks.enabled = [];
    vi.clearAllMocks();
  });
  it("preserves exact minor amounts beyond Number precision and rejects lossy inputs", () => {
    expect(toMinor("9999999999999.99")).toBe("999999999999999");
    expect(toMinor("0.01")).toBe("1");
    expect(revenueMoney("9999999999999990", "KES")).toBe(
      "KES 99,999,999,999,999.90",
    );
    expect(revenueMoney("-1", "USD")).toBe("USD -0.01");
    expect(revenueMoney(null, "KES")).toBe("Unavailable");
    for (const input of ["1e5", "1.001", "-1", "12,000", "", "Infinity"])
      expect(() => toMinor(input)).toThrow();
  });
  it("denies non-admin and preview sessions and disables all their queries", () => {
    mocks.admin = false;
    expect(renderToStaticMarkup(<SalesRevenue />)).toContain(
      "real SUPER_ADMIN session",
    );
    expect(mocks.enabled.every((v) => !v)).toBe(true);
    mocks.admin = true;
    mocks.dev = true;
    mocks.enabled = [];
    expect(renderToStaticMarkup(<SalesRevenue />)).not.toContain("New target");
    expect(mocks.enabled.every((v) => !v)).toBe(true);
  });
  it("shows retry feedback for disabled service without fabricated metrics", () => {
    mocks.error = true;
    const html = renderToStaticMarkup(<SalesRevenue />);
    expect(html).toContain("SALES_ANALYTICS is disabled");
    expect(html).toContain("Retry revenue");
    expect(html).not.toContain("KES 0.00");
  });
  it("displays a single shared credit, the remaining cash and unavailable evidence distinctly", () => {
    const cash = { amountMinor: "9007199254740992", count: 2 };
    const assigned = { amountMinor: "9007199254740991", count: 1 };
    const html = renderToStaticMarkup(<CashAllocation data={{
      currency: "KES", cash, allocation: {
        assigned, unassigned: { amountMinor: "1", count: 1 }, other: { amountMinor: "0", count: 0 },
        credits: [{ agent: "SALES_OUTREACH", team: "east-region", ...assigned }],
      },
    }} />);
    expect(html).toContain("KES 90,071,992,547,409.92");
    expect(html).toContain("KES 0.01");
    expect(html.match(/east-region/g)).toHaveLength(1);
    expect(html.match(/SALES OUTREACH/g)).toHaveLength(1);
    const missing = renderToStaticMarkup(<CashAllocation data={{ currency: "KES", cash, allocation: null }} />);
    expect(missing).toContain("Allocation unavailable");
    expect(missing).not.toContain("KES 0.00");
  });
  it("keeps attribution review opt-in and out of preview or delegated sessions", async () => {
    expect(renderToStaticMarkup(<AttributionReconciliation />)).toContain("Review claims");
    mocks.dev = true;
    expect(renderToStaticMarkup(<AttributionReconciliation />)).toBe("");
    mocks.dev = false;
    mocks.admin = false;
    expect(renderToStaticMarkup(<AttributionReconciliation />)).toBe("");
    expect(mocks.enabled.every(v => !v)).toBe(true);
    await revenueClient.reconcileClaims("a".repeat(24), "b".repeat(24));
    expect(mocks.api).toHaveBeenLastCalledWith(
      "/sales/success/revenue/attribution-reconciliation?organizationId=" + "a".repeat(24) + "&after=" + "b".repeat(24),
    );
  });
  it("shows missing historical inventory and scoped references without claiming payment failure", () => {
    const html = renderToStaticMarkup(<AttributionResults data={{
      asOf: "2026-12-21T00:00:00Z", reviewCount: 1, nextCursor: null,
      items: [{ claimId: "claim", organizationId: "owner", milestone: "ONBOARDING_COMPLETED",
        observedAt: null, status: "REVIEW_REQUIRED", issues: ["HISTORICAL_INVENTORY_UNAVAILABLE"],
        invoiceId: "invoice", billingEventId: null }],
    }} />);
    expect(html).toContain("No unit inventory snapshot");
    expect(html).toContain("Review required");
    expect(html).toContain("Unavailable");
    expect(html).not.toContain("Payment failed");
  });
  it("separates unavailable actuals and forecast estimates and escapes untrusted content", () => {
    const html = renderToStaticMarkup(<RevenueTargetResult detail={detail} />);
    expect(html).toContain("Actual: Unavailable");
    expect(html).toContain("Attainment unavailable");
    expect(html).toContain("Administrator forecast");
    expect(html).toContain("KES 600,000.00");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&lt;b&gt;");
    expect(html).toContain("Actual monetary pipeline coverage is unavailable");
  });
  it("does not seed example quotas and exposes labeled auditable form controls", () => {
    const html = renderToStaticMarkup(
      <SalesRevenueTargetForm saved={async () => {}} />,
    );
    expect(html).toContain("Base quota (currency units)");
    expect(html).not.toContain("500000");
    expect(html).toContain("Reason for this target or revision");
    expect(html).toContain("dual-channel");
  });
  it("uses authenticated revenue routes and transmits exact amounts and revisions", async () => {
    await revenueClient.create({
      commandId: "command",
      policy: detail.target.policy,
      reason: "Reviewed target evidence",
    });
    expect(mocks.api).toHaveBeenLastCalledWith(
      "/sales/success/revenue/targets",
      expect.objectContaining({
        method: "POST",
        body: expect.stringContaining('"baselineMinor":"50000000"'),
      }),
    );
    await revenueClient.update("target", {
      revision: 2,
      policy: detail.target.policy,
      reason: "Revised commercial assumptions",
    });
    expect(mocks.api).toHaveBeenLastCalledWith(
      "/sales/success/revenue/targets/target",
      expect.objectContaining({
        method: "PATCH",
        body: expect.stringContaining('"revision":2'),
      }),
    );
  });
  it("gates history queries and renders explicit incomplete evidence with safe exact amounts", async () => {
    mocks.dev = true;
    expect(renderToStaticMarkup(<SalesRevenueHistory />)).toBe("");
    expect(mocks.enabled.every((v) => !v)).toBe(true);
    const data: RevenueHistory = {
      asOf: "2026-11-06",
      currency: "KES",
      timeZone: "Africa/Nairobi",
      sourceCount: 1,
      autonomousInterventionsEnabled: false,
      agentRestriction: "Read-only evidence",
      definition: "First verified activation month",
      bridges: [
        {
          month: "2026-01",
          complete: false,
          reasons: ["MISSING_PROVIDER_PROOF"],
          openingMinor: null,
          newMinor: null,
          reactivationMinor: null,
          expansionMinor: null,
          contractionMinor: null,
          churnedMinor: null,
          closingMinor: null,
          reconciled: false,
        },
      ],
      retentionChecks: [{
        month: "2026-01", reconciled: false, openingCustomers: null, newCustomers: null,
        reactivatedCustomers: null, churnedCustomers: null, closingCustomers: null,
        earlierCohortsMinor: null, selectedCohortsMinor: null, closingMinor: null,
      }],
      cohorts: [
        {
          cohortMonth: "2026-01",
          month: "2026-01",
          complete: false,
          reasons: ["MISSING_PROVIDER_PROOF"],
          customers: null,
          retainedCustomers: null,
          lostCustomers: null,
          grossRetainedMinor: null,
          lostMinor: null,
          aboveBaselineMinor: null,
          baselineMinor: null,
          retainedMinor: null,
          customerRetentionPercent: null,
          grossRevenueRetentionPercent: null,
          netRevenueRetentionPercent: null,
        },
      ],
      reconciliation: {
        counts: { MISSING_PROVIDER_PROOF: 1 },
        issues: [{ code: "<script>bad</script>" }],
        issueCount: 1,
        issueLimit: 100,
        sourceLimit: 10000,
        truncated: false,
        providerCompleteness: "NOT_CERTIFIED",
        historyMutated: false,
      },
    };
    const html = renderToStaticMarkup(<RevenueHistoryResults data={data} />);
    expect(html).toContain("Unavailable");
    expect(html).toContain("missing provider proof");
    expect(html).not.toContain("KES 0.00");
    expect(html).not.toContain("<script>");
    expect(html).toContain('tabindex="0"');
    expect(html).toContain("Provider completeness is not certified");
    expect(html).toContain("Monthly retention checks");
    expect(html).not.toContain("0 active");
    expect(html).toContain("Gross retained MRR");
    const checked = renderToStaticMarkup(<RevenueHistoryResults data={{
      ...data,
      sourceCount: 2,
      bridges: [{
        month: "2026-01", complete: true, reconciled: true, reasons: [],
        openingMinor: "9007199254740993", closingMinor: "9007199254740994",
        newMinor: "1", reactivationMinor: "0", contractionMinor: "0", expansionMinor: "0", churnedMinor: "0",
      }],
      retentionChecks: [{
        month: "2026-01", reconciled: true, openingCustomers: 1, newCustomers: 1,
        reactivatedCustomers: 0, churnedCustomers: 0, closingCustomers: 2,
        earlierCohortsMinor: "9007199254740993", selectedCohortsMinor: "1", closingMinor: "9007199254740994",
      }],
      cohorts: [{
        cohortMonth: "2026-01", month: "2026-01", complete: true, reasons: [],
        customers: 1, retainedCustomers: 1, lostCustomers: 0, baselineMinor: "1",
        retainedMinor: "1", grossRetainedMinor: "1", lostMinor: "0", aboveBaselineMinor: "0",
        customerRetentionPercent: "100.00", grossRevenueRetentionPercent: "100.00", netRevenueRetentionPercent: "100.00",
      }],
    }} />);
    expect(checked).toContain("2 active · KES 90,071,992,547,409.94");
    expect(checked).toContain("Before selected range");
    expect(checked).toContain("KES 90,071,992,547,409.93");
    expect(checked).toContain("KES 0.01");
    await revenueClient.history({
      from: "2026-01",
      to: "2026-02",
      currency: "KES",
    });
    expect(mocks.api).toHaveBeenLastCalledWith(
      "/sales/success/revenue/history?from=2026-01&to=2026-02&currency=KES",
    );
    await revenueClient.movements("KES", 2);
    expect(mocks.api).toHaveBeenLastCalledWith(
      "/sales/success/revenue/movements?currency=KES&page=2",
    );
    await revenueClient.movementSource("source");
    expect(mocks.api).toHaveBeenLastCalledWith(
      "/sales/success/revenue/movements/source",
    );
  });
  it("renders source dates and unknown baselines without floating point or raw provider payloads", () => {
    const data: MovementSource = {
      event: {
        _id: "event",
        organizationId: "org",
        subscriptionId: "sub",
        sequence: 1,
        kind: "RENEWAL",
        currency: "KES",
        effectiveAt: "2026-01-01",
        recordedAt: "2026-01-02",
        previousMinor: null,
        newMinor: "9007199254740993",
        sourceKind: "VERIFIED_PAYMENT",
        sourceReference: "<script>reference</script>",
        completeFromStart: false,
        gaps: ["OPENING_HISTORY_MISSING"],
      },
      invoice: null,
      proof: null,
      webhook: null,
    };
    const html = renderToStaticMarkup(<RevenueMovementSource data={data} />);
    expect(html).toContain("KES 90,071,992,547,409.93");
    expect(html).toContain("Unavailable");
    expect(html).toContain("opening history missing");
    expect(html).not.toContain("<script>");
    expect(html).toContain("2026-01-02");
  });
});

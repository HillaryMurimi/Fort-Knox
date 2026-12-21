export interface MovementEvidence {
  id: string;
  organizationId: string;
  subscriptionId: string;
  sequence: number;
  kind: string;
  currency: string;
  effectiveAt: string;
  recordedAt: string;
  previousMinor: string | null;
  newMinor: string;
  paidThrough?: string;
  completeFromStart: boolean;
  gaps: string[];
  sourceKey: string;
  sourceKind: string;
  sourceReference: string;
  invoiceId?: string;
  contractId?: string;
  billingEventId?: string;
  webhookEventId?: string;
  previousEventId?: string;
}
export interface EvidenceGap {
  code: string;
  organizationId?: string;
  sourceId?: string;
  effectiveAt?: string;
}
export const monthStart = (month: string) =>
  new Date(`${month}-01T00:00:00+03:00`);
export function nextMonth(month: string, offset = 1) {
  const [year, m] = month.split("-").map(Number);
  return new Date(Date.UTC(year!, m! - 1 + offset, 1))
    .toISOString()
    .slice(0, 7);
}
const amount = (value: string) => {
  if (typeof value !== "string" || !/^(0|[1-9][0-9]{0,29})$/.test(value))
    throw new Error("INVALID_MOVEMENT_MONEY");
  return BigInt(value);
};
const percent = (n: bigint, d: bigint) =>
  d === 0n
    ? null
    : `${(n * 10000n) / d / 100n}.${String(((n * 10000n) / d) % 100n).padStart(2, "0")}`;
function stateAt(events: MovementEvidence[], at: number) {
  return events.filter((e) => Date.parse(e.effectiveAt) < at).at(-1);
}
function streamGaps(events: MovementEvidence[], at: number): string[] {
  const observed = events.filter((e) => Date.parse(e.effectiveAt) < at);
  if (!observed.length) return [];
  const reasons = new Set<string>();
  let prior: MovementEvidence | undefined;
  for (const e of observed) {
    if (!e.completeFromStart || e.previousMinor === null)
      reasons.add("OPENING_HISTORY_MISSING");
    e.gaps.forEach((g) => reasons.add(g));
    if (
      e.sequence !== (prior?.sequence ?? 0) + 1 ||
      (prior &&
        (e.previousMinor !== prior.newMinor ||
          e.subscriptionId !== prior.subscriptionId ||
          e.currency !== prior.currency ||
          Date.parse(e.effectiveAt) <= Date.parse(prior.effectiveAt)))
    )
      reasons.add("MOVEMENT_CHAIN_INVALID");
    if (prior ? e.previousEventId !== prior.id : !!e.previousEventId)
      reasons.add("MOVEMENT_LINK_INVALID");
    if (!prior && (e.kind !== "ACTIVATION" || e.previousMinor !== "0"))
      reasons.add("OPENING_HISTORY_MISSING");
    if (
      e.sourceKind === "PAID_TERM_BOUNDARY" &&
      Date.parse(prior?.paidThrough ?? "") !== Date.parse(e.effectiveAt)
    )
      reasons.add("PAID_TERM_BOUNDARY_CONFLICT");
    if (
      prior &&
      prior.newMinor !== "0" &&
      Date.parse(prior.paidThrough ?? "") < Date.parse(e.effectiveAt)
    ) {
      reasons.add("PAID_TERM_BOUNDARY_UNRECORDED");
      reasons.add("PAID_TERM_GAP");
    }
    if (
      e.newMinor !== "0" &&
      !(Date.parse(e.paidThrough ?? "") > Date.parse(e.effectiveAt))
    )
      reasons.add("PAID_TERM_INVALID");
    try {
      const before = amount(e.previousMinor ?? "0"),
        after = amount(e.newMinor);
      if (
        (e.kind === "ACTIVATION" && prior) ||
        (e.kind === "REACTIVATION" && !prior) ||
        (["RENEWAL", "CONTRACTION", "EXPANSION"].includes(e.kind) &&
          before === 0n) ||
        ![
          "ACTIVATION",
          "REACTIVATION",
          "RENEWAL",
          "CONTRACTION",
          "EXPANSION",
          "CANCELLATION",
          "EXPIRATION",
        ].includes(e.kind)
      )
        reasons.add("MOVEMENT_TRANSITION_INVALID");
      if (after === 0n && !["CANCELLATION", "EXPIRATION"].includes(e.kind))
        reasons.add("NONPOSITIVE_RECURRING_VALUE");
      if (
        (["CANCELLATION", "EXPIRATION"].includes(e.kind) && after !== 0n) ||
        (e.kind === "EXPANSION" && after <= before) ||
        (e.kind === "CONTRACTION" && after >= before) ||
        (e.kind === "RENEWAL" && after !== before) ||
        (["ACTIVATION", "REACTIVATION"].includes(e.kind) && before !== 0n)
      )
        reasons.add("MOVEMENT_AMOUNT_INVALID");
    } catch {
      reasons.add("MOVEMENT_AMOUNT_INVALID");
    }
    prior = e;
  }
  if (
    prior?.newMinor !== "0" &&
    (!prior?.paidThrough || Date.parse(prior.paidThrough) < at)
  )
    reasons.add("PAID_TERM_BOUNDARY_UNRECORDED");
  return [...reasons];
}

function emptyCohort() {
  return {
    customers: 0,
    retainedCustomers: 0,
    lostCustomers: 0,
    baseline: 0n,
    retained: 0n,
    gross: 0n,
    lost: 0n,
    excess: 0n,
  };
}
type Cohort = ReturnType<typeof emptyCohort>;

// Compare each organization to its own activation value before aggregating.
// A larger account's expansion must never offset another account's losses in GRR.
function addMember(group: Cohort, initial: bigint, current: bigint) {
  group.customers++;
  if (current > 0n) group.retainedCustomers++;
  else group.lostCustomers++;
  group.baseline += initial;
  group.retained += current;
  group.gross += current < initial ? current : initial;
  if (current < initial) group.lost += initial - current;
  else group.excess += current - initial;
}

function cohortResult(
  cohortMonth: string,
  month: string,
  group: Cohort | undefined,
  issues: string[],
) {
  const reasons = [...issues];
  if (!group && !reasons.length) reasons.push("NO_VERIFIED_COHORT");
  const verified = reasons.length ? undefined : group;
  return {
    cohortMonth,
    month,
    complete: !!verified,
    reasons,
    customers: verified?.customers ?? null,
    retainedCustomers: verified?.retainedCustomers ?? null,
    lostCustomers: verified?.lostCustomers ?? null,
    baselineMinor: verified?.baseline.toString() ?? null,
    retainedMinor: verified?.retained.toString() ?? null,
    grossRetainedMinor: verified?.gross.toString() ?? null,
    lostMinor: verified?.lost.toString() ?? null,
    aboveBaselineMinor: verified?.excess.toString() ?? null,
    customerRetentionPercent: verified
      ? percent(BigInt(verified.retainedCustomers), BigInt(verified.customers))
      : null,
    grossRevenueRetentionPercent: verified
      ? percent(verified.gross, verified.baseline)
      : null,
    netRevenueRetentionPercent: verified
      ? percent(verified.retained, verified.baseline)
      : null,
  };
}

/** Exact, deterministic read model; no catalog, forecast or current-price inference. */
export function deriveRevenueHistory(
  events: MovementEvidence[],
  gaps: EvidenceGap[],
  from: string,
  to: string,
  currency: string,
  now: Date,
  truncated = false,
) {
  const streams = new Map<string, MovementEvidence[]>();
  const observed = events
    .filter(
      (e) =>
        e.currency === currency && Date.parse(e.recordedAt) <= now.getTime(),
    )
    .sort((a, b) => a.sequence - b.sequence);
  for (const event of observed) {
    const stream = streams.get(event.organizationId);
    if (stream) stream.push(event);
    else streams.set(event.organizationId, [event]);
  }

  const months: string[] = [];
  for (let m = from; m <= to && months.length < 24; m = nextMonth(m))
    months.push(m);
  const periods = months.map((month) => {
    const start = monthStart(month).getTime(),
      end = monthStart(nextMonth(month)).getTime();
    // A missing organization may belong to any cohort. Publishing only
    // surviving members would silently change the original denominator.
    const reasons = new Set(
      gaps
        .filter((g) => !g.effectiveAt || !(Date.parse(g.effectiveAt) >= end))
        .map((g) => g.code),
    );
    if (end > now.getTime()) reasons.add("PERIOD_NOT_CLOSED");
    if (truncated) reasons.add("SOURCE_LIMIT_EXCEEDED");
    if (!observed.length) reasons.add("NO_LEDGER_BASELINE");
    if (!observed.some((e) => Date.parse(e.effectiveAt) < end))
      reasons.add("PERIOD_BEFORE_LEDGER_COVERAGE");
    if (observed.some((e) => !Number.isFinite(Date.parse(e.effectiveAt))))
      reasons.add("MOVEMENT_DATE_INVALID");

    let opening = 0n,
      closing = 0n,
      fresh = 0n,
      reactivation = 0n,
      expansion = 0n,
      contraction = 0n,
      churn = 0n;
    let openingCustomers = 0,
      newCustomers = 0,
      reactivatedCustomers = 0,
      churnedCustomers = 0,
      closingCustomers = 0;
    const groups = new Map<string, Cohort>();
    for (const stream of streams.values()) {
      streamGaps(stream, end).forEach((r) => reasons.add(r));
      const first = stream[0];
      if (reasons.size || !first || Date.parse(first.effectiveAt) >= end)
        continue;
      const initial = amount(first.newMinor);
      const prior = amount(stateAt(stream, start)?.newMinor ?? "0");
      const current = amount(stateAt(stream, end)?.newMinor ?? "0");
      opening += prior;
      closing += current;
      if (prior > 0n) openingCustomers++;
      if (current > 0n) closingCustomers++;
      const activationMonth = new Date(
        Date.parse(first.effectiveAt) + 3 * 3600000,
      )
        .toISOString()
        .slice(0, 7);
      const group = groups.get(activationMonth) ?? emptyCohort();
      addMember(group, initial, current);
      groups.set(activationMonth, group);

      for (const e of stream) {
        const at = Date.parse(e.effectiveAt);
        if (at < start || at >= end) continue;
        const before = amount(e.previousMinor ?? "0"),
          after = amount(e.newMinor);
        switch (e.kind) {
          case "ACTIVATION":
            fresh += after;
            newCustomers++;
            break;
          case "REACTIVATION":
            reactivation += after;
            reactivatedCustomers++;
            break;
          case "EXPANSION":
            expansion += after - before;
            break;
          case "CONTRACTION":
            contraction += before - after;
            break;
          case "CANCELLATION":
          case "EXPIRATION":
            churn += before;
            if (before > 0n) churnedCustomers++;
            break;
        }
      }
    }
    let earlier = 0n,
      selected = 0n,
      retainedCustomers = 0;
    if (!reasons.size) {
      if (
        opening + fresh + reactivation + expansion - contraction - churn !==
        closing
      )
        reasons.add("BRIDGE_DOES_NOT_RECONCILE");
      for (const [activation, group] of groups) {
        if (activation < from) earlier += group.retained;
        else selected += group.retained;
        retainedCustomers += group.retainedCustomers;
        if (
          group.retainedCustomers + group.lostCustomers !== group.customers ||
          group.baseline - group.lost !== group.gross ||
          group.gross + group.excess !== group.retained
        )
          reasons.add("COHORT_DOES_NOT_RECONCILE");
      }
      if (
        (groups.get(month)?.baseline ?? 0n) !== fresh ||
        (groups.get(month)?.customers ?? 0) !== newCustomers ||
        earlier + selected !== closing ||
        retainedCustomers !== closingCustomers ||
        openingCustomers +
          newCustomers +
          reactivatedCustomers -
          churnedCustomers !==
          closingCustomers
      )
        reasons.add("COHORT_DOES_NOT_RECONCILE");
    }
    const complete = reasons.size === 0;
    const bridge = {
      month,
      complete,
      reasons: [...reasons],
      openingMinor: complete ? String(opening) : null,
      newMinor: complete ? String(fresh) : null,
      reactivationMinor: complete ? String(reactivation) : null,
      expansionMinor: complete ? String(expansion) : null,
      contractionMinor: complete ? String(contraction) : null,
      churnedMinor: complete ? String(churn) : null,
      closingMinor: complete ? String(closing) : null,
      reconciled: complete,
    };
    return {
      bridge,
      groups,
      check: {
        month,
        reconciled: complete,
        openingCustomers: complete ? openingCustomers : null,
        newCustomers: complete ? newCustomers : null,
        reactivatedCustomers: complete ? reactivatedCustomers : null,
        churnedCustomers: complete ? churnedCustomers : null,
        closingCustomers: complete ? closingCustomers : null,
        earlierCohortsMinor: complete ? String(earlier) : null,
        selectedCohortsMinor: complete ? String(selected) : null,
        closingMinor: bridge.closingMinor,
      },
    };
  });
  const cohorts = months.flatMap((cohortMonth, i) =>
    periods
      .slice(i)
      .map(({ bridge, groups }) =>
        cohortResult(
          cohortMonth,
          bridge.month,
          groups.get(cohortMonth),
          bridge.reasons,
        ),
      ),
  );
  return {
    bridges: periods.map((p) => p.bridge),
    retentionChecks: periods.map((p) => p.check),
    cohorts,
    currency,
    timeZone: "Africa/Nairobi",
    asOf: now.toISOString(),
    definition:
      "Cohort = organization first verified activation month; baseline = first paid monthly recurring value. Retention is measured immediately before each Nairobi calendar month end. Reactivated customers count as retained at that boundary; expansion is capped per customer for gross retention. Percentages truncate to two decimals.",
    autonomousInterventionsEnabled: false as const,
    agentRestriction:
      "Read-only analytical evidence. Autonomous financial interventions and customer contact are not authorized by this report.",
  };
}

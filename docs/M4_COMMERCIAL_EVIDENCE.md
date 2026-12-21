# M4 commercial conversion evidence

First M4 increment, 2026-11-26. This closes a provider-proof discrepancy between
Customer 360, acquisition reporting and the existing Revenue projection. It does
not complete all M4 attribution/retention acceptance or authorize deployment.

## Discovery and contract

The customer monitor and acquisition funnel previously accepted a PAID invoice,
provider reference, matching signed contract/subscription and onboarding marker
without a matching processed BillingEvent. Attribution, lifecycle advancement
and follow-up source selection consumed that weaker result. Historical flags
could therefore be described as verified conversions despite missing proof.

The existing customer-evidence repository now reuses Revenue's invoicePipeline
provider-event join. Qualifying payment requires:

- LIVE organization dataset, not the platform demonstration dataset.
- PAYSTACK PAID invoice with nonempty reference, actual paidAt no later than observation,
  three-letter currency, safe nonnegative integer totalMinor and numeric amountPaid.
- A PROCESSED INVOICE_PAID BillingEvent matching organization, provider and reference.
- Decimal comparison of paid major value times 100 against totalMinor; rounding
  cannot turn a fractional-cent underpayment into settlement.
- The organization's linked SIGNED contract and linked subscription must match
  the invoice in the same organization. An onboarding payment marker must exist
  and must not be in the future.

The raw subscription status remains visible. New subscriptionActive means the
payment qualifies, organization and onboarding are ACTIVE, subscription is ACTIVE,
and currentPeriodEnd is after observation. A stale ACTIVE enum is insufficient.
This is a reporting predicate, not a new access or entitlement decision.

## Existing consumer integration

Customer onboarding API adds paymentEvidenceStatus (VERIFIED, INCOMPLETE,
NOT_PAID) and subscriptionActive. INCOMPLETE means a paid invoice or payment
marker exists without the complete chain; it is not evidence of nonpayment.
Customer 360 explains this state and asks the operator to review billing before
treating it as a conversion or requesting payment again. verificationEvidence
retains the invoice's paidAt and matching billingEventId rather than substituting
the onboarding projection timestamp.

Acquisition reporting uses the same evidence stages, excludes synthetic
organizations, and requires current organization/onboarding state for active-paid
MRR. Existing source cohorts, pagination, permission checks and cash/recurring
distinctions remain intact. A historical activation timestamp is not current access.

New attribution milestones retain optional billingEventId alongside existing
invoice/contract/subscription references. Payment time comes from the paid invoice.
All milestones still inherit the frozen registration cohort and use the existing
unique organization/milestone index. Replay never creates another conversion.
New activation/completed-onboarding claims require subscriptionActive; completion
also requires all expected units. Prior milestone evidence is not rewritten when
current access expires, and no historical missing proof is silently backfilled.

Lifecycle promotion and subscription-activation follow-up sources use the same
active-term predicate. Incomplete payment evidence cannot generate a checkout-
incomplete or attention-flag payment-failure follow-up source. Signed recurring
failure events keep their independent existing verification. No consent, review,
suppression, spending or delivery gate is relaxed; no live communications run.

## Persistence, authorization and rollout

Only additive optional SalesAttribution.billingEventId is stored. No new
collection, index, migration, environment variable or credential is required.
Existing conversion indexes and platform switches still govern projection.
Reads remain behind current customer permissions or platform-admin authority;
controllers and provider adapters are unchanged. Financial source records remain
read-only. Existing audited service entry points retain their audit behavior.

Deploy matching API/worker versions only with separate approval. No owner database
or service switch was changed. Previously optimistic metrics may decrease when
proof is missing; investigate records through existing billing reconciliation,
never edit invoices or create fabricated provider events to restore a metric.

## Acceptance and remaining M4 work

Regression tests cover missing/foreign/failed/provider-mismatched proof, reference
mismatch, missing exact totals, unsafe integers, cent/fractional-cent underpayment,
future timestamps, foreign contract/subscription, demo exclusion, current expiry,
retained historical milestones, replay, and no financial mutation. The actual
signed-checkout and portfolio-import journey checks the monitor and deduplicated
attribution, including rejection of premature onboarding completion. Browser
verification renders incomplete evidence at 320/390 widths in both themes.

The first delivery report records executed checks and hosted acceptance.
Historical claim review is described below. Remaining M4 work includes exclusive
agent/team monetary allocation, cross-currency conservation of attribution totals,
and retention baseline/cohort verification across complete source histories. The
existing M2 ledger/cohorts and M3 source qualification remain authoritative; this
increment neither invents historical evidence nor claims causal campaign revenue,
live provider completeness, profitability or autonomous financial authority.

## Historical claim review (2026-12-21)

In Revenue, a platform administrator can select **Review claims** under
**Conversion evidence**. Leave the organization field empty to review eligible
organizations together, or enter the 24-character organization ID. This
inspection covers all dates and currencies independently of the movement chart.
The count refers only to the visible page. Expand **Source references** to
compare the claim with its invoice and processed billing event. A missing
reference stays unavailable.

The service requires a real platform administrator and SALES_ANALYTICS. The
SALES_ATTRIBUTION switch still controls new projections. Review reads existing
records only, even when projection is paused. Each page is one snapshot read
with a 15-second query budget. It uses descending ObjectId order and a cursor
for the next 20 claims. The next page takes a fresh snapshot. The query joins
the LIVE organization before pagination and limits expensive source lookups
to 21 candidates. Claims without a resolvable LIVE organization are excluded.
No database schema, index, credentials or worker changes are needed.

The review checks consistency against the original REGISTERED row. It compares
status, reason, lead, journey, first and last campaign, credited campaign and
ordered tracking links. It does not replay campaign eligibility against current
contact details or assert that a campaign caused a purchase.

- PAYMENT_VERIFIED requires a date matching the invoice payment time, an
  organization-scoped signed contract and Paystack subscription, exact invoice
  evidence, and the retained processed billing event. Invoice, contract, currency
  and integer total must agree with the retained settlement details. A missing
  billingEventId remains flagged even if a matching provider reference exists
  today. Payment and processing must be evidenced by the observation date.
- SUBSCRIPTION_ACTIVATED additionally requires the corresponding first LIVE
  activation movement with no gaps, a matching source, currency and monthly
  snapshot, and effective and recorded dates no later than observation.
  A later expiry does not invalidate an earlier activation.
- ONBOARDING_COMPLETED receives the same source checks and always reports
  HISTORICAL_INVENTORY_UNAVAILABLE. These attribution records do not retain a
  dated unit inventory snapshot. Today's units cannot prove prior completion.

MATCHED means the retained sources agree within these limits. REVIEW_REQUIRED
means inspect the listed gaps. Neither result changes billing, entitlement,
campaign credit, customer contact eligibility or agent authority. Only the
review audit is written. This report neither totals currencies nor reallocates
money. Exclusive allocation and cohort conservation remain separate work.

## Exclusive acquisition cash (2026-12-21)

Revenue now reports one assignment per qualifying acquisition payment. The
agent and optional team describe the same receipt. Summing the two target
views would double count it. This measures acquisition credit under an
explicit rule. It does not establish causality, compensation or commission.

### Operator workflow

1. When creating a campaign, optionally enter the team reference used by a
   collected-cash target. Start the code with a lowercase ASCII letter and use
   up to 48 lowercase letters, digits, underscores or hyphens. This is a
   reporting label. It confers no membership or access. Omitting the code
   from a draft replacement clears it.
2. Review the team and campaign agent before approval. A team change invalidates
   a pending approval. A campaign without a team preserves its prior approval
   hash format and can earn agent-only credit.
3. In Revenue, choose the Nairobi reporting period and currency. Compare
   assigned and unallocated payments to gross collections. Review a collected-
   cash target by exact agent key or team code. Empty matches stay unavailable.
   The existing conversion review explains payment and cohort gaps. Matching
   payment proof alone does not establish credit for an invitation.

### Evidence and conservation

The existing consent, identity and campaign checks select the last eligible
touch, with touch position breaking ties. The projector records the winning
link, agent and optional approved team at first registration and copies those
values to later claims on insert. Replaying the projection does not repair
legacy registrations, assign a new winner or edit billing records.

The gross-cash aggregate and allocation share one LIVE snapshot, currency,
date range and optional campaign filter. Each qualifying invoice can join
only its own organization's retained PAYMENT_VERIFIED claim for that exact
invoice. Reconciliation reuses the historical review checks for the
registration, signed contract, subscription and processed event, including
timestamps and exact settlement amounts. The selected link must appear in
the retained evidence and agree with the canonical lead, campaign and agent.
Missing links, merged identities with a different link lead, absent proof,
legacy records and later invoices without their own acquisition claim stay
unallocated. No credit is inferred from activity, current staffing or forecasts.

The API sums minor units as integers. Assigned plus unallocated equals the
selected gross cash for amounts and receipt counts. Up to 20 agent/team rows
are visible, ordered by receipt count. The other subtotal preserves the rest.
Targets use every row before presentation limits. Above 1,000 candidate claims,
or on conflicting duplicate acquisitions or impossible totals, allocation is
unavailable. Shorten the date range. The 15-second aggregate budget still
applies. Audit metadata records the rule and totals for overview reads and
the target revision and actual for detail reads.

Renewals, recurring snapshots, recognized revenue and retention have no agent
or team allocation. No historical data repair, invoice updates, new provider
calls, live activation or autonomous decisions are part of this increment.

## Retention conservation (2026-12-21)

The fourth increment verifies [retention baselines and conservation](SUBSCRIPTION_REVENUE_HISTORY.md#m4-retention-verification-2026-12-21)
using the subscription movement ledger. Acquisition credit is independent of
cohort membership. Reassigning sales activity cannot change retention.
Historical onboarding inventory, unsupported attribution, provider completeness
and live readiness retain the limits described above.

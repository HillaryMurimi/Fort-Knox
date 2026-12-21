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

The delivery report records executed checks and exact hosted acceptance. Remaining
M4 work includes explicit reconciliation of legacy attribution claims, exclusive
agent/team monetary allocation, cross-currency conservation of attribution totals,
and retention baseline/cohort verification across complete source histories. The
existing M2 ledger/cohorts and M3 source qualification remain authoritative; this
increment neither invents historical evidence nor claims causal campaign revenue,
live provider completeness, profitability or autonomous financial authority.

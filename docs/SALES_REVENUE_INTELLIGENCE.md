# Revenue intelligence and target governance

M2 first delivery, 2026-11-04. This extends the existing sales runtime, CRM and Platform Business Intelligence. Historical movement and retention foundations were added on 2026-11-06; see [Subscription revenue history](SUBSCRIPTION_REVENUE_HISTORY.md). The Revenue Supervisor, retention agent and full revenue-growth roadmap remain incomplete.

## Functioning journey

With SALES_ANALYTICS enabled, a real SUPER_ADMIN opens Sales & Customer Success → Revenue. Select a currency and up to 366 days in Africa/Nairobi. Review gross qualifying receipts, daily cash, current MRR/ARR, top 20 campaign contributions, current CRM statuses and agent execution outcomes. Data is fetched from the authenticated backend; there is no preview finance dataset in this screen.

Create monthly, quarterly or annual targets with an explicit baseline, metric, currency, scope and pipeline assumption. No quota is seeded. Review base, 3×, 7× and 10× attainment. Optional forecasts require documented assumptions and are always labeled administrator estimates. Revisions require a reason and preserve before/after policies in the audit trail. The screen shows the latest 20 audit entries and paginates targets at 20 per page.

## Evidence contract

- Gross cash: only LIVE-dataset PAYSTACK invoices with safe integer totalMinor, PAID status, paidAt at or before observation, matching processed INVOICE_PAID billing event (provider/reference/organization), sufficient recorded amountPaid, and a SIGNED contract in the same organization. Activation invoices use contractId; newly retained renewal snapshots use protected originContractId. Mutable metadata.originContractId is not qualifying evidence. Aggregation uses decimal sums and returns minor-unit strings. Cash uses the invoice total, not overpayment, net settlement or recognized revenue.
- Current MRR: active organization and subscription, unexpired currentPeriodEnd, active onboarding when present, integer commercialSnapshot.monthlyMinor and matching currency, plus qualifying paid proof for that subscription. Group once per organization so additional receipts do not multiply MRR. Catalog prices are never substituted. ARR is exactly 12 × current MRR; it is not annual collected cash or a forecast.
- Cash intervals include the chosen start and end calendar dates, with the end capped at observation time. MRR/ARR are current snapshots regardless of the selected cash period. Past recurring targets remain unavailable until their attribution semantics are explicitly connected to the evidence-qualified historical bridge. Future targets have no actuals yet.
- Currency selection is exact. No FX conversion or combined cross-currency total is provided.
- Campaign credit uses the persisted REGISTERED/ATTRIBUTED cohort. Unattributed qualifying cash remains in company totals. Campaign targets filter by that cohort. Agent/team targets can be planned but monetary actuals are unavailable until exclusive audited attribution exists.
- CRM leads are canonical records created in the chosen interval, grouped by their current stage/qualification. Meetings use startsAt; messages use providerAcceptedAt; runs, approvals and assistance use createdAt. Operational counts always cover all retained CRM records, even when API financials are campaign-filtered. They are not a cohort conversion funnel. Reply counts are correlated messages, not unique engaged people. Current delivery status can differ from historical status.
- Agent/message costs are configured micro-USD estimates, not accounting expenses. Unknown agent costs are counted explicitly. No costs are subtracted from another currency's revenue.

Zero means no qualifying evidence. It does not certify provider completeness. Legacy renewals lacking totalMinor/protected contract evidence are excluded, including older contract-based renewals with metadata-only links. No historical records are rewritten. Missing recurring snapshots are excluded. Refunds, provider fees, taxes, recognized revenue, bookings, actual monetary pipeline coverage, CAC, LTV and profitability remain unavailable. Historical MRR bridges and verified activation retention are available separately only for complete evidence-qualified periods; never backfill them from today's prices.

## API and storage

All paths are under `/api/v1/sales/success/revenue` and are documented in generated OpenAPI:

- GET `/`: from/to ISO dates, currency, optional campaignId; financial evidence, operational groups, advisory growth readiness, limitations and unavailable metrics.
- GET `/targets?page=1`: bounded target list.
- POST `/targets`: UUID commandId, validated policy, reason. Retries with the same command/payload resolve to one target; changed payload with reused command returns conflict.
- GET `/targets/:targetId`: evaluated actuals, planning levels, forecast, limitations and latest audit history.
- PATCH `/targets/:targetId`: expected revision, full policy, reason; stale revision returns conflict.

SalesRevenueTarget is platform-owned, not organization-owned. Monetary policies use validated decimal integer strings (up to 15 digits), not floating amounts. requestedBy + commandId has a unique index. Updates and audit snapshots share a MongoDB transaction. Source billing records are read-only. Repository methods encapsulate target persistence; controllers only parse/call/respond.

## Security and rollout

The server requires platform administrator authority for every operation. Writes also require recent dual-channel assurance. Frontend development preview never enables API queries. Responses use no-store; client cache keys include principal/access state. SALES_ANALYTICS is OFF by default and is checked on every endpoint. Production switch activation and target creation require the command-deduplication index. Audit records identify reads and target mutations without storing secrets or provider credentials.

Owner actions, in an approved environment:

1. Run `npm --prefix apps/backend run sales:create-indexes` against the intended MongoDB replica set. This is additive; no historical finance mutation is performed. This run was not performed against an owner database during development.
2. Enable SALES_ANALYTICS in Super Admin settings after review. Leave unrelated services unchanged. The switch does not enable autonomous sending.
3. Enter real quotas, currency, periods, scope and documented forecast/coverage assumptions. The example KES 500,000 is not a configured quota.
4. Reconcile real Paystack/provider evidence and review immutable renewal and movement source completeness before using this view as complete financial reporting. Existing provider keys remain in the established backend/Coolify secret configuration; this increment adds no new environment variable or credential.
5. Obtain separate staging/provider acceptance and production deployment authorization. A successful commit or build is not deployment approval.

## Validation

Unit tests cover exact large amounts, Nairobi month/quarter/year boundaries, missing/invalid scopes and forecasts, and malformed quota input. Replica-set/HTTP tests cover billing proof, currency and demo isolation, duplicate receipts vs MRR, invalid snapshots, registration attribution, concurrent command idempotency, revision conflicts/audit, unavailable history, authentication, platform authority, step-up, feature-off and validation failures. Contract renewal tests follow signed webhook settlement into the revenue projection, including catalog changes, replay, immutability, cross-organization/unsigned/missing evidence rejection and transactional audit rollback. Frontend tests cover money precision, disabled/preview access, retry states, unavailable actuals, escaped content and request contracts. The sales browser journey creates and revises a target through real HTTP and checks four widths in light/dark themes; completion reports record actual executed outcomes.


## M3 evidence-bound internal reviews (2026-11-12)

The existing agent workspace now consumes qualified movement evidence for administrator-only internal Revenue Supervisor/Retention reviews. This does not change Revenue calculations, monetary attribution or provider completeness, and grants no contact or financial authority. See [Revenue agent reviews](REVENUE_AGENT_REVIEWS.md) for the implemented contract and remaining boundaries.

## M3 durable workload supervision (2026-11-25)

The M3 workload layer consumes the existing qualified financial-review sources. Stage recovery revalidates ledger completeness and current authority; it does not create a second revenue model or infer movement from forecasts. Operational counts and latency are explicitly bounded samples, separate from financial metrics.

Contract, recovery matrix and operating runbook: [M3 workload supervision](M3_WORKLOAD_SUPERVISION.md). Delivery evidence: [completion report](completion-reports/2026-11-25-workload-supervision.md).

## M4 commercial conversion evidence (2026-11-26)

The first M4 increment brings Customer 360 and acquisition conversion reporting onto the existing processed-provider evidence join, with exact invoice totals and current paid-term qualification. New attribution retains billing-event lineage; historical claims remain unchanged. Exclusive monetary attribution and retention/baseline acceptance remain open.

Contract and remaining scope: [M4 commercial evidence](M4_COMMERCIAL_EVIDENCE.md). Verification: [delivery report](completion-reports/2026-11-26-commercial-conversion-evidence.md).

## Historical conversion review (2026-12-21)

The Revenue workspace now includes an on-demand, audited review of payment,
activation and completion claims. Compare each claim against the original
registration and retained commercial sources before investigating attribution
gaps. Page counts are independent of financial totals. The review does not
affect target attainment, MRR, retention, agent triggers or campaign assignment.
See [the evidence contract](M4_COMMERCIAL_EVIDENCE.md#historical-claim-review-2026-12-21).

## Exclusive acquisition cash (2026-12-21)

This supersedes the prior restriction on agent and team collected-cash
actuals only. A reconciled payment with a frozen winning invitation can now
contribute to one agent and optionally its approved team. Both are views
of one credit. The remainder stays explicit. Missing evidence never awards
historical credit. See [eligibility and reporting rules](M4_COMMERCIAL_EVIDENCE.md#exclusive-acquisition-cash-2026-12-21).

## M4 monthly retention checks (2026-12-21)

Revenue now reconciles customer transitions and earlier plus selected cohort
MRR against monthly closing balances. The original activation value is fixed
across reporting windows. Missing evidence withholds the affected month,
including original customer counts. See [the cohort contract](SUBSCRIPTION_REVENUE_HISTORY.md#m4-retention-verification-2026-12-21).

## Referral conversion baseline

The Revenue overview measures a descriptive baseline for future experiments.
It never declares a winner, attributes incremental lift, estimates profitability
or authorizes an agent action.

### Referred activation rule v1

- Count each LIVE organization created in the selected Nairobi period once.
  Require a retained attributed registration with matching source date, consented
  last referral, verified owner and matching winning link. An optional campaign
  filter uses that frozen referral. Unattributed or pending registrations are
  outside this population. Omitted historical claims cannot be inferred.
- Include all eligible registrations in the denominator irrespective of currency.
  Count a paying organization only if the first paid invoice and first activation
  are both in the selected currency and each falls in the half-open interval
  from registration to exactly 30 elapsed days later. Follow-up may extend beyond
  the registration period. This window is separate from the campaign's lookback
  for qualifying a referral before registration.
- Reconcile the payment and activation claims against the original referral,
  organization, signed contract, subscription, Paystack proof, commercial snapshot
  and first complete LIVE activation movement. Never count renewals or retries as
  acquisitions. Sum the first recurring value in integer minor units. Conversion
  basis points round down. A zero means no matching recorded outcomes.
- Withhold all outcomes if any observation window is open, evidence conflicts,
  the 1,000-registration bound is exceeded or fewer than 20 organizations qualify.
  The floor reuses the growth diagnostic minimum. It is a reporting decision,
  not a power calculation. The first movements and paid invoices are checked
  independently so missing commercial claims do not silently produce zeroes.
- Results reflect retained data in one database snapshot. Missing source records
  across all systems cannot be detected. Adjacent cash and CRM totals have
  different definitions and are never used as experiment denominators.

Before comparing variants, pre-register the hypothesis, primary endpoint,
assignment unit, minimum effect, sample calculation, observation and stop
rules, exclusions, costs, budget and reviewer. Require verifiable assignment,
exposure and complete follow-up in each arm. No such allocation is inferred
from campaigns, referrals, message acceptance, replies or agent credit.

## Governed experiment designs

The Revenue workspace supports immutable design proposals for a future
two-group comparison. An approved proposal carries no execution or budget
authority. It cannot enroll a customer, publish a variant, send a message,
change a quota, spend money or record an experimental result.

The proposing platform administrator owns the design. A different platform
administrator must review its exact digest. A decision is final. To change
the hypothesis, population, assumptions or variants, submit a new proposal.
Record planning assumptions in the baseline source field. No claim about
historical performance is inferred from that field. Keep personal information
and credentials out of proposal and review text.

### Planning method v1

The unit is a referred organization with equal allocation. The primary endpoint
is verified paid activation within 30 days of registration in the selected
currency. New MRR is secondary. The budget is zero. Enrollment would stop at
the planned sample or the stated duration (1–90 days), whichever comes first.
Follow-up must mature for every organization. Safety criteria are written into
the plan for review. No scheduler or enrollment process runs from this record.

The planning inputs are integer basis points for assumed control conversion
and the smallest meaningful absolute increase. Both proportions must be
strictly between zero and one. For control probability p, proposed probability
q and their mean m, the equal-group normal approximation uses a two-sided
5% significance level and 80% power. The per-group size is the ceiling of

```text
((1.95996398454 × sqrt(2m(1−m)) + 0.84162123357 × sqrt(p(1−p)+q(1−q))) / (q−p))²
```

See the [two-sample proportion power calculation in R](https://github.com/wch/r-source/blob/trunk/src/library/stats/R/power.R).
The design applies two extra floors per group, 20 organizations and enough
observations for at least ten expected events and ten expected non-events
in each group. A 10% baseline and a five percentage point minimum lift require
686 per group. This estimate assumes independent observations, a single
fixed-horizon comparison and complete follow-up. It does not account for
attrition, clustering, repeated testing or multiple endpoints. It cannot
establish significance, a winner or profitability. The descriptive baseline
has different sample requirements.

Verified assignment, actual exposure, consent at execution, attrition and
stop enforcement require separate implementation and authorization.

## Assignment rehearsal

In Sales & Success → Revenue → A/B experiment designs, an independently
approved comparison can be rehearsed in an isolated development or test
database ending in `-demo` or `-test`. Use **Assign next demo** to place
one active Platform BI fixture. The server selects the next eligible fixture
by ID, draws the first arm of each pair randomly and fills the other arm
second. A participant can appear only once per design. Operators see group
counts, the slot limit and the deadline. They cannot choose a participant or arm.

The first assignment opens the approved window of elapsed 24-hour days.
Each read derives closure and each assignment enforces the exclusive deadline
and the smaller of the planned sample or 200 slots. **Stop rehearsal** requires
confirmation in the UI and is final. Exhaustion of available fixtures blocks
another assignment. Reviewers must assess written safety criteria manually.

These records are isolated QA evidence. They do not count toward a customer
sample, demonstrate exposure or establish revenue, lift or a winner. Nothing
is delivered to users. No Supervisor or contact workflow consumes these rows.

## Controlled variant previews

After assignment, **Open next preview** in the Revenue rehearsal displays the
approved description for the first unconfirmed synthetic slot. The screen
shows its group and position. The operator can dismiss it without recording
a confirmation. Opening a new preview for that slot replaces any pending
challenge. The UI enables **Confirm preview** after at least 95% of the copy
has entered the viewport in a visible tab. It submits the rendered text.
The server checks exact content and a short-lived, session-bound challenge.

The confirmation totals for control and treatment measure administrator
acknowledgements in the demo. Assignment alone, opening, dismissing and
retrying cannot increase these totals. A full assignment sample can still
have outstanding previews. The approved deadline or manual stop blocks new
previews and confirmations, preserving the counts already recorded.

This is QA evidence of an authenticated acknowledgement. The server cannot
prove human attention or trust browser visibility as independent evidence.
No participant receives a treatment. Keep these records out of real exposure,
conversion rates, MRR, causal estimates and Supervisor decisions. Live
delivery would require separate permission, consent, execution and evidence.

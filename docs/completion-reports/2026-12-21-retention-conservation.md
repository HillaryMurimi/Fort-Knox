# M4 · Retention baselines and conservation

21 December 2026, Africa/Nairobi. Fourth M4 increment, starting from
`673ac8e74a1c85e1150fb7db5c83d11ac93b4b84`.

## Outcome

The existing Revenue workspace verifies original customer counts and monthly
recurring revenue (MRR) for each currency. Administrators can open **Movement
& retention history**, expand **Monthly retention checks**, and compare
earlier and selected cohorts to closing MRR. Each activation row explains
the starting balance, losses, gross retained value and expansion above
baseline. A customer who returns stays in the original cohort.

## Before and after

Four new regression tests failed before the fix.

- An organization missing from the ledger could disappear from the retention
  denominator. Applicable gaps now withhold the affected month's counts and
  rates, including the starting population.
- A second activation after churn could reconcile in money while inflating
  customer acquisition. The stream now requires reactivation.
- A later payment could hide an earlier lapse without an expiry event.
  Every positive term is checked against its successor.
- A future recording could count as coverage and report a false zero.
  Only observed evidence establishes coverage.

An exact-money case with two initial balances of 101 and 99 minor units and
closing balances of 80 and 120 verifies 89.50% gross and 100.00% net
retention. Another case follows a verified activation through renewal,
expansion, contraction, expiry and reactivation. The original 10,000 baseline
and 13,000 closing balance give 100.00% gross and 130.00% net retention.

## Implementation and boundaries

GET `/api/v1/sales/success/revenue/history` adds monthly `retentionChecks`
and cohort detail. Incomplete membership returns null. See the [contract](../SUBSCRIPTION_REVENUE_HISTORY.md#m4-retention-verification-2026-12-21).
The snapshot repository verifies exact paid amounts, source kinds, initial
contract links and the earliest applicable conflict date. The shared
calculation checks movement continuity, cohort totals, active customers
and closing MRR. Retention and Revenue Supervisor reviews require the same
reconciliation before a proposal can qualify.

No new endpoint, collection, index, migration, backfill or credential.
Existing platform-admin authorization, SALES_ANALYTICS, no-store and audited
reads remain in force. The change grants no contact, billing or autonomous
authority. Campaign credit cannot alter cohort membership. No owner data
was accessed or changed.

## Checks

- Backend via `npm --prefix apps/backend run`. Focused history and review
  tests reproduced four failures before the fix and passed all 30 cases
  afterward. Adding the movement, revenue and agent E2E suites gave 92
  focused passes. Final `typecheck`, `lint` (810 warnings and zero errors),
  `test` (629 passed, 481 gated skips), `test:e2e` (488 passed across 23
  files with transactions enabled, no skips), `build` and `certify:release`
  passed. Static certification covered 39 route files, 172 permissions and
  14 critical paths.
- Frontend via `npm --prefix apps/frontend run`. Final `test` (356 passed),
  `typecheck`, `lint` (27 warnings and zero errors) and `build` passed.
  Chrome `verify:status-system` passed 66 tests and 12 responsive cases.
  `verify:platform-business` passed with a real test Super Admin session.
  `verify:sales-demo` passed 14 groups with no console errors. The expanded
  month showed earlier and selected amounts, gross retained MRR and expansion
  in a disposable database. Revenue fit at 320, 390, 834 and 1440 px in
  both themes.

Both packages passed `npm audit --omit=dev --audit-level=high`. Backend
reported no findings. Five moderate entries remain in the frontend ExcelJS
dependency tree (exceljs, archiver, archiver-utils, glob and zip-stream).
Neither package had high or critical findings. No dependency changes.

## File inventory

Created `docs/completion-reports/2026-12-21-retention-conservation.md`. Modified the following files.

- `apps/backend/src/modules/sales/revenue-history.calculations.ts`
- `apps/backend/src/modules/sales/revenue-history.repository.ts`
- `apps/backend/src/modules/sales/sales-revenue-review.service.ts`
- `apps/backend/src/modules/sales/sales-revenue.openapi.ts`
- `apps/backend/tests/e2e/sales-revenue.e2e.test.ts`
- `apps/backend/tests/e2e/subscription-movement.e2e.test.ts`
- `apps/backend/tests/unit/revenue-history.test.ts`
- `apps/backend/tests/unit/revenue-review.test.ts`
- `apps/frontend/scripts/verify-sales-demo.mjs`
- `apps/frontend/src/components/sales/sales-revenue-history.tsx`
- `apps/frontend/src/lib/data/sales-revenue.test.tsx`
- `apps/frontend/src/lib/data/sales-revenue.ts`
- `docs/AI_REVENUE_GROWTH_ROADMAP.md`
- `docs/API_SPECIFICATION.md`
- `docs/CODEX_EXECUTION_TRACKER.md`
- `docs/M4_COMMERCIAL_EVIDENCE.md`
- `docs/REVENUE_AGENT_REVIEWS.md`
- `docs/SALES_REVENUE_INTELLIGENCE.md`
- `docs/SUBSCRIPTION_REVENUE_HISTORY.md`
- `docs/TESTING_STRATEGY.md`

No deletions.

## Delivery

M4 engineering acceptance completed in controlled environments.
Implementation [`b3a98cc799b4f77278c11a098080591b69852142`](https://github.com/HillaryMurimi/Fort-Knox/commit/b3a98cc799b4f77278c11a098080591b69852142)
was verified on remote main at 15:31 EAT on 21 December 2026 (Africa/Nairobi).
[Quality 50800012957](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/50800012957) passed at 15:31:26 EAT on this exact SHA.
The [backend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/50800012957/job/156771452473) passed 629 default tests, all
488 E2E cases and static certification. The [frontend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/50800012957/job/156771453039)
passed 356 tests and all three browser checks. [Coolify images](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/50800012957/job/156771453047)
passed the synthetic build and smoke test. Local checks also passed.

The supporting M4 increments cover [commercial conversions](2026-11-26-commercial-conversion-evidence.md),
[claim reconciliation](2026-12-21-attribution-reconciliation.md) and
[exclusive acquisition cash](2026-12-21-exclusive-acquisition-cash.md).

## Remaining work and owner actions

No staging or production deployment, live settlement, service activation or
outbound communication. No owner action is needed for this increment.
Before any separately authorized rollout, follow the [existing release prerequisites](../SUBSCRIPTION_REVENUE_HISTORY.md#owner-actions-before-a-separately-authorized-release)
including index checks and reconciliation against provider evidence.

The verification covers retained evidence in controlled environments.
Real provider completeness, historical unit inventory, unsupported legacy
credit and production throughput remain unverified. The existing limits of
12 reporting months and 10,000 records per source remain. Next in M5,
verify end-to-end integration, privacy and authorization boundaries, then
test experiment sample sizes and attribution assumptions before reporting
winners or profitability.

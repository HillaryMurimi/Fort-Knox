# M5 referral conversion baseline

Prepared 2026-12-29 17:07 (Africa/Nairobi). Local and hosted verification complete.

## Delivery evidence

Verified remote main at [`4171fc35725deb4afaca4a5cd187d4042a47b5fd`](https://github.com/HillaryMurimi/Fort-Knox/commit/4171fc35725deb4afaca4a5cd187d4042a47b5fd) on 2026-12-29 17:16 (Africa/Nairobi). [Quality 52537650566](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/52537650566) passed on that exact implementation SHA.

- [backend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/52537650566/job/162546943367) passed 632 unit tests, 520 E2E tests, the production build and static release certification.
- [frontend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/52537650566/job/162546943939) passed 357 tests, the production build, status checks and both browser journeys. The sales run recorded zero console errors.
- [coolify-images](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/52537650566/job/162546944185) passed image builds and synthetic smoke tests without deployment.

## Scope and outcome

The previous M5 increment protected the outreach decision. This increment measures subsequent verified outcomes. Previously, CRM snapshots, accepted messages and invoice totals did not identify a consistent registration cohort. The Revenue workspace now shows a descriptive 30-day referral baseline and explains when evidence is unavailable.

An authorized platform administrator applies the registration period and currency. The overview returns a count of eligible registrations, paying organizations, conversion in basis points and exact new MRR. The optional API campaign filter selects the frozen referral. The denominator covers all retained attributed registrations in scope across currencies. Only the selected currency contributes outcomes. Pending and unattributed registrations are excluded.

The rule uses the existing growth minimum of 20 organizations and a 30-day follow-up as explicit reporting choices. All observations must mature. A verified zero is distinct from a withheld result. The report cannot establish causation, profitability or an experiment winner. See [definitions and limits](../SALES_REVENUE_INTELLIGENCE.md#referral-conversion-baseline).

## Implementation and safety

- Extended the existing audited `GET /api/v1/sales/success/revenue` with `experimentBaseline` and updated OpenAPI. The same SUPER_ADMIN and SALES_ANALYTICS checks apply. Only aggregate outcomes are returned. The audit includes rule and status.
- Reused registered organization dates, frozen referral identity, payment verification, activation reconciliation and the movement ledger. The read uses one bounded snapshot for the baseline. The first paid invoice and first movement must match the commercial claims. It rejects duplicates and incomplete evidence and sums integer minor units with BigInt.
- The repository reads existing indexed sources with a 1,000-registration cap, one extra row for overflow detection and a 15-second database limit. No schema, index, migration, environment, dependency, AI approval, permission or campaign state changes. No data backfill.
- In the controlled 20-registration case, two KES activations yielded 1,000 bps and 2,000,002 minor units of new MRR. A renewal and a demo organization did not add a conversion. One USD activation remained separate. Filtering to an 18-registration campaign withheld outcomes.

## Verification

- Backend `npm run typecheck`, `npm run lint` (810 warnings, no errors), `npm test` (632 passed and 513 gated skips), `npm run test:e2e` (520 passed across 23 files with transactions enabled), `npm run build` and `npm run certify:release` passed. Static certification covered 39 route files, 172 permissions and 14 critical paths.
- Added three unit cases, six E2E cases, a rendering test and browser assertions. Cases include 19 versus 20 registrations, exact time boundaries, duplicate claims, currency separation, first acquisition, replay, source mismatches, demo isolation and amounts beyond safe Number precision.
- Frontend `npm test` (357 passed), `npm run typecheck`, `npm run lint` (27 warnings, no errors), `npm run build` and `npm run verify:status-system` (66 tests and 12 responsive checks) passed.
- `npm run verify:platform-business` passed desktop and mobile admin journeys. `npm run verify:sales-demo` passed 14 journey groups with keyboard checks and no console errors. Revenue withheld results were checked against incomplete evidence and the workspace fit 320, 390, 834 and 1440 px in both themes.
- Both workspaces passed `npm audit --audit-level=high` with `--omit=dev` and `--include=dev`. No production findings. Nine backend and seven frontend moderate development findings remain in lint tooling.

## Files added

- `apps/backend/src/modules/sales/sales-experiment-baseline.ts`
- `apps/backend/src/modules/sales/sales-experiment-baseline.test.ts`
- `docs/completion-reports/2026-12-29-referral-baseline.md`

## Files modified

- `apps/backend/src/modules/sales/sales-attribution-reconciliation.repository.ts`
- `apps/backend/src/modules/sales/sales-cash-allocation.ts`
- `apps/backend/src/modules/sales/sales-growth.recommendations.ts`
- `apps/backend/src/modules/sales/sales-revenue.openapi.ts`
- `apps/backend/src/modules/sales/sales-revenue.service.ts`
- `apps/backend/tests/e2e/sales-revenue.e2e.test.ts`
- `apps/frontend/scripts/verify-sales-demo.mjs`
- `apps/frontend/src/components/sales/sales-revenue.tsx`
- `apps/frontend/src/lib/data/sales-revenue.ts`
- `apps/frontend/src/lib/data/sales-revenue.test.tsx`
- `docs/SALES_REVENUE_INTELLIGENCE.md`
- `docs/API_SPECIFICATION.md`
- `docs/TESTING_STRATEGY.md`
- `docs/AI_REVENUE_GROWTH_ROADMAP.md`
- `docs/CODEX_EXECUTION_TRACKER.md`

No files deleted.

## Limits and next work

The baseline describes retained evidence. It cannot detect data absent from every source. The sample floor does not establish statistical power. Variant assignment, exposure, causal lift, complete costs and profitability remain unavailable. No staging or production deployment, outbound communication, live provider acceptance or real experiment. No owner configuration is required for this read-only feature.

Continue M5 with development dependency remediation and a reviewed experiment design covering assignment, exposure, comparison groups, minimum detectable effect, sample size and stop criteria before comparing variants. M6 Coolify readiness and deployment authorization remain separate.

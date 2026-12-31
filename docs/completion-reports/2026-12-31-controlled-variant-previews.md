# M5 · Controlled variant previews

Local verification completed 2026-12-31 15:38 Africa/Nairobi.

## Hosted verification

At 2026-12-31 15:46 Africa/Nairobi, remote main matched implementation
[`51dc5b2f8bd48e2b713e0675a44aa200dd395e11`](https://github.com/HillaryMurimi/Fort-Knox/commit/51dc5b2f8bd48e2b713e0675a44aa200dd395e11).
[Quality 52966053467](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/52966053467) passed on that exact SHA.

- [backend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/52966053467/job/163990290797) passed typecheck, lint, tests, E2E, build and release certification.
- [frontend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/52966053467/job/163990291131) passed typecheck, lint, tests, build and browser journeys.
- [coolify-images](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/52966053467/job/163990291224) passed image builds and synthetic smoke tests without deployment.

## Outcome and limits

In Sales & Success → Revenue → A/B experiment designs, an administrator
can open the first unconfirmed synthetic assignment, inspect its exact
approved description, dismiss or confirm it, and compare confirmation
counts by group. Dismissal and assignment alone leave confirmation totals
unchanged. Manual stop and the approved deadline close the review window.
Reaching the assignment cap leaves the remaining reviews available.

This evidence describes an administrator acknowledging the demo copy.
Browser visibility cannot prove human attention. No customer receives
the variant. These receipts confer no contact permission and are excluded
from financial outcomes, real participant metrics and Supervisor decisions.

## Implementation

- The existing rehearsal POST at
  `/api/v1/sales/success/revenue/experiments/:experimentId/rehearsal`
  accepts OPEN_PREVIEW and CONFIRM_PREVIEW. The server selects the copy
  using the stored assignment. Each new opening replaces the pending
  challenge for that slot. The UI waits for visibility in the active tab
  and requires explicit confirmation with the rendered text.
- The server verifies the original session, actor, text, slot, design,
  approval and current demo eligibility. A challenge expires after five
  minutes or at the approved deadline. The list exposes aggregate counts
  only. The same successful confirmation can be retried without a new write.
- The existing SalesExperiment assignment embeds an optional preview with
  content and proof digests, operator and timestamps. Conditional writes
  and audit share a transaction. No raw challenge or session ID is stored
  in the preview. No new collection, index, dependency, migration or backfill.
- Development/test mode and an isolated database ending in `-demo` or
  `-test`, platform administrator access, fresh dual verification and
  SALES_ANALYTICS remain mandatory. No production access or AI permission
  changes. No autonomous action, spending, provider contact or deployment.

## Verification

Commands ran in the respective application directories.

- Backend `npm run typecheck`, `npm run lint` (810 warnings, zero errors),
  `npm test` (639 passed, 532 gated skips), `npm run test:e2e` (539 passed
  in 23 files), `npm run build` and `npm run certify:release` passed.
  Static certification checked 39 route files, 172 permissions and 14 critical paths.
- Focused rehearsal and Revenue suites passed 59 tests. One new unit case
  and seven new E2E cases cover the cap, exact expiry, ordering, forged text,
  supersession, wrong session, revoked scope, malformed evidence, parallel
  replay, audit rollback, privacy and absence of customer side effects.
- Advancing the clock expired the test access token before the HTTP request
  could reach the preview deadline check. The test now asserts the 401 and
  separately verifies rejection at the exact deadline with refreshed step-up
  on the original service session. No authentication limits changed.
- Frontend typecheck caught a potentially empty visibility callback. The
  component now ignores an empty entry. Frontend `npm run typecheck`,
  `npm run lint` (27 warnings, zero errors), `npm test` (359 passed),
  `npm run build`, `npm run verify:status-system` (67 tests and 12 cases),
  `npm run verify:platform-business` and `npm run verify:sales-demo`
  (16 journeys, zero console errors) passed. The 390px journey includes
  dismissal, both descriptions, independent confirmation counts and stop.
- `npm audit --omit=dev` and `npm audit --include=dev` reported zero findings
  in both applications after a transient registry connection failure.

## Created

- `docs/completion-reports/2026-12-31-controlled-variant-previews.md`

## Modified

- `apps/backend/src/database/models/SalesExperiment.ts`
- `apps/backend/src/modules/sales/sales-experiment-rehearsal.test.ts`
- `apps/backend/src/modules/sales/sales-experiment-rehearsal.ts`
- `apps/backend/src/modules/sales/sales-experiment.repository.ts`
- `apps/backend/src/modules/sales/sales-experiment.schemas.ts`
- `apps/backend/src/modules/sales/sales-revenue.openapi.ts`
- `apps/backend/tests/e2e/sales-revenue.e2e.test.ts`
- `apps/frontend/scripts/verify-sales-demo.mjs`
- `apps/frontend/src/components/sales/sales-experiments.tsx`
- `apps/frontend/src/lib/data/sales-revenue.test.tsx`
- `apps/frontend/src/lib/data/sales-revenue.ts`
- `docs/AI_REVENUE_GROWTH_ROADMAP.md`
- `docs/API_SPECIFICATION.md`
- `docs/CODEX_EXECUTION_TRACKER.md`
- `docs/DATABASE_DESIGN.md`
- `docs/SALES_REVENUE_INTELLIGENCE.md`
- `docs/SECURITY.md`
- `docs/TESTING_STRATEGY.md`

No files deleted.

## Owner actions and next milestone

No new credentials or manual setup required. Optional QA uses the existing
isolated replica set, tagged fixtures and independently approved design.
No staging or production deployment. M5 remains open for controlled outcome
reconciliation with verified activation and subscription movement evidence,
followed by integration acceptance. Keep real exposure and customer action
disabled. M6 Coolify staging readiness remains separate.

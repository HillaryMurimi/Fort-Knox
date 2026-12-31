# M5 · Experiment assignment rehearsal

Local verification completed 2026-12-31 13:24 Africa/Nairobi.

## Hosted verification

At 2026-12-31 13:32 Africa/Nairobi, remote main matched implementation
[`07e941d0e85b1046419c7e6230e450ed58f40487`](https://github.com/HillaryMurimi/Fort-Knox/commit/07e941d0e85b1046419c7e6230e450ed58f40487).
[Quality 52947657001](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/52947657001) passed on that exact SHA.

- [backend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/52947657001/job/163929154256) passed typecheck, lint, tests, E2E, build and release certification.
- [frontend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/52947657001/job/163929154025) passed typecheck, lint, tests, build and browser journeys.
- [coolify-images](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/52947657001/job/163929154414) passed image builds and synthetic smoke tests without deployment.

## Outcome

Sales & Success → Revenue → A/B experiment designs now lets an administrator
rehearse an approved plan using synthetic organizations. A separate reviewer
can sign in, complete step-up verification, approve the fixed design, assign
a pair, inspect the group counts and confirm a permanent stop. The rehearsal
does not expose a customer to a variant or record a conversion.

## API, storage and safeguards

- The Revenue list exposes aggregate rehearsal progress for approved designs
  only in an isolated demo environment. The new POST at
  `/api/v1/sales/success/revenue/experiments/:experimentId/rehearsal`
  accepts a version-bound assignment command or stop. The operator cannot
  select the participant, arm or assignment time.
- Both actions require SALES_ANALYTICS, a platform administrator, fresh
  dual-channel verification, development or test mode and a database name
  ending in `-demo` or `-test`. New assignments require active independent
  administrators, a matching approval audit, an intact plan and valid prior
  evidence. Only active, tagged Platform BI fixtures with demo slugs qualify.
- Each pair starts with a random arm. The second organization fills the
  other arm. The approved elapsed-day deadline, planned sample and 200-slot
  QA ceiling limit assignments. Written safety conditions need human review.
- Optional embedded assignments and a terminal stop timestamp on
  `SalesExperiment` use the existing MongoDB transaction and audit service.
  Position checks and command IDs protect against races and retries.
  No new index, collection, migration, credentials or AI permissions.
- No staging or production deployment, live enrollment, external delivery,
  billing, spending or autonomous intervention. Synthetic assignments cannot
  establish exposure, lift, revenue attribution or a winner.

## Verification

The backend checks ran December 30. The frontend checks were repeated
December 31 after the development dependency update. Commands below run
in the respective application directories.

- Backend `npm run typecheck`, `npm run lint` (810 warnings, zero errors),
  `npm test` (638 passed, 525 gated skips), `npm run test:e2e` (532 passed
  across 23 files with transactions), `npm run build` and
  `npm run certify:release` passed. Static certification covered 39 route
  files, 172 permissions and 14 critical paths.
- Four new unit tests and eight new Revenue E2E cases cover boundaries,
  balance, evidence corruption, replay, concurrent requests, audit rollback,
  disabled or revoked authority, privacy and exact deadline closure.
- Frontend `npm run typecheck`, `npm run lint` (27 warnings, zero errors),
  `npm test` (359 passed), `npm run build`, `npm run verify:status-system`
  (67 tests and 12 browser cases), `npm run verify:platform-business` and
  `npm run verify:sales-demo` (16 journeys, zero console errors) passed.
  Coverage includes hidden, closed and invalid progress, independent review,
  balanced assignment and confirmed stop at 390px.
- `npm audit --omit=dev` and `npm audit --include=dev` reported zero findings
  in both applications after updating ESLint's transitive development dependency
  js-yaml from 4.3.2 to 4.3.3. The audit initially reported one high finding
  in frontend development dependencies. Only that lockfile entry changed.

## Defects caught in verification

Two focused tests exposed a list projection that removed the command ID
before digest validation. The service now verifies the full internal record
and returns an explicit public field list. All 47 Revenue E2E cases passed.
The browser harness now identifies the review dropdown by accessible role
and name, checks step-up responses and paces both sessions within the shared
authentication budget after a test delivery timeout. No server limit or
authorization check changed.

## Created

- `apps/backend/src/modules/sales/sales-experiment-rehearsal.ts`
- `apps/backend/src/modules/sales/sales-experiment-rehearsal.test.ts`
- `docs/completion-reports/2026-12-31-experiment-assignment-rehearsal.md`

## Modified

- `apps/backend/scripts/serve-sales-demo-test.ts`
- `apps/backend/src/database/models/SalesExperiment.ts`
- `apps/backend/src/modules/sales/sales-experiment.repository.ts`
- `apps/backend/src/modules/sales/sales-experiment.schemas.ts`
- `apps/backend/src/modules/sales/sales-revenue.controller.ts`
- `apps/backend/src/modules/sales/sales-revenue.openapi.ts`
- `apps/backend/src/modules/sales/sales-revenue.service.ts`
- `apps/backend/src/modules/sales/sales.routes.ts`
- `apps/backend/tests/e2e/sales-revenue.e2e.test.ts`
- `apps/frontend/package-lock.json`
- `apps/frontend/scripts/verify-sales-demo.mjs`
- `apps/frontend/src/components/sales/sales-experiments.tsx`
- `apps/frontend/src/lib/data/sales-revenue.test.tsx`
- `apps/frontend/src/lib/data/sales-revenue.ts`
- `docs/SALES_REVENUE_INTELLIGENCE.md`
- `docs/API_SPECIFICATION.md`
- `docs/DATABASE_DESIGN.md`
- `docs/SECURITY.md`
- `docs/TESTING_STRATEGY.md`
- `docs/AI_REVENUE_GROWTH_ROADMAP.md`
- `docs/CODEX_EXECUTION_TRACKER.md`

No files deleted.

## Owner actions and next milestone

No configuration changes are required. Optional manual rehearsal requires
an isolated replica set, existing Platform BI demo fixtures, SALES_ANALYTICS
and two separately authorized administrators. Keep all live actions disabled.
Next, record controlled exposure evidence independently from assignment, then
reconcile outcomes with verified financial evidence before final M5 acceptance.
M6 Coolify staging readiness remains separate.

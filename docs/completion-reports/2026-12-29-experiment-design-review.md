# M5 experiment design and independent review

Prepared 2026-12-29 19:03 (Africa/Nairobi). Local and hosted verification complete.

## Delivery evidence

Verified remote main at [`83a54a629a74981a3d0e116ec1056de114a62410`](https://github.com/HillaryMurimi/Fort-Knox/commit/83a54a629a74981a3d0e116ec1056de114a62410) on 2026-12-29 19:10 (Africa/Nairobi). [Quality 52559183396](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/52559183396) passed on this exact implementation SHA.

- [backend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/52559183396/job/162621549544) passed 634 unit tests, 524 E2E tests, the production build and static release certification.
- [frontend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/52559183396/job/162621550245) passed 359 tests, the production build, status checks and both browser journeys. The sales run recorded zero console errors.
- [coolify-images](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/52559183396/job/162621550046) passed image builds and synthetic smoke tests without deployment.

## Outcome

The referral baseline describes past registrations. This increment adds a prospective design record in the existing Revenue workspace. An administrator proposes two variants, a hypothesis, audience, exclusions, baseline source, minimum absolute lift, enrollment duration, currency and safety criteria. A second administrator reviews the proposal, sample, zero budget and exact digest, then approves the design or rejects it with a reason. The final decision never starts an experiment.

The fixed primary measure is verified paid activation within 30 days of referral registration. New MRR is secondary. The server estimates the equal sample per group using a two-sided 5% significance level, 80% power and a single fixed comparison. The 10% to 15% planning example yields 686 organizations per group. The descriptive reporting floor alone cannot establish a winner. See the [method, assumptions and limitations](../SALES_REVENUE_INTELLIGENCE.md#planning-method-v1).

## API, storage and safeguards

- The existing revenue routes add GET and POST at `/api/v1/sales/success/revenue/experiments` and POST at `/api/v1/sales/success/revenue/experiments/{experimentId}/review`. The list is paged at 20 per page. OpenAPI and the typed frontend client are updated.
- Platform administrator access and SALES_ANALYTICS are required. Both writes require fresh dual-channel step-up. A reviewer cannot be the proposer. Approval rechecks the owner's active platform authority. No new AI permission or automatic action.
- The new platform-owned SalesExperiment model stores the immutable plan, command and digest. The server verifies the exact proposal before review. A unique proposer and command index protects submission replay. A conditional transition protects concurrent review. Audit writes and state changes share MongoDB transactions. The list has a descending creation time and ID index.
- Identical retries return the original result. Conflicting replays, changed plans and terminal decision changes fail closed. Narrative fields stay out of audit metadata.

## Checks

- Backend `npm run typecheck`, `npm run lint` (810 warnings, no errors), `npm test` (634 passed, 517 gated skips), `npm run test:e2e` (524 passed across 23 files with transactions enabled), `npm run build` and `npm run certify:release` passed. Static certification covered 39 route files, 172 permissions and 14 critical paths.
- Added schema and planning tests, rendering and status coverage and four E2E cases. Tests cover unauthorized and stale sessions, disabled analytics, malformed inputs, concurrent submission, replay, self-review, changed evidence, owner revocation, competing decisions, audit rollback and absence of outbound effects.
- The first frontend run flagged an unmapped PENDING_REVIEW lifecycle state. Added the shared review semantic, used the existing badge and retained the original assertion. Frontend `npm test` passed 359 tests on rerun. `npm run typecheck`, `npm run lint` (27 warnings, no errors), `npm run build` and `npm run verify:status-system` (67 tests and 12 responsive checks) passed.
- `npm run verify:platform-business` passed administrator journeys. The first sales browser run matched both copies of the design title. After scoping the click to the disclosure summary, `npm run verify:sales-demo` passed all 15 journey groups with zero console errors, including submission, calculated sample, no proposer approval controls and responsive checks.
- Both applications returned zero findings from `npm audit --audit-level=moderate` with `--include=dev` and `--omit=dev`.

## Files added

- `apps/backend/src/database/models/SalesExperiment.ts`
- `apps/backend/src/modules/sales/sales-experiment.repository.ts`
- `apps/backend/src/modules/sales/sales-experiment.schemas.ts`
- `apps/backend/src/modules/sales/sales-experiment.schemas.test.ts`
- `apps/frontend/src/components/sales/sales-experiments.tsx`
- `docs/completion-reports/2026-12-29-experiment-design-review.md`

## Files modified

- `apps/backend/scripts/create-sales-indexes.ts`
- `apps/backend/scripts/serve-sales-demo-test.ts`
- `apps/backend/src/modules/sales/sales-revenue.controller.ts`
- `apps/backend/src/modules/sales/sales-revenue.openapi.ts`
- `apps/backend/src/modules/sales/sales-revenue.service.ts`
- `apps/backend/src/modules/sales/sales.routes.ts`
- `apps/backend/tests/e2e/sales-revenue.e2e.test.ts`
- `apps/frontend/scripts/verify-sales-demo.mjs`
- `apps/frontend/src/components/sales/sales-revenue.tsx`
- `apps/frontend/src/lib/data/sales-revenue.ts`
- `apps/frontend/src/lib/data/sales-revenue.test.tsx`
- `apps/frontend/src/lib/status.ts`
- `apps/frontend/src/lib/status.test.tsx`
- `docs/SALES_REVENUE_INTELLIGENCE.md`
- `docs/API_SPECIFICATION.md`
- `docs/DATABASE_DESIGN.md`
- `docs/SECURITY.md`
- `docs/TESTING_STRATEGY.md`
- `docs/AI_REVENUE_GROWTH_ROADMAP.md`
- `docs/CODEX_EXECUTION_TRACKER.md`

No files deleted.

## Release and next steps

No staging or production deployment, owner database operation, live enrollment, contact or spending. No new secrets or backfill. Before a separately authorized rollout, install the sales indexes using `npm --prefix apps/backend run sales:create-indexes` with the intended database configuration. Production experiment writes require the unique index. Two separately authorized platform administrators are needed to complete a review.

M5 remains open for controlled assignment, exposure verification, actual stopping enforcement and final acceptance. No customer-level treatments, outcomes, causal claims, profit claims or winners are produced here. M6 Coolify staging readiness remains separate.

# M5 outreach dispatch controls

Prepared 2026-12-29 12:28 (Africa/Nairobi). Local and hosted verification complete.

## Delivery evidence

Verified remote main at [`d492716c917cde2b1bc9226acb027aafb15512b1`](https://github.com/HillaryMurimi/Fort-Knox/commit/d492716c917cde2b1bc9226acb027aafb15512b1) on 2026-12-29 at 12:36 (Africa/Nairobi). [Quality 52491369202](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/52491369202) passed on that exact implementation SHA.

- [backend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/52491369202/job/162390102433) passed 629 unit tests, 514 transaction-enabled E2E tests, the build and static certification.
- [frontend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/52491369202/job/162390102139) passed 356 tests, the build, status checks and both browser journeys. The sales browser run reported zero console errors.
- [coolify-images](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/52491369202/job/162390102496) built and smoke-tested the images with synthetic services. No deployment was performed.

## What changed

The previous M5 increment bound onboarding recommendations to a reviewed organization and assignee. This increment checks whether the worker can still act on an approved message when it is ready to contact the provider.

The worker used to reserve capacity, read consent and perform other asynchronous checks. It could act on a stale decision after an opt-out, a lease change or a verified callback resolving an earlier attempt. A time boundary could also pass during authorization.

The shared email, SMS and WhatsApp path now checks manual reviewer authority again and runs a short final transaction. Conditional version increments on the recipient and message make conflicting updates retry against fresh evidence. The transaction checks the active campaign, consent, suppression, exact approval, dispatch ownership, reservation and absence of prior provider evidence. The worker checks deadlines and local quiet hours again after commit. Provider calls stay outside transaction retries.

## Journeys and boundaries

- An opted-out contact stays protected across channels. Explicit re-consent on one channel leaves the other channels blocked and old approvals stopped.
- A verified delivery callback during retry prevents a second call. A stale worker leaves another worker's lease intact. A closed sending window or expired approval blocks dispatch.
- Two contacts competing for the last campaign allowance can reserve it only once. An eligible retry keeps the same provider key and consumes no second campaign allowance.
- Existing platform permissions, human approval, autonomous email template review, sender configuration, provider controls, budgets, audit and service switches still apply. No new AI or tenant privileges.
- Existing backend notification worker only. No public API, frontend screen, environment, schema, index or migration changes. Existing version fields advance during authorization. A changed reservation can record `OUTREACH_CLAIM_CHANGED` in the existing error field.

## Verification

Eleven new end-to-end cases use disposable MongoDB replica sets and a controlled provider. Before the fix, six of 29 outreach cases failed. Five blocked scenarios reached the adapter and a delivery callback race produced two calls instead of one. After the fix all 29 passed. The expanded four-suite run covering outreach, SMS, WhatsApp and autonomous email passed all 68 cases.

- Backend on 29 December after the lockfile update, from `apps/backend`. `npm run typecheck`, `npm run lint` (0 errors, 810 warnings), `npm test` (629 passed, 507 gated skips), `npm run test:e2e` (514 passed across 23 files with transaction cases enabled), `npm run build` and `npm run certify:release` (static checks on 39 route files, 172 permissions and 14 critical paths) passed.
- Unchanged frontend on 23 December, from `apps/frontend`. `npm test` (356 passed), `npm run typecheck`, `npm run lint` (0 errors, 27 warnings) and `npm run build` passed. `npm run verify:status-system` passed 66 tests and 12 responsive cases. `npm run verify:platform-business` passed desktop and mobile admin journeys. `npm run verify:sales-demo` passed 14 journey groups across 1440, 834 and 390 px, both themes and keyboard checks with zero console errors.
- On 29 December the Twilio dependency chain had a moderate [Axios advisory](https://github.com/advisories/GHSA-26pv-57r2-4g6r). `npm --prefix apps/backend update axios --ignore-scripts --no-audit --no-fund` moved Axios from 1.21.0 to 1.23.0 within Twilio's existing range. The unused proxy-from-env dependency dropped out.
- Both apps passed `npm audit --audit-level=high` with `--omit=dev` and with `--include=dev`. Production audits returned zero findings after the update. Development audits returned nine moderate findings for the backend and seven for the frontend in the minimatch and lint tooling dependency chain.

## Files

Added `docs/completion-reports/2026-12-29-outreach-dispatch-controls.md`. Modified the following files. No files deleted.

- `apps/backend/package-lock.json`
- `apps/backend/src/modules/sales/sales-outreach.service.ts`
- `apps/backend/tests/e2e/sales-outreach.e2e.test.ts`
- `docs/AI_REVENUE_GROWTH_ROADMAP.md`
- `docs/AI_SALES_CONTINUATION.md`
- `docs/SECURITY.md`
- `docs/TESTING_STRATEGY.md`
- `docs/CODEX_EXECUTION_TRACKER.md`

## Limits and next work

A final block can retain reserved capacity to avoid overspending. A reservation alone establishes no provider charge. A suppression after the final decision can race network handoff, and a request already handed off cannot be recalled. Reconcile uncertain outcomes against verified provider evidence before further action.

No staging or production deployment, live contact, provider activation or owner database access. No new credentials, migrations or owner configuration required. Live acceptance requires separate authorization. M5 continues with experiment definitions, minimum samples, attribution and dependency review before M6 Coolify staging readiness.

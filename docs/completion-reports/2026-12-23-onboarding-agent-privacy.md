# M5 Onboarding Success privacy and organization isolation

23 December 2026 at 17:43 Africa/Nairobi. This increment follows the
[financial review privacy work](2026-12-21-revenue-model-privacy.md).
M5 integration and security verification continues.

## Findings and changes

Five of the first twelve assistance cases failed before the fix. The worker
combined free-text CRM history and an operator objective with a monitor
containing internal billing proof IDs. It selected the organization at
execution and could publish a proposal after the customer was relinked.
Delegates could still list stale records after a relink or withdrawal of
onboarding access. The existing reassignment denial already worked.

The worker now uses a fixed task and explicit setup, progress and consent
fields. A controlled request test compares the entire context while the
real monitor retains a verified invoice and contract. Names, addresses,
private notes, the objective, event history and identifiers stay internal.
A reviewed link and the original assignment are checked before monitor
access, before generation, at publication and at approval. Incompatible
connected tools are blocked before spending. Approval and publication
serialize against changes to the customer document. If authority changes
during generation, the returned proposal is discarded. A request already
sent to a provider cannot be recalled.

## User journeys and authority

- In Sales & Customer Success → AI Agents, select Onboarding Success Agent,
  enter the linked customer ID and a short internal objective. The form
  explains how the model uses setup indicators and when to queue a new task.
- The worker uses the existing sales.agent.execute lease and spending limits.
  The current assignee with the required sales grants can see eligible
  history. The platform administrator retains historical oversight.
- Fresh administrator approval of an assistance proposal opens one internal
  request in Customer 360. The original actor must still be authorized.
  Rejection remains available for stale recommendations.
- Approval of an outreach draft alone sends nothing. Preparation and delivery
  recheck the acting and originating users against the task scope in addition
  to the existing consent, suppression, review, campaign and cost checks.
  A controlled delivery test changed the linked organization after message
  approval and verified suppression and zero provider calls.

## API and database

The existing `/api/v1/sales/success` agent run, approval, assistance and
outreach routes retain their request shapes. POST `/agent-runs` requires
LINKED identity for Onboarding Success. Delegated history and approval
lists filter before pagination. Inaccessible run detail returns 404.
See [API contract](../API_SPECIFICATION.md#onboarding-success-agent-tasks).

New onboarding runs use contextOrganizationId and an optional
onboardingAssignedTo reference. Explicit null means no assignee. The missing
field on older records cannot stand in for a known assignment. The lead
version key is incremented transactionally without altering activity time
or business revision. No collection, index, migration, permission, service
switch or environment variable was added.

## Verification

- New cases cover verified-proof isolation, before/during relinking,
  reassignment during generation, delegated list/detail/approval access,
  revoked permission, absent assignment snapshot, incompatible tools,
  replay and suppression of a previously approved draft. The existing
  all-agents fixture now explicitly records a reviewed link.
- Focused replica-set suites sales-assistance, sales-agent and sales-outreach
  passed 57 tests. Tests used local controlled model and delivery adapters.
- Both applications passed `npm run typecheck`, `npm run lint` and
  `npm run build`. Lint reported zero errors, 810 backend warnings and
  27 frontend warnings. An initial concurrent typecheck reported TS6053
  for an unchanged tracked user route. Serial reruns passed.
- Backend `npm test` passed 629 with 496 gated skips. `npm run test:e2e`
  passed all 503 tests in 23 files with transactions enabled.
  `npm run certify:release` returned CERTIFIED_STATIC for 39 route files,
  172 permissions and 14 critical paths. That full local run started on
  the previous test tooling. After refreshing the backend tools, typecheck,
  lint and the 57 focused E2E cases passed again.
- Frontend `npm test` passed 356 on the updated tools.
  `npm run verify:status-system` passed 66 tests and 12 responsive cases.
  `npm run verify:platform-business` passed the administrator journey.
  `npm run verify:sales-demo` passed 14 groups with both themes, keyboard
  checks, 1440, 834 and 390 px widths and zero console errors.

## Dependency review

The frontend production audit initially reported a high finding in
es-toolkit 1.52.0. The updated lockfile resolves 1.54.0 via Recharts.
The wider audit identified critical development findings in Vite and
cross-spawn. Targeted npm updates within existing manifest ranges include
Vite 8.4.5, cross-spawn 7.1.2 and Vitest 5.1.2. No forced upgrades or
package manifest changes were made.

Both `npm audit --omit=dev --audit-level=high` runs returned zero findings.
Both `npm audit --include=dev --audit-level=high` runs passed with zero high
or critical findings. Nine moderate backend and seven moderate frontend
entries remain in the minimatch lint dependency chain. Resolve them with
compatible upstream tooling and verify again before rollout.

## Hosted verification

The fast-forward push of [`cd4e53c865ef0b513452436fb79eb4a8397b761c`](https://github.com/HillaryMurimi/Fort-Knox/commit/cd4e53c865ef0b513452436fb79eb4a8397b761c)
was verified on remote main. [Quality 51359350436](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/51359350436)
completed successfully at 17:50:32 Africa/Nairobi on 23 December 2026.
All three jobs matched the exact implementation SHA.

- [Backend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/51359350436/job/158675215949) used Vitest 5.1.2 with 629 passes,
  496 gated skips and all 503 separate E2E cases passing. The production
  build and static release certification passed.
- [Frontend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/51359350436/job/158675215764) used Vitest 5.1.2 with 356 tests
  and 66 status checks passing. The production build, 12 responsive cases,
  administrator and sales browser journeys passed.
- [Coolify images](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/51359350436/job/158675215163) passed the build and synthetic
  smoke tests without deployment.

## Changed files

Created `docs/completion-reports/2026-12-23-onboarding-agent-privacy.md`. No files were deleted.

- `apps/backend/package-lock.json`
- `apps/backend/src/database/models/SalesAgent.ts`
- `apps/backend/src/modules/sales/sales-agent.openapi.ts`
- `apps/backend/src/modules/sales/sales-agent.repository.ts`
- `apps/backend/src/modules/sales/sales-agent.service.ts`
- `apps/backend/src/modules/sales/sales-outreach.service.ts`
- `apps/backend/tests/e2e/sales-agent.e2e.test.ts`
- `apps/backend/tests/e2e/sales-assistance.e2e.test.ts`
- `apps/backend/tests/e2e/sales-outreach.e2e.test.ts`
- `apps/frontend/package-lock.json`
- `apps/frontend/scripts/verify-sales-demo.mjs`
- `apps/frontend/src/components/sales/sales-agent-control.tsx`
- `docs/AI_SALES_CONTINUATION.md`
- `docs/SECURITY.md`
- `docs/DATABASE_DESIGN.md`
- `docs/ROLES_PERMISSIONS.md`
- `docs/API_SPECIFICATION.md`
- `docs/TESTING_STRATEGY.md`
- `docs/AI_REVENUE_GROWTH_ROADMAP.md`
- `docs/CODEX_EXECUTION_TRACKER.md`

## Owner actions and remaining work

No credentials or manual data migration are needed. Review the organization
link and regenerate any legacy pending Onboarding Success recommendations
or stale drafts. No historical records were backfilled. Check retention and
access policy for any prior real model processing before enabling live use.
Controlled fixtures do not establish external provider acceptance.

No staging or production deployment, live communications, payments or
external AI execution were performed. Next in M5, test contact policy and
spending controls together under retries and concurrent changes, review
remaining development dependencies and define experiment attribution and
minimum sample sizes before M6 Coolify staging readiness.

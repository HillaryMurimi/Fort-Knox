# M3 central workload supervision delivery

## A. Executive verdict

**M3 ENGINEERING COMPLETE.** Local acceptance and all three hosted Quality jobs passed on exact implementation SHA `e47d04cf571d2b9de850a5abcbfba960bad4a5b6`. Hosted acceptance completed on **2026-11-26 at 12:07:31 Africa/Nairobi**. This is not production or live-provider authorization.
Continued on 2026-11-26, Africa/Nairobi. This report distinguishes engineering
acceptance from deployment or live-provider authorization. No staging or
production deployment, owner database mutation or live outbound activation is
authorized or performed by this delivery.

## B. Repository state

Started on `main` at `5078b2f809a58546b9e2e832df5adc510102f95f`.
Implementation `e47d04cf571d2b9de850a5abcbfba960bad4a5b6` was committed and pushed normally to `main`; `git ls-remote origin refs/heads/main` confirmed that exact SHA. No force push, branch-protection bypass or competing changes were integrated. The tracked working tree was clean after publication; existing untracked `.continue/` is excluded and untouched. A documentation-only acceptance follow-up records this completed workflow and leaves implementation unchanged; its commit is available in this report's Git history.

## C. Architecture findings

Reused SalesAgentRun as the workload, existing leased Job processing,
SalesAgentApproval, sales transactions, platform switches, worker telemetry,
RBAC/ABAC, exact financial evidence and the existing AI Agents workspace.
Closed gaps in persisted stage ownership, stale Job acknowledgements,
stage-specific retry policy, assignment, escalation, safe controls and worker
visibility. No competing scheduler, financial model or messaging engine was added.

## D. Implemented capabilities

- Explicit administrator opt-in behind OFF-by-default SALES_WORKLOAD_SUPERVISION.
- Durable stage checkpoints with transactional audit and generation fencing.
- Bounded read-stage recovery, backoff, heartbeat renewal and total deadlines.
- Unknown provider outcomes escalate without automatic replay or budget refund.
- Revision-bound pause, resume, retry, cancellation, assignment, escalation and closure.
- Current requesting-principal, owner, policy, consent/customer and financial-source checks.
- Existing screen overview, filters, stage/owner details, confirmed controls and paged history.
- Bounded operational measurements with completeness labels and actual worker heartbeat.

## E. Recovery safety proof

| Persisted stage | Recovery | Fencing / side effects |
| --- | --- | --- |
| QUEUED | Same deduplicated generation Job | Creation commits run, Job and audit together |
| VALIDATING / CONTEXT | Retry classified transient read failures within retained limits | New generation, current authority/policy/source qualification; old owner cannot write |
| PROVIDER | Escalate unknown external outcome | No model/research replay; retained budget reservation; human reconciliation |
| REVALIDATING | Escalate after interrupted model result | No silent regeneration; late result cannot publish |
| WAITING_APPROVAL | Preserve exact durable proposal; pause/resume only while valid | Current source hash and policy rechecked on approval; expiry invalidates proposal |
| COMPLETED / CANCELLED / FAILED | No execution replay | Existing transaction and approval-generation uniqueness protect internal effects |

The [contract and runbook](../M3_WORKLOAD_SUPERVISION.md) define crash boundaries,
retry limits, command semantics, reconciliation, thresholds and rollback.
Job completion alone is not an exactly-once guarantee for external providers.

## F. Security and authorization

All supervised runs, approvals and audit history are platform-only, including
otherwise delegated agent types. Assignment never grants authority or changes
the originating actor. Fresh administrator assurance protects controls.
Unknown provider outcomes cannot resume/retry. Autonomous campaign/follow-up
bindings are rejected. Existing outbound consent, suppression, approvals,
spending limits and provider controls remain authoritative. No financial ledger
or invoice is mutated by a supervisory action. Audit failure rolls back business
state. Customer/model text remains untrusted output subject to existing tool allowlists.

## G. Quality results

Earlier local default run: backend **614 passed / 442 gated skips**, frontend
**352 passed**. Gated tests are exercised by the full E2E command separately.
Combined agent/revenue/supervisor regression passed **84** before additional
recovery edge-case tests. An earlier frontend run caught the missing
RETRY_SCHEDULED status registry entry; the entry was implemented and all 352
frontend tests then passed. The first focused supervisor run caught a queue
inspection timestamp incorrectly blocking acquisition; the ownership query was
corrected without weakening tests. An interrupted earlier full E2E run had no
final result and is not claimed as passing.

On 2026-11-25, root `npm run typecheck` passed; root `npm run lint` passed with 806 backend and 27 frontend warnings, zero errors.

Static `npm run certify:release` passed: CERTIFIED_STATIC, 39 route files, 172 permissions, 13 critical paths. The first 451-case full E2E attempt had 450 passes and one newly added metric assertion failure while source edits overlapped the running suite. A fresh focused run passed all 30 cases; the clean complete rerun then passed **451/451 E2E tests across 23 files**, with no skipped E2E cases (421.08 seconds).

Production dependency audits (`npm audit --omit=dev`) passed with **zero vulnerabilities in both workspaces** on 2026-11-25. The frontend install audit still reports 10 development-tool findings (9 moderate, 1 high); those are outside production dependencies and were not broadly upgraded in this feature. Static certification is not live integration or production authorization.

Final root `npm run test` passed: backend **614 passed / 444 gated skips**, 100 passed files / 22 skipped; frontend **352 passed**, 46 files, zero skips. The separate complete E2E command passed all **451** cases, including the gated suites.

The final backend E2E rerun on 2026-11-26 passed **452/452 tests across 23 files**, zero skips, in 427.45 seconds. This includes the additional exact-generation delivery-exhaustion test: a dead-letter Job escalates without reviving delivery or invoking a provider. Both production dependency audits were refreshed on 2026-11-26 and still report zero vulnerabilities.

Refreshed root lint passed on 2026-11-26: **809 backend warnings / 27 frontend warnings, zero errors**. Frontend tests passed **352/352 across 46 files**, zero skips. Status verification passed **66 tests** plus **12 light/dark responsive browser cases**, covering contrast, labels, reduced motion and overflow. The final delivery-exhaustion test is additional to the earlier default run; it passed in the complete E2E execution rather than being counted as an executed default-suite test.

The sales browser journey passed on 2026-11-25, including real-worker read-stage recovery, current source review, exact-payload approval, unknown-provider escalation and closure. The first browser attempt exposed an ambiguous select accessible name and duplicate sibling React keys; explicit control labeling and a distinct workload component key fixed these without relaxing assertions. Recovery waits for its persisted randomized backoff. Responsive assertions cover 320/390/834/1440 widths in both themes; light 320 and dark 390 source-review screenshots were visually inspected.

On 2026-11-26 the administrator browser journey also passed password/selected OTP, bypass denial/logout, all sidebar destinations, malformed control-plane recovery, plans, retained Morning Brief, critical action and organization drill-down on desktop/mobile with demo interception disabled. Root production builds and root typecheck passed on the final source. Static certification was refreshed successfully on the final source with the same 39 routes / 172 permissions / 13 critical paths.

**Hosted exact-SHA acceptance:** [Quality 45787967936](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/45787967936) completed successfully for `e47d04cf571d2b9de850a5abcbfba960bad4a5b6`:

- [Backend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/45787967936/job/139799493128): typecheck, lint, **614 default passes / 445 gated skips**, **452 full E2E passes / zero skips**, build and CERTIFIED_STATIC passed. Default gated cases were exercised by the separate E2E job step.
- [Frontend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/45787967936/job/139799493342): typecheck, lint, **352 tests**, production build and all three browser journeys passed on Linux Chrome, including **66 status tests / 12 responsive theme cases** and supervised financial-source recovery/approval/unknown-outcome closure.
- [Coolify images](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/45787967936/job/139799493558): synthetic image builds and smoke checks passed. This job did not deploy to an owner environment.
Synthetic providers and replica-set fixtures establish engineering behavior,
not live provider delivery, production throughput or customer financial results.

Next.js was patched from 16.4.3 to 16.4.6 after the production audit flagged affected versions through 16.4.4. See the [upstream advisory](https://github.com/vercel/next.js/security/advisories/GHSA-f3mh-rxg3-f5g2) and [release](https://github.com/vercel/next.js/releases/tag/v16.4.6). No broad dependency upgrade was performed.

## H. Files

Implementation inventory: **39 files: 8 added, 31 modified, zero deleted**. Added files are the workload policy/service, backend workload unit/E2E tests, frontend workload component/tests, workload contract/runbook and this report. Other entries below are modifications. The acceptance follow-up changes only this report, the execution tracker and the two roadmaps.

### Backend

- `apps/backend/scripts/serve-sales-demo-test.ts`
- `apps/backend/src/config/env.ts`
- `apps/backend/src/core/observability/platform-telemetry.ts`
- `apps/backend/src/database/models/SalesAgent.ts`
- `apps/backend/src/modules/jobs/job.service.ts`
- `apps/backend/src/modules/sales/sales-agent.controller.ts`
- `apps/backend/src/modules/sales/sales-agent.openapi.ts`
- `apps/backend/src/modules/sales/sales-agent.repository.ts`
- `apps/backend/src/modules/sales/sales-agent.schemas.ts`
- `apps/backend/src/modules/sales/sales-agent.service.ts`
- `apps/backend/src/modules/sales/sales-feature.registry.ts`
- `apps/backend/src/modules/sales/sales-workload.policy.ts`
- `apps/backend/src/modules/sales/sales-workload.service.ts`
- `apps/backend/src/modules/sales/sales.routes.ts`

### Frontend

- `apps/frontend/package-lock.json`
- `apps/frontend/package.json`
- `apps/frontend/scripts/verify-sales-demo.mjs`
- `apps/frontend/src/components/sales/sales-agent-control.tsx`
- `apps/frontend/src/components/sales/sales-workload-supervision.tsx`
- `apps/frontend/src/lib/data/sales-agents.ts`
- `apps/frontend/src/lib/status.ts`

### Tests

- `apps/backend/tests/e2e/sales-workload.e2e.test.ts`
- `apps/backend/tests/unit/sales-workload.test.ts`
- `apps/frontend/src/lib/data/sales-workloads.test.tsx`

### Documentation

- `docs/AI_REVENUE_GROWTH_ROADMAP.md`
- `docs/API_SPECIFICATION.md`
- `docs/ARCHITECTURE.md`
- `docs/CODEX_EXECUTION_TRACKER.md`
- `docs/DATABASE_DESIGN.md`
- `docs/DEVELOPMENT_ROADMAP.md`
- `docs/FEATURES.md`
- `docs/M3_WORKLOAD_SUPERVISION.md`
- `docs/MASTER_CONTEXT.md`
- `docs/REVENUE_AGENT_REVIEWS.md`
- `docs/ROLES_PERMISSIONS.md`
- `docs/SALES_REVENUE_INTELLIGENCE.md`
- `docs/SECURITY.md`
- `docs/TESTING_STRATEGY.md`
- `docs/completion-reports/2026-11-25-workload-supervision.md`

Infrastructure: unchanged. No files deleted. Frontend manifest/lockfile changes are limited to the Next.js 16.4.6 security patch. Secrets, generated logs, local environment files and pre-existing `.continue/` are excluded.

## I. Database and deployment requirements

Optional versioned SalesAgentRun.supervision and SalesAgentApproval.supervised
fields preserve historical records. Additive `sales_workload_due` and
`sales_workload_recent` indexes use the existing `sales:create-indexes` command.
Production supervision refuses enablement without correctly shaped indexes;
an absent optional collection does not stop unrelated Jobs.

API and workers must use matching versions. Keep supervision OFF, install
indexes in the separately authorized target replica set, drain old workers,
release matching API/worker images, validate synthetic behavior, then separately
approve enablement. For rollback, disable and drain/close supervised work before
old binaries resume; retain evidence and audit. No historical adoption or
destructive migration is needed.

## J. Remaining owner actions

No new credentials are required by this code. Optional centrally validated
backend settings are SALES_WORKLOAD_MAX_ATTEMPTS (3),
SALES_WORKLOAD_RECOVERY_MINUTES (60), SALES_WORKLOAD_DEADLINE_HOURS (24) and
SALES_WORKLOAD_STAGE_TIMEOUT_SECONDS (180). Review these defaults in Coolify
before any separately authorized rollout. Existing AI/provider credentials,
budgets and customer-contact permissions remain separate activation decisions.
Approve target-environment index installation and deployment separately; test
provider uncertainty resolution and operational alert thresholds in staging
before considering live use. No manual database edits should force recovery.

## K. Next milestone

After M3 acceptance, M4 verifies the lead-to-payment-to-onboarding evidence chain
and retention attribution using the existing ledger and supervised workflows.
Completed reviews and workload counts must not be reported as earned revenue.
No unrelated M4 implementation or autonomous intervention starts in this delivery.

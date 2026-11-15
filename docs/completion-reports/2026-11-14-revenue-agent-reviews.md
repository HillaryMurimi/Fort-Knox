# M3 — evidence-bound internal revenue reviews

Status: ACCEPTED — first M3 internal-review increment. Local acceptance passed 2026-11-14; exact-SHA hosted Quality completed successfully on 2026-11-15 at 05:03:44 Africa/Nairobi. No staging/production deployment or live outbound activation is authorized or initiated. Central M3 workload/stage-recovery orchestration remains open.

## Implemented journey and connection to M2

The administrator selects a canonically linked customer, currency and closed Nairobi month in the existing AI Agents workspace. Revenue Supervisor interprets qualified movements; Retention & Experience requires a still-current contraction or churn event. Existing Jobs, leases, provider budgets and approvals handle execution. The UI separates untrusted model prose from retained exact-money sources and an evidence fingerprint, and reuses Revenue source drill-down. Approval records an internal review only; it creates no customer message, shared CRM note, assistance case, child agent task or financial mutation.

This is the first M3 increment on the accepted M2 ledger, not completion of central workload/stage-recovery orchestration. The [implemented contract](../REVENUE_AGENT_REVIEWS.md) defines all gates, scope limits and remaining work.

## Before/after and defects found

- Previously the six-agent runtime had no qualified financial context or dedicated retention review. The new agents consume the existing historical read model, a complete reconciled bridge, retained event/proof IDs, current subscription agreement, reviewed customer identity and current CRM/consent revisions. No snapshot subtraction, catalog repricing or optimistic revenue forecast becomes a trigger.
- Before generation, after generation and before approval, missing, changed, truncated, open-period, stale, cross-currency or demo evidence fails closed. The hash binds the full report source digest, customer source records, selected period/currency, identity and current subscription/customer state. Only `REVENUE_REVIEW` is permitted.
- Focused testing caught Mongoose subdocument internals being passed to strict selection validation. The worker now passes only month/currency; the strict schema was preserved. The corrected focused run passed 48 cases before the additional current-state/tamper/expiry tests.
- Release auditing found installed Mongoose 9.9.5 affected by newly reported advisories. Upstream identifies 9.11.4 as patched for [connection-level filter sanitization](https://github.com/advisories/GHSA-gg4r-jv3p-qx3c) and [inherited-property writes](https://github.com/advisories/GHSA-8332-j7wj-wjw4). Mongoose is now 9.11.4 with its required Kareem/MongoDB/mquery updates; the production dependency audit returns zero vulnerabilities. Refreshed verification is recorded below.

- Browser verification found two setup/state issues: private fixture configuration lacked session context, and the remounted agent tab retained a recently cached NOT_CONFIGURED catalog after a server-side configuration change. The fixture now uses the actual browser-established session and existing indexes; the catalog refreshes on mount, and the journey waits for AVAILABLE before queueing. No fresh-auth or execution gate was bypassed.

- The next browser attempt passed queue/worker execution, source inspection/focus restoration, and all eight review viewport/theme combinations, then exposed an ambiguous approval dropdown label. The existing selector now has explicit aria-label=Decision; the exact-name browser assertion remains unchanged.

## API, database and authorization

Existing `POST /api/v1/sales/success/agent-runs` adds two enum keys with required `revenueSelection: { month, currency }`. The existing run/detail/control/decision endpoints are reused, and OpenAPI describes the new constraints. `SalesAgentRun` adds optional selection/evidence/hash fields; the approval hash binds action plus evidence. Existing command, generation and Job uniqueness indexes remain authoritative. No new collection/index, historical rewrite, owner-database migration or environment secret is added.

Only real platform administrators may access these agents. Assigned sales delegates cannot create/read/control them or discover their runs/approvals; financial prose is never copied to shared CRM notes. SALES_ANALYTICS, runtime and per-agent controls remain mandatory and OFF by default. Approval requires fresh administrator assurance, an active original principal, enabled/unpaused origin agent, unexpired exact proposal and current matching evidence. State/review/audit commit together. Opted-out customers can be reviewed internally, but consent and suppression are unchanged and channel contact eligibility is explicitly not evaluated. All existing outreach consent, timing, content approval, provider, assignment and spending controls remain independent.

## Verification record

Initial root typecheck and lint passed; lint reported warnings, zero errors. Root default tests passed **597 backend** and **346 frontend** cases. The same counts passed again after the dependency patch (backend: 99 files, 414 E2E-gated skips; frontend: 45 files). The complete E2E rerun passed 421/421. Final typecheck, lint, frontend tests and both production builds passed after the browser-driven UI fixes. Hosted Quality subsequently passed all jobs on exact correction SHA `01cbf0a5465ba560573ca0aae248c1360d779684`.

The new suites cover exact money beyond Number safety, evidence/chain/period/currency limits, current subscription agreement, changed proof before/during/after model generation, identity and consent changes, revoked authority, disabled controls, forbidden outreach tools, replay, expired/tampered approvals, audit rollback, delegated isolation and zero outbound artifacts. Frontend coverage checks escaped context, exact money, explicit period submission and denied/preview isolation. The browser fixture uses private test-only IPC and a controlled model with real API/Job/approval/source paths; it forbids outbound sends and checks 320/390/834/1440 widths in both themes.

The first full E2E attempt had 420 passes and one new-fixture failure: a bulk subscription update hit the existing SUBSCRIPTION_BULK_REPLACEMENT_UNSUPPORTED guard. The fixture now uses supported updateOne; production protection remains unchanged. After the patch, all revenue-review cases passed; full E2E had 420 passes and one existing landlord-onboarding journey timeout at the unchanged five-second limit. Both failed attempts are retained as evidence. The complete unchanged-limit rerun passed all **421 E2E cases in 22 suites** in 786.48 seconds on 2026-11-14 at 16:10 Nairobi, including the previously timed-out onboarding journey.

Review also closed the legacy agent-context endpoint to delegated callers selecting the two financial agents, with a regression test.

Production `npm run build` passed for both workspaces with development bypass/demo disabled. Static `npm run certify:release` passed under the same synthetic test environment as hosted CI: 39 route files, 172 permissions, 13 critical OpenAPI paths. An earlier certification invocation inherited NODE_ENV=production and correctly refused incomplete production configuration; the subsequent static check did not weaken production environment validation.

Browser status verification passed all 66 status tests and 12 light/dark device cases with computed contrast, reduced motion and no overflow. The full SUPER_ADMIN platform-business browser journey passed with local demo interception disabled. The full sales browser journey subsequently passed, including queue/leased worker execution, source drill-down/focus return, all eight revenue-review viewport/theme cases, exact-evidence approval, the remaining sales/pilot stories, zero uncaught browser errors and zero outbound dispatch.

Full backend development-tool audit: 14 advisories (11 moderate, 3 high; no critical), including transitive brace-expansion, source-map-js and vite. Production-only backend and frontend audits both returned zero again on 2026-11-15. Development-tool remediation remains a separate bounded dependency task; no blanket audit fix or breaking upgrade was applied.

Final local commands (all passed unless explicitly noted):

| Command | Result |
| --- | --- |
| `npm run typecheck` | Both workspaces passed |
| `npm run lint` | 0 errors; 746 backend / 27 frontend warnings |
| `npm run test` | 597 backend passed; 414 E2E-gated skips; 346 frontend passed |
| `npm --prefix apps/backend run test:e2e` | 421/421 passed, 22 suites; transactions enabled |
| `npm --prefix apps/frontend test` after UI fixes | 346/346 passed, 45 files |
| `npm run build` with production mode and preview disabled | Both production builds passed |
| `npm run certify:release` in CI test configuration | CERTIFIED_STATIC; 39 route files / 172 permissions / 13 critical paths |
| `npm --prefix apps/frontend run verify:status-system` | 66 tests and 12 visual/device cases passed |
| `npm --prefix apps/frontend run verify:platform-business` | Full administrator journey passed |
| `npm --prefix apps/frontend run verify:sales-demo` | Full sales/pilot + new review journey passed; 0 runtime errors / 0 sends |
| `npm --prefix apps/backend audit --omit=dev` | 0 vulnerabilities |
| `npm --prefix apps/frontend audit --omit=dev` | 0 vulnerabilities |
| `npm --prefix apps/backend audit --json` | 14 development-tool advisories retained above |
| `git diff --check` and addition/inventory review | Passed; no env files or live credential patterns; 37 feature files |

Local logs use ignored `ci-m3-*` files. The final acceptance rerun uses `ci-m3-acceptance-*`; browser success is `ci-m3-browser-sales-4.log`, and the paced harness rerun is `ci-m3-browser-sales-paced.log`. Light/dark captures were inspected independently, including 390px light and 320px dark review surfaces (`pcc-revenue-review-*.png` in the local temporary directory). No local Docker smoke run was claimed; the successful hosted Coolify-image job supplies synthetic container evidence.

## Hosted correction — 2026-11-15

The [initial frontend job](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/43598944761/job/132459345757) passed typecheck/lint/unit/build, status verification, administrator browser verification and the new revenue review, then failed in the later security-demo command with `429 RATE_LIMITED` instead of 200 (`verify-sales-demo.mjs`, action helper, original lines 584/778). The combined sales run reached this step in about 57 seconds on hosted Linux, exhausting the existing global 300-request/minute IP budget; the slower local run naturally spanned several windows. Backend authorization and the limiter behaved correctly.

The harness now shares 250ms dispatch spacing across every browser context and forwards original API requests unchanged. It does not rotate IPs, increase limits, bypass middleware, mock a response, retry a financial command or weaken expected statuses. Direct fixture calls retain headroom. Production application and limiter code are unchanged. The complete paced journey passed locally on 2026-11-15 at 04:56 Nairobi (`ci-m3-browser-sales-paced.log`): all stories, both themes, keyboard checks, zero runtime errors and zero sends. `node --check` and diff checks passed. Only the harness and delivery documentation change in this correction; production application code is identical to the already verified implementation. All hosted jobs subsequently passed on the correction SHA.

## Delivery and remaining actions

Implementation commit `8d34d9eee9b59c871c8f8b11ccf70461158e69b8` and browser-budget correction `01cbf0a5465ba560573ca0aae248c1360d779684` were committed and pushed normally to main, with remote SHA verified. [Initial Quality 43598944761](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/43598944761) failed only the frontend journey described above; backend and Coolify images passed.

[Quality 43665447703](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/43665447703) completed **success** on exact SHA `01cbf0a5465ba560573ca0aae248c1360d779684`, with final workflow update 2026-11-15 02:03:44 UTC / 05:03:44 Africa/Nairobi:

| Hosted job | Confirmed result |
| --- | --- |
| [Backend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/43665447703/job/132663669671) | Typecheck, lint, 597 default tests (414 E2E-gated skips), all 421 full E2E tests, production build and CERTIFIED_STATIC passed |
| [Frontend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/43665447703/job/132663669668) | Typecheck, lint, 346 tests, production build, 66 status tests / 12 visual cases, administrator browser journey and full paced sales/review journey passed; zero uncaught browser errors |
| [Coolify images](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/43665447703/job/132663669494) | Image builds, API readiness, web response and worker heartbeat passed with synthetic CI services |

Container smoke testing is synthetic verification, not deployment authorization or live-provider certification. This documentation-only acceptance follow-up does not change the tested application or harness.

No owner action is required to leave the new agents OFF. Before a separately authorized release, complete M2's additive index rollout and real-provider reconciliation, release matching API and worker, review existing AI provider/privacy terms and rate/budget settings, then deliberately enable only the reviewed controls. There are no new credentials to paste into `.env`. No live provider call, database migration, deployment or customer contact was performed during implementation.

Next connected work: central M3 workload supervision and bounded stage-aware recovery with explicit assignment/escalation policy. Any future contact execution needs independently proven current permissions, consent, suppression, content review and spending/timing gates. Provider completeness, historical financial attribution, real integration acceptance and M4–M8 remain separate.

## File inventory

Created:

- `apps/backend/src/modules/sales/sales-revenue-review.service.ts`
- `apps/backend/tests/e2e/sales-revenue-review.e2e.test.ts`
- `apps/backend/tests/helpers/revenue-review-fixture.ts`
- `apps/backend/tests/unit/revenue-review.test.ts`
- `apps/frontend/src/components/sales/sales-revenue-review-evidence.tsx`
- `docs/REVENUE_AGENT_REVIEWS.md`
- `docs/completion-reports/2026-11-14-revenue-agent-reviews.md`

Modified:

- `apps/backend/package.json`
- `apps/backend/package-lock.json`
- `apps/backend/scripts/serve-sales-demo-test.ts`
- `apps/backend/src/database/models/SalesAgent.ts`
- `apps/backend/src/modules/sales/revenue-history.repository.ts`
- `apps/backend/src/modules/sales/sales-agent.openapi.ts`
- `apps/backend/src/modules/sales/sales-agent.repository.ts`
- `apps/backend/src/modules/sales/sales-agent.schemas.ts`
- `apps/backend/src/modules/sales/sales-agent.service.ts`
- `apps/backend/src/modules/sales/sales-intelligence.catalog.ts`
- `apps/backend/src/modules/sales/sales-success.openapi.ts`
- `apps/backend/src/modules/sales/sales-success.service.ts`
- `apps/backend/tests/e2e/sales-agent.e2e.test.ts`
- `apps/backend/tests/e2e/sales-success.e2e.test.ts`
- `apps/frontend/scripts/verify-sales-demo.mjs`
- `apps/frontend/src/components/sales/sales-agent-control.tsx`
- `apps/frontend/src/lib/data/sales-agents.test.tsx`
- `apps/frontend/src/lib/data/sales-agents.ts`
- `docs/AI_REVENUE_GROWTH_ROADMAP.md`
- `docs/API_SPECIFICATION.md`
- `docs/ARCHITECTURE.md`
- `docs/CODEX_EXECUTION_TRACKER.md`
- `docs/DATABASE_DESIGN.md`
- `docs/DEVELOPMENT_ROADMAP.md`
- `docs/FEATURES.md`
- `docs/MASTER_CONTEXT.md`
- `docs/ROLES_PERMISSIONS.md`
- `docs/SALES_REVENUE_INTELLIGENCE.md`
- `docs/SECURITY.md`
- `docs/TESTING_STRATEGY.md`

Deleted: none. Pre-existing `.continue/` is excluded from this delivery. The backend package.json and package-lock.json also change for the targeted Mongoose remediation.

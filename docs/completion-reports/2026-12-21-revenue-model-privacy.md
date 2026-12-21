# M5 financial review model privacy

## Scope and result

M5 integration and security verification, 21 December 2026 at 16:03 Africa/Nairobi.
This increment extends M4's verified evidence into the two financial agent
requests. M5 remains in progress.

Previously the agent worker combined the complete review snapshot with the
general CRM view and a free-text objective. In a disposable replica set, two
new tests failed and 20 existing cases passed. The controlled model saw a
synthetic private onboarding note, contact addresses and billing identifiers
for both agents. This reproduces a data handling defect. It does not establish
that any real customer data reached a provider.

The worker now skips the general CRM view for financial reviews and explicitly
selects model fields from qualified evidence. Exact monthly portfolio amounts
go only to Revenue Supervisor. Both agents receive the selected customer's
movement IDs, event types, dates and exact values plus subscription, consent,
trigger and policy information. Neither receives proof IDs, free-text
objectives, contact details, unrelated customer records or CRM narrative.
The model receives a fixed objective for its role. Budget sizing uses the
actual projected request. Internal evidence fingerprints still bind all
contributing data.

## Administrator journey and authority

In Sales & Customer Success → AI Agents, select Revenue Supervisor or Retention
& Experience, enter the customer ID, internal objective and closed Nairobi
month and currency. The form explains the objective policy. Review the
proposal and inspect original sources under the existing platform admin
checks. Approval records an internal decision only. Contact, pricing, billing
and other autonomous actions remain unavailable. Changed evidence, permissions
and configuration still invalidate stale reviews.

- Existing `POST /api/v1/sales/success/agent-runs` and
  `GET /api/v1/sales/success/agent-runs/{runId}` retain their request and
  response shapes. OpenAPI documents internal objective handling.
- Queued financial reviews with campaign, calendar, research or follow-up
  fields block before tool use or spending. Replaying them skips execution.
- No schema, index, migration, dependency, role, permission, switch or
  environment changes. No existing invoice, review or audit record rewritten.

## Verification

- `npm --prefix apps/backend test -- tests/e2e/sales-revenue-review.e2e.test.ts`
  with E2E and transaction flags passed all 26 cases. Two new cases compare
  the entire provider context with two organizations present and verify
  internal approval with opt-out preserved. Four new cases verify zero model
  requests, zero daily runs, zero approvals and no outbound work.
- Backend `npm run typecheck`, `npm run lint` (810 warnings, zero errors),
  `npm test` (629 passed, 487 gated skips), `npm run test:e2e` (494 passed
  across 23 files, transactions enabled), `npm run build` and
  `npm run certify:release` passed. Static certification covered 39 route
  files, 172 permissions and 14 critical paths.
- `npm audit --omit=dev --audit-level=high` passed for both applications.
  Backend had zero findings. Frontend had five moderate findings involving
  exceljs, archiver, archiver-utils, glob and zip-stream. No high or critical
  production dependency findings.
- Frontend `npm test` (356 passed), `npm run typecheck`, `npm run lint`
  (27 warnings, zero errors) and `npm run build` passed.
- `npm run verify:status-system` passed 66 tests and 12 light/dark responsive
  cases. `npm run verify:platform-business` passed the administrator journey.
  `npm run verify:sales-demo` passed 14 groups across 1440, 834 and 390 px,
  both themes and keyboard checks, with zero console errors. Coverage includes
  the objective notice, supervised recovery, movement drill-down, internal
  approval and no outbound work.

## GitHub verification

Implementation [`a271f4b889f46e1d75b61895fb599aa06542b8c8`](https://github.com/HillaryMurimi/Fort-Knox/commit/a271f4b889f46e1d75b61895fb599aa06542b8c8)
was pushed by fast-forward and confirmed on remote `main` at 16:12
Africa/Nairobi on 21 December 2026. [Quality 50806764719](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/50806764719)
completed successfully on that exact SHA at 16:11:51 Africa/Nairobi.

- [Backend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/50806764719/job/156794412113) passed with 629 tests,
  487 gated skips, 494 E2E passes, build and static release certification.
- [Frontend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/50806764719/job/156794411668) passed with 356 tests,
  build, status checks and administrator and sales browser journeys.
- [Coolify images](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/50806764719/job/156794411145) passed the
  build and synthetic smoke checks. Deployment remains unauthorized.

## File inventory

Created `docs/completion-reports/2026-12-21-revenue-model-privacy.md`. No deletions.

Modified files

- `apps/backend/src/modules/sales/sales-agent.service.ts`
- `apps/backend/src/modules/sales/sales-revenue-review.service.ts`
- `apps/backend/src/modules/sales/sales-agent.openapi.ts`
- `apps/backend/tests/e2e/sales-revenue-review.e2e.test.ts`
- `apps/frontend/src/components/sales/sales-agent-control.tsx`
- `apps/frontend/scripts/verify-sales-demo.mjs`
- `docs/REVENUE_AGENT_REVIEWS.md`
- `docs/SECURITY.md`
- `docs/API_SPECIFICATION.md`
- `docs/TESTING_STRATEGY.md`
- `docs/AI_REVENUE_GROWTH_ROADMAP.md`
- `docs/CODEX_EXECUTION_TRACKER.md`

## Limitations and owner actions

No owner configuration is needed for this patch. Before any live use, review
provider retention and processing of sensitive movement IDs and amounts.
If an earlier build was connected to a provider, review the historical
requests and retention policy through authorized records. This patch only
affects future generation. Controlled tests establish no live acceptance.
No staging or production deployment, external model call, customer message,
payment or service activation was performed.

Next in M5, isolate the Onboarding Success model request from the full
onboarding monitor, including billing proof IDs, and test changes to customer
links and delegated scope across execution and assistance approval. Verify
contact safeguards, experiment sample and attribution rules and dependency
remediation before M6 Coolify staging readiness.

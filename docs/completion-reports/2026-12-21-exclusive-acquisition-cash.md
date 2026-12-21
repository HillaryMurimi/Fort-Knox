# M4 · Exclusive acquisition cash

21 December 2026, Africa/Nairobi. Third M4 increment on top of
[historical claim review](2026-12-21-attribution-reconciliation.md).

## What operators can do

Previously, agent and team targets could be planned but had no financial
actuals. A Super Admin can now give a campaign an optional revenue team
code, review that assignment during approval, and compare collected-cash
targets to verified acquisition payments. In **Revenue**, choose the
reporting dates and currency to see assigned, unallocated and gross cash.
The row for an agent and its optional team describes a single payment group.
The same money must never be added together across these two target views.

## Implementation and safeguards

- Campaign create and draft replacement accept an optional reviewed
  `revenueTeam` code. The code is a reporting label, with no membership or
  permission effect. It participates in approval when supplied. Existing
  approvals without a code retain their hash format.
- SalesAttribution freezes optional winningLinkId, creditAgent and creditTeam
  on insert. Eligibility uses the existing consent, verified owner, identity,
  tracking, window and approved campaign checks. The last eligible touch wins.
  No new collection, index, migration, service switch or backfill.
- GET `/api/v1/sales/success/revenue` uses one LIVE invoice snapshot for
  gross cash and allocation. Payment claims must match their organization's
  invoice, processed proof, signed contract, subscription, original cohort
  and winning link. BigInt totals preserve exact minor units within each
  currency. Only aggregates reach the overview. The target detail endpoint
  evaluates all qualifying rows before the 20-row display limit.
- Existing platform-admin, analytics, campaign, step-up and audit controls
  apply. Overview reads audit the allocation rule and balance. Target reads
  record the revision and actual. No approval bypass, live communication,
  financial intervention or new AI authority. No change to invoices or MRR.

## Verification

- Backend via `npm --prefix apps/backend run` for each script. `typecheck`
  passed. Final `lint` passed with 812 warnings and no errors. `test`
  passed 616 tests with 477 gated skips. `test:e2e` ran all 484 tests
  across 23 files with transactions enabled and no skips. `build` and
  `certify:release` passed (39 route files, 172 permissions, 14 critical paths).
  The first focused run found that payment-only checks read an absent
  activation array. Moving that read to the activation branch fixed it.
  All 58 focused revenue and campaign tests passed.
- Frontend via `npm --prefix apps/frontend run` for each script. `test`
  passed 356 tests. `typecheck`, `lint` (27 warnings and no errors) and
  `build` passed. Chrome `verify:status-system` passed 66 status tests
  and 12 responsive cases. `verify:platform-business` passed.
- In `verify:sales-demo` the isolated acquisition receipt initially made
  the unrelated, later retention journey fail its complete-ledger gate.
  The test now removes only its own temporary acquisition fixture before
  the governed agent journey. No evidence requirement or timeout changed.
  The rerun passed all 14 journey groups with zero console errors. It verified
  KES 777.77 assigned plus KES 10,000.01 unallocated equals KES 10,777.78
  gross, and checked Revenue at 320, 390, 834 and 1440 px in both themes.

Production dependency checks used `npm audit --omit=dev --audit-level=high`
in each app. Both passed the high threshold. Backend had zero findings.
Frontend reported five moderate entries in the ExcelJS dependency tree
(exceljs, archiver, archiver-utils, zip-stream and glob). No package or
lockfile changed. Separate dependency remediation remains open.

## Files added

- `apps/backend/src/modules/sales/sales-cash-allocation.ts`
- `docs/completion-reports/2026-12-21-exclusive-acquisition-cash.md`

## Files modified

- `apps/backend/src/database/models/SalesCampaign.ts`
- `apps/backend/src/modules/sales/sales-attribution-reconciliation.repository.ts`
- `apps/backend/src/modules/sales/sales-attribution-reconciliation.ts`
- `apps/backend/src/modules/sales/sales-attribution.service.ts`
- `apps/backend/src/modules/sales/sales-campaign.schemas.ts`
- `apps/backend/src/modules/sales/sales-campaign.service.ts`
- `apps/backend/src/modules/sales/sales-revenue.openapi.ts`
- `apps/backend/src/modules/sales/sales-revenue.repository.ts`
- `apps/backend/src/modules/sales/sales-revenue.service.ts`
- `apps/backend/tests/e2e/sales-campaign.e2e.test.ts`
- `apps/backend/tests/e2e/sales-revenue.e2e.test.ts`
- `apps/backend/tests/unit/sales-revenue.test.ts`
- `apps/frontend/scripts/verify-sales-demo.mjs`
- `apps/frontend/src/components/sales/sales-campaigns.tsx`
- `apps/frontend/src/components/sales/sales-revenue-target-form.tsx`
- `apps/frontend/src/components/sales/sales-revenue.tsx`
- `apps/frontend/src/lib/data/sales-campaigns.ts`
- `apps/frontend/src/lib/data/sales-revenue.test.tsx`
- `apps/frontend/src/lib/data/sales-revenue.ts`
- `docs/AI_REVENUE_GROWTH_ROADMAP.md`
- `docs/API_SPECIFICATION.md`
- `docs/CODEX_EXECUTION_TRACKER.md`
- `docs/DATABASE_DESIGN.md`
- `docs/M4_COMMERCIAL_EVIDENCE.md`
- `docs/SALES_REVENUE_INTELLIGENCE.md`
- `docs/TESTING_STRATEGY.md`

No files deleted.

## Delivery

Implementation [`b91f70e0dbbe7aa08b84688184df2fb636006702`](https://github.com/HillaryMurimi/Fort-Knox/commit/b91f70e0dbbe7aa08b84688184df2fb636006702)
was verified on remote main at 14:22 EAT on 21 December 2026 (Africa/Nairobi).
[Quality 50788242628](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/50788242628) passed on this exact SHA at 14:22:36 EAT.
The [backend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/50788242628/job/156731647776) passed 616 default tests,
484 E2E tests and static release certification. The
[frontend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/50788242628/job/156731648126) passed 356 tests and all three
browser checks. [Coolify images](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/50788242628/job/156731647152) passed
the synthetic build and smoke test. Local checks also passed.

## Boundaries, owner actions and next work

No staging or production deployment. No owner database changes or live
provider calls. No credentials or migration required. To use team targets
after an authorized release, choose the same lowercase reporting code for
the draft campaign and team target. Existing approvals do not need editing.

Older registrations, missing proof, nonmatching canonical leads and
renewals without acquisition evidence stay unallocated. Above 1,000
candidates or on a reconciliation conflict the allocation is unavailable.
No matching evidence yields a null scoped actual. This rule does not
measure causality, commissions or recurring revenue. Production volume
and live provider completeness have not been certified.

Next in M4, verify customer and revenue retention against cohort baselines
and prove per-currency conservation across complete histories. See the
[allocation contract](../M4_COMMERCIAL_EVIDENCE.md#exclusive-acquisition-cash-2026-12-21).

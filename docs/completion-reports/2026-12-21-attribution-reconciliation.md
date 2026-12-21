# M4 · Historical attribution reconciliation

Prepared 21 December 2026, Africa/Nairobi. Second M4 increment.

## What changed

The [first increment](2026-11-26-commercial-conversion-evidence.md) tightened
the proof required for new conversions. It left previously recorded claims
intact. Operators can now inspect those claims in **Revenue → Conversion
evidence**, across all eligible organizations or one organization at a time.
Select **Review claims**, read the page count and issue descriptions, then
expand **Source references**. Previous and next controls preserve the applied
filter. No query runs just from opening Revenue.

A signed checkout in the onboarding E2E now yields two matched claims for
payment and activation even after replay. In contrast, a legacy claim without
a retained event link reports a gap even when an invoice can be found. The
test confirms repeat inspection leaves claims and invoices unchanged. An
expired subscription can still support a historical payment. Completion
remains unconfirmed without dated inventory evidence. A review flag alone
does not mean the customer owes money.

## Implementation and boundaries

- GET `/api/v1/sales/success/revenue/attribution-reconciliation` takes optional
  `organizationId` and `after` IDs. Each page is a fresh snapshot of up to 20
  LIVE claims. Page counts cannot be interpreted as portfolio totals.
- The repository scopes joins to the owning organization. It reuses the
  commercial payment checks and compares the original registration, signed
  agreement, subscription, settlement and, where applicable, first activation
  movement. See [the rules and limitations](../M4_COMMERCIAL_EVIDENCE.md#historical-claim-review-2026-12-21).
- Platform administrator and enabled SALES_ANALYTICS required. Preview
  sessions have no review UI. The response is no-store. Only scoped source
  IDs are exposed, with no provider payload or contact details. Successful
  reads record `sales.revenue.attribution.reviewed`.
- No schema, index, migration, credentials, backfill or worker changes.
  No allocation or reassignment of campaign credit, no MRR or billing changes,
  no AI permissions, approvals, delivery policy changes or outbound activation.

## Local verification

- Backend, using `npm --prefix apps/backend run` for each script. `typecheck`,
  `lint` (812 warnings, zero errors), `test` (614 passed, 470 gated skips),
  `test:e2e` (477 passed across 23 files, transactions enabled, no skips),
  `build` and `certify:release` all passed. Static certification covers
  39 route files, 172 permissions and 14 critical paths. Tests cover replay,
  missing and mismatched proof, fractional underpayment, cohort drift, cross-
  organization isolation, demo exclusion, pagination, permissions and switches.
- Frontend, using `npm --prefix apps/frontend run` for each script. `test`
  (355 passed), `typecheck`, `lint` (27 warnings, zero errors) and `build`
  passed with public development auth bypass and demo mode disabled.
- Chrome `verify:status-system` passed 66 status tests and 12 responsive cases.
  `verify:platform-business` passed the authenticated Super Admin journey.
  `verify:sales-demo` passed 14 journey groups with zero console errors,
  including the empty filter, legacy evidence and scoped reference checks.
  Revenue fit at 320, 390, 834 and 1440 px in both themes with details open.
  Browser and E2E fixtures used isolated services. No live dispatch occurred.

Both packages passed `npm audit --omit=dev --audit-level=high`. Backend
reported zero findings. Frontend reported five moderate entries in the
ExcelJS dependency tree (exceljs, archiver, archiver-utils, zip-stream and
glob). No high or critical findings. Dependency remediation is separate work.
No dependency or lockfile changed here.

## Files created

- `apps/backend/src/modules/sales/sales-attribution-reconciliation.repository.ts`
- `apps/backend/src/modules/sales/sales-attribution-reconciliation.ts`
- `apps/frontend/src/components/sales/sales-attribution-reconciliation.tsx`
- `docs/completion-reports/2026-12-21-attribution-reconciliation.md`

## Files modified

- `apps/backend/scripts/certify-release.ts`
- `apps/backend/src/modules/sales/sales-revenue.controller.ts`
- `apps/backend/src/modules/sales/sales-revenue.openapi.ts`
- `apps/backend/src/modules/sales/sales-revenue.schemas.ts`
- `apps/backend/src/modules/sales/sales-revenue.service.ts`
- `apps/backend/src/modules/sales/sales.routes.ts`
- `apps/backend/tests/e2e/landlord-onboarding.e2e.test.ts`
- `apps/backend/tests/e2e/sales-revenue.e2e.test.ts`
- `apps/frontend/scripts/verify-sales-demo.mjs`
- `apps/frontend/src/components/sales/sales-revenue.tsx`
- `apps/frontend/src/lib/data/sales-revenue.test.tsx`
- `apps/frontend/src/lib/data/sales-revenue.ts`
- `docs/AI_REVENUE_GROWTH_ROADMAP.md`
- `docs/API_SPECIFICATION.md`
- `docs/CODEX_EXECUTION_TRACKER.md`
- `docs/M4_COMMERCIAL_EVIDENCE.md`
- `docs/SALES_REVENUE_INTELLIGENCE.md`
- `docs/TESTING_STRATEGY.md`

No files deleted.

## Delivery and next work

Implementation [`ec903dfff7c04e6d441c98a4733e2d803fc0cfa3`](https://github.com/HillaryMurimi/Fort-Knox/commit/ec903dfff7c04e6d441c98a4733e2d803fc0cfa3)
was verified on remote main at 09:14 EAT on 21 December 2026 (Africa/Nairobi).
[Quality 50740347357](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/50740347357) passed on that exact SHA at 09:13:49 EAT.
The [backend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/50740347357/job/156573841782) passed 614 default and 477 E2E
tests plus static release certification. The [frontend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/50740347357/job/156573842129)
passed 355 tests and all three browser checks. [Coolify images](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/50740347357/job/156573842132)
passed the synthetic build and smoke test. Local verification also passed.

No staging or production deployment. No owner data access, provider testing
against live accounts, customer communication or switch changes. No owner
setup is required for this change. Existing access and analytics settings
still apply. A representative real-world data review and production query
performance remain unverified.

Next in M4, establish exclusive agent and team allocations, including an
unallocated remainder, and reconcile each currency back to its company
total. Then test cohort baselines and retention conservation. A matched
claim establishes consistency with retained records only. It cannot establish
causality or replace missing source evidence.

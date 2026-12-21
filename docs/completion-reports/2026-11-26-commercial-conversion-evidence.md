# M4 commercial conversion evidence delivery

## Verdict and repository

**The first M4 increment passed hosted Quality on 2026-12-21 at 08:28:12 Africa/Nairobi.**
Work began on 2026-11-26 from main at `0478032a79f6bc2dea71ab3b08c376fd40dafc62`.
Local checks finished on December 21 at 08:19. We verified
[implementation `ce917d4be7637c0f60e02051ec79abd6996de0f3`](https://github.com/HillaryMurimi/Fort-Knox/commit/ce917d4be7637c0f60e02051ec79abd6996de0f3)
on remote main after a normal fast-forward push.
Historical reconciliation, allocation and retention work remain open.

## Hosted acceptance

[Quality 50734452730](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/50734452730) completed successfully. All three jobs
reported the implementation SHA above.

- [Backend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/50734452730/job/156555513404) passed typecheck, lint, 614 default tests
  with 459 gated skips, all 466 E2E tests in 23 files, build and static certification.
- [Frontend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/50734452730/job/156555513510) passed typecheck, lint, 353 tests,
  production build, 12 status cases and both browser journeys for platform
  administration and sales. The additional self-service journey ran locally.
- [Coolify images](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/50734452730/job/156555513092) passed the build and smoke test
  with synthetic services. Staging and production remain undeployed.

## Implemented and root cause

Customer 360 and acquisition reporting previously treated paid invoice flags and
an onboarding marker as verified payment without joining the processed provider
billing event. Downstream attribution/lifecycle/follow-up sources inherited that
weaker definition, and an ACTIVE enum alone could represent an expired term.

The existing customer-evidence repository now reuses Revenue's provider-event
join with exact minor totals, decimal paid-value comparison, LIVE dataset and
date validation. Current paid access requires an unexpired active subscription,
active organization and active onboarding. New conversion attribution retains
billingEventId and invoice paidAt, keeps the registration cohort fixed, and uses
existing unique milestone deduplication. Legacy records are not rewritten.

The existing Customer 360 screen distinguishes incomplete recorded payment from
unpaid/verified records and displays current paid-term verification. Incomplete
proof cannot create a checkout-incomplete or attention-flag failure follow-up;
no additional customer contact authority is granted. No second dashboard,
analytics engine, queue or payment provider was introduced.

## Verification evidence

- Initial backend typecheck caught the narrower Mongo lookup pipeline type; the
  read-only pipeline is typed explicitly at that existing nested aggregation.
- First focused replica-set regression passed **95 tests / 4 files**, including
  14 adversarial proof variants and existing campaign, follow-up, CRM and signed
  landlord-onboarding journeys. Later acceptance adds expired-term/complete-unit
  checks and the full checkout-to-attribution assertions.
- Root typecheck and lint passed (812 backend / 27 frontend warnings, zero errors).
  Root default tests passed: **614 backend passes / 459 gated skips** across
  100 passed / 22 skipped files; **353 frontend passes** across 46 files, zero skips.
  Both production dependency audits returned zero vulnerabilities on 2026-11-26.
  On 2026-12-21 the same checks found two critical and one moderate backend
  findings plus two high and six moderate frontend findings. We updated Mongoose
  to 9.13.6, MongoDB driver to 7.9.1, unzipper to 0.12.5 and semver to 7.8.6
  (6.3.2 for version-6 dependencies). The refreshed production audits found
  **zero backend findings** and **five moderate frontend findings** in the
  ExcelJS archive chain. Neither audit found any remaining high or critical issues.
- First complete E2E run: **465 passed / 1 failed** across 23 files. The expanded
  signup/signing/settlement/import/attribution journey exceeded Vitest's default
  five-second timeout during a 969-second suite. It now has an explicit bounded
  20-second E2E budget; all response, finance, isolation and replay assertions are
  unchanged. The focused chain rerun passed (1 selected test / 28 unrelated tests
  excluded by the name filter). The complete rerun on 2026-11-27 passed
  **466/466 E2E tests across 23 files, zero skips**, in 413.46 seconds.
- The 320px browser assertion caught an existing overflow in the assistance
  pager. Its long buttons now wrap while the page label stays together. The
  overflow threshold is unchanged. The test waits until the sidebar closes
  before measuring the layout. Visual review covered light mode at 320px and
  dark mode at 390px. All three browser journeys passed in November.
- New frontend coverage checks incomplete-payment wording; the real browser
  journey loads an isolated paid-without-proof record through the monitor API
  at 320/390 widths in light and dark themes, then removes only that test fixture.
- On December 21, typecheck and lint passed with 812 backend warnings, 27
  frontend warnings and zero errors. The default suites passed **614 backend**
  and **353 frontend** tests, including workbook round-trip and unsafe formula
  and hyperlink rejection. The default backend command skips 459 gated tests.
  With transaction and E2E flags enabled, **466/466 tests across 23 files**
  passed in 1,003.79 seconds. Static certification passed for 39 route files,
  172 permissions and 13 critical API paths. Existing Mongoose calls produced
  deprecation warnings for validateSync and the new option on updates.
- The backend production build passed. The first frontend build after updating
  unzipper failed because the server renderer followed ExcelJS's Node streaming
  entry to the optional AWS S3 SDK. The portfolio import and template download
  now load the published browser bundle on demand with a typed Workbook export.
  The frontend production build then passed with all 49 static pages generated.
  Frontend typecheck, lint and all 353 tests passed again, including workbook
  interoperability with the Node build and rejection of formulas and links.
- The December browser rerun passed 12 responsive status cases, the desktop and
  mobile platform administrator flow (including OTP bypass denial and logout)
  and the sales journey with zero console errors. The updated Customer 360
  screenshots passed visual review at 320px in light mode and 390px in dark mode.
- The additional self-service journey passed at 390px and 1440px. It recovered
  an interrupted checkout with an isolated signed Paystack fixture, corrected
  and imported an XLSX row, resumed setup and opened the first dashboard.
  There were no runtime errors, horizontal overflow or recovery messages sent.

The adversarial cases cover missing/failed/foreign/provider-mismatched events,
wrong reference, unsafe or missing minor totals, one-cent/fractional-cent
underpayment, future payment/marker dates, foreign contract/subscription and
synthetic data. Replay preserves one conversion and original finance records.
Expiry preserves historical milestone evidence while denying new current-active
or onboarding-completion claims. A real signed checkout plus partial inventory
cannot be mislabeled fully onboarded.

## API, persistence and security

Local verification used `npm run typecheck`, `npm run lint`,
`npm run test`, `npm --prefix apps/backend run test:e2e`, `npm run build`,
`npm run certify:release`, and frontend `verify:sales-demo`,
`verify:status-system`, `verify:platform-business` and `verify:self-service`.
The frontend build was rerun with `npm --prefix apps/frontend run build`.
Production dependency checks
use `npm --prefix apps/backend audit --omit=dev --json` and the equivalent
frontend command.

Existing customer onboarding API adds paymentEvidenceStatus and subscriptionActive;
verified evidence includes billingEventId. Generated OpenAPI describes the fields.
SalesAttribution adds an optional billingEventId. No new collection/index,
environment variable, credential, migration or new direct package is introduced.
Existing dependency versions are updated for newly published advisories.

Current authorization, organization matching, fresh administrator assurance,
signature verification, transaction/audit, consent, suppression, approval and
spending rules remain authoritative. Finance records are read-only to these
projections. No owner database or service switch was touched. Staging, production,
live payments and live outbound were not activated or deployed.

## Files

The M4 contract, this report and the ExcelJS browser type declaration are new.
The other 27 files were modified. No files were deleted.

- `apps/backend/src/database/models/SalesCampaign.ts`
- `apps/backend/package.json`
- `apps/backend/package-lock.json`
- `apps/backend/src/modules/sales/acquisition-funnel.service.ts`
- `apps/backend/src/modules/sales/sales-attribution.service.ts`
- `apps/backend/src/modules/sales/sales-customer-evidence.repository.ts`
- `apps/backend/src/modules/sales/sales-followup-evidence.repository.ts`
- `apps/backend/src/modules/sales/sales-lifecycle.service.ts`
- `apps/backend/src/modules/sales/sales-success.openapi.ts`
- `apps/backend/tests/e2e/landlord-onboarding.e2e.test.ts`
- `apps/backend/tests/e2e/sales-campaign.e2e.test.ts`
- `apps/backend/tests/e2e/sales-followup.e2e.test.ts`
- `apps/backend/tests/e2e/sales-success.e2e.test.ts`
- `apps/frontend/scripts/verify-sales-demo.mjs`
- `apps/frontend/package.json`
- `apps/frontend/package-lock.json`
- `apps/frontend/src/components/sales/sales-success-workspace.tsx`
- `apps/frontend/src/components/sales/sales-customer-assistance.tsx`
- `apps/frontend/src/lib/data/sales-success.test.tsx`
- `apps/frontend/src/lib/data/exceljs-browser.d.ts`
- `apps/frontend/src/lib/data/portfolio-import.ts`
- `apps/frontend/src/lib/data/sales-success.ts`
- `docs/AI_REVENUE_GROWTH_ROADMAP.md`
- `docs/API_SPECIFICATION.md`
- `docs/CODEX_EXECUTION_TRACKER.md`
- `docs/completion-reports/2026-11-26-commercial-conversion-evidence.md`
- `docs/DATABASE_DESIGN.md`
- `docs/M4_COMMERCIAL_EVIDENCE.md`
- `docs/SALES_REVENUE_INTELLIGENCE.md`
- `docs/TESTING_STRATEGY.md`

## Owner actions and remaining work

Dependency findings were checked against the published
[MongoDB driver advisory](https://github.com/advisories/GHSA-qmhq-mh7j-xr7c),
[unzipper advisory](https://github.com/advisories/GHSA-2756-j7rr-9464), and
[glob advisory](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g).
The five remaining audit entries trace to one glob advisory through archiver,
archiver-utils, zip-stream and ExcelJS. npm suggested a downgrade to ExcelJS
1.7.0. We retained 4.4.0 to preserve the tested workbook API. A compatible
archive-chain update and workbook regression checks remain open.

No credentials or manual database edits are needed for this increment. Review the
[contract](../M4_COMMERCIAL_EVIDENCE.md) and separately authorize any matching
API/worker rollout in Coolify. Missing legacy evidence can reduce qualifying
conversion counts; reconcile it using retained provider/billing records rather
than manufacturing proof or modifying historic invoices.

Next connected M4 increment: read-only reconciliation of legacy attribution claims
against retained sources, then exclusive monetary allocation and retention baseline/
cohort conservation checks. M2's immutable ledger and M3's supervised internal
reviews remain the foundation. No completed task or inferred conversion is
represented as earned revenue, customer consent or a verified experiment outcome.

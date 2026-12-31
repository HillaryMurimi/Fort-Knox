# Property Management Command Center --- Testing Strategy

## 1. Goal

The real-estate intelligence foundation has registry/activation tests and a Super Admin UI planned-state test. Each future module needs scoped organization/property denial, plan and switch denial, dependency/environment validation, minor-unit calculation and provenance tests before activation. The full promotion checklist is in [INTELLIGENCE_FOUNDATION.md](INTELLIGENCE_FOUNDATION.md).

Tests must prove business behavior, authorization boundaries,
integration contracts, and critical workflows---not merely increase
coverage percentages.

Primary tools: - Vitest. - Supertest. - `mongodb-memory-server` or an
isolated test MongoDB where appropriate. - Frontend component testing
tooling selected during frontend setup. - Browser E2E framework selected
during frontend phase.

## 2. Test Layers

### Unit

Pure: - Validators. - Permission policies. - State machines. - Financial
calculations. - Health-score calculations. - Utility functions. -
Provider adapters with mocked transport.

### Integration

-   Service + repository + MongoDB.
-   Express route + middleware + service.
-   Transactional workflows.
-   Index/uniqueness behavior.
-   Event handlers.

### Authorization

Dedicated adversarial tests for every sensitive module.

### Security

-   OTP abuse.
-   Token/session invalidation.
-   Rate limiting.
-   Upload validation.
-   Webhook verification.
-   Cross-tenant access.
-   CCTV access.

### E2E

Critical user journeys through frontend/API.

## 3. Backend Critical Suites

### Authentication

-   OTP request accepted.
-   OTP stored hashed.
-   Expired OTP rejected.
-   Incorrect OTP attempt counted.
-   Reused OTP rejected.
-   Rate limit works.
-   Disabled user cannot authenticate.
-   Session revocation works.
-   Step-up expires according to policy.

### Authorization

-   Tenant A cannot access Tenant B.
-   Tenant cannot mutate assigned unit.
-   Caretaker cannot access another building.
-   Caretaker cannot retrieve landlord-only financials.
-   Contractor cannot access unrelated job.
-   Manager cannot escape assigned properties.
-   Landlord cannot access another organization.
-   Super Admin privileged action is audited.
-   Feature entitlement blocks unavailable feature.
-   Direct API calls cannot bypass hidden UI.

### Property

-   Organization scoping.
-   Duplicate unit constraints.
-   Archive preserves historical references.
-   Passport aggregates authorized history correctly.

### Tenant lifecycle

-   Pre-registration.
-   Correct unit binding after OTP.
-   Unknown number creates controlled access request.
-   Approval creates safe association.
-   Move-out ends tenancy.
-   Unit vacancy transition.
-   History preserved.
-   Access reduced/revoked.

### Maintenance

-   Tenant request auto-attaches correct unit.
-   Invalid state transitions rejected.
-   Assignment scoped.
-   Quote recorded.
-   Threshold requires approval.
-   Unauthorized approval rejected.
-   Actual cost/invoice recorded.
-   Verification/closure.
-   Timeline/audit complete.

### Finance

-   Transitional rent-ledger minor fields must match legacy major values, and mismatches must abort confirmation before allocation writes. New manual/provider allocations and charge balance updates must write both representations; historical rows lacking minor fields must remain readable until backfilled.

-   Charge generation idempotent.
-   Payment webhook verified.
-   Duplicate webhook idempotent.
-   Payment allocation.
-   Manual and provider allocation commit or roll back with balances, payment status, and audit on a replica set.
-   Payment confirmation/reversal events share the finance transaction, advance aggregate sequence once, and roll back ledger and audit if event append fails; duplicate provider confirmation emits no second event.
-   Payment event delivery jobs share the finance transaction; outbox insert failure rolls back payment state. The worker refuses cross-organization jobs, projects payment activity once, and replay leaves the projection and ledger unchanged while recording an audit.
-   A unit-scoped `audit.view` member cannot read payment events or audit logs for another unit or unscoped legacy records.
-   Duplicate provider confirmation creates no additional allocation or audit record.
-   Reversal restores balances exactly once, retains allocations, rejects incomplete history, and rolls back when audit fails.
-   Refund request submits once, verifies original provider ownership and amount, rejects unauthorized or unsupported payments, quarantines ambiguous submissions, and accepts only signed matching refund events. Provider status changes must leave rent balances unchanged.
-   Refund review respects assigned-unit and organization scope; pending refunds and the generic Paystack reversal path cannot change rent. A supervised correction requires fresh processed-provider evidence, reverses exactly once, and rolls back balances and the refund marker if audit fails.
-   Manual refund review rejects missing/foreign Paystack IDs and unauthorized reviewers, never sends another provider refund POST, and rolls back review note/status when audit fails. Needs-attention notes do not imply the provider has processed the refund.
-   New non-KES operational finance writes rejected until ledger migration.
-   Cross-currency manual/provider allocation rejected before balance updates.
-   Paystack rent initiation and new rent subaccount creation must fail before
    provider contact while SaaS subscription checkout remains covered by its
    separate tests. M-Pesa initiation must fail without an exact landlord
    organization/shortcode binding, and with an unattested or wrong-property
    destination. Scoped tenant instructions must not expose legacy/unattested
    or another property's details.
-   KES cent-value allocations and reversals must not drift; over-precise
    payment input or historical balances must fail before any ledger write.
-   Reconciliation.
-   Arrears calculation.
-   Refund/reversal state.
-   Monetary calculations exact.
-   Unauthorized financial export blocked.

The backend `npm run test:e2e` command runs the contract and finance transaction
suites against an isolated one-node MongoDB replica set. Set
`MONGOMS_SYSTEM_BINARY` to a local `mongod` executable when binary download is
unavailable. The default unit-test run skips these opt-in database suites.

### CCTV

-   Unauthorized camera denied.
-   Caretaker building scope enforced.
-   Entitlement enforced.
-   Step-up enforced for export.
-   Short-lived session generated through provider abstraction.
-   Raw RTSP credential never returned.
-   Access audited.
-   Duplicate security event deduplicated.

### Documents

-   Unauthorized upload blocked.
-   MIME/size checks.
-   Cross-organization download denied.
-   Signed access expires.
-   Sensitive download audited.

## 4. Frontend Tests

Test: - Permission-aware navigation. - Route protection UX. -
Forms/validation. - Loading/skeleton states. - Empty states. - Error
states. - Dashboard filters. - Maintenance state UI. - Approval UX. -
CCTV degraded/offline UI. - Reduced-motion support. - Responsive
critical screens.

Frontend tests do not substitute for backend authorization tests.

## 5. E2E Journeys

1.  Admin creates organization/property/building/unit.
2.  Landlord assigns manager/caretaker.
3.  Staff pre-registers tenant.
4.  Tenant verifies OTP and lands in assigned unit.
5.  Tenant creates maintenance request with evidence.
6.  Caretaker triages/assigns.
7.  Contractor quotes.
8.  Cost crosses threshold.
9.  Landlord approves.
10. Contractor completes.
11. Tenant/manager verifies.
12. Job closes and appears in passport/report.

Additional: - Rent charge → payment webhook → receipt → statement. -
Tenant move-out. - CCTV live authorization. - CCTV playback/export
step-up. - Security event → incident → resolution. - Cross-role attack
attempts.

## 6. Integration Contract Tests

Every provider adapter should have a contract suite.

Payment contract: - initiate where applicable. - parse/verify webhook. -
normalize status. - idempotency reference. - failure mapping.

Notification contract: - send. - provider ID. - transient/permanent
failure mapping.

Storage contract: - upload intent. - finalize. - signed download. -
delete/retention behavior.

Streaming contract: - live session. - playback. - export. - health.

## 7. Test Data

Use factories/builders: - Organization. - User. - Membership. -
Property/building/unit. - Tenant/tenancy. - Maintenance. - Contractor. -
Payment. - Camera/security event.

Avoid shared mutable fixtures.

## 8. CI Quality Gate

A merge should run:

``` text
typecheck
lint
unit tests
integration tests
authorization/security tests
build
```

E2E may run on merge/preview or protected branches depending on runtime.

Fail CI on: - Type errors. - Lint errors. - Failed tests. - Build
failure. - Secret detection. - Critical dependency/security policy
failures according to configured threshold.

## 9. Coverage

Use coverage as a diagnostic, not the goal. Require especially strong
branch coverage around: - Authorization. - Financial calculations. -
State transitions. - Webhook idempotency. - Tenant scope. - CCTV scope.

## 10. Regression Rule

Every production defect should receive a regression test before or
alongside the fix whenever technically feasible.

Never weaken or delete a valid security/business test simply to make a
build green.

## Landlord workflow certification

`npm --prefix apps/backend run test:e2e` now also runs `landlord-onboarding.e2e.test.ts` against a MongoDB replica set. It exercises signup/owner step-up through verified activation and property access, tenant isolation, RBAC, snapshots/PDFs, duplicate/concurrent requests, failed payments, reconciliation, renewal timing, audit rollback and Super Admin oversight. Provider responses are controlled fixtures. Unit tests verify integer pricing, interpolation, consent/hash validation, calendar billing and deterministic multipage PDFs; frontend tests verify backend resume routing and signature/reconciliation requests. GitHub Quality explicitly runs the replica-set suites. Live Paystack staging and a browser rehearsal remain deployment acceptance, not inferred from fixtures.

## Platform BI certification

New unit/security/Mongo HTTP E2E suites cover Control/Fort Knox, MRR/ARR/prepaid, verified revenue, temporal cohorts, immutable briefs, transition history, priorities, unknown telemetry and organization isolation. Frontend rendering/API tests and `npm --prefix apps/frontend run verify:platform-business` add a real password/OTP desktop/mobile journey. The browser gate is included in Quality CI. Existing tests remain unchanged; totals are recorded in the execution tracker.

## Administrator authentication certification

The actual backend E2E command now includes admin-auth.e2e.test.ts. Random code delivery is captured only in test memory/private browser IPC. Coverage proves either selected login channel, both sensitive step-up/enrollment stages, no partial session, legacy bypass denial, expiry/replay/concurrency, throttling/lockout, notification jobs, audit rollback, revocation, RBAC and owned-session isolation. Existing domain assertions remain; their admin fixtures now represent completed privileged sessions. Browser Plan Performance verification includes channel choice and pending-code direct-navigation bypass denial, memory-only storage and logout.


## Pain-first sales demonstration and guided pilot (2026-10-02)

Sales policy/data/status/CSV tests complement real Mongo replica-set HTTP Control/Fort Knox/reset/concurrency/rollback/isolation/pilot/import/activation/commercial-conversion coverage. verify:sales-demo runs real browser workflows at desktop/tablet/mobile in light/dark with keyboard and accessible-control checks. It uses a private isolated test server, ephemeral credentials and private MFA IPC, never production integrations. Both browser journeys are included in Quality CI.

## Landing layout regressions (2026-10-03)

`verify:landing` now covers 12 light/dark viewport cases, including 1366x600,
1920x650 and 1920x1080 desktop windows. Real DOM text ranges must fit all three
embedded dashboard metric cells. Both hero actions require separation from the
scene controls and five-point hit testing after scrolling; the control strip must
have no backdrop blur. Empty hero space must still pass pointer gestures to the
3D canvas. Existing canvas, scene, dialog, navigation, theme and
API-isolation assertions remain. `verify:cinematic-demo` additionally checks the
full dashboard across ten viewport/theme cases and square studio finance values,
while retaining aspect-ratio, role-scope and simulated-approval coverage.


## Unified status and workflow presentation (2026-10-03)

`src/lib/status.test.tsx` checks domain exceptions, all persisted lifecycle enum
values, unknown-state fallback, the original Badge API, native option values,
readable/decorative status markup, current/future/completed/blocked/failed/skipped
progression, truthful optional approval and cancellation history, and all twelve
light/dark palette contrast ratios. Vitest includes both .test.ts and .test.tsx.

`npm --prefix apps/frontend run verify:status-system` runs those tests and renders
the actual shared components into an ignored browser fixture. Edge/Playwright
checks 320/390/768/1366/1440/1920 widths in both themes: computed contrast at least
4.5:1, labels, containment/wrapping, no page overflow, mobile stacking, current
outline, muted future stages and reduced-motion/static status behavior.

Authenticated `verify:sales-demo` additionally checks overdue-to-paid semantics,
maintenance transitions and security investigation/escalation/resolution against
real state-changing workflows. `verify:platform-business` checks incident and
severity badges and computed contrast in both themes during the existing private
SUPER_ADMIN journey. Existing workflow, malformed-response, sidebar, commercial
control, isolation, keyboard and responsive assertions are retained.


## Email/SMS channel certification

The actual backend E2E runner includes otp-channels.e2e.test.ts, testing email-only
production configuration, selected-channel authentication, expiry/replay/concurrent
consumption, resend/switching, throttling/lockout, provider/audit failure, staff-role
email verification, tenant activation/scope, readiness proof and channel-lockout
prevention. UI coverage renders AccountOtpPanel states. Browser fixtures capture
random ordinary OTPs over private IPC, with no developmentCode API response.
Existing admin, finance, onboarding and platform assertions remain.


## Self-service landlord onboarding — 2026-10-12

Self-service acceptance extends the landlord replica-set HTTP suite and spreadsheet boundary tests. verify:self-service exercises mobile/desktop Chrome with private email IPC and signed test Paystack callbacks, SMS/storage/recovery OFF. Live provider and hosted Coolify smoke checks remain separate.

`npm --prefix apps/frontend run verify:plans` exercises the public Plans page at 320, 390, 768 and 1440px in both themes with an isolated API-shaped plan catalog. It checks backend-supplied money values, unit-count repricing, selected signup context, category visibility, theme switching, runtime errors and horizontal overflow. The catalog and onboarding replica-set tests separately prove Fort Knox entitlement inheritance and rejection of invalid plan writes or legacy misconfiguration. Browser fixtures do not certify live merchant prices or payment settlement.

The shared feature-matrix render test checks tier column order, Fort-only highlights, configuration notes and absence of unverified anomaly claims. Authenticated onboarding render tests check catalog-priced choices and that an unavailable saved tier cannot proceed to contract generation. The public browser check still covers narrow side-by-side columns after the matrix extraction.

See [implementation report and deployment runbook](SELF_SERVICE_LANDLORD_ONBOARDING.md) for final scope, verification, limitations and operating requirements.
# Landlord operations coverage (2026-10-26)

Replica-set E2E coverage exercises anonymous/owner admin-route denial, owner consent, another organization's rejection, support-session write scoping and termination, one-use owner invitation, pilot expiry/extension and conversion without fake invoices. Frontend typecheck and production build cover the admin and owner workspaces. Manual staging acceptance still requires a real SUPER_ADMIN step-up, invitation delivery, owner approval on a second session/device, timed expiration, and owner-signed Paystack checkout/webhook reconciliation.
## Superseded Paystack Destination Readiness

Unit coverage asserts that new unverified subaccounts remain pending, provider
refresh activates only a matching verified account, disabled/mismatched
destinations cannot be refreshed into service, permission checks precede
provider access, and rent checkout queries only verified active defaults.
This earlier test plan is retained as history only. Under the current
merchant restriction, new Paystack rent subaccounts and checkout are blocked;
signed historical events are still tested. Mocked provider responses cannot
establish delivery of funds. New tests cover attested M-Pesa instruction
resolution, the landlord shortcode binding, rejection of forged provider
references, and distinct manual/provider confirmation provenance.


## AI Sales & Customer Success - 2026-10-31

New sales-success unit and Mongo replica-set HTTP tests cover default denial, delegation/revocation, assigned-record scope, note visibility/context permissions, duplicate review, stale revisions, meeting conflicts/outcomes and truthful inventory/payment projection. Existing sales browser verifier includes CRM/meeting workflow and responsive checks.

See [implementation, security review and remaining work](AI_SALES_CUSTOMER_SUCCESS.md).


## Sales continuation - executable runtime (2026-10-31)

The existing sales CRM now integrates durable model tasks, fixed agent tools, current-permission worker checks, versioned human approvals and operational controls. Provider delivery/campaign/lifecycle milestones remain separate work. See [continuation implementation and acceptance log](AI_SALES_CONTINUATION.md) for schema/API/configuration details, security reviews, actual tests and remaining work.


### Sales identity and lifecycle continuation (2026-10-31)

Exact verified identity review, preserved-history merges, bounded permission-filtered history and durable idempotent commercial/inventory projections are implemented. Lifecycle/autolink default OFF. Authoritative billing and organization scope remain unchanged. See [AI_SALES_CONTINUATION.md](AI_SALES_CONTINUATION.md) for API/model changes, index prerequisites, verification evidence and remaining milestones.


### Governed sales campaigns and attribution (2026-11-01)

Campaign states and exact-payload approval, consented opaque invitations, existing acquisition-journey touches and verified deduplicated conversion projection are implemented. Campaign governance requires SUPER_ADMIN; all new features default OFF. Billing remains read-only. See [AI_SALES_CONTINUATION.md](AI_SALES_CONTINUATION.md) for the API/models, consent rules, index prerequisites, evidence and remaining delivery/analytics work.


### Connected sales research (2026-11-01)

The existing lead-researcher runtime supports an optional permitted-source connector, exact citations, fresh reviewed CRM import with unknown consent, and durable source-content retention. sales.research.execute is separately delegated; research defaults OFF and requires reviewed source-use rights and cost configuration. See [AI_SALES_CONTINUATION.md](AI_SALES_CONTINUATION.md) for contracts, tests, configuration and remaining delivery/booking work.


### Governed sales email and consent (2026-11-01)

Sales email now uses channel-specific recorded consent, exact-payload human review, current assigned-customer permissions, existing Notification/Job delivery, bounded quiet-hour/recipient/campaign limits and provider idempotency. Signed callbacks distinguish acceptance, delivery, bounce, complaint and inbound replies; none establishes human reading or account authentication. Public opt-out is an explicit POST and stops sales channels without disabling account/security notifications. Primary-contact corrections require fresh administrator proof and invalidate consent snapshots. New data/indexes, privacy retention, configuration, provider acceptance limits and remaining SMS/WhatsApp/calendar/follow-up work are specified in [AI_SALES_CONTINUATION.md](AI_SALES_CONTINUATION.md). New features remain OFF by default. Live transport acceptance remains unverified.


### Governed dedicated-sender sales SMS (2026-11-01)

The existing sales outreach/consent/review queue now supports optional Twilio SMS through the existing messaging provider, with a dedicated two-way sender, GSM/Unicode segment ceilings and integer per-segment reservations. Signed form callbacks use the maintained Twilio SDK against the configured public URL; replies/STOP and delivery facts persist through existing WebhookEvent/Job workflows, with no automatic resend after an ambiguous attempt. Operational SMS remains separate. SALES_SMS remains OFF by default. See [AI_SALES_CONTINUATION.md](AI_SALES_CONTINUATION.md) for contracts, provider-independent verification, dependency audit and external acceptance gates. WhatsApp/calendar/follow-up work continues separately.


### AI sales follow-up continuation

Follow-up Mongo workflows verify cadence, independent approvals, idempotency/concurrent claims, original-baseline stops, same-clock changes, pause/reschedule, revoked authority and real source evidence. Controlled browser coverage verifies policy review/enrollment/pause and responsive controls with zero provider sends. These checks do not establish live acceptance. See AI_SALES_CONTINUATION.md, Governed follow-up sequences, for the full contract.

### Autonomous sales email regression coverage

Run the sales-autonomous-email replica-set suite alongside sales-agent, sales-campaign and sales-outreach suites with RUN_E2E=1. Cover switch-off task rejection, approved template rendering and queue idempotency, opt-out after queueing, changed campaign text, qualification changes and unapproved model prose. Fixture acceptance is not live email-provider delivery evidence. Unit coverage rejects unsupported placeholders and header injection and verifies customer-name rendering.

Immediate-dispatch fixtures fix Date to a recipient-local weekday inside the sending window while retaining real I/O timers, and restore the clock after each case. Autonomous email regressions also cover the hosted failure's evening timestamp and the Friday-to-Monday boundary: no provider dispatch or campaign spending before the scheduled window, then exactly one accepted attempt despite replay. Production scheduling and policy checks are exercised unchanged.

### Assistance execution regression coverage (2026-11-04)

RUN_E2E=1 suites sales-assistance, sales-agent and sales-followup cover exact approval creation, switch/agent gates, organization-link changes, staff/case scope, cross-organization request IDs, stale revisions, invalid transitions, explicit completion/cancellation and HTTP auth/validation. The agent fixture now supplies a linked organization and enabled assistance service and asserts exactly one internal request. Frontend cases cover internal-source labeling, escaped guidance, permission restrictions, terminal controls and retry states.
## Revenue and quota regression coverage (2026-11-04)

Run sales-revenue unit and RUN_E2E replica-set suites for exact large-money arithmetic, calendar boundaries, malformed policies, verified payment/contract proof, demo and currency isolation, renewal/MRR deduplication, registration attribution, command idempotency, audit rollback, stale revisions, historical unavailability, authentication, platform authority, step-up and feature-off failures. Frontend sales-revenue tests cover query gating, escaping, money precision, retry states and estimates. verify:sales-demo exercises real-HTTP quota creation/revision and light/dark responsive captures. Test fixtures do not certify live provider completeness or deployed staging.

Revenue browser coverage includes 320, 390, 834 and 1440px in both themes, retaining the one-pixel page-overflow tolerance and additionally requiring target buttons to fit their parent and their own text. Check Linux fallback-font rendering as well as Windows: a button can escape its card without yet escaping the viewport. Target labels wrap within the card and pagination may wrap onto another line.

Renewal evidence coverage follows the real signed-webhook/transaction writer into Revenue financial aggregation: changed catalog prices cannot change the retained renewal amount; replay produces one receipt/event and does not multiply MRR; the protected origin link cannot be edited. Missing, unsigned, foreign-organization and wrong-subscription activation links fail before access or financial changes. Audit failure rolls back invoice, PDF/evidence, billing event and period changes. Projection fixtures separately reject mutable metadata-only links and unprotected snapshots. These fixtures do not establish real Paystack settlement or historical completeness.

## M2 historical subscription evidence acceptance (2026-11-06)

`revenue-history.test.ts` verifies exact large-money bridges, cohort denominators/caps, currencies, Nairobi boundaries and fail-closed periods. `subscription-movement.e2e.test.ts` uses a real ephemeral replica set for event replay, concurrent expiry, immutable storage, cross-organization/missing proof rejection, transactional audit rollback, stale expiry, cancellation and legacy/late evidence. Real signed onboarding webhook tests assert activation and renewal ledger rows. Revenue HTTP tests cover admin-only access, no-store/audit, feature-off, validation and demo exclusion. Frontend tests cover unknown values, exact amounts and escaped source content. `verify:sales-demo` exercises empty and populated history, retention, source dialog/focus and 320/390/834/1440 light/dark widths against the real test API. Static release certification includes all history routes. Local/hosted results must be recorded on the exact implementation SHA; these tests never certify live provider completeness or authorize deployments/outbound.


## M3 evidence-bound internal reviews (2026-11-12)

Revenue-review unit and replica-set tests cover exact-money/source qualification, actor/feature/identity isolation, replay, stale/tampered/expired evidence, audit rollback and forbidden outreach tools. The full sales browser verifier uses a private test-only model/worker IPC journey for source inspection, review and both-theme responsive checks, with outbound sends forbidden. See [Revenue agent reviews](REVENUE_AGENT_REVIEWS.md) for the implemented contract and remaining boundaries.

## M3 durable workload supervision (2026-11-25)

M3 acceptance includes real replica-set transactions, competing worker claims, interrupted read/provider stages, stale-worker acknowledgements, policy/evidence changes, audit rollback, bounded recovery, delegated access denial and approval/cancellation races. The existing sales browser journey exercises supervised recovery, exact financial source review, unknown-outcome escalation and closure in both themes and mobile layouts. Complete backend E2E, default tests, production builds, browser journeys, certification, dependency audits and exact-SHA hosted Quality remain mandatory.

Contract, recovery matrix and operating runbook: [M3 workload supervision](M3_WORKLOAD_SUPERVISION.md). Delivery evidence: [completion report](completion-reports/2026-11-25-workload-supervision.md).

## M4 commercial conversion evidence (2026-11-26)

M4 commercial evidence tests reject incomplete/mismatched provider proof, cross-organization links, unsafe or underpaid exact amounts, future dates and synthetic records. Actual signed checkout, replay, expiry and partial unit setup verify downstream attribution and follow-up behavior. Customer 360 incomplete-evidence browser coverage includes 320/390 widths in both themes.

Contract and remaining scope: [M4 commercial evidence](M4_COMMERCIAL_EVIDENCE.md). Verification: [delivery report](completion-reports/2026-11-26-commercial-conversion-evidence.md).

## M4 historical conversion review (2026-12-21)

Use the sales-revenue and landlord-onboarding replica-set E2E suites to verify
the authenticated signed checkout, immutable replay, an expired subscription,
mismatched settlement amounts and currencies, missing or late event evidence,
registration drift, cross-organization references, demo exclusion, cursor
boundaries and analytics denial. The sales browser journey loads an empty
organization filter result and a stored legacy claim, opens source references
and checks responsive layouts. Review results must never restore or amend
historical invoices, create missing claims or authorize customer contact.

## Exclusive acquisition cash (2026-12-21)

Verify campaign approval integrity, tie breaking, replay, exact settlement,
foreign links, missing and conflicting credit, demo isolation, company
conservation per currency, filtered reports, target scope, overflow handling
and the 20-row subtotal. The sales browser journey checks campaign labels,
empty results and mixed allocated and unallocated cash in the Revenue workspace.

## M4 retention verification (2026-12-21)

Test history with a cohort predating the reporting range, month-boundary
activations, multiple currencies, repeated churn, expiry and return, exact
values above safe integer precision, offsetting expansion and contraction,
missing organizations, fractional underpayments and late evidence conflicts.
Exercise real transactions, replay, authenticated report reads, both proposal
gates and the expanded monthly checks in both themes. Verify unavailable
denominators stay null. See [the evidence rules](SUBSCRIPTION_REVENUE_HISTORY.md#m4-retention-verification-2026-12-21).

## M5 financial model privacy regression

Use the replica-set revenue review suite with a controlled model. Seed two
organizations and compare the complete model context for each financial agent.
Include private CRM and operator text, an opted-out customer and a separate
active subscription. Verify exact movement values, Supervisor-only totals,
retained approval evidence, no outbound work and blocked replay of incompatible
tools before spending. The sales browser journey checks the objective notice.

## M5 onboarding agent isolation

Use sales-assistance, sales-agent and sales-outreach E2E suites with the
replica set and controlled model and email providers. Compare the exact
model request against the authorized onboarding monitor with verified payment
proof present. Exercise missing review, legacy runs, incompatible tools,
relink before and during generation, assignment changes, revoked read grants,
approval rejection and suppressed delivery after a relink. The sales browser
journey checks the admin-facing task objective notice.

## M5 outbound delivery regression coverage

Run sales-outreach, sales-sms, sales-whatsapp and sales-autonomous-email
E2E suites against disposable replica sets. Exercise suppression and signed
delivery during the final consent read, changed leases, expired approvals,
quiet hours and the retry deadline. Check that competing recipients cannot
both spend the last campaign allowance, concurrent retry uses the original
key, and total, contact, day and recipient records reconcile. Check each
channel's opt-out followed by explicit reinstatement. Controlled adapter
counts establish local dispatch behavior only.

## Referral baseline verification

Run sales-experiment-baseline unit tests and sales-revenue E2E tests on a
disposable replica set. Verify the 19/20 threshold, exact follow-up deadline,
duplicate and truncated evidence, exact minor units, replay, demo exclusion,
foreign proof, missing claims, campaign isolation and currency selection.
Sales Revenue rendering and verify:sales-demo must distinguish withheld outcomes
from zero in the existing responsive workspace.

## Lint dependency verification

For changes limited to development tooling, compare both lockfiles to the
pre-change commit. Check added, removed and changed entries, including nested
dependencies. Confirm that production entries are unchanged. Run both
`npm audit --include=dev --audit-level=moderate` and
`npm audit --omit=dev --audit-level=moderate` in each app. Compare lint
diagnostics by file, line, rule and message. Check clean installs on the
Node version used by Quality and retain the existing lint rules.

## Experiment proposals and reviews

Use the sales-experiment.schemas unit suite for variant validation and
sample bounds. The sales-revenue replica-set suite covers command races,
stale step-up, role and switch denial, independent decisions, digest drift,
owner revocation, audit rollback and absence of jobs or outbound effects.
Revenue rendering tests exercise decision visibility. The sales browser
journey submits a synthetic design and verifies the sample and self-review
restriction before the existing responsive checks.

## Synthetic assignment checks

Exercise production and database denial, ordered evidence, pair balance and
both sample caps in the rehearsal unit suite. Run Revenue replica-set E2E
for competing commands, retries, audit rollback, revoked approval, platform
scope, deadlines and final stop. The Sales browser journey uses separate
administrator sessions, private test delivery and a 390px review window to
approve, assign a pair and stop. Keep existing outbound prohibitions intact.

## Demo preview coverage

Revenue E2E covers ordered slots, server-selected copy, session and text
mismatch, challenge supersession, parallel confirmations, revoked approval,
lost fixture scope, malformed evidence, exact expiry, terminal stop, audit
rollback and absence of outbound side effects. Test the preview deadline
with fresh step-up separately from access token expiry. The 390px Sales
journey dismisses a preview, verifies zero confirmations, reviews both
texts, checks balanced totals and stops. The UI tests exercise the
difference between a full sample and a closed preview window.

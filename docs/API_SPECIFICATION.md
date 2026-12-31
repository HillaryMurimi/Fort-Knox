# Property Management Command Center --- API Specification

## Social owner sign-in

`GET /api/v1/auth/social/providers` reports configured providers. `POST /api/v1/auth/social/{provider}/start` returns a provider authorization URL and sets a short-lived HttpOnly flow cookie. The provider calls `GET /api/v1/auth/social/{provider}/callback`, which verifies state, code and identity, then redirects to `/welcome`. The browser uses `GET /api/v1/auth/social/session`, `POST /api/v1/auth/social/challenge` and `POST /api/v1/auth/social/finish` to complete organization setup and phone verification. For a new owner, `challenge` accepts name, email, international phone and organization name. For an existing owner linking a new provider subject, it accepts only `{ existingAccount: true, email, password }`; the OTP is sent to the phone already on that account. For an already linked owner, it accepts `{}`. `finish` sets the existing HttpOnly refresh cookie; the client calls `POST /api/v1/auth/refresh` for its access token. Provider tokens and phone codes are never returned in production responses. Social requests use the authentication rate limiter. Mutating endpoints require the configured web Origin, and signup details cannot select a role or tenancy.

## 1. Conventions

Base path:

`/api/v1`

JSON API over HTTPS.

Headers: - `Authorization: Bearer <token>` where token auth is used. -
`X-Request-Id` accepted/generated. - `Idempotency-Key` for supported
mutation/payment operations. - Correct content type.

All input validated with Zod or equivalent server-side schemas.

## 2. Standard Response Shape

Success:

``` json
{
  "data": {},
  "meta": {
    "requestId": "..."
  }
}
```

Paginated:

``` json
{
  "data": [],
  "meta": {
    "page": 1,
    "pageSize": 25,
    "total": 100,
    "totalPages": 4,
    "requestId": "..."
  }
}
```

Error:

``` json
{
  "error": {
    "code": "MAINTENANCE_NOT_FOUND",
    "message": "Maintenance request was not found.",
    "details": []
  },
  "meta": {
    "requestId": "..."
  }
}
```

Do not leak stack traces or sensitive internals in production.

## 3. Authentication

``` text
POST /auth/otp/request
POST /auth/otp/verify
POST /auth/login
POST /auth/refresh
POST /auth/logout
POST /auth/logout-all
GET  /auth/me
GET  /auth/sessions
DELETE /auth/sessions/:sessionId
POST /auth/step-up/request
POST /auth/step-up/verify
```

OTP request should return a neutral response that limits account
enumeration.

## 4. Users / Membership / Access

``` text
GET    /users
POST   /users
GET    /users/:userId
PATCH  /users/:userId
GET    /users/:userId/memberships

GET    /organizations
POST   /organizations
GET    /organizations/:organizationId
PATCH  /organizations/:organizationId
GET    /organizations/:organizationId/members
POST   /organizations/:organizationId/members
PATCH  /organizations/:organizationId/members/:membershipId
DELETE /organizations/:organizationId/members/:membershipId

GET    /roles
POST   /roles
GET    /roles/:roleId
PATCH  /roles/:roleId
DELETE /roles/:roleId
GET    /permissions
```

`PATCH /organizations/:organizationId` accepts partial organization identity
fields and a partial `settings` object containing `managementPhone`,
`managementEmail`, `emergencyPhone`, and `officeHours`. Identity changes require
`organization.update`; resident-facing contact settings require
`organization.settings.manage`. The server merges settings, rejects unknown
fields, scopes the organization through authorization, and audits the before and
after state.
The same PATCH accepts `regionalProfile: { locale?, timeZone? }` under
`organization.settings.manage`. Both values are validated; country, base
currency, and allowed currencies are read-only and rejected on update. Existing
organizations default to KE/KES/en-KE/Africa/Nairobi. This changes presentation
preferences only, not transaction currency or historical finance records.

## 5. Properties

The implemented guided setup endpoint is `POST /api/v1/organizations/:organizationId/property-setups`. It accepts `{ property: CreatePropertyInput, structureMode: "BUILDINGS" | "STANDALONE", buildings: [{ name, code, floors: [{ name, code, level, units: [{ name, code, unitType, unitTypeLabel?, monthlyRent, serviceCharge?, bedrooms?, bathrooms?, areaSqm? }] }] }] }`. Standalone mode requires one site building and one floor. The server validates uniqueness per building and two-decimal KES amounts, limits the request to 20 buildings and 500 units, checks `property.create`, `building.create`, `floor.create`, and `unit.create` plus subscription capacity, then writes the hierarchy and audit entries in one MongoDB transaction. Response: `{ propertyId, buildingCount, floorCount, unitCount, estimatedMonthlyRent }`. A replica-set or sharded MongoDB deployment is required for transactional setup. `monthlyRent` on units is asking rent; active and historical tenancy rent remains on the tenancy. Unit read responses omit `monthlyRent` and `serviceCharge` when the caller lacks scoped `rent.view`; updating either amount also requires scoped `rent.manage`.

``` text
GET    /properties
POST   /properties
GET    /properties/:propertyId
PATCH  /properties/:propertyId
DELETE /properties/:propertyId

GET    /properties/:propertyId/buildings
POST   /properties/:propertyId/buildings

GET    /buildings/:buildingId
PATCH  /buildings/:buildingId
DELETE /buildings/:buildingId

GET    /buildings/:buildingId/floors
POST   /buildings/:buildingId/floors

GET    /buildings/:buildingId/units
POST   /buildings/:buildingId/units

GET    /units/:unitId
PATCH  /units/:unitId
DELETE /units/:unitId
GET    /units/:unitId/passport
```

DELETE may map to archive semantics.

## 6. Tenants and Tenancies

``` text
GET    /tenants
POST   /tenants/pre-register
GET    /tenants/:tenantId
PATCH  /tenants/:tenantId

POST   /tenant-access-requests
GET    /tenant-access-requests
POST   /tenant-access-requests/:id/approve
POST   /tenant-access-requests/:id/reject

GET    /tenancies
POST   /tenancies
GET    /tenancies/:tenancyId
PATCH  /tenancies/:tenancyId
POST   /tenancies/:tenancyId/activate
POST   /tenancies/:tenancyId/move-out
```

The existing `GET /api/v1/organizations/:organizationId/command-center` response reports **current** physical occupancy from `ACTIVE`/`NOTICE` tenancies whose start has passed and whose actual move-out/termination has not passed, rather than trusting `Unit.status=OCCUPIED`. `portfolio.occupancyIssues` counts properties with conflicting records; each property has `metrics.occupancyQuality` with `conflictingTenancies`, `statusMismatches`, `inactiveWithTenancy`, `missingUnits` and `complete`. `metrics.units` excludes `INACTIVE`; reserved vacant units and maintenance units are separate overlays. Property-wide Command Center, health history and evaluation now require a full-property assignment; descendant-only scope returns 403 instead of exposing all buildings' aggregates. This endpoint does not provide historical occupancy, economic occupancy, verified vacancy loss or churn predictions. Its existing plan contract is unchanged.

## 7. Rent / Payments / Finance

``` text
GET    /rent/charges
POST   /rent/charges
GET    /rent/arrears
GET    /rent/statements/:tenancyId

GET    /payments
POST   /payments
GET    /payments/:paymentId
POST   /payments/:paymentId/reconcile
POST   /payments/:paymentId/refund

POST   /webhooks/payments/mpesa
POST   /webhooks/payments/paystack

GET    /expenses
POST   /expenses
GET    /expenses/:expenseId
PATCH  /expenses/:expenseId
POST   /expenses/:expenseId/approve
POST   /expenses/:expenseId/reject

GET    /financial-reports/summary
GET    /financial-reports/properties/:propertyId
GET    /financial-reports/pnl
```

Current `/api/v1/organizations/:organizationId/expenses` POST requires explicit `classification` (`OPEX`, `CAPEX`, `FINANCING`, `TAX`, `OWNER_DISTRIBUTION`, `SECURITY_DEPOSIT`, `INTERNAL_TRANSFER`) and creates a DRAFT. `POST /api/v1/expenses/:id/submit` moves DRAFT to SUBMITTED; approve/reject require SUBMITTED. `POST /api/v1/expenses/:id/pay` requires an APPROVED expense and `{ "paidAt": "...", "paymentBasis": "at least ten characters", "paymentReference": "optional" }`; it records an operator acknowledgment, not bank reconciliation. Mutations enforce resource scope and record an audit entry in the same MongoDB transaction. New property invoice numbers are unique within organization/property.

The existing `/api/v1/organizations/:organizationId/financial-report` includes `operatingPosition` with `basis=BILLED_INCOME_LESS_RECORDED_OPEX`, integer minor-unit inputs, reported operating margin, nullable OPEX ratio and `cashFlow:null`. `dataQuality` discloses unclassified expenses and missing settlement/vacancy coverage. `profitAndLoss.cash` is now null; clients must not infer cash flow from rent receipts minus incurred expenses. This report is not audited NOI and does not change subscription entitlement or the activation-blocked profitability switch.

Provider webhook routes require provider-specific verification and
idempotency.

The implemented v1 provider endpoints are:

``` text
POST /integrations/payments/:paymentId/provider-initiate
POST /integrations/payments/:paymentId/provider-reconcile
POST /integrations/webhooks/MPESA
POST /integrations/webhooks/PAYSTACK
```

Landlord settlement destination endpoints are:

``` text
GET  /organizations/:organizationId/payment-destinations
POST /organizations/:organizationId/payment-destinations
POST /payment-destinations/:id/disable
POST /payment-destinations/:id/refresh
GET  /tenancies/:id/payment-instructions
```

Destination management requires `organization.settings.manage`; property
overrides additionally require property scope. A new M-Pesa PayBill/Till
destination requires explicit owner attestation, business type, and a PayBill
reference (which may include `{{leaseNumber}}`). Active, attested property
instructions override an active, attested organization default. The tenancy
instructions endpoint uses `rent.view` and unit/owner scope and returns only
the resolved receiving number/reference and whether STK is available. It
never returns another organization's or property-specific account. This is
instruction display, not ownership or transaction verification. Legacy
destinations without attestation are not exposed to tenants. Crypto remains
pending. New Paystack rent destinations and legacy refresh now return
`RENT_PAYSTACK_NOT_APPROVED`; Dapinni Paystack billing is unaffected.
STK initiation requires `MPESA_RENT_ORGANIZATION_ID` to match the payment's
organization, `MPESA_ENABLED`, provider credentials, an attested active PayBill
for the property/default, a shortcode matching server credentials, and a
reference that resolves to 1-12 alphanumeric characters for the active
tenancy. A longer/non-alphanumeric reference remains visible for manual
PayBill payment but disables STK; direct initiation returns
`MPESA_STK_REFERENCE_UNAVAILABLE` before contacting Safaricom.
Otherwise it returns `RENT_MPESA_NOT_AUTHORIZED` or
`PAYMENT_DESTINATION_REQUIRED` before contacting Safaricom. Paystack rent
initiation returns `RENT_PAYSTACK_NOT_APPROVED`. Historical signed webhooks
and reconciliation continue to process already-initiated transactions.
The generic payment-create request no longer accepts provider identity,
provider reference, receipt number, or paid timestamp. Manual confirmation
cannot confirm a provider-linked payment. Confirmed payments record
`confirmationSource` (`PROVIDER` or `MANUAL_ACKNOWLEDGED`); older confirmed
records without it remain unclassified. Reports expose the three totals.
Tenant-assisted reporting uses `POST /api/v1/organizations/:organizationId/payment-claims` with `tenancyId`, positive KES `amount`, `method`, `paidAt`, optional `transactionReference`, `receivingAccount`, up to 10 tenancy-owned `evidenceIds`, and a UUID `idempotencyKey`. Only the authenticated tenant bound to an active tenancy may report; the response remains `PENDING`/`PENDING_VERIFICATION` and does not reduce rent. `GET` at the same path accepts `state`, `page` and `limit` (maximum 100), with organization and unit scope; tenants see only their own claims. `POST /api/v1/payment-claims/:id/review` accepts `{ "action": "REJECT" | "CLARIFY" | "DISPUTE", "note": "..." }` for scoped `payment.confirm` staff. Rejection records `FAILED`/`REJECTED`; clarification and disputes preserve the pending accounting state. Platform administration alone cannot access this private claim queue.
`POST /api/v1/payments/:id/confirm` now requires nonempty full-amount `allocations` and `verification: { "checkedReceivingAccount": true, "basis": "at least 10 characters" }`. The basis records an operator acknowledgment, not independent bank verification. Provider initiations cannot be manually confirmed. Legacy confirmed rows remain unchanged. The generic pending payment API is still separate from tenant claims.
Authorized M-Pesa initiation also fails with `PAYMENT_RAIL_UNAVAILABLE` for
unsupported country/currency and `PAYMENT_DESTINATION_REQUIRED` for a missing
attested, matching property/default PayBill. No Paystack rent checkout is
initiated under the platform merchant account.
While the operational finance ledger still stores major-unit KES amounts,
new rent charges, generated rent, payments, expenses, and service-charge
assessments accept only `KES`. Paystack/M-Pesa settlement destinations must
use country `KE`, and Paystack destinations must use `KES`. Invalid currencies
or countries fail request validation before provider onboarding. Manual rent
allocation rejects a charge whose currency differs from the payment; provider
allocation only considers same-currency charges. Existing historical records
are not converted by this restriction.
KES monetary inputs now require cent precision and safe integer conversion.
Allocation and reversal calculations use integer cents internally. New rent
charges, payments, and allocations also store optional integer minor-unit
fields and reject major/minor disagreement in payment transactions. Existing
API monetary values remain major-unit numbers; additional minor fields on
records are transitional and must not be treated as a canonical client API.
This is not a multi-currency or canonical minor-unit API.
Manual and verified provider payment confirmation atomically commit the
allocation rows, charge balances, payment status, and audit record in MongoDB.
Confirmation therefore requires a replica set or sharded MongoDB deployment;
a standalone MongoDB server cannot process this write. Repeating an already
confirmed provider event does not create another allocation.
`POST /api/v1/payments/:id/reverse` requires scoped `payment.reverse` access
and a confirmed payment with a complete allocation set. It restores the rent
charge balances and marks the payment `REVERSED` in the same transaction as
its audit record. Allocation records remain as history. A second reversal is
rejected. This is an internal ledger reversal, not a Paystack or M-Pesa refund;
provider refunds and bank settlement corrections require a separate workflow.
Full Paystack refunds use `POST /api/v1/payments/:id/refund` with
`{ "reason": "..." }` (10-500 characters), `GET /api/v1/payments/:id/refund`,
`GET /api/v1/organizations/:organizationId/payment-refunds` (latest 100,
organization and assigned-unit scoped), and
`POST /api/v1/payments/:id/refund/reconcile`. All require scoped
`financial.manage`. A request is allowed only for a confirmed Paystack payment
whose server-verified transaction amount, currency, and PMCC payment and
organization metadata match. One refund record is permitted per payment;
repeating the request never sends a second provider POST. The request returns
`202` with a refund status, not a claim that money has arrived. Signed Paystack
refund webhooks and provider fetch reconcile `PENDING`, `PROCESSING`,
`NEEDS_ATTENTION`, `FAILED`, and `PROCESSED`. `SUBMISSION_UNKNOWN` requires
provider-dashboard investigation; PMCC does not retry that submission. The
payment and rent charges stay unchanged even when a refund becomes `PROCESSED`.
`POST /api/v1/payments/:id/refund/apply-ledger` requires both scoped
`financial.manage` and `payment.reverse`. It re-fetches the provider refund,
requires `PROCESSED`, then atomically reverses the full rent allocation,
marks the refund ledger-corrected, and audits the action. The generic payment
reversal endpoint cannot reverse a Paystack payment or a payment with a refund
record without this supervised action. Partial refunds and
automated M-Pesa reversals are not supported by these endpoints.

`POST /api/v1/payments/:id/refund/review` accepts
`{ "note": "...", "providerRefundId": 123 }` for a refund in
`SUBMISSION_UNKNOWN` or `NEEDS_ATTENTION` and requires scoped
`financial.manage`. Notes are 10-1000 characters. The numeric Paystack refund
ID is required for `SUBMISSION_UNKNOWN`; for `NEEDS_ATTENTION` the already
linked ID is used and any supplied ID must match. PMCC fetches the existing
refund and verifies its Paystack transaction ID, amount, currency, reference,
and original PMCC ownership metadata before recording the latest review and
auditing it. This endpoint does not submit or retry a refund, collect customer
bank details, or alter rent balances. If no provider refund can be identified,
the request remains quarantined for investigation.

The existing provider adapter and historical signed webhook/reconciliation
paths remain for past rent transactions. New Paystack payment initialization
is restricted to the separate SaaS subscription billing contract; its raw
provider payloads and secrets are never returned to clients.

## 8. Maintenance

``` text
GET    /maintenance
POST   /maintenance
GET    /maintenance/:maintenanceId
PATCH  /maintenance/:maintenanceId

POST   /maintenance/:id/triage
POST   /maintenance/:id/assign
POST   /maintenance/:id/quotes
POST   /maintenance/:id/request-approval
POST   /maintenance/:id/approve
POST   /maintenance/:id/reject
POST   /maintenance/:id/start
POST   /maintenance/:id/complete
POST   /maintenance/:id/verify
POST   /maintenance/:id/close
POST   /maintenance/:id/reopen

GET    /maintenance/:id/timeline
POST   /maintenance/:id/comments
POST   /maintenance/:id/evidence
```

`POST /maintenance/:id/evidence` accepts authenticated `multipart/form-data` with up to five `media` parts. Supported formats are JPEG, PNG, WebP, HEIC/HEIF, MP4, WebM, and QuickTime. Photos are limited to 10 MB and videos to 25 MB per file. The server verifies maintenance-resource scope, stores the bytes through `StorageProvider`, creates audited Evidence records, and appends their IDs to the maintenance request.

`POST /organizations/:organizationId/maintenance` accepts an optional `assetId` in addition to its existing `unitId`. The server first authorizes the unit, then requires the asset to be active or under repair in that same organization and unit. A missing or mismatched asset returns `ASSET_NOT_FOUND`; no asset is inferred for older or unlinked requests. `GET /inventory/:inventoryId/maintenance-history` returns at most 100 newest requests explicitly linked to that asset. It requires both `inventory.view` and `maintenance.view` within the asset's unit scope; TENANT principals see only requests they reported. The inventory list and service-due endpoints also require `inventory.view`. Direct `PATCH /inventory/:inventoryId` cannot change `unitId`; an audited transfer workflow is not implemented.

Transition endpoints should enforce valid state transitions.

The caretaker workspace uses the implemented maintenance create, evidence,
triage, assign, quote, progress, verify, and close contracts. Backend policy and
state checks remain authoritative; the UI does not expose maintenance approval.
It also uses the inspection, incident, security summary/event, notification, and
inventory endpoints. Security collection and summary queries apply unit,
building, and property scope independently so a building assignment cannot read
another building's records through a shared property ID.

The implemented contractor workspace uses `GET /organizations/:organizationId/maintenance`, `POST /maintenance/:maintenanceId/quote`, `POST /maintenance/:maintenanceId/progress`, and `POST /maintenance/:maintenanceId/evidence`. For a Contractor principal, the list and every item action are server-scoped through the authenticated user's active Contractor profile. Empty or mismatched profiles return no list records and cannot open or mutate another contractor's job. Existing evidence IDs are preserved when quote or progress payloads add evidence.

## 9. Contractors

``` text
GET    /contractors
POST   /contractors
GET    /contractors/:contractorId
PATCH  /contractors/:contractorId
GET    /contractors/:contractorId/jobs
GET    /contractors/:contractorId/performance
```

Contractor-facing `/me/jobs` may be added to reduce ID exposure.

## 10. Inspections / Assets

``` text
GET    /inspections
POST   /inspections
GET    /inspections/:id
PATCH  /inspections/:id
POST   /inspections/:id/complete

GET    /assets
POST   /assets
GET    /assets/:id
PATCH  /assets/:id
```

## 11. CCTV / Cameras

``` text
GET    /cctv/cameras
POST   /cctv/cameras
GET    /cctv/cameras/:cameraId
PATCH  /cctv/cameras/:cameraId

POST   /cctv/cameras/:cameraId/live-session
POST   /cctv/cameras/:cameraId/playback-session
POST   /cctv/cameras/:cameraId/evidence-export

POST   /webhooks/cctv/:provider/events
```

Never return raw RTSP credentials to the browser.

## 12. Security Events / Incidents

``` text
GET    /security-events
GET    /security-events/:id
POST   /security-events/:id/acknowledge
POST   /security-events/:id/escalate

GET    /incidents
POST   /incidents
GET    /incidents/:id
PATCH  /incidents/:id
POST   /incidents/:id/escalate
POST   /incidents/:id/resolve
POST   /incidents/:id/close
```

## 13. Emergency

``` text
POST /emergencies
GET  /emergencies
GET  /emergencies/:id
POST /emergencies/:id/acknowledge
POST /emergencies/:id/resolve
```

## 14. Documents / Media

Prefer direct-to-storage upload with short-lived signed upload
credentials when architecture permits.

``` text
POST   /media/upload-intents
POST   /media/:mediaId/complete
GET    /media/:mediaId
DELETE /media/:mediaId

GET    /documents
POST   /documents
GET    /documents/:documentId
POST   /documents/:documentId/download-session
```

## 15. Notifications / Announcements

``` text
GET    /notifications
POST   /notifications/:id/read
POST   /notifications/read-all

GET    /announcements
POST   /announcements
GET    /announcements/:id
PATCH  /announcements/:id
DELETE /announcements/:id
```

## 16. Reports / Intelligence

``` text
GET /reports/occupancy
GET /reports/vacancy
GET /reports/collections
GET /reports/arrears
GET /reports/maintenance
GET /reports/contractors
GET /reports/security
GET /reports/activity

GET /property-health
GET /property-health/:propertyId
GET /intelligence/insights
```

## 17. Audit

``` text
GET /audit-logs
GET /audit-logs/:auditId
GET /domain-events
```

Audit is read-only through normal product APIs.
`GET /domain-events` is organization-scoped and requires `audit.view`. It
returns append-only event records with `eventId`, aggregate identity,
aggregate `version`, `schemaVersion`, `source`, optional actor/request and
correlation/causation IDs, payload, and timestamps. Older records may omit
the newly added trace fields. No event mutation endpoint is exposed.
Platform admins may requeue one supported payment event using
`POST /jobs/domain-events/replay` with `{ "eventId": "<uuid>" }`. It returns
the event ID and `QUEUED` status, and writes an audit record. The jobs worker
must run to deliver it; replay never reconfirms or reverses a payment.

## 18. Admin

``` text
GET /admin/dashboard
GET /admin/organizations
GET /admin/users
GET /admin/subscriptions
GET /admin/integrations
GET /admin/security-events
GET /admin/audit-logs
GET /admin/feature-flags
PATCH /admin/feature-flags/:key
GET /admin/system-health
```

## 19. Paystack Billing

Paystack organization billing commands under `/api/v1/billing`:

`GET /plans` lists plan records. `POST /plans` and `PATCH /plans/:planId` require a platform administrator. For Control and Fort Knox, `amount` is the KES base charge for `billingInterval`, while `metadata` contains `pricingModel: "BASE_PLUS_ACTIVE_UNITS"`, `includedUnits` (whole-unit allowance), and `additionalUnitAmount` (KES per additional unit per month). PATCH may send only changed metadata fields; the backend merges and validates the complete result. These writes are audited in the same database transaction. An in-use Paystack plan's base, interval, currency, allowance, or per-unit rate cannot be silently edited. `seed:billing` creates missing default tiers only and never overwrites an existing configured price.

`GET /api/v1/acquisition/plans?units=55&months=3` is public and returns each active, priceable tier's `pricing` snapshot in integer minor units: `baseMonthlyMinor`, `includedUnits`, `extraUnits`, `additionalUnitMinor`, `monthlyMinor`, `totalMinor` for the initial term, and `recurringMinor` for the later billing cycle. Invalid or unpriceable tiers are listed separately in `unavailablePlans`. Signup, the signed contract, and checkout re-evaluate server pricing; the browser's quote is informational, not a payment claim.

Fort Knox is published only when its configured entitlements include all Control features. Platform-admin edits cannot remove a Control capability from an active Fort Knox plan or deactivate Control while Fort Knox is active. A previously misconfigured Fort Knox plan is listed as unavailable by the public catalog and is rejected by authenticated quote/contract generation until reviewed; existing signed snapshots are not changed.

```text
POST /organizations/:organizationId/subscription
POST /organizations/:organizationId/subscription/recover-checkout
POST /organizations/:organizationId/subscription/change-plan
POST /organizations/:organizationId/subscription/cancel
```

`recover-checkout` requires `billing.subscription.manage`. It verifies the current Paystack transaction; a confirmed payment activates through server-side verification, a pending payment retains its link, and only a provider-reported failed/abandoned payment can receive a new link. Paystack plan changes update the dedicated provider plan for the next renewal; PMCC applies the new entitlement plan only after the corresponding paid provider event.

## 20. Pagination and Filtering

Use consistent query conventions: - `page` - `pageSize` - `sort` -
`order` - `search` - domain filters such as `propertyId`, `buildingId`,
`status`, `from`, `to`

Enforce maximum page size.

## 21. HTTP Semantics

Typical: - 200 successful read/update/action. - 201 created. - 202
accepted for asynchronous work. - 204 successful no-content operation. -
400 malformed request. - 401 unauthenticated. - 403 authenticated but
unauthorized. - 404 not found or intentionally obscured inaccessible
resource. - 409 conflict/state/idempotency conflict. - 422 semantic
validation when adopted consistently. - 429 rate limited. - 500
unexpected server error.

## 22. API Documentation

The implemented OpenAPI document is generated by `apps/backend/src/core/api/openapi.ts`; `docs/api/openapi.yaml` is absent. API
changes should update OpenAPI and tests in the same change.

### Camera creation default

POST /organizations/:organizationId/cctv/cameras creates camera records with status OFFLINE until connectivity is established. No new endpoint or request fields were introduced for the landlord setup forms.

## Platform maintenance controls

GET /platform-control/switches and PATCH /platform-control/switches/:key require authenticated platform administrators. PATCH accepts { mode: "ON" | "OFF" | "MAINTENANCE", reason: string, confirm: true }. State, actor/time and before/after audit commit together in a MongoDB transaction; a replica set or sharded cluster is required. An audit failure aborts the change. Missing switch records fail closed and the catalog defaults OFF. Confirmation is an operator acknowledgement, not proof of provider readiness.

The nine real-estate intelligence foundation entries include `activationBlocked: true` in the list response. They default OFF. A PATCH requesting `ON` returns 409 `INTELLIGENCE_MODULE_NOT_READY` before a database write; OFF and MAINTENANCE remain audited platform-admin commands. This status does not grant plan entitlements or organization financial access. See [INTELLIGENCE_FOUNDATION.md](INTELLIGENCE_FOUNDATION.md).

Existing GET /cctv/cameras/:cameraId/live and /playback authorize the camera and check the organization's security entitlement before evaluating its gateway switch. NVR cameras use NVR_GATEWAY; other cameras use CCTV_GATEWAY. A missing, OFF or MAINTENANCE switch yields 503 SERVICE_DISABLED. Each gateway adapter uses its own configured endpoint and credential; NVR never falls back to CCTV configuration. Health diagnostics remain callable when streaming is disabled.

These camera endpoints still return existing gateway references, not freshly authorized WebRTC/HLS sessions. This slice does not complete the streaming-session, expiry, step-up or surveillance-access-audit requirements. Tenant OTP, intelligence, automation, payment/billing service-call and storage enforcement gaps remain; the switch catalog is not evidence that every feature is disabled end-to-end.

## Super Admin launch readiness

- GET /api/v1/platform-control/launch-readiness returns the bounded 12-item provider/release catalog, current review, configuration presence, derived issues and summary counts.
- PATCH /api/v1/platform-control/launch-readiness/:key saves a review. Both routes require authentication and platform administration; organization roles cannot access them.
- Payload: expectedRevision (nonnegative integer), onboarding (NOT_STARTED/AWAITING_DOCUMENTS/SUBMITTED/APPROVED), staging (NOT_TESTED/PASSED/FAILED/NOT_APPLICABLE), responsibleOwner, targetDate (ISO date or null), nextAction, blocker, severity (NONE/LOW/HIGH/CRITICAL), verificationNote. Unknown fields are rejected.
- Approval/passed staging requires an owner; PASSED also requires a verification summary of at least 10 characters. Blocker text requires non-NONE severity. Only business registration permits NOT_APPLICABLE staging.
- Records are scoped by LAUNCH_READINESS_ENV, falling back to NODE_ENV. Set staging and production scopes explicitly when both run NODE_ENV=production. A unique environment/key index and expectedRevision protect concurrent reviews; stale updates return 409 READINESS_CONFLICT.
- Review and audit share a MongoDB transaction. Audit records status/revision/actor/environment; free-text notes and credential values are omitted. Requires a replica set or sharded cluster.
- Configuration status is MISSING/PARTIAL/CONFIGURED/NOT_APPLICABLE. It checks presence only, not validity, connectivity or provider approval. No credential values are returned or stored by configuration checks. Text validation rejects common credential formats; admins must not paste arbitrary credentials into notes.
- Readiness reviews do not enable platform switches or certify a release. Existing process/database health endpoints remain separate. Optional CCTV, NVR and WhatsApp entries count toward item totals without implying universal launch requirements.


## Super Admin platform monitoring

All monitoring routes below are under /api/v1/platform-control/monitoring and require authenticated platform administration, including reads. Organization roles alone do not grant access.

- GET / returns seven areas: launch, switches, system, onboarding, queues, notifications and security; each metric names its record/telemetry source and window. Unavailable measurements use null/NOT_CONFIGURED rather than inferred zeros. Database failure is explicitly reported.
- GET /alerts accepts page (1-10000), pageSize (1-100), optional area, status (OPEN/ACKNOWLEDGED/RESOLVED) and scope (PLATFORM or organization ObjectId).
- GET /alerts/:id/history uses the same bounded pagination and only reads the current monitoring environment.
- PATCH /alerts/:id accepts expectedRevision, owner, action (ASSIGN/ACKNOWLEDGE/RESOLVE/REOPEN), and note. Status transitions require ownership; stale revisions return 409. Alert, history and audit share one transaction. Active conditions may reopen on the next collection.
- GET /maintenance-windows lists at most 100 pending/active windows. POST accepts area, scope, startsAt, endsAt, owner and reason; duration is at most seven days. PLATFORM covers all scopes in that area. POST /maintenance-windows/:id/end ends a window. Window writes are transactional and audited.

The worker collects conditions approximately every minute, with a database lease, fingerprint deduplication and revision checks. Maintenance windows suppress alert creation/reopening/automatic resolution, not metrics or services. Unavailable or capped sources cannot automatically clear existing alerts. HTTP metrics describe one process; security/OTP counters cover instrumented endpoints only. Wider revenue, integration and backup/storage probes remain unavailable.

Monitoring environment follows LAUNCH_READINESS_ENV, falling back to NODE_ENV. Initialize declared indexes with monitoring:create-indexes before alert writes or collection; a replica set or sharded MongoDB is required. No monitoring endpoint changes provider credentials or activates a service switch.

## Versioned landlord contracts and prepaid activation

See [LANDLORD_CONTRACT_WORKFLOW.md](LANDLORD_CONTRACT_WORKFLOW.md) for request fields, lifecycle and deployment prerequisites. Generated OpenAPI includes GET progress/quote, PUT details and POST contract/replacement/signature/checkout/reconcile under `/organizations/:organizationId/landlord-onboarding`; `/documents/:documentId/pdf` retains exact historical bytes. SUPER_ADMIN oversight and append-only template commands use `/platform-control/landlord-onboarding` and `/platform-control/contract-templates`. Current reviewed contract hash, owner scope and verified invoice payment are backend prerequisites; there is no frontend activation endpoint.

## SUPER_ADMIN business and Morning Brief API

Added authenticated, platform-admin-only business-intelligence overview/drill-down and morning-brief generation/history/read routes under `/api/v1/platform-control`. Reads are audited and noncacheable; financial/entity projections are bounded. Scope, schemas and error semantics are documented in [SUPER_ADMIN business intelligence](SUPER_ADMIN_BUSINESS_INTELLIGENCE.md) and OpenAPI.

## SUPER_ADMIN selectable login MFA

Normal /auth/login starts administrator CHANNEL choice without OTP/session issuance. /auth/admin-mfa/channel binds EMAIL or SMS; the selected code completes routine login. Dual-channel step-up remains. /auth/admin-mfa/{verify,resend,step-up}, /auth/sessions, /auth/sessions/:sessionId/revoke, /auth/logout-all and /auth/platform-admins extend existing auth. Privileged cookie operations require configured Origin and X-PCC-Auth: 1. Old single-code admin access is rejected. See [complete endpoint and security contract](SUPER_ADMIN_AUTHENTICATION.md).


## Pain-first sales demonstration and guided pilot (2026-10-02)

Authenticated /sales/demos catalog/list/prepare/view/commands/pilot and /sales/organizations/:organizationId/pilot progress/insight/import-preview/import-confirm extend the Sales API. /platform-control/sales-intelligence is SUPER_ADMIN-only. Commands require expectedRevision and commandId; demo resource IDs must be synthetic. Import confirmation requires validated rows, matching SHA-256 digest and confirm:true. OpenAPI includes request schemas. Reset never accepts a live organization ID.

## Prepared-pilot commercial handoff (2026-10-03)

The existing landlord-onboarding status response includes the computed
`organization.pilotPrepared: boolean`. It identifies a guided-pilot workspace
without exposing its discovery profile or granting commercial access.
It is false for the ordinary organization-first onboarding path.
Existing authorization, plan/pricing, contract/signature, invoice, checkout and
server-verified payment transitions are unchanged. The frontend retains prepared
portfolio records during commercial setup and opens the populated operation after
the existing backend completion step. No new endpoint or model/index is introduced.


## Email-first OTP channel release

Current route contracts and client compatibility changes are documented in
[OTP_AUTHENTICATION_CHANNELS.md](OTP_AUTHENTICATION_CHANNELS.md). Ordinary login
now returns accountOtpRequired/challengeToken; verify/resend use that opaque
credential. emailOtp is a field-role method, while owner email login retains
password proof. Admin login returns only policy-available choices. New tenant
activation challenges require onboardingToken and channel; phone-only legacy
payloads cannot consume them. OTP values are never returned. OpenAPI includes
channel availability, account verification and platform receipt-test endpoints.


## Self-service landlord onboarding — 2026-10-12

New public /acquisition/plans and /acquisition/events boundaries, owner-only /organizations/:id/portfolio-onboarding progress/draft/import/dashboard-visit endpoints and SUPER_ADMIN /platform-control/acquisition-funnel are documented in self-service.openapi.ts. The public plans response returns server-calculated quotes in `plans` and lists active but unpriceable tiers in `unavailablePlans`; no quote or signup CTA is offered for a tier missing valid base-plus-unit pricing configuration. Signed contracts and invoices still reprice server-side.

See [implementation report and deployment runbook](SELF_SERVICE_LANDLORD_ONBOARDING.md) for final scope, verification, limitations and operating requirements.
# Landlord Operations (2026-10-26)

`/api/v1/landlord-operations` provides a real SUPER_ADMIN-assisted owner onboarding workflow. `GET /overview`, `GET /organizations?search=&status=&page=&pageSize=`, and `GET /organizations/:organizationId` expose a paginated operational directory with configured unit counts, onboarding, pilot, subscription and recent activity signals. `POST /organizations` requires fresh platform-admin step-up, creates an organization and a one-use LANDLORD invitation, and returns the token for secure manual delivery; it does not send an email or create a password.

`POST /support-sessions` requests narrowly scoped `PROPERTY_SETUP` access for a verified organization-wide owner; `GET /organizations/:organizationId/support-sessions` lists history. The designated owner alone can `POST /support-sessions/:id/approve` or `/reject`; either the owner or the requesting admin session can `/end`. An approved one-hour grant is required for `/support-sessions/:id/units` and `/property-setups`. The latter accepts the ordinary property-setup body. Authorization and grant status are rechecked in the domain write transaction; frontend preview grants no access. Requests expire after 24 hours. All sensitive writes are audited.

`POST /organizations/:id/pilot` grants an unpaid Control or Fort Knox pilot to a verified owner, `/pilot/extend` extends an active pilot within a 60-day cumulative limit, and `/pilot/terminate` ends it. `POST /organizations/:id/pilot/prepare-conversion` snapshots actual active units and the published plan price, then prepares owner onboarding; it does **not** sign a contract, create a paid subscription, or confirm payment. Existing owner signature and Paystack confirmation remain authoritative. All pilot commands require fresh admin step-up.


## AI Sales & Customer Success - 2026-10-31

Added authenticated /api/v1/sales/success customer, notes, meeting, onboarding, agent-context and step-up delegation APIs. Schemas are registered in OpenAPI. Existing sales routes remain.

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

Follow-up policy review and scoped customer sequence APIs are defined by sales-followup.openapi.ts under /api/v1/sales/success. Lists are bounded to 20; commands bind UUIDs/revisions/hashes and ISO dates with offsets. A draft/approval never claims delivery. See AI_SALES_CONTINUATION.md, Governed follow-up sequences, for the full contract.
### Approved-template sales email automation (2026-11-02)

`POST /sales/success/agent-runs` accepts an optional `campaignId` only for `SALES_OUTREACH`. It must identify an active, unchanged email campaign with approved autonomous templates and the separate `SALES_AUTONOMOUS_EMAIL` switch must be ON. The agent output selects a template ID; only the worker can render and queue the approved wording. Free-form output, a changed segment/campaign, revoked access or consent, and disabled switches fail closed. Campaign create/update payloads may include up to five distinct `autoEmailTemplates` containing `id`, `segment` (`New`, `Qualified`, `Nurture`), `subject` and `body`. Only `{{customer_name}}` is interpolated. Existing campaign and message list/view APIs expose the resulting metadata without new public send endpoints.

Onboarding assistance (2026-11-04): GET /api/v1/sales/success/customers/:id/assistance returns 20 current-organization requests per page and total. POST .../:id/assistance/:requestId/controls accepts revision, action ASSIGN/SCHEDULE/START/COMPLETE/CANCEL, reason (20-2000 chars), and only the matching assignedTo/preferredDate argument. Assignment needs fresh SUPER_ADMIN; other mutations require assigned case ownership plus explicit sales.assistance.manage, onboarding read and notes read. Reviewed ASSISTANCE_PROPOSAL approval creates an internal request transactionally; it does not authorize contact or billing changes. OpenAPI is generated from the shared schemas.
## Sales revenue intelligence (2026-11-04)

Authenticated SUPER_ADMIN routes `/api/v1/sales/success/revenue` and `/targets` expose evidence-qualified financial projections and audited quota planning. Writes require fresh dual-channel assurance; all operations require SALES_ANALYTICS. See [SALES_REVENUE_INTELLIGENCE.md](SALES_REVENUE_INTELLIGENCE.md) and generated OpenAPI for schemas, unavailable metrics, source windows and idempotency/revision rules. These routes do not modify billing or send messages.

New contract-based renewal invoices expose optional originContractId through the existing authorized invoice list. The reference is retained only after validating a same-organization SIGNED contract and its same-subscription PAID activation invoice. Invalid evidence blocks settlement with RENEWAL_CONTRACT_EVIDENCE_REQUIRED and remains subject to reconciliation. Revenue accepts this protected link with a retained commercial snapshot, while metadata-only historical renewal links remain excluded. No new endpoint or Revenue response field is introduced.

## Revenue history extensions (2026-11-06)

The existing `/api/v1/sales/success/revenue` adds GET `/history` (from/to YYYY-MM, max twelve Nairobi months, currency), GET `/movements` (currency, page, optional organizationId, twenty per page) and GET `/movements/:movementId`. Real platform admin + SALES_ANALYTICS required; audited no-store responses and live-dataset scope. Historical monetary values are exact strings or null with completeness reasons; retention definitions and reconciliation limits are explicit. Source drill-down never returns raw provider payloads/credentials. No financial mutation endpoint. See [history contract](SUBSCRIPTION_REVENUE_HISTORY.md); generated OpenAPI includes all three routes.


## M3 evidence-bound internal reviews (2026-11-12)

POST /sales/success/agent-runs accepts REVENUE_SUPERVISOR or RETENTION_EXPERIENCE with required revenueSelection month/currency. These admin-only tasks require SALES_ANALYTICS and qualified closed-period history; other agents reject financial selection. Existing review records an internal decision only. Run/source reads are audited and no-store. See [Revenue agent reviews](REVENUE_AGENT_REVIEWS.md) for the implemented contract and remaining boundaries.

## M3 durable workload supervision (2026-11-25)

Existing POST /api/v1/sales/success/agent-runs accepts supervised: true for fresh platform administrators. List supports supervised=true. GET /agent-runs/overview and /agent-runs/:runId/history?page=1 are platform-only bounded reads. Existing /control accepts revision, UUID commandId, reason and action PAUSE/RESUME/CANCEL/RETRY/REASSIGN/ESCALATE/CLOSE for supervised runs; assignedTo is required only for REASSIGN. Exact replay is idempotent; stale state conflicts. OpenAPI descriptions preserve the stricter supervised contract.

Contract, recovery matrix and operating runbook: [M3 workload supervision](M3_WORKLOAD_SUPERVISION.md). Delivery evidence: [completion report](completion-reports/2026-11-25-workload-supervision.md).

## M4 commercial conversion evidence (2026-11-26)

Customer onboarding monitor adds paymentEvidenceStatus (VERIFIED/INCOMPLETE/NOT_PAID), subscriptionActive and billingEventId in verified evidence. Acquisition reporting now shares processed-provider proof and LIVE dataset scoping. Existing routes and authorization remain unchanged.

Contract and remaining scope: [M4 commercial evidence](M4_COMMERCIAL_EVIDENCE.md). Verification: [delivery report](completion-reports/2026-11-26-commercial-conversion-evidence.md).

## Historical conversion evidence (2026-12-21)

GET `/api/v1/sales/success/revenue/attribution-reconciliation` requires a real
platform administrator with SALES_ANALYTICS enabled. Optional `organizationId`
and `after` are 24-character hexadecimal IDs. Unknown fields fail validation.
The no-store response contains `asOf`, up to 20 `items`, page-local
`reviewCount` and nullable `nextCursor`. Supply that cursor as `after` with the
same filter to continue. Items include claimId, organizationId, milestone,
observedAt, status (MATCHED or REVIEW_REQUIRED), issues, and nullable scoped
invoiceId and billingEventId. No provider payload, identity data or campaign
link tokens are returned. Each read records `sales.revenue.attribution.reviewed`.
See [historical claim rules](M4_COMMERCIAL_EVIDENCE.md#historical-claim-review-2026-12-21).

## M4 exclusive acquisition cash (2026-12-21)

Campaign create and draft replacement accept optional `revenueTeam` matching
`^[a-z][a-z0-9_-]{0,47}$`. Its presence binds it to the campaign approval.
GET `/api/v1/sales/success/revenue` adds nullable `allocation` containing
`assigned`, `unassigned`, `credits` and `other`. Each total has count and
amountMinor as an integer count and a decimal string respectively. Up to 20
credits include agent and nullable team. Other totals the remaining assigned
rows. Agent and team COLLECTED_CASH target details now return the exact
matching amount or null when unsupported or missing. Existing administrator,
step-up and switch checks still apply. See [rules](M4_COMMERCIAL_EVIDENCE.md#exclusive-acquisition-cash-2026-12-21).

## M4 retention verification (2026-12-21)

GET `/api/v1/sales/success/revenue/history` adds `retentionChecks` in month
order with month, reconciled, openingCustomers, newCustomers,
reactivatedCustomers, churnedCustomers, closingCustomers,
earlierCohortsMinor, selectedCohortsMinor and closingMinor. Cohort rows add
lostCustomers, lostMinor, grossRetainedMinor and aboveBaselineMinor.
The `customers` field is now nullable when membership is unverified. Amounts remain
decimal minor-unit strings. Failed checks return null measures and expose
reasons on the matching bridge and cohort rows. The existing authorization,
audit, range, currency and no-store rules apply. See [retention verification](SUBSCRIPTION_REVENUE_HISTORY.md#m4-retention-verification-2026-12-21).

## Revenue review objective handling

For `POST /api/v1/sales/success/agent-runs`, the required `objective` for
`REVENUE_SUPERVISOR` and `RETENTION_EXPERIENCE` records the administrator's
reason for review. A fixed role-specific task goes to the model. The original
text remains visible in authorized run detail. Selection, command replay,
approval and response formats are unchanged. A queued financial review with
incompatible connected tools is blocked with `REVENUE_TOOL_DENIED`.

## Onboarding Success agent tasks

POST `/api/v1/sales/success/agent-runs` with ONBOARDING_SUCCESS requires a
reviewed LINKED customer. The objective is retained as an internal note.
The server captures organization and assignee. Incomplete or changed
bindings return ASSISTANCE_ORGANIZATION_CHANGED or block the worker.
Incompatible queued tool options block with ONBOARDING_TOOL_DENIED.
Delegated run and approval lists exclude stale scope before pagination.
Inaccessible run detail returns 404. Requeue after resolving the link or
assignment. Client request shapes and approval commands are unchanged.

## Revenue referral baseline

The existing audited `GET /api/v1/sales/success/revenue` adds `experimentBaseline`.
The same platform administrator and SALES_ANALYTICS checks apply. Date and
optional campaign filters select registrations. Currency selects outcomes.
The object includes rule `REFERRED_ACTIVATION_30D_V1`, currency, registrations,
minimumRegistrations, followUpDays, status, outcomes and null winner and
profitability. BASELINE_ONLY includes payingOrganizations, conversionBps
and decimal-string newMrrMinor. FOLLOW_UP_OPEN and INSUFFICIENT_SAMPLE
withhold outcomes. EVIDENCE_CONFLICT and LIMIT_EXCEEDED also withhold the
registration count. No raw identities are included. See
[measurement rules](SALES_REVENUE_INTELLIGENCE.md#referral-conversion-baseline).

## Revenue experiment designs

Under `/api/v1/sales/success/revenue/experiments`, GET and POST require
a real platform administrator and SALES_ANALYTICS. Both writes also require
fresh dual-channel step-up. All successful operations are audited.

- GET accepts only page (1–10000). It returns items, page and hasNext with up
  to 20 proposals, newest first, including the exact plan, owner, designHash,
  status, canReview and any completed review. Command identifiers are excluded.
- POST accepts a UUID commandId and strict design with name, hypothesis,
  audience, exclusions, control, treatment, currency, baselineSource,
  baselineBps, minimumLiftBps, enrollmentDays and stopCriteria. Returns 201
  with id and designHash. Reusing a command with different input returns 409.
- POST `/{experimentId}/review` accepts designHash, decision (APPROVED or
  REJECTED) and reason (20–500 trimmed characters). A separate administrator
  must decide. An exact retry returns the same id and status. Missing designs
  return 404. Changes or conflicting decisions return 409. Production writes
  require the unique command index or return 503. No operation launches work.

## Revenue experiment assignment rehearsal

`GET /api/v1/sales/success/revenue/experiments` adds `rehearsal` only for
approved designs in isolated demo environments. It is null for inconsistent
design or assignment evidence. Otherwise it exposes only `control`, `treatment`,
`limit`, nullable UTC `closesAt` and nullable `closedReason` (`STOPPED`,
`SAMPLE_REACHED`, `DEMO_LIMIT` or `WINDOW_CLOSED`). An open summary does
not guarantee a fixture or continuing authorization.

`POST /api/v1/sales/success/revenue/experiments/:experimentId/rehearsal`
requires a platform administrator, fresh dual verification, SALES_ANALYTICS,
development or test mode and a database name ending in `-demo` or `-test`.
Submit the approved `designHash` with `action: ASSIGN_NEXT`, a UUID
`commandId` and the displayed combined `expectedCount`. For `action: STOP`
send only the action and hash. Both return aggregate progress. A retry with
the same actor, command and original position returns current progress.
Production denies the operation. Invalid input returns 400, missing design
404 and stale evidence, exhausted fixtures or closed assignment 409.

## Revenue demo preview commands

The existing rehearsal POST accepts two additional strict commands with the
approved `designHash` and one-based `position` (1–200). The server accepts
only the earliest unconfirmed assignment for a new preview.

- `OPEN_PREVIEW` returns progress plus `preview` containing `position`, `arm`,
  `text`, `challenge` and `expiresAt`. Reopening supersedes a pending challenge.
- `CONFIRM_PREVIEW` takes the original `challenge` UUID and exact
  `displayedText`. It returns progress only. A matching completed retry in
  the same verified session returns current totals without another write.

List and command progress add `confirmedControl`, `confirmedTreatment` and
`previewClosed`. The deadline and manual stop close previews. Sample and QA
caps alone close assignment. The server rejects stale positions, mismatched
text or session, revoked eligibility, superseded challenges and expired
confirmations with 409 after authentication and authorization. A preview
expires five minutes after opening or at the design deadline, whichever
comes first. Access or step-up may expire earlier.

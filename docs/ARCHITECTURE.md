# Property Management Command Center --- Architecture

## 1. Architectural Goals

The architecture must support: - Multi-organization property
portfolios. - Strong server-side authorization. - Auditable business
operations. - Replaceable third-party integrations. - Real
payment/CCTV/notification/storage providers. - Incremental scaling. -
Testability. - Reliable financial and security workflows. - A premium
React command-center frontend.

Initial implementation is a modular monolith. Do not prematurely split
business domains into microservices. Modules must nevertheless have
explicit boundaries so high-load capabilities can later be extracted.

## 2. Repository

``` text
property-command-center/
├── AGENTS.md
├── README.md
├── .env.example
├── docker-compose.yml
├── package.json
├── pnpm-workspace.yaml
├── docs/
│   ├── MASTER_CONTEXT.md
│   ├── ARCHITECTURE.md
│   ├── FEATURES.md
│   ├── ROLES_PERMISSIONS.md
│   ├── DATABASE_DESIGN.md
│   ├── API_SPECIFICATION.md
│   ├── SECURITY.md
│   ├── CCTV_ARCHITECTURE.md
│   ├── TESTING_STRATEGY.md
│   └── DEVELOPMENT_ROADMAP.md
├── apps/
│   ├── backend/
│   └── frontend/
├── packages/
│   ├── shared-types/
│   ├── validation/
│   ├── permissions/
│   └── config/
└── infrastructure/
    ├── docker/
    ├── nginx/
    ├── monitoring/
    └── deployment/
```

## 3. Backend Structure

``` text
apps/backend/
├── src/
│   ├── app.ts
│   ├── server.ts
│   ├── config/
│   ├── core/
│   │   ├── errors/
│   │   ├── http/
│   │   ├── logging/
│   │   ├── pagination/
│   │   ├── response/
│   │   └── types/
│   ├── middleware/
│   ├── database/
│   │   ├── models/
│   │   ├── repositories/
│   │   ├── indexes/
│   │   └── seed/
│   ├── modules/
│   │   ├── auth/
│   │   ├── users/
│   │   ├── roles/
│   │   ├── permissions/
│   │   ├── organizations/
│   │   ├── properties/
│   │   ├── buildings/
│   │   ├── floors/
│   │   ├── units/
│   │   ├── tenants/
│   │   ├── tenancies/
│   │   ├── onboarding/
│   │   ├── move-outs/
│   │   ├── payments/
│   │   ├── rent/
│   │   ├── arrears/
│   │   ├── service-charges/
│   │   ├── expenses/
│   │   ├── financial-reports/
│   │   ├── maintenance/
│   │   ├── contractors/
│   │   ├── inspections/
│   │   ├── inventory/
│   │   ├── cctv/
│   │   ├── cameras/
│   │   ├── security-events/
│   │   ├── incidents/
│   │   ├── documents/
│   │   ├── media/
│   │   ├── evidence/
│   │   ├── notifications/
│   │   ├── announcements/
│   │   ├── messaging/
│   │   ├── reports/
│   │   ├── analytics/
│   │   ├── property-health/
│   │   ├── intelligence/
│   │   ├── audit/
│   │   ├── subscriptions/
│   │   ├── billing/
│   │   ├── feature-flags/
│   │   └── admin/
│   ├── integrations/
│   │   ├── payments/
│   │   ├── notifications/
│   │   ├── storage/
│   │   ├── streaming/
│   │   └── maps/
│   ├── events/
│   ├── jobs/
│   ├── routes/
│   └── utils/
├── tests/
│   ├── unit/
│   ├── integration/
│   ├── authorization/
│   ├── security/
│   └── e2e/
└── scripts/
```

A feature module should normally contain its
route/controller/service/repository/model/schema/types/policies/events/tests
as appropriate.

## 4. Request Flow

Typical synchronous request:

``` text
Client
  ↓
Edge / reverse proxy
  ↓
Express middleware
  ↓
Authentication
  ↓
Authorization + scope resolution
  ↓
Validation
  ↓
Route
  ↓
Controller
  ↓
Domain service
  ↓
Repository / provider abstraction
  ↓
MongoDB / external provider
  ↓
Domain event / audit
  ↓
Response
```

Controllers translate HTTP to application calls. Business rules belong
in services/domain policies. Repositories encapsulate persistence
queries. Vendor integrations implement provider interfaces.

## 5. Multi-Tenancy

Use an organization-centric tenancy model. Organization-scoped documents
should carry `organizationId` where appropriate.
Property/building/unit-scoped resources must also be constrained through
their ownership chain.

Never trust `organizationId`, `propertyId`, `buildingId`, or `unitId`
merely because the client submitted it. Resolve accessible scope from
the authenticated principal and verify resource membership server-side.

Use compound indexes beginning with `organizationId` for high-volume
organization-scoped queries when query patterns justify them.

## 6. Authorization Architecture

Create a reusable authorization service/policy layer.

Conceptual input:

``` ts
authorize({
  principal,
  permission: "maintenance.approve",
  resource,
  scope,
  context
})
```

Evaluation should account for: - Account state. - Organization
membership. - Role. - Permission. - Property/building assignment. -
Resource ownership/relationship. - Feature entitlement. - Step-up
authentication when required. - Resource state/business invariants.

Never encode authorization only as UI conditions.

## 7. Integration Boundary

Business services depend on interfaces, not vendor SDKs.

``` text
PaymentProvider
├── MpesaPaymentProvider
├── PaystackPaymentProvider
└── BankPaymentProvider

NotificationProvider
├── SmsProvider
├── EmailProvider
├── PushProvider
└── FutureWhatsAppProvider

StorageProvider
├── S3StorageProvider
└── CloudinaryStorageProvider

StreamingProvider
├── WebRtcGatewayProvider
└── VendorGatewayProvider
```

Vendor webhook payloads are normalized into internal events before
business logic consumes them.

## 8. Event Architecture

Use domain/application events for side effects that should not be
tightly coupled to HTTP controllers.

Examples: - `TenantPreRegistered` - `OtpVerified` - `TenancyActivated` -
`MaintenanceCreated` - `MaintenanceApprovalRequired` -
`MaintenanceApproved` - `PaymentReceived` - `PaymentReconciled` -
`SecurityEventCreated` - `IncidentEscalated` - `TenantMovedOut`

Use a durable queue when delivery must survive process restarts. The
initial in-process event bus may be acceptable for non-critical local
development, but production-critical notifications/webhook processing
should migrate to durable jobs.

## 9. Financial Consistency

Store authoritative monetary amounts as integer minor units unless a
documented currency-specific decimal strategy is required.

Payment webhooks: 1. Authenticate/verify provider message. 2. Persist
provider event ID. 3. Enforce idempotency. 4. Normalize event. 5.
Reconcile against expected payment/account. 6. Persist financial records
atomically where possible. 7. Emit business event. 8. Return
provider-appropriate acknowledgement.

Never mark payment successful based solely on a frontend callback.

Paystack amounts cross the provider boundary in currency minor units.
The shared `core/money/money.ts` conversion validates currency precision and
safe integer limits at the Paystack boundary. This does not migrate the legacy
major-unit financial fields. Do not enable a new operating currency until
those fields, reports, provider rails, and historical records are converted
and verified together.
Organizations now have a typed regional profile with KE/KES defaults. Locale
and IANA time zone can be changed independently of financial identity;
currency and country cannot yet be edited through the product API. Saved
display preferences do not convert stored amounts or change provider routing.
The operational finance API now rejects non-KES writes at validation while the
legacy ledger remains in place. Allocation must match payment and charge
currencies, including the provider-confirmation path. This is a migration
guard, not a multi-currency implementation.
Within the legacy KES boundary, new monetary inputs must be representable in
cents. Rent totals and manual/provider allocation and reversal arithmetic
use safe integer minor units, converting back only for the existing major-unit
schema. New rent charges, payments, and allocations now also persist integer
minor-unit fields. Payment transactions verify the two representations agree
before writing and update both together. Historical records may lack the new
fields. Reports and other collections remain on major units, so this is not
yet an authoritative minor-unit cutover. A read-only Phase A inventory command
identifies collections that require a verified backfill and cutover.
The current direct-to-landlord rent policy permits only KE/KES M-Pesa STK
initiation for an explicitly configured landlord-owned organization/shortcode
binding. It is disabled without that binding and an owner-attested matching
PayBill destination. Property-specific instructions override an organization
default. Paystack rent checkout and new rent subaccount provisioning are
blocked because the platform merchant account is reserved for Dapinni SaaS
subscriptions. Historical provider events remain reconcilable; no new rent
charge is sent through the platform Paystack account. Tenant instructions are
not payment confirmation. This is not broad multi-country readiness.
PMCC verifies the signed `charge.success` payload, transaction reference,
amount, and currency before applying a payment. M-Pesa success callbacks
must match the server-initiated amount and KES currency before allocation.
Manual and provider payment confirmation now re-read payment and charges in a
MongoDB transaction. Allocations, charge balances, payment status, and the
confirmation audit entry commit together. Duplicate provider confirmation is
idempotent. These paths require a replica-set or sharded MongoDB deployment;
standalone MongoDB cannot confirm payments. Ledger reversal uses a separate
transaction for charge balances, payment status, and audit, preserving the
original allocations as history. It does not issue a provider refund. Other
financial workflows are not yet covered by these transaction boundaries.
Paystack refund requests use a separate `PaymentRefund` record. The request
and its audit commit before the external POST; an ambiguous provider response
is quarantined as `SUBMISSION_UNKNOWN` rather than retried. Status updates
are checked against the expected integer-minor-unit amount and currency and
audited transactionally. Provider `PROCESSED` is not a rent-ledger reversal.
The Finance review UI separates provider status from the ledger marker. A
supervised action re-fetches `PROCESSED` status and reverses the full allocation
with the refund marker and audit in one transaction; the generic Paystack
reversal path is blocked. Refund lists use organization and assigned-unit scope.
Ambiguous submissions can be linked only by fetching a dashboard refund ID and
matching its Paystack transaction ID to a freshly verified PMCC payment. A
review note and provider status change commit with audit in one transaction;
no recovery path issues a second refund POST or changes the rent ledger.
M-Pesa operator-credential reversal and settlement correction are not yet
automated.

This adapter handles operational property payments. Platform subscription
billing remains a separate boundary because Paystack recurring billing
requires an initial customer authorization and provider plan code before a
subscription can become active.

Domain events are appended through `EventStore`, which allocates an aggregate
sequence using the existing unique aggregate/version index and retries
concurrent version collisions outside transactions. Events carry schema
version, source, actor and correlation fields. With a MongoDB session, append
uses the caller's transaction and treats a version collision as a conflict
that aborts the write. Manual/provider payment confirmation and payment
reversal now append their events and a payment-activity delivery job atomically
with balances and audit. The jobs worker leases, retries, and dead-letters this
consumer's jobs. A unique event ID makes the payment-activity projection safe
to retry or replay; the job state is its checkpoint. Only payment confirmation
and reversal are registered. Other publishers do not gain atomicity or delivery
automatically; bulk backfill, independent consumer checkpoints, and additional
consumers remain open. The worker must be deployed alongside the API.
Scoped event and audit-log reads require `audit.view` and restrict
non-portfolio members to records carrying an allowed unit ID. Older records
without unit scope remain visible only to portfolio-wide viewers until a
validated backfill is planned.

## 10. Frontend Architecture

``` text
apps/frontend/src/
├── app/
├── assets/
├── components/
│   ├── ui/
│   ├── layout/
│   ├── navigation/
│   ├── forms/
│   ├── tables/
│   ├── charts/
│   ├── maps/
│   ├── property/
│   ├── maintenance/
│   ├── finance/
│   ├── security/
│   └── cctv/
├── features/
│   ├── auth/
│   ├── landlord/
│   ├── caretaker/
│   ├── tenant/
│   ├── contractor/
│   ├── admin/
│   ├── properties/
│   ├── maintenance/
│   ├── finance/
│   ├── security/
│   ├── cctv/
│   └── intelligence/
├── pages/
├── hooks/
├── lib/
├── services/
├── api/
├── stores/
├── schemas/
├── types/
├── animations/
├── permissions/
├── constants/
└── utils/
```

Use feature-oriented composition. Keep generic UI primitives separate
from domain components.

## 11. Observability

Production readiness should include: - Structured JSON logs. -
Request/correlation IDs. - Actor IDs when safe. - Audit events for
privileged actions. - Metrics for HTTP latency/error rate. - Queue
metrics. - Payment webhook/reconciliation metrics. - Notification
delivery metrics. - CCTV gateway health. - Database health. - Alerting
hooks.

Do not log OTPs, passwords, access tokens, refresh tokens, sensitive
media URLs, or excessive PII.

## 12. Deployment

Target containerized deployment: - Reverse proxy/load balancer. -
Backend instances. - Frontend/static delivery. - MongoDB/managed
MongoDB. - Redis/queue infrastructure when introduced. - Object/media
storage. - Streaming gateway isolated from core API. - Secret
manager/environment injection. - Centralized monitoring/logging.

Use health/readiness endpoints and graceful shutdown.

## Contract-based landlord activation

The landlord workflow extends Organization, OrganizationSubscription, SubscriptionInvoice, Document/Evidence, Paystack provider/reconciliation and transactional audit/event infrastructure. Contracts add append-only template versions and rendered organization snapshots. Signature and paid activation transactions retain immutable evidence. The one-off prepaid charge is distinct from a deferred recurring subscription, preserving later plan billing cycles. See [LANDLORD_CONTRACT_WORKFLOW.md](LANDLORD_CONTRACT_WORKFLOW.md).

## SUPER_ADMIN platform intelligence

The nine-module real-estate intelligence roadmap uses the existing persistent PlatformSwitch catalog, billing entitlements, organization scope, jobs and audit boundaries. Its new entries are foundation-only and activation-blocked; no parallel financial engine or new collection is introduced. Shared calculation definitions, evidence classes, dependencies and promotion gates are in [INTELLIGENCE_FOUNDATION.md](INTELLIGENCE_FOUNDATION.md).

The existing control plane now includes backend Mongo aggregation and retained PlatformBrief snapshots. It reuses organization/subscription/invoice/payment/monitoring authorities; the landlord Command Center remains organization scoped. See [SUPER_ADMIN business intelligence](SUPER_ADMIN_BUSINESS_INTELLIGENCE.md) for boundaries, queries and generation architecture.

## SUPER_ADMIN authentication

The existing auth/provider/session/notification architecture now enforces password plus one selected verified email/SMS OTP for routine login, live server-bound privileged sessions and dual-channel sensitive step-up. See [architecture, threat boundaries and operator runbook](SUPER_ADMIN_AUTHENTICATION.md).


## Pain-first sales demonstration and guided pilot (2026-10-02)

Authenticated sales sessions extend the Sales module with isolated deterministic snapshots, revisioned transactional commands and append-only sales value events. Organization guided-pilot metadata supplies a bounded grant through the existing SubscriptionPlan/EntitlementService. Existing hierarchy, maintenance, import and commercial authorities remain in use. See SALES_DEMO_AUDIT.md and SALES_RUNBOOK.md.


## Email-first authentication channels

Existing OtpChallenge now retains ordinary password/contact/channel/generation
proof and opaque token hashes. Existing PlatformSwitch stores OTP activation
and provider receipt evidence. Resend extends the existing EmailProvider alongside
SendGrid. Auth-critical delivery stays synchronous with short-lived codes;
ordinary notifications retain their existing durable worker boundary. See
[OTP_AUTHENTICATION_CHANNELS.md](OTP_AUTHENTICATION_CHANNELS.md).


## AI Sales & Customer Success - 2026-10-31

Extended SalesLead with customer identity/assignment; new transactional SalesMeeting and append-only SalesActivity records. Existing roles/audit/events/billing remain authoritative. Agent definitions/context are not executable agents.

See [implementation, security review and remaining work](AI_SALES_CUSTOMER_SUCCESS.md).


## Sales continuation - executable runtime (2026-10-31)

The existing sales CRM now integrates durable model tasks, fixed agent tools, current-permission worker checks, versioned human approvals and operational controls. Provider delivery/campaign/lifecycle milestones remain separate work. See [continuation implementation and acceptance log](AI_SALES_CONTINUATION.md) for schema/API/configuration details, security reviews, actual tests and remaining work.


### Sales identity and lifecycle continuation (2026-10-31)

Exact verified identity review, preserved-history merges, bounded permission-filtered history and durable idempotent commercial/inventory projections are implemented. Lifecycle/autolink default OFF. Authoritative billing and organization scope remain unchanged. See [AI_SALES_CONTINUATION.md](AI_SALES_CONTINUATION.md) for API/model changes, index prerequisites, verification evidence and remaining milestones.


### Governed sales email and consent (2026-11-01)

Sales email now uses channel-specific recorded consent, exact-payload human review, current assigned-customer permissions, existing Notification/Job delivery, bounded quiet-hour/recipient/campaign limits and provider idempotency. Signed callbacks distinguish acceptance, delivery, bounce, complaint and inbound replies; none establishes human reading or account authentication. Public opt-out is an explicit POST and stops sales channels without disabling account/security notifications. Primary-contact corrections require fresh administrator proof and invalidate consent snapshots. New data/indexes, privacy retention, configuration, provider acceptance limits and remaining SMS/WhatsApp/calendar/follow-up work are specified in [AI_SALES_CONTINUATION.md](AI_SALES_CONTINUATION.md). New features remain OFF by default. Live transport acceptance remains unverified.


### Governed dedicated-sender sales SMS (2026-11-01)

The existing sales outreach/consent/review queue now supports optional Twilio SMS through the existing messaging provider, with a dedicated two-way sender, GSM/Unicode segment ceilings and integer per-segment reservations. Signed form callbacks use the maintained Twilio SDK against the configured public URL; replies/STOP and delivery facts persist through existing WebhookEvent/Job workflows, with no automatic resend after an ambiguous attempt. Operational SMS remains separate. SALES_SMS remains OFF by default. See [AI_SALES_CONTINUATION.md](AI_SALES_CONTINUATION.md) for contracts, provider-independent verification, dependency audit and external acceptance gates. WhatsApp/calendar/follow-up work continues separately.


### AI sales follow-up continuation

Follow-up policies/sequences reuse the existing sales module, agent/outreach services and Job worker; no parallel scheduler or transport. See AI_SALES_CONTINUATION.md, Governed follow-up sequences, for the full contract.

Assistance is a domain operation on existing PropertyOnboardingRequest, AgentApproval, SalesActivity and AuditLog records. The agent stores the observed linked organization; fresh approval atomically opens an internal request. Thin assistance controllers call the sales assistance service; current customer scope and explicit staff permissions protect both request reads and lifecycle commands. Existing follow-up signals react to request changes. No second worker queue or CRM store was introduced.

## Historical recurring revenue foundation (2026-11-06)

Billing's immutable SubscriptionMovement collection feeds the existing sales Revenue read model. Paid settlement and lifecycle state changes append evidence and audit atomically; no duplicate analytics service or inferred catalog revenue is introduced. Historical bridges/cohorts derive from snapshot-consistent, bounded source reads in the existing sales repository. Future M3 consumers require reconciled complete periods and separate policy approval; this ledger conveys no payment/contact authority. Full semantics and rollout boundary: [Subscription revenue history](SUBSCRIPTION_REVENUE_HISTORY.md).


## M3 evidence-bound internal reviews (2026-11-12)

Revenue reviews reuse RevenueHistoryRepository/deriveRevenueHistory, SalesAgentRun/Approval and sales.agent.execute. No parallel analytics datastore or queue. An evidence hash binds financial/customer sources and exact proposal; generation and review recheck the source. Reviews have no downstream execution authority. See [Revenue agent reviews](REVENUE_AGENT_REVIEWS.md) for the implemented contract and remaining boundaries.

## M3 durable workload supervision (2026-11-25)

M3 adds optional versioned supervision to the existing SalesAgentRun, Job, approval and audit architecture. A bounded shared-worker scan recovers only replayable read stages; unique ownership tokens and unexpired generation fences prevent stale workers from committing. Paid provider stages escalate when outcomes are unknown. No second scheduler or outbound authority is introduced.

Contract, recovery matrix and operating runbook: [M3 workload supervision](M3_WORKLOAD_SUPERVISION.md). Delivery evidence: [completion report](completion-reports/2026-11-25-workload-supervision.md).

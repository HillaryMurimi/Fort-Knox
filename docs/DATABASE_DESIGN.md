# Property Management Command Center --- Database Design

## 1. Database Strategy

Primary database: MongoDB via Mongoose.

The schema should favor explicit references for high-value business
entities, denormalize only where read performance or immutable snapshots
justify it, and preserve historical records.

All organization-owned records should include `organizationId` unless
the entity is truly platform-global.

Use: - `createdAt`, `updatedAt`. - `createdBy`/`updatedBy` where
useful. - Archival/status fields instead of destructive deletion for
business history. - Compound indexes matching real query patterns. -
Transactions for multi-document operations that require atomic
consistency.

The existing `domain_events` collection uses a unique aggregate type/ID/version
index. Selected finance transactions now append events using the same MongoDB
session as ledger and audit writes. Registered payment events also insert a
deduplicated `Job` in that session. Event rows remain immutable business
history; `publishedAt` marks payment-activity projection completion, while
the job state is this consumer's durable checkpoint.

## 2. Identity and Access Collections

### users

-   `_id`
-   `phoneNormalized` unique where applicable
-   `emailNormalized`
-   `passwordHash` optional
-   `status`
-   `phoneVerifiedAt`
-   `emailVerifiedAt`
-   `lastLoginAt`
-   `profile`
-   timestamps

Indexes: - unique phone normalized - email normalized sparse/unique if
product policy requires

### organizations

-   `_id`
-   `name`
-   `slug`
-   `status`
-   `ownerUserIds`
-   `settings`
-   `defaultCurrency`
-   `timezone`
-   `regionalProfile` with country code, base currency, allowed currencies,
    locale, and IANA time zone. Existing records hydrate to KE/KES/en-KE/
    Africa/Nairobi; the financial identity is fixed until the ledger migration.
-   timestamps

### memberships

Represents user membership in organization. - `organizationId` -
`userId` - `roleIds` - `status` - `propertyIds` - `buildingIds` - custom
permission grants/denials if supported - timestamps

Unique: organization + user.

### roles

-   `organizationId` nullable for system role templates
-   `name`
-   `code`
-   `permissions[]`
-   `isSystem`
-   timestamps

### permissions

Optional catalog if permissions are persisted rather than
code-defined. - `code` - `resource` - `action` - description

### sessions

-   `userId`
-   `tokenFamilyId`/session ID
-   hashed refresh credential if applicable
-   device metadata
-   IP metadata as policy permits
-   assurance level
-   `stepUpVerifiedAt`
-   `expiresAt`
-   `revokedAt`
-   timestamps

### otp_challenges

-   normalized destination
-   purpose
-   `otpHash`
-   `expiresAt`
-   attempts
-   maxAttempts
-   `consumedAt`
-   request metadata
-   timestamps

TTL/index strategy should remove expired challenge data according to
retention policy.

## 3. Property Collections

### properties

-   `organizationId`
-   name
-   code
-   address
-   geo location
-   status
-   manager assignments
-   settings
-   timestamps

### buildings

-   `organizationId`
-   `propertyId`
-   name/code
-   address/geo override
-   status
-   timestamps

### floors

-   `organizationId`
-   `propertyId`
-   `buildingId`
-   name/number
-   timestamps

### units

-   `organizationId`
-   `propertyId`
-   `buildingId`
-   `floorId`
-   unit number/code
-   type
-   optional `unitTypeLabel` for organization-specific labels when type is `OTHER`
-   occupancy status
-   rent configuration
-   service charge configuration
-   metadata
-   timestamps

Recommended uniqueness: - organization/property/building + unit code.

Current implementation requires building and floor references on every unit. Guided standalone setup creates a Site building and Ground Floor compatibility hierarchy. The current `Unit.monthlyRent` is a KES asking/default rent (major-unit number), while `Tenancy.monthlyRent` preserves the agreed lease amount; historical charges derive from the tenancy, never retroactively from the unit. A future money migration to integer minor units must be coordinated across finance and existing records, not applied only to setup. Property setup writes property, buildings, floors, units and audit records in a single MongoDB transaction. `Property.metadata.structureMode` records whether the setup was presented as buildings or standalone.

## 4. Tenant and Tenancy Collections

### tenant_profiles

-   `organizationId`
-   `userId`
-   identity/contact metadata
-   emergency contact
-   status
-   timestamps

### tenant_pre_registrations

-   `organizationId`
-   phone normalized
-   property/building/unit
-   proposed tenancy metadata
-   status
-   approved/created by
-   expires if desired
-   timestamps

### access_requests

-   normalized phone
-   organization/property hints where available
-   status
-   requestedAt
-   reviewedBy
-   review reason
-   timestamps

### tenancies

-   `organizationId`
-   `tenantUserId`
-   `propertyId`
-   `buildingId`
-   `unitId`
-   start/end dates
-   status
-   rent amount minor units
-   deposit amount minor units
-   billing frequency
-   lease document IDs
-   move-in inspection ID
-   move-out inspection ID
-   timestamps

Never overwrite a historical tenancy to represent a different tenant.

## 5. Finance Collections

### rent_charges

-   organization/property/building/unit/tenancy
-   period
-   due date
-   amount minor units
-   currency
-   status
-   outstanding amount
-   timestamps

Unique/idempotent charge key should prevent duplicate monthly charges.

### payments

-   organization
-   payer/tenant
-   tenancy/unit
-   provider
-   provider transaction ID
-   amount minor units
-   currency
-   status
-   receivedAt
-   raw/normalized provider metadata with sensitive fields filtered
-   timestamps

Provider transaction ID should be unique within provider/account
context.

### payment_destinations

-   organization
-   provider (`PAYSTACK`, `MPESA`, or `CRYPTO`)
-   status (`PENDING_PROVIDER_SETUP`, `ACTIVE`, or `DISABLED`)
-   default flag, currency, and country
-   Paystack subaccount code and masked bank details
-   M-Pesa shortcode and public account reference
-   crypto asset/network/public wallet address
-   provider verification timestamp
-   creator/updater and timestamps

Only one default destination per organization/provider is allowed. API
credentials, passkeys, private keys, and complete bank account numbers are
never stored in this collection.

### domain_events

The existing `DomainEvent` collection is append-only through the application
API. `eventId` is unique; `{ aggregateType, aggregateId, version }` remains a
unique aggregate sequence. New events have `schemaVersion` (default 1),
`source`, `actorRole`, and `requestId` alongside existing correlation and
causation IDs. Existing records without these new fields remain readable;
the audit UI presents schema version 1 and application source for them.
Payment confirmation/reversal events require a transaction and atomically queue
`domain-event.payment-activity` jobs keyed by event ID. The worker projects
`payment_activities` with unique `eventId`, organization/payment/property/
building/unit references, event name, legacy major-unit amount, currency, and
event time. A platform-admin replay requeues one event without changing the
projection or ledger twice. Other event types and historical unqueued events
still require a broader delivery/backfill design.
The `jobs.dedupeKey` index must be unique and sparse. Existing databases may
hold an older non-unique index on that key and need a controlled index migration
after checking for duplicate values.

Financial collections still contain legacy major-unit Number fields. New
`rent_charges` and `payments` also store optional integer minor-unit fields;
`payments.confirmationSource` distinguishes new `PROVIDER` confirmations from
`MANUAL_ACKNOWLEDGED` staff confirmations. Null on historical rows means the
source was not captured and must not be relabeled as provider-verified.
Assisted claims reuse `payments` with `source=TENANT_CLAIM`, a separate `verificationState`, claimed payment date/reference/receiving account/evidence IDs, review note/actor/time, and optional manual verification basis and receiving-account check. `status=PENDING` claims are never collections or rent allocations. New unique partial indexes on `(organizationId, claimIdempotencyKey)` and `(organizationId, tenancyId, claimTransactionReference)` prevent duplicate claims without rewriting historical rows. Review and claim creation commit with their audit writes in replica-set transactions. Before enabling in Coolify, back up the collection, inspect existing indexes/duplicate identifiers, and apply indexes in staging; this task did not run a production migration. The global tenancy-reference, credit/refund and bank-import schemas are not yet implemented.
`payment_destinations` may have an optional `propertyId`, `mpesaBusinessType`
(`PAYBILL`/`TILL`), and `ownerAttestedAt`. The latter records an authenticated
owner declaration, not provider verification. The unique active property
destination index must be reviewed before production rollout; an organization
default continues to use the existing unique `isDefault` index. Old
destinations without attestation are not tenant-visible.
new `payment_allocations` store `amountMinor`. Current writes populate both
representations. Transactional confirmation and reversal verify parity and
reject drift, while old rows without minor fields use validated conversion.
Reports and other finance collections still read major-unit values, so this
is a transitional dual-write contract, not a completed storage cutover. The
read-only `phase-a:inventory` command reports which target collections contain
records before a planned backfill and cutover.

### payment_allocations

-   paymentId
-   chargeId
-   amount (legacy major units) and optional amountMinor (integer minor units)
-   timestamps

### payment_refunds

The implemented `payment_refunds` collection keeps one full Paystack refund
request per payment (`paymentId` unique), organization ownership, original
transaction reference, integer minor-unit amount and currency, provider refund
ID, current provider status, requested-by actor, reason, and timestamps. New
records also snapshot property/building/unit scope and store ledger reversal
actor/time separately from provider status. The scope fields are optional for
records created before this change; older records need a controlled backfill
before unit-scoped reviewers can see them in the list. It
does not mutate or replace historical payment allocations. `SUBMISSION_UNKNOWN`
is a manual-review state, not permission to retry a provider POST.
The latest manual investigation stores reviewer, time, and a bounded note;
each review action also has an audit entry without copying the note into
audit metadata.

### expenses

Phase 3 adds optional `classification`, `amountMinor`, invoice identity/dates, service period/due date, submit/reject/payment actor and times, and payment basis/reference to the existing collection. New API writes require classification and populate integer KES minor units; historical rows remain unclassified and are excluded from reported OPEX until reviewed. One expense record represents the original obligation; a draft or approved invoice is not a paid expense. The prior sparse source index needs a controlled replacement with a partial unique source-ID index; a new partial unique `(organizationId,propertyId,invoiceNumber)` index prevents duplicate property invoice identity. Back up and inspect existing indexes/duplicates before staging index rollout; do not silently rewrite old financial rows.

-   organization/property/building
-   category
-   description
-   estimated/approved/actual amount
-   currency
-   status
-   contractor/vendor
-   invoice/document IDs
-   approval metadata
-   timestamps

### service_charges

Model definitions and/or generated charges depending on product
accounting design.

### financial_adjustments

Explicit auditable adjustments; never silently mutate financial history.

## 6. Maintenance Collections

### maintenance_requests

-   organization/property/building/unit
-   optional `assetId` referencing an `InventoryItem` in the same organization and unit (new writes are validated; historical requests remain unlinked unless explicitly reviewed)
-   tenant/reporter
-   category
-   description
-   priority
-   emergency flag
-   status
-   assigned staff/contractor
-   estimated/quoted/approved/actual cost
-   approval metadata
-   media IDs
-   invoice IDs
-   timestamps
-   closedAt

The partial `{ organizationId: 1, assetId: 1, createdAt: -1 }` index supports bounded asset history. Build it in staging after inspecting existing indexes and query plans; this change does not backfill or migrate historical records. Asset history is not a unit-wide text/category match.

### maintenance_transitions

Append-oriented workflow timeline: - requestId - fromStatus - toStatus -
actor - reason - metadata - timestamp

### quotes

-   maintenance request
-   contractor
-   amount
-   currency
-   line items
-   document
-   status
-   timestamps

## 7. Contractors

### contractors

-   organization
-   name/company
-   contacts
-   trades
-   status
-   documents
-   rating summary derived/cache
-   timestamps

### contractor_assignments

-   contractor
-   maintenance/job
-   assignment state
-   response timestamps
-   completion timestamps

## 8. Inspections and Inventory

### inspections

-   organization/property/building/unit/tenancy
-   type
-   checklist snapshot
-   readings
-   notes
-   media
-   inspector
-   status
-   completedAt

### assets

-   organization/property/building/unit
-   name/category
-   serial/model
-   condition
-   purchase/install date
-   warranty
-   status
-   media/documents

## 9. CCTV and Security

### cameras

-   organization/property/building
-   name
-   provider
-   provider camera ID
-   NVR/gateway reference
-   capabilities
-   status
-   sensitivity classification
-   timestamps

Never store raw vendor passwords in plaintext fields. Use a secret
manager/reference.

### security_events

-   organization/property/building/camera
-   provider event ID
-   type
-   severity
-   occurredAt
-   evidence/media
-   status
-   normalized metadata
-   timestamps

Deduplicate provider events.

### incidents

-   organization/property/building/camera optional
-   incident number
-   type/severity
-   description
-   status
-   evidence
-   related user/resource IDs
-   resolution
-   timestamps

### cctv_access_events

Append-oriented: - actor - session -
organization/property/building/camera - action - outcome -
purpose/reason if required - timestamp - metadata

## 10. Documents and Media

### media

-   organization
-   storage provider
-   object key
-   media type
-   MIME
-   size
-   checksum
-   uploader
-   resource type/id
-   sensitivity
-   scan status
-   timestamps

### documents

-   organization
-   type
-   title
-   storage/media reference
-   resource linkage
-   version
-   retention classification
-   timestamps

## 11. Notifications

### notifications

-   organization/user
-   event type
-   title/body/template key
-   channel states
-   readAt
-   timestamps

### notification_deliveries

-   notification
-   channel
-   provider
-   provider message ID
-   status
-   attempts
-   failure code
-   timestamps

## 12. Audit

### audit_logs

-   organization nullable for platform action
-   actor user
-   actor role/membership snapshot
-   action
-   resource type/id
-   property/building scope
-   outcome
-   request/correlation ID
-   IP/device metadata as policy permits
-   safe change summary
-   timestamp

Audit logs should not contain secrets and should be protected from
ordinary mutation.

## 13. Subscription and Entitlement

### plans

-   key and name (unique key)
-   currency, base `amount` for `billingInterval`
-   `metadata.pricingModel = BASE_PLUS_ACTIVE_UNITS`, `includedUnits`, and `additionalUnitAmount` (KES per additional unit per month) for Control/Fort Knox
-   limits
-   entitlements
-   active

Plan configuration is persisted in `SubscriptionPlan`. The quote/contract service converts amounts to integer minor units and snapshots the signed commercial terms. Seed creates missing defaults without overwriting operator pricing. Existing Paystack-linked prices are locked against in-place price edits; historical invoices and agreements retain their snapshots.

### subscriptions

-   organization
-   plan
-   status
-   start/end/renewal
-   unit allowance
-   billing metadata

### feature_flags

-   key
-   environment/organization targeting
-   enabled/configuration
-   audit metadata

## 14. Indexing Guidelines

Common patterns: - `{ organizationId: 1, status: 1, createdAt: -1 }` -
`{ organizationId: 1, propertyId: 1, status: 1 }` -
`{ organizationId: 1, buildingId: 1, status: 1 }` -
`{ organizationId: 1, unitId: 1, createdAt: -1 }` -
`{ tenantUserId: 1, status: 1 }` -
`{ provider: 1, providerTransactionId: 1 }` unique -
`{ cameraId: 1, occurredAt: -1 }` -
`{ actorUserId: 1, timestamp: -1 }` -
`{ resourceType: 1, resourceId: 1, timestamp: -1 }`

Validate indexes against actual query plans before adding excessive
indexes.

## 15. Data Retention

Define retention by category: - Financial/audit/legal records. -
OTP/security telemetry. - CCTV metadata/clips. - General documents. -
Notifications. - Logs.

Retention must be configurable to applicable law, contract, and customer
policy. Deletion/archival workflows must respect legal holds and
referential integrity.


## 16. Platform Readiness and Monitoring Records

LaunchReadiness stores one review per environment/key with a unique compound index, optimistic revision, onboarding/staging status, responsible owner, next action, blocker/severity, verification note/time and last actor. Configuration presence is derived from server configuration; credential values are not copied into reviews. Review and audit commit together.

PlatformMonitoring.ts declares five models:

- PlatformMonitorSignal: environment, minute bucket, kind, organization/platform scope, optional switch subject, counts and first/last timestamps; a unique bucket/kind/scope/subject index deduplicates updates. expiresAt has a TTL index, with seven-day retention assigned by the recorder.
- PlatformHeartbeat: environment/instance uniqueness, API/WORKER/COLLECTOR kind, first/last/stopped timestamps and three-day TTL. Collector lease token/expiry and last success/error timestamps support collection ownership.
- PlatformMonitorAlert: unique environment/fingerprint, area/scope/code, severity, OPEN/ACKNOWLEDGED/RESOLVED status, owner, observed value, first/last timestamps and optimistic revision. Acknowledgement/resolution retain actor/time.
- PlatformMonitorHistory: alert/environment, action, actor/time, bounded note, before/after status and owner. History commits with alert changes and audit.
- PlatformMaintenanceWindow: environment, area, organization or PLATFORM scope, start/end, reason, owner and creator. Active/pending windows are bounded to 100; writes serialize capacity checks and share an audit transaction.

Initialize declared indexes through readiness:create-index and monitoring:create-indexes. Neither command drops existing indexes or changes review/alert records. Revision and full unique-index prerequisites fail closed. Use a replica set or sharded MongoDB for transactional writes. These platform records are restricted to platform administrators, and alert/history retention requires a separate operational policy.

## Versioned landlord activation records

ContractTemplate adds append-only commercial versions and audited availability status. OrganizationContract adds organization/generation uniqueness, template/rendered/commercial snapshots, typed signature evidence and PDF references. Organization.onboarding records durable state, revision, authoritative legal/portfolio details, contract/invoice links and activation times. SubscriptionInvoice adds historical commercial/minor-unit snapshots and contract/invoice/receipt document links; OrganizationSubscription adds private reusable authorization and renewal schedule status. Document retains immutable generated bytes/hash/render version; Evidence links each artifact. Four sparse compound provider-reference indexes are replaced with partial string-reference uniqueness; run the explicit reviewed migration described in [LANDLORD_CONTRACT_WORKFLOW.md](LANDLORD_CONTRACT_WORKFLOW.md). No mass backfill or historical mutation.

## Platform business snapshots and transition evidence

Added immutable PlatformBrief snapshots with unique environment/dataset/idempotency keys and history indexes. OrganizationSubscription stores prospective atomic plan/status transitions; onboarding stores stateChangedAt. Reporting indexes are additive through `business:create-indexes`; no legacy metrics are invented. See [index rationale and metric authorities](SUPER_ADMIN_BUSINESS_INTELLIGENCE.md).

## Administrator authentication evidence

Routine SUPER_ADMIN LOGIN workflows now begin at CHANNEL, persist selectedChannel (EMAIL/SMS), and record only the selected OTP timestamp. RefreshSession.mfaChannel (EMAIL/SMS/DUAL) preserves the actual assurance across rotation; legacy unlabeled sessions require both timestamps. Sensitive step-up/enrollment remain dual-channel. Existing hashed-flow/session lookups are sufficient: no new index, backfill or migration is needed for this login choice.

AdminAuthFlow stores temporary hashed password-bound workflows; User/OtpChallenge/RefreshSession extend existing security authorities. Platform security Notification/Job rows are transactionally queued without a fabricated organization. Explicit index repair and retention rationale: [SUPER_ADMIN authentication](SUPER_ADMIN_AUTHENTICATION.md).


## Pain-first sales demonstration and guided pilot (2026-10-02)

SalesLead adds optional discovery profile/seller/pilot linkage. SalesDemoSession holds SALES_DEMO snapshot/profile/revision/generation. SalesValueEvent holds append-only command/outcome evidence with unique sessionId+commandId. Organization adds guidedPilot owner/lead/demo/plan/duration/expiry/milestone with partial unique demoSessionId and leadId indexes. Additional scenarios for the same prospect reuse the existing owner-bound pilot without extending expiry. MaintenanceRequest uses optimistic concurrency; transitions and business audit commit together. No simulated Payment, RentCharge, SubscriptionInvoice or subscription is created. Pilot imports use existing models. Run sales:create-indexes once.


## OTP delivery-channel evidence and activation

No new collection. OtpChallenge gains hashed ordinary challenge credentials,
account security/contact snapshot, password proof, generation and cooldowns;
TenantOnboarding gains channel, hashed activation credential and delivery limits.
PlatformSwitch gains environment/configuration-bound receipt verification and
one serialized OTP policy revision. Partial unique tokenHash/otpTokenHash indexes
serve direct challenge lookups without indexing legacy missing values. Initialize
with auth:create-channel-indexes; pending old tenant challenges restart. No
historical contact verification or account merge is inferred.


## Self-service landlord onboarding — 2026-10-12

Organization gains optional commercial preference/owner/journey and private portfolio draft/revision/milestone fields. AcquisitionJourney holds anonymous opaque-token hashes and milestones with anonymous-only 30-day TTL and partial unique token/org indexes. Run sales:create-indexes; no destructive migration or historical backfill.

See [implementation report and deployment runbook](SELF_SERVICE_LANDLORD_ONBOARDING.md) for final scope, verification, limitations and operating requirements.
# Assisted support and pilot records (2026-10-26)

`AdminSupportSession` stores organization, designated owner, requesting admin user and privileged session, purpose, fixed `PROPERTY_SETUP` permission, requested/approved/expiry/end timestamps, state (`REQUESTED`, `ACTIVE`, `REJECTED`, `ENDED`) and use count. Records remain for audit; there is no TTL deletion. Index by organization/request date and admin/session/state. The organization-scoped `guidedPilot` structure now permits an admin-origin pilot with no sales lead or demo session; sales attribution is emitted only when those references exist. `Invitation` accepts a `LANDLORD` role only through the assisted-organization creation service, with a one-use hashed token and seven-day expiry. Its schema defines one TTL index on `expiresAt`, rather than two conflicting declarations. Production MongoDB deployments with index auto-creation disabled must create the new support-session indexes through the normal controlled index rollout and check whether an existing plain `expiresAt_1` invitation index needs a scheduled TTL migration.


## AI Sales & Customer Success - 2026-10-31

Additive SalesLead assignment/organization/contacts/consent/revision fields; new SalesMeeting and SalesActivity; hidden User.salesCalendarRevision serializes reservations. Partial unique sales_customer_org_unique requires the extended sales:create-indexes command before production linking.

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

SalesFollowUpPolicy stores immutable cohort/content/review hashes; SalesFollowUp stores bounded steps and original baselines. Unique indexes prevent duplicate active customer sequences, source replay and command reuse. Signed inbound responses increment responseRevision. Governed activities/conversations/agent runs carry followUpId. Signed commercial failure correlation stores a hashed subscription reference. See AI_SALES_CONTINUATION.md, Governed follow-up sequences, for the full contract.
### Approved-template sales email automation (2026-11-02)

SalesCampaign optionally stores reviewed autonomous email templates; its approved hash includes the list only when nonempty, preserving existing campaign hashes. SalesAgentRun stores the selected campaign ID and approved hash. SalesMessage stores an optional autonomous template ID in the immutable payload hash. The existing unique agent-command, approval-generation, message-command/content and Job dedupe indexes govern retries; no new collection or destructive migration is required. `sales:create-indexes` must be run on the chosen staging database before enabling the switch.

Agent runs retain an internal autonomousTemplateSelected result flag. It is computed from the validated model output and approved campaign choices, never accepted from client input. Only true enters autonomous rendering; false can use normal human proposal review. Missing/legacy flags do not loosen template-selection review restrictions.

Onboarding assistance (2026-11-04): PropertyOnboardingRequest now distinguishes customer requests and internal agent recommendations; optional leadId/approvalId/assignedTo/guidance/outcome/completedAt and revision support governed execution. Unique partial index sales_assistance_approval_unique applies only to ObjectId approval references. SalesAgentRun.contextOrganizationId binds an assistance proposal to the organization observed during generation. No destructive migration; install additive indexes with sales:create-indexes.
## Sales revenue target records (2026-11-04)

Platform-owned SalesRevenueTarget stores requestedBy, commandId, commandHash, validated policy, revision and timestamps. Unique requestedBy+commandId protects concurrent retries. Monetary policies are integer minor-unit strings. Transactional audit captures full before/after policies and reasons; source finance remains read-only. See [SALES_REVENUE_INTELLIGENCE.md](SALES_REVENUE_INTELLIGENCE.md) for additive index installation and financial evidence gaps.

Renewal evidence (2026-11-05): SubscriptionInvoice.originContractId is an optional ObjectId link for newly settled contract renewals. It is protected with the existing commercial snapshot fields against ordinary document/query mutation. The separate unique contractId index still identifies one activation invoice per signed contract; originContractId is intentionally not unique. The writer checks same-organization SIGNED contract and same-subscription PAID activation evidence in its transaction. Revenue reads use this protected link only with a commercial snapshot; metadata-only historical links remain excluded. No collection/index migration or backfill is required. API and worker should use the same release.

## SubscriptionMovement (M2, 2026-11-06)

Append-only organization-owned analytical billing evidence: subscription, sequence/previousEventId, currency, effectiveAt/recordedAt, previousMinor/newMinor decimal strings, paidThrough and protected invoice/contract/billing/webhook/actor references. Source key and subscription+sequence have separate unique indexes; reporting and organization/effective-date indexes bound read patterns. API/worker transaction and audit commit with invoice/access state. No update/delete API, TTL or historical backfill. Reporting takes a consistent replica-set snapshot and fails closed on source limits or missing history. Install with `sales:create-indexes` before new financial writers; no owner database migration was run. See [event and cohort contract](SUBSCRIPTION_REVENUE_HISTORY.md).


## M3 evidence-bound internal reviews (2026-11-12)

SalesAgentRun adds optional revenueSelection, revenueEvidence and revenueEvidenceHash; two agent keys and the REVENUE_REVIEW tool extend existing enums. Existing command/approval-generation/Job indexes apply. No new collections/indexes, migration or historical finance mutation. See [Revenue agent reviews](REVENUE_AGENT_REVIEWS.md) for the implemented contract and remaining boundaries.

## M3 durable workload supervision (2026-11-25)

SalesAgentRun.supervision stores version, stage, generation, revision, policy snapshot, source fingerprint, active administrator owner, deadlines, retry eligibility and resolution. Historical runs remain unchanged. SalesAgentApproval.supervised prevents delegated discovery. Additive sales_workload_due and sales_workload_recent indexes are installed by the existing sales:create-indexes command; no owner database was migrated during implementation.

Contract, recovery matrix and operating runbook: [M3 workload supervision](M3_WORKLOAD_SUPERVISION.md). Delivery evidence: [completion report](completion-reports/2026-11-25-workload-supervision.md).

## M4 commercial conversion evidence (2026-11-26)

SalesAttribution adds optional billingEventId for new evidence-qualified milestones. Existing organization/milestone uniqueness and frozen registration attribution remain intact. No index, collection, migration or historical rewrite is introduced.

Contract and remaining scope: [M4 commercial evidence](M4_COMMERCIAL_EVIDENCE.md). Verification: [delivery report](completion-reports/2026-11-26-commercial-conversion-evidence.md).

## M4 campaign cash assignment (2026-12-21)

SalesCampaign adds optional revenueTeam, a reviewed reporting code of up to
48 characters. SalesAttribution adds optional immutable winningLinkId,
creditAgent and creditTeam. The existing unique organization/milestone index
and insert-only cohort projection preserve one acquisition claim. Existing
tracking-link and invoice identifiers resolve source evidence. No new
collection, index, migration or backfill. See [allocation rules](M4_COMMERCIAL_EVIDENCE.md#exclusive-acquisition-cash-2026-12-21).

## M5 onboarding run scope

New ONBOARDING_SUCCESS SalesAgentRun documents set contextOrganizationId
at queue time and record onboardingAssignedTo as a User ObjectId or explicit
null. Absence means the assignment was never captured. There is no inferred
backfill. Regenerate legacy pending recommendations. Publication and approval
increment the linked SalesLead version key in the transaction without changing
customer activity time or business revision. Approval lists join the origin
run by indexed ID before delegated pagination. No new collection or index.

## SalesExperiment

Platform-owned experiment designs contain no organization assignments or
exposure rows. The immutable plan and digest bind the proposer and command
to the validated design and derived sample. The only transition is from
PENDING_REVIEW to APPROVED or REJECTED with reviewer, time and reason.
Retain the proposal and review together. Audit writes share the transaction.

Before enabling writes in an authorized environment, run
`npm --prefix apps/backend run sales:create-indexes` from the repository
root with the intended backend database configuration. This installs the
unique requestedBy and commandId index `sales_experiment_command_unique`
and the descending createdAt and _id list index. The existing command also
installs other sales indexes. No existing records require backfill.

## SalesExperiment demo evidence

Optional embedded `demoAssignments` record organization ID, actor ID, command
UUID, arm and assignment time. The service appends at most 200 entries per
design. The update matches the approved design by ID and digest, exact count,
absence of a stop and unused organization and command IDs. Optional
`demoStoppedAt` records terminal manual closure. Audit and evidence commit
together in the existing sales transaction. Original plans remain immutable.
No backfill, collection or index change is required. The existing experiment
command index remains required for production design writes.

## Demo preview evidence

An optional embedded `preview` on each existing SalesExperiment demo
assignment holds administrator ID, issue time, a content digest, a proof
digest and optional confirmation time. The content binds the approved
design, organization, assignment command and time, group and variant text.
No raw challenge or session ID is stored in the preview. A new opening
can replace only an unconfirmed preview. Each write checks the design,
position, assignment command and absence of a manual stop. Confirmation
also matches the pending proof digest. Audit and preview changes share a
transaction. No new collection, index, backfill or migration is needed.
Existing assignments start with zero confirmations.

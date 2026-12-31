# Property Management Command Center --- Security

## Federated owner authentication

Social login uses one-time server-stored authorization state and a HttpOnly browser cookie. Google uses PKCE; Google and Apple ID tokens are verified against rotating provider keys with issuer, audience, expiry and nonce checks. Facebook's `/me` identity is resolved only after a server-side authorization code exchange. Provider subjects are unique per provider. Existing local accounts are never auto-linked by email or phone. Existing owners may explicitly link a verified provider subject only after their current password, active LANDLORD membership and an OTP sent to the account's registered phone are verified. A phone OTP and active LANDLORD membership are required before social sessions are issued. Identity linking and new owner, organization, membership, identity and audit writes are transactional; the production Mongo deployment must support transactions. OAuth codes and callback URLs are excluded from request logging. Provider credentials are optional, and a provider is exposed only when its complete credential set and public callback base URL are present.

## 1. Security Objectives

PMCC handles financial, tenancy, operational, identity, document, and
CCTV data. Security is a core product requirement.

Primary objectives: - Strong organization isolation. - Least
privilege. - Secure authentication/session handling. - Auditable
privileged actions. - Safe financial webhooks. - Controlled CCTV/media
access. - Secure uploads. - Abuse resistance. - Secret protection. -
Fast revocation.

## 2. Authentication

Primary authentication: - Normalized phone number. - One-time password.

OTP controls: - Cryptographically secure generation. - Store only a
hash. - Short expiration. - Single use. - Attempt limit. - Request
throttling by destination/IP/device signals. - Resend cooldown. -
Purpose binding. - Generic responses to reduce enumeration. - Audit
suspicious patterns without logging OTP value.

Optional passwords: - Use a modern password hashing algorithm/library
with appropriate work factor. - Never log/store plaintext. - Password
reset tokens must be random, hashed, expiring, and single use.

## 3. Sessions

Support: - Session/device inventory. - Revocation. - Logout all. -
Rotation. - Expiration. - Account deactivation. - Step-up assurance.

If JWT access tokens are used: - Keep access lifetime appropriately
short. - Use refresh-token rotation or equivalent secure session
strategy. - Detect/revoke compromised token families where practical. -
Never put sensitive business data into token claims.

## 4. Authorization

Server-side only for enforcement.

Every resource query must be scoped. Avoid: 1. Load arbitrary record by
client ID. 2. Check only broad role. 3. Return record.

Prefer: 1. Authenticate principal. 2. Resolve organization/assignment.
3. Query within allowed scope or authorize resource explicitly. 4. Apply
action permission and business-state checks. 5. Audit sensitive action.

Protect against IDOR/BOLA.

## 5. Multi-Tenant Isolation

-   Organization-scoped data carries `organizationId`.
-   Never trust organization ID from client without membership
    validation.
-   Repository helpers should make scoped queries the default.
-   Cross-organization admin operations require explicit platform
    permission.
-   Tests must attempt cross-tenant access for every sensitive domain.

## 6. Financial Security

-   Never trust frontend payment success.
-   Verify provider webhooks.
-   Idempotency on webhook/provider event IDs.
-   Reconciliation.
-   Safe monetary representation.
-   Audit adjustments/refunds.
-   Ledger reversal requires scoped `payment.reverse` authorization and a complete allocation history; it commits balance, state, and audit changes in one MongoDB transaction. It does not itself request a provider refund.
-   Full Paystack refund submission requires scoped `financial.manage` and fresh server-side verification of the original transaction, including exact amount, currency, payment ID, and organization ID. One refund record per payment prevents repeat provider submissions; ambiguous results require manual review. Signed webhook status updates cannot change rent balances.
-   Refund review lists are organization and unit scoped. A Paystack ledger correction requires both `financial.manage` and `payment.reverse`, a fresh provider `PROCESSED` response, and an atomic balance/state/refund-marker/audit transaction. Generic reversal cannot bypass this gate. Provider processing is not proof of customer receipt; settlement still requires separate review.
-   An ambiguous refund is never resubmitted automatically. Manual linkage requires scoped `financial.manage`, the exact provider refund ID, a fresh provider fetch, and equality with the verified original transaction ID, amount, currency, reference, and PMCC ownership metadata. Investigation notes are kept on the refund record, not copied into audit metadata. Customer bank details must be handled in Paystack, not PMCC.
-   Payment confirmation and ledger reversal append bounded, non-secret domain events and system-owned delivery jobs in the same MongoDB transaction as charge balances and audit. Failure to persist either aborts the financial write. The worker verifies event/job organization match and projects once by unique event ID. Platform-admin replay is audited and cannot replay the ledger transition. Event and audit-log visibility requires `audit.view` and assigned-unit scope; `publishedAt` is not proof of external delivery.
-   Separate initiation, provider confirmation, and reconciliation
    state.
-   Avoid silent destructive edits to financial history.
-   Paystack webhooks require `x-paystack-signature` HMAC-SHA512
    verification using the server-side secret key.
-   Confirmed Paystack transactions must match the expected
    currency and minor-unit amount. Confirmed M-Pesa callbacks must match
    the expected KES amount.
-   Persist only a redacted provider webhook projection plus a hash of the
    original payload; do not expose raw provider responses to clients.
-   Landlord settlement destination management requires
    `organization.settings.manage` and is organization-scoped and audited.
-   Resident-facing management phone, email, emergency line, and office hours
    are the only resident contact settings editable from the landlord command center.
    Unknown fields are rejected, private credentials are forbidden, and every
    update requires `organization.settings.manage` and an audit record.
-   Regional display locale and IANA time zone are separately validated and
    require the same organization-scoped permission and audit. Country and
    currency cannot be switched through the settings API while finance remains
    on the legacy KES model.
-   New operational rent, payment, expense, and service-charge writes reject
    non-KES currency. Manual and provider payment allocations cannot apply
    one currency to another. Existing financial records are not rewritten.
-   New KES monetary inputs reject excess precision/unsafe values. Payment
    allocation and reversal arithmetic uses integer cents, but stored balances
    remain legacy major-unit numbers until the full migration is complete.
-   New Paystack rent checkout and subaccount provisioning fail closed because
    Dapinni's merchant relationship is reserved for its SaaS subscriptions.
    Historical signed rent events may still reconcile. Enabling a provider
    flag does not override this compliance boundary.
-   M-Pesa STK requires the exact landlord organization binding, enabled
    Daraja credentials, and an attested matching PayBill. Instruction-only
    PayBills and Tills do not provide independent ownership or payment proof.
    A tenant may read only destinations resolved from their authorized active
    tenancy/property. Property-specific writes require property scope.
-   The generic payment-create API rejects client-supplied provider references
    and timestamps. Manual confirmation cannot confirm provider-linked
    payments; confirmation provenance is stored and older unknown records are
    kept unclassified in reports.
-   A pasted crypto wallet address is not proof of control or settlement.
    Crypto destinations remain unavailable for tenant checkout until a
    provider-verifiable, idempotent blockchain reconciliation path exists.

## 7. CCTV Security

-   Never expose raw camera/NVR credentials.
-   Browser should receive short-lived authorized stream/session
    material.
-   Authorize every stream/playback/export request.
-   Enforce camera/property/building scope.
-   Audit access.
-   Step-up authentication for policy-defined sensitive actions.
-   Short-lived signed evidence URLs.
-   Apply retention policies.
-   Protect streaming gateway separately.
-   Rate-limit session creation.

## 8. Upload Security

Validate: - Authentication/authorization. - File size. - MIME/type using
server/storage verification, not extension alone. - Allowed media
types. - Resource ownership. - Filename/object key generation. - Malware
scanning integration readiness.

Serve sensitive files through authorized short-lived access, not public
permanent URLs.

## 9. API Security

-   HTTPS in production.
-   Helmet/security headers.
-   Strict CORS allowlist.
-   Rate limiting.
-   Request body size limits.
-   Zod validation.
-   Parameterized/ODM-safe queries.
-   Prevent MongoDB operator injection by validating schemas and never
    spreading untrusted filters directly.
-   Safe error messages.
-   Request IDs.
-   No production stack traces.
-   CSRF protection if cookie-based browser authentication requires it.
-   Correct SameSite/Secure/HttpOnly cookie settings when cookies are
    used.

## 10. Secrets

Never commit: - Database credentials. - JWT/session secrets. - M-Pesa
secrets. - Paystack secrets. - SMS/email credentials. - Camera/NVR
passwords. - Storage secrets.

Use environment injection/secret management. Rotate secrets. Keep
`.env.example` non-sensitive.

## 11. Audit Logging

Audit: - Authentication/security events. - Role/permission changes. -
Staff assignment. - Tenant onboarding/offboarding. - Financial
approvals/adjustments. - Maintenance approvals. - CCTV
view/playback/download. - Incident changes. - Sensitive
exports/downloads. - Admin configuration.

Record: - Actor. - Organization/scope. - Action. - Resource. -
Outcome. - Timestamp. - Request/correlation ID. - Safe metadata.

Never log secrets or raw sensitive credentials.

## 12. Privacy and Data Minimization

Collect only data required for legitimate product functions. Scope
UI/API responses to the minimum data required by role.

CCTV and tenant data require especially careful access, retention, and
disclosure policy. Legal/compliance requirements vary by jurisdiction;
product configuration and customer deployment must account for
applicable privacy, surveillance, tenancy, employment, and
data-protection law.

## 13. Abuse and Monitoring

Monitor: - OTP abuse. - Login failures. - Repeated authorization
denials. - Unusual CCTV access. - Large exports. - Webhook verification
failures. - Excessive file uploads. - Privileged role changes. -
Suspicious session/device changes.

Tenant maintenance media is accepted only after authenticated
maintenance-resource scope checks. Uploads are bounded to five
allowlisted photo/video files, use controlled server-generated storage
keys, record SHA-256 hashes, and create auditable Evidence records.
Local filesystem storage is disabled in production; production evidence
upload requires configured S3 credentials. Malware scanning/quarantine
remains required before general evidence download is enabled.

Do not automatically label legitimate users malicious solely from
heuristic anomalies; surface evidence for review.

## 14. Dependency and Supply-Chain Security

-   Lock dependencies.
-   Review updates.
-   Automated vulnerability scanning in CI.
-   Minimize dependencies.
-   Use maintained libraries.
-   Protect CI secrets.
-   Restrict production deployment permissions.

## 15. Security Headers / Browser Controls

Configure appropriate: - Content-Security-Policy. - frame-ancestors. -
HSTS in production. - Referrer-Policy. - X-Content-Type-Options. -
Permissions-Policy as appropriate.

Streaming/media integrations may require carefully scoped CSP
directives.

## 16. Security Review Gate

Before production: - Threat model. - Authorization matrix review. -
Cross-tenant penetration tests. - Session/OTP review. - Payment webhook
tests. - CCTV access review. - Upload tests. - Secret scan. - Dependency
scan. - Backup/restore test. - Incident-response procedure.

## Contract and activation evidence

Signed organization contract snapshots and retained PDF bytes are immutable through normal model/service paths. Signing requires the reviewed hash, explicit authority/terms acceptance and the authenticated organization-wide landlord; evidence retains actor/time/request metadata. Payment settlement, receipt, activation, audit and activation event share a database transaction. Unknown/ambiguous provider results require reconciliation and never imply activation or authorize duplicate debit schedules. Template publication is audited. See [LANDLORD_CONTRACT_WORKFLOW.md](LANDLORD_CONTRACT_WORKFLOW.md) for retention and deployment limits.

## SUPER_ADMIN analytics and immutable briefs

All platform intelligence endpoints independently enforce platform administrator authorization and audit sensitive reads. Safe projections exclude stream/provider/signature credentials. Strict query schemas bound scope/date/page input. Brief generation and audit are transactional; snapshot hashes and immutable normal workflows protect retained evidence. Demo datasets are excluded from live queries and blocked in production. See [architecture and security tests](SUPER_ADMIN_BUSINESS_INTELLIGENCE.md).

## SUPER_ADMIN privileged assurance

Every platform-admin request requires a live, unrevoked, contact/version-bound session with password and the explicit selected-channel proof; sensitive step-up still requires both channels. Generic/legacy/social session paths cannot bypass it. Admin OTPs are purpose-bound HMAC/bcrypt hashes, atomic and rate-limited. Privileged tokens are memory-only; server idle/absolute expiry and sensitive step-up remain authoritative. See [security controls and audited recovery](SUPER_ADMIN_AUTHENTICATION.md).


## Pain-first sales demonstration and guided pilot (2026-10-02)

Sales simulation has no operational-provider dependency and never writes live domain finance. Server scopes sessions by seller, validates synthetic resource IDs, enforces plan capability and transactionally retains audit. Production unique-index checks fail closed. Guided-pilot operational provider/camera access is blocked until verified commercial ACTIVE; in-app and existing account/commercial verification remain available. Expiry is server-authoritative across write permissions and imports. Imports cannot overwrite global identities and rollback atomically. Client development demo interception cannot handle privileged sales endpoints.


## Email-first role authentication and provider controls

The current email/SMS policy, purpose-bound challenges, channel ownership, atomic
session/audit writes, provider receipt evidence, lockout prevention and trusted
operator activation are defined in [OTP_AUTHENTICATION_CHANNELS.md](OTP_AUTHENTICATION_CHANNELS.md).
SUPER_ADMIN routine login retains password plus one available verified-channel
OTP; sensitive actions/recovery/enrollment still require both channels. Field
accounts cannot acquire platform authority or bypass landlord password policy.
Verified account contacts cannot be overwritten through organization user edits.


## Self-service landlord onboarding — 2026-10-12

Paid portfolio setup requires organization-wide landlord scope and the existing signed/verified billing evidence. Drafts are excluded from ordinary organization serialization. Imported contacts remain unverified; existing identities are not silently reused. Recovery email is OFF, requires operational case/customer consent/preferences, is bounded, and rechecks authorization before delivery.

See [implementation report and deployment runbook](SELF_SERVICE_LANDLORD_ONBOARDING.md) for final scope, verification, limitations and operating requirements.
# Consented platform support (2026-10-26)

The landlord operations UI requires a real SUPER_ADMIN session; dev role preview is presentation only. Creating an organization, requesting support, and pilot/conversion mutations require recent platform-admin step-up. A support request names one verified organization-wide landlord and records its stated purpose. Only that owner may approve or reject it. An approved grant is tied to one admin user, one privileged session, one organization, one permission, and a one-hour expiry. The owner or requesting admin can end it. Property/unit writes lock and recheck the grant in the same MongoDB transaction as the data mutation, then record attributed audit events; no impersonation token or backend authorization bypass is issued. In-app notification is created with the request, but external email/SMS delivery is not claimed. One-use owner invitations are returned to the admin for **manual secure delivery**; never put them in logs or public tickets.


## AI Sales & Customer Success - 2026-10-31

Sales delegates have explicit action permissions and assigned-record scope. Reserved delegation roles cannot be changed through ordinary role routes. Shared context excludes secrets/Mixed metadata and treats notes as untrusted; no AI or outbound execution is enabled. Sales APIs use no-store; frontend query caches include identity and permissions.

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

Follow-ups recheck original evidence, current scope/consent and parent policy before generation, review and dispatch. Opt-outs, replies and meeting/payment/onboarding progress stop old sequences even while paused. Public callers cannot detach internal parent bindings. Uncertain sends escalate without automatic resend. Constituent permissions apply across list/detail/history/model paths. See AI_SALES_CONTINUATION.md, Governed follow-up sequences, for the full contract.
### Autonomous sales email boundary (2026-11-02)

The optional `SALES_AUTONOMOUS_EMAIL` switch defaults OFF and is separate from transactional email and authentication OTP. Only an active, exact-hash administrator-approved email campaign may supply outbound words. The model selects a reviewed template ID; arbitrary model prose is not sent. The existing recipient consent, suppression, frequency, quiet-hour, campaign-budget, provider pacing and current actor/agent checks remain authoritative at preparation and dispatch. A switch disable before provider invocation prevents that call; already-started provider requests cannot be recalled. Live legal-basis review, provider identity and webhook acceptance are external launch gates.

Onboarding assistance execution binds approved guidance to the organization observed during generation, uses unique approval deduplication and atomic request/activity/audit writes, and rejects stale revisions, closed-state transitions, revoked constituent permissions and cross-organization request IDs. Internal recommendations remain explicitly distinct from customer requests and consent. SALES_ASSISTANCE independently gates execution and mutations; read history remains available. See AI_SALES_CONTINUATION.md (2026-11-04).
## Revenue intelligence boundary (2026-11-04)

Revenue/target endpoints require real platform administrator authority and SALES_ANALYTICS; target writes additionally require fresh dual-channel assurance. Quotas are platform-owned planning records, not tenant-authorized financial controls. A unique actor/command index protects retries; optimistic revisions and audit snapshots are transactional. Frontend preview cannot query this API. No billing mutations, provider calls or outbound messages occur. See [SALES_REVENUE_INTELLIGENCE.md](SALES_REVENUE_INTELLIGENCE.md) for evidence exclusions and rollout requirements.


## M3 evidence-bound internal reviews (2026-11-12)

Financial agent output is isolated from delegated CRM notes/lists. Retained source hashes and live evidence are rechecked before internal approval; actor revocation, switch-off, paused agents, tampering, expiry and changed/incomplete evidence fail closed. Internal review of an opted-out customer never authorizes contact or changes consent. See [Revenue agent reviews](REVENUE_AGENT_REVIEWS.md) for the implemented contract and remaining boundaries.

## M3 durable workload supervision (2026-11-25)

M3 stage checkpoints, approvals and controls commit with audit. Lease ownership, generation, state and deadlines fence execution; expected revisions and command IDs fence operator controls. Recovery cannot replay unknown provider outcomes or reset attempt/age limits. Changed financial proof, source/consent fingerprints, revoked actors and disabled policies block further work. Cancellation cannot recall an external request. Supervised tasks reject autonomous campaign/follow-up bindings; live contact and financial effects retain their independent policies.

Contract, recovery matrix and operating runbook: [M3 workload supervision](M3_WORKLOAD_SUPERVISION.md). Delivery evidence: [completion report](completion-reports/2026-11-25-workload-supervision.md).

## M5 revenue review privacy

The financial worker uses an explicit allowlist for Revenue Supervisor and
Retention & Experience. Keep customer names, arbitrary CRM text, task notes,
lead and organization IDs, subscription IDs, billing proof references and
evidence fingerprints inside the application. Movement IDs remain sensitive
references. Only the Supervisor needs portfolio bridge amounts. Preserve
platform authorization, analytics and runtime switches, cost limits and
full-snapshot revalidation independently of the model input. See
[Revenue agent reviews](REVENUE_AGENT_REVIEWS.md#M5-financial-model-inputs).

## M5 onboarding recommendation isolation

Onboarding Success uses a fixed task and explicitly selected setup indicators.
Free text and proof identifiers stay outside the model request. The worker
rejects incompatible persisted campaign, calendar, research or follow-up
options before spending. Scope checks bind to the reviewed customer link and
assignment. Publication and approval write the lead version in their existing
transactions to conflict with concurrent changes. A stale proposal can still
be rejected by an authorized administrator. Approval never implies consent.
See [execution rules](AI_SALES_CONTINUATION.md#m5-onboarding-success-model-and-approval-boundaries).

## M5 outbound worker ownership

The notification worker must still own the exact approved message and
recipient reservation when authorizing transport. Conditional version
increments serialize the final decision with changes to those two records.
The worker checks deadlines again after commit and never performs network
delivery inside a transaction. There is no atomic transaction with a remote
provider. Suppression cannot recall a request already handed off, and a
late change after authorization can race that handoff. See
[final outreach authorization](AI_SALES_CONTINUATION.md#m5-final-outreach-authorization).

## Experiment design approval

Sales analytics access and platform administrator authority apply to every
design operation. Both submission and review require fresh dual-channel
administrator verification. The proposer cannot approve or reject their own
plan. Approval checks that the owner remains active and authorized. Decisions
compare the submitted digest to both the stored digest and the digest of the
persisted payload. Status updates and audit writes commit together. Audit
metadata omits the proposal narrative and review text. No customer authorization,
spending authority, variant assignment or contact permission follows from approval.

## Assignment rehearsal boundary

The backend rejects production and databases outside the development/test
suffix allowlist, even for platform administrators. Each write requires
SALES_ANALYTICS and fresh administrator step-up. New assignments also verify
the canonical design, distinct active proposer and reviewer, approval audit
and chronological balanced history. A verified operator can stop a valid
rehearsal even after an approver loses access. Only active organizations
marked with the Platform BI demo dataset and matching `platform-bi-demo-<digits>`
are eligible. Requests cannot supply identities, arms or timestamps. API
summaries omit assignment identities and command IDs. No delivery, customer
state, billing, permissions or agent execution changes follow from rehearsal.

## Controlled preview receipts

The existing demo, platform administrator, fresh step-up and SALES_ANALYTICS
checks protect both commands. Before a new opening or confirmation the
server rechecks independent approval, active administrators and the active
tagged fixture. A random challenge binds the experiment, slot, content,
actor and session. Pending proofs expire at five minutes or the assignment
deadline. No token, challenge, variant text or organization ID enters
preview audit metadata. Only the opening response carries the challenge.
A successful replay writes nothing. Presentation in the admin UI confers
no contact permission, delivery evidence or financial authority.

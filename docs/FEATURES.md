# Dapinni — Property Command Center — Feature Specification

Customer-facing identity and the remote ownership narrative follow [BRANDING.md](BRANDING.md). Dapinni is the brand; the Property Command Center describes its operational purpose.

## 1. Portfolio Command Center

### Required

-   Portfolio summary.
-   Properties/buildings/units.
-   Occupancy/vacancy.
-   Expected vs collected rent.
-   Arrears.
-   Expenses.
-   Maintenance backlog and urgent jobs.
-   Pending approvals.
-   Security events/incidents.
-   Staff activity.
-   Property Health Score.
-   Alerts/exceptions.
-   Time-range filtering and drill-down.

### Principle

The dashboard is an attention-management system. Prioritize exceptions,
risk, approvals, and trends over decorative metrics.

## 2. Property, Building, Floor, and Unit Management

-   Create/update/archive properties.
-   Building and floor hierarchy.
-   Unit identity and status.
-   Unit category/type.
-   Rent/service-charge configuration.
-   Occupancy state.
-   Assets/inventory.
-   Meter references.
-   Unit documents.
-   Historical tenancy.
-   Maintenance history.
-   Financial history.
-   Scoped staff assignment.

Deletion of historically referenced resources should generally be
archival/soft deletion rather than destructive removal.

## 3. Digital Property Passport

For each property/unit: - Identity and hierarchy. - Tenant
history/current tenancy. - Lease documents. - Inspections. -
Maintenance. - Repair cost history. - Before/after media. - Meter
readings. - Assets. - Notes. - Payments. - Documents/evidence. -
Relevant events.

## 4. Tenant Lifecycle

### Pre-registration

Authorized staff registers: - Name. - Phone. - Email if available. -
Organization/property/building/unit. - Planned tenancy dates. -
Rent/deposit metadata.

### OTP onboarding

-   Normalize phone.
-   Verify pre-registration.
-   Issue six-digit OTP.
-   Hash OTP.
-   Enforce expiration/attempt limit.
-   Verify.
-   Create/activate user.
-   Bind tenancy automatically.
-   Establish session.
-   Audit.

### Unknown phone

-   Create access request.
-   Notify authorized staff.
-   Approve/reject.
-   Never let an unverified tenant self-assign a unit.

### Move-in

-   Lease.
-   Deposit.
-   Move-in inspection.
-   Meter readings.
-   Inventory.
-   Media/evidence.

### Move-out

-   Effective end date.
-   Reconciliation.
-   Move-out inspection.
-   Damage/deposit deductions.
-   Final readings.
-   Archive evidence.
-   Mark unit vacant.
-   Preserve history.
-   Revoke/adjust access.

## 5. Rent and Payments

-   Rent schedules/charges.
-   Payment recording.
-   Provider payments.
-   Tenant-facing owner-attested M-Pesa PayBill/Till instructions scoped to
    the authenticated tenancy, with a property override and organization
    default. STK Push is shown only for an explicitly bound landlord-owned
    PayBill integration. Instructions and tenant claims do not verify rent.
-   Dapinni Paystack processes only SaaS subscription revenue. New rent
    checkout and rent subaccount provisioning are blocked pending separate
    merchant approval; historical provider events remain reconcilable.
-   Crypto wallets remain pending and are not offered to tenants without a
    verified processor and reconciliation path. Bank statement matching,
    bank-transfer instructions, card-processor tenancy, and independent
    settlement verification are future work.
-   Signed Paystack webhook confirmation with amount/currency matching.
-   Allocation.
-   Receipts.
-   Statements.
-   Outstanding balances.
-   Arrears.
-   Collection percentage.
-   Reconciliation.
-   Payment status.
-   Provider references.
-   Refund/reversal support when provider/business rules permit.
-   Webhook idempotency.

## 6. Service Charges and Expenses

-   Configurable service charges.
-   Expense categories.
-   Property/building allocation.
-   Supplier/contractor linkage.
-   Supporting invoice/receipt.
-   Approval status.
-   Actual payment state.
-   Reporting.

## 7. Maintenance

### Request

Capture: - Category. - Description. - Media. - Priority. - Emergency
flag. - Auto-attached tenant/unit/property/building.

### Workflow

`NEW → TRIAGED → ASSIGNED → QUOTED → APPROVAL_REQUIRED → APPROVED → IN_PROGRESS → COMPLETED → VERIFIED → CLOSED`

Also support controlled cancellation/rejection/reopen paths.

### Controls

-   Assignment.
-   Contractor quote.
-   Approval thresholds.
-   Estimated/approved/actual cost.
-   Invoice.
-   Payment state.
-   SLA/response timing.
-   Before/after evidence.
-   Comments/activity timeline.
-   Audit trail.

## 8. Contractor Management

-   Contractor profile.
-   Trade.
-   Contact.
-   Status.
-   Assigned jobs.
-   Quote history.
-   Invoice history.
-   Completion history.
-   Response time.
-   Cost variance.
-   Ratings.
-   Performance analytics.
-   Relevant compliance documents.

## 9. Inspections

-   Move-in.
-   Move-out.
-   Periodic.
-   Maintenance verification.
-   Checklist.
-   Notes.
-   Photos/video.
-   Meter readings.
-   Sign-off.
-   Actor/timestamp.
-   Immutable historical snapshot where appropriate.

## 10. Inventory and Assets

-   Unit/property assets.
-   Serial/model data.
-   Condition.
-   Purchase/installation date.
-   Warranty.
-   Maintenance history.
-   Inspection state.
-   Photos/documents.

## 11. CCTV

-   Camera registry.
-   Property/building assignment.
-   Vendor/NVR metadata.
-   Online/offline health.
-   Live stream session initiation.
-   Playback request.
-   Event clips/snapshots.
-   Camera-level permission.
-   Sensitive action auditing.
-   Step-up authentication for policy-defined actions.
-   Signed/short-lived media access.

## 12. Security Events

-   Motion.
-   Line crossing/intrusion if provider supports it.
-   Camera offline.
-   Access anomaly.
-   Manual security event.
-   Other normalized provider events.

Capture: - Source. - Camera. - Location. - Timestamp. - Severity. -
Evidence. - Status. - Acknowledgement. - Related incident.

## 13. Incident Management

Workflow: `OPEN → INVESTIGATING → ESCALATED → RESOLVED → CLOSED`

Fields: - Incident ID. - Type. - Severity. - Property/building/camera. -
Description. - Evidence. - Related people/resources. - Timeline. -
Resolution. - Notes.

## 14. Emergency Reporting

Categories: - Fire. - Break-in. - Electrical. - Water. - Medical. -
Other.

Immediate workflow: - Create emergency record. - Attach
scope/reporter/time. - Notify configured responders. - Escalate based on
policy. - Maintain event timeline. - Close with resolution.

PMCC is not a replacement for local emergency services. UX should
clearly support escalation without implying guaranteed emergency
dispatch unless a real integration exists.

## 15. Announcements and Messaging

-   Organization/property/building/unit targeting.
-   Tenant announcements.
-   Staff announcements.
-   Maintenance conversation.
-   Contractor/job conversation.
-   Read/delivery status where supported.
-   Attachments where permitted.
-   Notification fan-out.

## 16. Notifications

Channels: - In-app. - SMS. - Email. - Push. - Future WhatsApp.

Events include: - OTP. - Tenant access request. - Maintenance
created/assigned. - Approval required. - Maintenance status changes. -
Payment received. - Arrears/reminders. - Security event. - Incident
escalation. - Emergency. - Announcement. - Subscription/system notices.

Use templates and channel preferences. Critical security messages may
override non-critical marketing preferences where lawful and configured.

## 17. Documents, Media, and Evidence

-   Secure upload.
-   Metadata.
-   Resource linkage.
-   Access policy.
-   Signed delivery.
-   Versioning where needed.
-   Retention classification.
-   Audit of sensitive access/download.
-   Storage-provider abstraction.

## 18. Audit and Activity

Audit security/business-sensitive actions: - Login/logout/session
revocation. - Role/permission changes. - Property/staff assignment. -
Tenant onboarding/offboarding. - Financial approval/payment
adjustments. - Maintenance approvals. - CCTV view/playback/download. -
Incident actions. - Feature/admin configuration. - Sensitive document
access.

Audit records should be append-oriented and protected from normal user
mutation.

## 19. Reports and Analytics

-   Occupancy.
-   Vacancy duration/lost revenue.
-   Collection.
-   Arrears.
-   Expenses.
-   Maintenance costs.
-   Contractor performance.
-   Property/unit performance.
-   Service charge.
-   Security/incident.
-   Staff activity.
-   Portfolio comparison.

Exports must obey authorization and be audited when sensitive.

## 20. Property Intelligence

The nine proposed real-estate intelligence modules are cataloged as OFF, planned controls only. Their Control/Fort Knox targets are not current plan grants, and the Super Admin cannot activate them until scoped APIs, entitlements, data-quality gates and tests exist. See [INTELLIGENCE_FOUNDATION.md](INTELLIGENCE_FOUNDATION.md).

Potential insights: - Rising maintenance costs. - Repeat failures. -
Long vacancies. - Arrears patterns. - Expense anomalies. - Contractor
anomalies. - Security/access anomalies. - Utility anomalies.

Insights should link to supporting data and recommended next action.

## 21. Subscriptions and Entitlements

-   Plans.
-   Organization subscription.
-   Trial/status.
-   Unit limits.
-   Feature entitlements.
-   CCTV/security entitlement.
-   Usage counters.
-   Billing metadata.
-   Feature flags.

Authorization and feature entitlement are separate concepts: a user may
have permission for a feature that their organization has not purchased.

## 22. Elite Admin

-   Platform dashboard.
-   Organizations.
-   Users.
-   Roles/permissions.
-   Subscription management.
-   Feature flags.
-   Integrations.
-   Security events.
-   Audit search.
-   Support diagnostics.
-   Notification health.
-   System configuration.
-   Platform analytics.
-   Safe impersonation/support mode only if explicitly implemented with
    strict auditing and visible indication.

## 23. UX Requirements

Every major screen should define: - Loading/skeleton. - Empty state. -
Error state. - Permission-denied state. - Success feedback. - Responsive
behavior. - Keyboard/focus accessibility. - Reduced-motion behavior.

Avoid generic dashboard clutter. Make the next operational action
obvious.

## Landlord setup forms

The Properties page offers a guided, transactional property setup: enter identity/location, choose buildings or a standalone site, generate repeated floors and unit mix, assign unit-type asking rents, edit individual units, review counts and monthly potential, then confirm. A standalone site is represented internally by one Site building and Ground Floor because tenancies, maintenance and finance require that hierarchy. Existing individual property/building/floor/unit forms remain available for subsequent edits. `Unit.monthlyRent` is the current asking rent for future tenancies and vacancy estimates; `Tenancy.monthlyRent` is the agreed lease amount and historical billing source, and changing the unit value does not alter it. The Tenants page offers pre-registration by name, international phone number, property and vacant unit. Saving reserves the unit through the existing onboarding API; it does not complete verification or claim an SMS was delivered.

Integrations provides camera registration using a non-secret gateway reference and payment initiation for an existing pending payment through M-Pesa or Paystack. Gateway installation and provider secrets remain server-managed prerequisites. Registered cameras start OFFLINE until availability is established. Forms show backend errors and provider responses; initiating a payment does not assert settlement.

The top-bar and tenant greetings use browser local time, refresh every minute and on window focus: morning before 12:00, afternoon before 18:00, evening thereafter.

## Public Product Experience

The public cinematic demo system at `/demo`, `/demo/live`, `/demo/explore`, and `/demo/studio` uses an isolated fictional portfolio and shared scene renderer. It provides an executive scenario entrance, presenter playback, self-guided workflows, and social capture formats without calling production mutation APIs. The landing page reuses the demo stage. See `docs/CINEMATIC_DEMO.md` for the capture and safety contract.

The public `/` route presents a full-bleed, interactive Three.js digital twin of an illustrative residential portfolio. It shows apartment interiors, helmeted stick-figure contractors, residents, movers and a truck, staff consultation and camera coverage. The scene offers portfolio, unit, maintenance, move-in and security camera views. The page also presents responsive portfolio indicators, an animated collections chart, an attention queue and concise role/operations explanations. All figures and activity are labeled illustrative and do not call protected APIs. WebGL failure falls back to a generated portfolio image; reduced motion disables continuous scene animation. Camera resources are released when the page unmounts.

Demo-request CTAs open a client-side form behind the typed `DemoRequestService` boundary. Browser submissions now call the sales API and persist a lead/reference in MongoDB. The stored CRM metadata does not send Gmail, synchronize Google Sheets or create Drive documents; those adapters remain unimplemented. The server/non-browser demo service path still returns a prepared local reference and must not be mistaken for delivery. Marketing interactions emit vendor-neutral `pmcc:marketing` browser events; no third-party analytics provider is installed.

## Owner social onboarding

Landlords can start Google, Facebook or Apple authorization when that provider is configured on the server. A one-time, browser-bound callback creates a pending flow. New owners supply their name, email, international phone and organization name, then verify the phone with an OTP before a session and LANDLORD membership are issued. Existing owners can link a new provider identity by confirming their account password and an OTP sent to their registered phone; no new organization is created. Returning linked owners also verify their registered phone. Provider identity is keyed by provider and subject; matching email alone never links an existing account. Provider secrets and tokens stay on the backend. Initial onboarding opens `/explore`, a guided owner tour with links to the workspace screens.

## Workspace 3D illustrations

The tenant workspace includes an animated, roof-open furnished home inspired by the supplied video, with residents walking through the rooms. Landlord, manager, caretaker and contractor workspaces show the existing property digital twin with portfolio, unit, security and maintenance camera framing respectively. These scenes are illustrative backgrounds, not a rendering of the authenticated user's actual unit, property inventory, CCTV, occupancy or job state. They do not affect backend authorization or operational data. Rendering pauses when offscreen, respects reduced-motion preferences, and remains separate from actionable controls.

### Super Admin launch readiness

The Platform control plane now includes Launch Readiness: environment-scoped provider onboarding/approval, credential configuration presence, manual staging verification, unresolved blockers/severity, responsible owners, target dates and next actions. Unsaved checks start unreviewed. Updates require server-side platform administration, optimistic revision checks and atomic audit. No provider secrets are displayed, uploaded or copied from configuration. Reviews cannot enable services; live acceptance and feature switches remain separate.


### Super Admin monitoring

Platform monitoring shows seven areas sourced from persisted records or telemetry: launch readiness, service switches, system health, landlord onboarding, queues/workers, notifications/OTP and security/access. Metrics include their source and measurement window, with explicit unavailable states. The action queue provides environment-scoped, deduplicated alerts, affected organization filters, owners, acknowledgement/resolution history and maintenance windows. API/worker heartbeats and instrumented denial counters feed the view; the worker collects conditions approximately every minute. Bounded or unavailable sources never imply that an alert has cleared. Service enforcement coverage remains explicitly partial; MRR/ARR, wider integration probes, backup/restore evidence and live-provider certification are not added by this slice.

## Versioned landlord agreements and prepaid activation

Landlord onboarding now restores backend progress through organization details, server-calculated Control/Fort Knox pricing, organization-specific contract and invoice PDFs, typed electronic signature, verified upfront payment and property access. Super Admin can inspect progress/evidence and draft/publish/retire immutable template versions without signing or payment bypass. Historical signed agreements and PDFs retain their exact snapshots and bytes. See [LANDLORD_CONTRACT_WORKFLOW.md](LANDLORD_CONTRACT_WORKFLOW.md) for operator/legal review, index migration and provider launch prerequisites.

## SUPER_ADMIN Business Intelligence and Platform Morning Brief

Plan Performance independently compares Control/Fort Knox organizations, actual inventory, normalized recurring value, verified cash, onboarding cohorts, applied movements and Fort Knox observed security health. Morning Brief retains five sections and Critical→High→Medium→Informational priorities, with audited entity drill-downs and honest unavailable states. Landlord Morning Brief is outside this release.

## SUPER_ADMIN secure login

The normal login entry point guides administrators through password, a choice of masked email or SMS destination, and verification of that selected code, with countdown, expiry, delivery/retry, error and lockout states. Ordinary-role policies are preserved. Platform security changes invoke accessible dual-channel step-up; sessions can be revoked through owned-session APIs. [Operator details](SUPER_ADMIN_AUTHENTICATION.md).


## Pain-first sales demonstration and guided pilot (2026-10-02)

Pain-first Sales demonstration, nine optional stories, six reusable templates, live simulated business outcomes, deterministic reset, actual-activity guided pilots, confirmed CSV import and SUPER_ADMIN prospect-cohort intelligence are implemented. Existing cinematic demos remain available. See SALES_RUNBOOK.md.


## Email-first authentication and optional SMS

Normal login supports email OTP for provisioned field users and email/password
plus a selected OTP for owners. SUPER_ADMIN chooses only available enabled
verified channels. Platform Security includes OTP provider receipt tests,
configuration/readiness/availability, controlled switches and bounded history.
Tenant activation verifies the registered email while preserving assigned unit.
SMS can stay OFF during the initial Coolify launch. See OTP_AUTHENTICATION_CHANNELS.md.


## Self-service landlord onboarding — 2026-10-12

Public plan comparison, email-verified signup handoff, saved paid portfolio setup, 500-row atomic Excel/CSV import batches, actual-record first dashboard, self-service funnel/TTFV and consent-bound recovery hooks are implemented. Recovery remains OFF.

The public Plans page now presents Control and Fort Knox as one product with differentiated capabilities. Its unit-count and prepaid-term controls render only current server-calculated quotes, including base, allowance, extra units, first payment and later cycle amount; no browser amount is accepted by checkout. The comparison is grouped by operational domain from the published entitlement list, with agreement-defined support and explicit CCTV hardware/service-readiness disclosures. Fort Knox must inherit every active Control entitlement before it is offered or quoted for new onboarding. The page does not certify that an optional provider or model is operational.

The Plans comparison keeps Control and Fort Knox in adjacent columns on desktop and mobile, highlights only Fort Knox additions derived from the published entitlement list, and links directly from the price cards to the full matrix. Availability is informational; backend role, scope, entitlement and provider-readiness checks remain authoritative.

The authenticated landlord onboarding plan step now uses the same public catalog for adjacent, current-price tier choices and the same expanded comparison matrix below the form. Its selected quote, contract, invoice and payment continue through the authenticated backend workflow. Matrix rows describe implemented route-backed workflows under their published entitlement keys, not separate guarantees of provider readiness. The pasted target specification is incomplete after the Staff & Access section; unverified anomaly, churn-risk and similar aspirational rows are not advertised as available.

See [implementation report and deployment runbook](SELF_SERVICE_LANDLORD_ONBOARDING.md) for final scope, verification, limitations and operating requirements.
# Assisted landlord operations (2026-10-26)

SUPER_ADMIN can search the landlord onboarding directory, create a real organization with an owner invitation, request owner-consented property setup access, grant/extend/end a bounded unpaid pilot, and prepare a plan quote from real configured units. A LANDLORD sees pending and active support requests, can approve/reject them, and can revoke access. Assisted setup uses the existing property wizard with session-bound backend writes. Admin conversion preparation hands off to the existing owner signing and verified payment flow; it is not a payment simulator.


## AI Sales & Customer Success - 2026-10-31

Added persisted AI Sales & Customer Success workspace for customer records, qualification/consent, append-only notes, internal meeting outcomes and actual onboarding monitoring. All six agents have durable, permission-scoped model execution and human-reviewed proposal tools. Campaigns, verified identity/lifecycle attribution, governed email/SMS/WhatsApp outreach, authorized calendar commands and configurable source-based follow-ups are implemented at the controlled-provider level. Onboarding assistance, complete analytics and final operational hardening remain in progress; optional live providers are not certified.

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

### Governed WhatsApp Business templates

The existing outreach queue also supports optional authorized Meta WhatsApp Business marketing templates. Business/sender ownership metadata and current approved template content are checked at preparation, approval and dispatch. Controlled parameters, explicit channel consent, human approval, quiet windows, campaign/recipient limits and a single-attempt uncertainty boundary apply. Signed callbacks atomically record delivery and protected replies, honor explicit STOP and fetch no media. Template variables expire with message content. Customer 360 exposes bounded template lookup and exact rendered review. SALES_WHATSAPP remains OFF by default; live account/template/callback acceptance is unverified. Configuration, API/privacy contracts and evidence are recorded in [AI_SALES_CONTINUATION.md](AI_SALES_CONTINUATION.md). Calendars, durable follow-ups, assistance and final analytics remain in progress.

### Authorized sales calendar booking

Optional Google/Microsoft adapters now extend existing meetings with actual availability, shared local holds, fresh reviewed invitation commands, provider IDs, rescheduling, cancellation and read-only reconciliation. Uncertain mutation outcomes never automatically create another invitation. Bounded durable polling detects external changes; provider/local conflicts remain explicit. The Meeting Coordinator can ground proposals in actual busy intervals; approved exact time pairs can feed human-reviewed booking. Customer 360 distinguishes manual scheduling, provider confirmation, invitation submission and attendance. Calendar recipient/review snapshots expire while minimal hashes and provider evidence remain. SALES_CALENDAR remains OFF by default and live provider acceptance is unverified. Secret-managed configuration, new API/index/retention contracts and controlled verification are detailed in [AI_SALES_CONTINUATION.md](AI_SALES_CONTINUATION.md). Follow-ups, assistance, analytics and final hardening continue.


### AI sales follow-up continuation

Customer 360 includes evidence-based follow-up policies, bounded sequences, separate fresh message reviews and operator controls. Optional SALES_FOLLOWUPS remains OFF by default. See AI_SALES_CONTINUATION.md, Governed follow-up sequences, for the full contract.

### Approved-template autonomous sales email

Sales Outreach supports an optional approved email campaign with up to five exact templates selected by customer qualification. A durable worker renders the current customer name and queues through existing consent, suppression, budget and notification controls. SALES_AUTONOMOUS_EMAIL is independently OFF by default. Campaign review exposes full subjects/bodies, and controls are rechecked before provider dispatch. Free-form model output remains subject to individual approval. See AI_SALES_CONTINUATION.md for the operating limits and external acceptance requirements.

Onboarding assistance now executes reviewed agent recommendations into existing onboarding-request records with scoped assignment and audited lifecycle controls. Customer 360 shows internal vs customer-originated requests, current status, schedule, guidance and outcome. See AI_SALES_CONTINUATION.md (2026-11-04).
## Revenue Command Center and planning targets (M2 first delivery)

The real SUPER_ADMIN sales workspace includes evidence-qualified gross subscription cash, current MRR/ARR, CRM/agent outcomes and audited monthly/quarterly/annual quotas with base/3x/7x/10x levels. Forecasts are explicit administrator estimates. SALES_ANALYTICS remains OFF by default. Verified renewal links and immutable recurring movements now support evidence-qualified monthly bridges and activation cohorts in the same workspace. Missing legacy/provider history remains unavailable; provider completeness, recognized revenue and profitability are not certified. See [SUBSCRIPTION_REVENUE_HISTORY.md](SUBSCRIPTION_REVENUE_HISTORY.md). See [SALES_REVENUE_INTELLIGENCE.md](SALES_REVENUE_INTELLIGENCE.md).


## M3 evidence-bound internal reviews (2026-11-12)

Two administrator-only agents prepare internal revenue/retention reviews from qualified closed-month movement evidence. Exact-evidence approvals never create messages, notes visible to delegates, child jobs or financial mutations. Both agents remain OFF by default. See [Revenue agent reviews](REVENUE_AGENT_REVIEWS.md) for the implemented contract and remaining boundaries.

## M3 durable workload supervision (2026-11-25)

The existing AI Agents screen now includes an opt-in supervised workload overview, actual worker heartbeat, persisted stage/attempt/owner details, bounded recovery controls, confirmation dialogs and paged audit history. Financial source drill-downs and exact-payload approvals remain in the same workspace. SALES_WORKLOAD_SUPERVISION defaults OFF; this feature does not activate customer contact.

Contract, recovery matrix and operating runbook: [M3 workload supervision](M3_WORKLOAD_SUPERVISION.md). Delivery evidence: [completion report](completion-reports/2026-11-25-workload-supervision.md).

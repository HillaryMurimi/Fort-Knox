# M3 workload supervision

Implementation continued 2026-11-25. Acceptance is tracked in the
[delivery report](completion-reports/2026-11-25-workload-supervision.md).

## Discovery and migration decision

`SalesAgentService.create` already commits run, initial Job and audit together.
`SalesAgentRepository.enqueue` supplies durable deduplication; `execute` acquires
a run lease and increments the approval generation. `decide` commits internal
effects, run and approval with audit. Financial reviews requalify sources before
generation, publication and decision. Before this change, the shared Job worker
recovered expired leases but saved acknowledgements without an ownership
predicate. Run retries treated most errors alike and had no stage checkpoint.

Extend SalesAgentRun with optional versioned supervision metadata, retaining its
identity as the workload and its existing approval generation. Do not adopt or
rewrite historical runs. Explicit administrator opt-in and the OFF-by-default
SALES_WORKLOAD_SUPERVISION switch govern new workloads. Existing execution
engines and Jobs remain authoritative. No autonomous child-agent or outbound
authority is introduced. Supervised workloads are admin-only across all agents;
assignment never grants visibility.

## Recovery contract

| Stage | Recovery |
| --- | --- |
| QUEUED / VALIDATING / CONTEXT | Reacquire current authority, configuration, customer/consent and financial evidence. Only classified transient infrastructure errors may retry, within attempt/age/deadline limits. |
| PROVIDER | External outcome unknown: escalate, retain reservations, never repeat automatically. Includes paid research and model generation. |
| REVALIDATING | Model may already have consumed budget; interrupted execution escalates rather than regenerating silently. |
| WAITING_APPROVAL | Proposal is durable. Never regenerate automatically. Existing exact-hash approval and current evidence remain required. Expiry escalates and invalidates approval. |
| COMPLETED / CANCELLED / terminal failure | No execution replay. Transactional approval effects cannot be repeated. |

Checkpoint and audit writes share transactions. Every execution transition is
fenced by run ID, generation, owner, unexpired lease and current state. Controls
use expected revision and a command identifier. Old Jobs cannot revive paused,
cancelled or newer generations. A shared worker poll performs bounded recovery;
no second scheduler is introduced. Unknown external outcomes cannot be resumed
or retried: a human must inspect the originating provider/domain record and
close the escalation. A separately created task is a new, explicitly authorized
operation, not proof the original operation never happened.

## Deployment boundary

Additive optional fields and indexes only. Install indexes with the existing
sales index command before enabling supervision. Drain/stop old API and workers,
release matching versions, verify synthetic health, then separately authorize
enablement. Disable supervision and drain running work before rollback; old
workers must never process supervised Jobs. No owner database mutation,
deployment, credential change or live-provider activation is part of this task.

## State and command table

| Transition | Authority / guard | Atomic writes and replay |
| --- | --- | --- |
| Create → QUEUED | Fresh dual-channel platform administrator; configured enabled agent; supervision switch; existing task scope | Run + initial generation Job + audit in one transaction; existing actor/command unique key |
| QUEUED → RUNNING / VALIDATING | Worker with exact payload generation, current queued state | Exclusive run acquisition + incremented attempt + stage audit; duplicate deliveries skip |
| VALIDATING → CONTEXT → PROVIDER → REVALIDATING | Current original admin, owner, config revision, source/consent fingerprint; run lease/generation and stage deadline | Each checkpoint and its audit commit together; arbitrary/skipped/reversed stages rejected |
| REVALIDATING → AWAITING_APPROVAL | Existing output allowlist, current source qualification, unexpired lease | Stage, output, exact proposal and audit share transaction; existing run/attempt approval uniqueness |
| AWAITING_APPROVAL → COMPLETED / CANCELLED | Existing fresh-admin exact-hash decision; live original authority, policy revision and financial evidence on approval | Existing internal effect + approval + run + audit; conflicting cancellation cannot also commit |
| Safe RUNNING failure → RETRY_SCHEDULED | Only classified transient read-stage failure, age/deadline/attempt allowance | Revoke old ownership, advance generation, retain error classification and next eligibility with audit |
| RETRY_SCHEDULED → QUEUED | Due time and live policy/source validation | Same new generation Job deduplicated transactionally; worker revalidates before spending |
| RUNNING unknown outcome → ESCALATED | Paid connector/model stage or post-model interruption | No repeat request, no refund of conservative budget reservation; manual reconciliation only |
| Active → PAUSED | Fresh admin + expected revision + UUID command | In-flight read owner fenced. At provider boundary, becomes ESCALATED instead. A waiting proposal can pause without replacement |
| PAUSED → QUEUED / AWAITING_APPROVAL | Fresh admin; original actor/config/source still valid; safe stage; deadline/attempt limits | Read stages get a new generation. Waiting approval resumes the same unexpired proposal without invoking a model |
| Active → CANCELLED / ESCALATED | Fresh admin; expected revision | Pending approval invalidated. Unknown external outcome remains ESCALATED; cancellation is not a recall |
| Reassign / escalate / close | Fresh admin; active platform-admin assignee; expected revision | Audited ownership history. Close is limited to BLOCKED/ESCALATED and ends FAILED with resolution; no execution restart |

Safety-reducing actions (pause, cancel, escalate, reassign, close) remain possible
when the origin actor is revoked or switches are OFF: these cannot consume a
provider or publish a new proposal. Resume/retry and approval recheck the live
origin constraints. Reassignment does not change the requesting principal or
rewrite evidence. Historical generations and exact approval hashes are retained.

## Lease and retry limits

The run lease is 90 seconds, renewed every 20 seconds only by the same live
owner/generation, before the stage and total deadlines. Renewal failure aborts
the model signal; a late response still cannot persist through the fenced
checkpoint. The per-agent provider budget lease is renewed by that owner.
Job claims have unique acquisition tokens, 10-minute leases and 30-second
renewal. Acknowledgements and failures require the same acquisition token,
attempt and unexpired lease. Expired max-attempt Jobs dead-letter; the old
worker cannot overwrite their replacement. Domain protections still govern
external side effects; a Job acknowledgement alone is not an exactly-once claim.

If a queued workload's exact-generation delivery Job is already dead-lettered,
the supervisor escalates it as DELIVERY_EXHAUSTED on its next bounded scan.
It neither resets the Job nor schedules another generation. The operator must
review and close it; the overall workload deadline is not the first indication
that delivery exhausted its separate infrastructure retry allowance.

Validated backend configuration (no new secrets):

| Variable | Default | Bounds |
| --- | --- | --- |
| SALES_WORKLOAD_MAX_ATTEMPTS | 3 | 1–5 total acquisitions; never reset by controls |
| SALES_WORKLOAD_RECOVERY_MINUTES | 60 | 1–1440, measured from creation |
| SALES_WORKLOAD_DEADLINE_HOURS | 24 | 1–168, includes approval wait |
| SALES_WORKLOAD_STAGE_TIMEOUT_SECONDS | 180 | 150–600 |

Policy values are retained on each workload. Agent configuration revision is
also bound: changing it requires a new task, not reuse of an old approval.
Transient read retries use exponential 2-second initial backoff with up to
1-second jitter, capped below 301 seconds. Authorization, feature, consent,
evidence, invalid output and spending-policy failures never gain an automatic
retry. A budget/concurrency denial is an operator decision, not permission to
consume more resources. The bounded worker scan inspects 25 due workloads per
poll; unavailable infrastructure delays inspection rather than inventing success.

## Crash boundaries

Creation before commit leaves neither run nor Job. After commit, the same durable
Job can be claimed by a replacement worker. A crashed source-read owner expires
and can restart only under current qualification. Any interruption after entering
PROVIDER (including paid research), during generation, or after generation before
proposal commit escalates with unknown outcome. A committed proposal survives
duplicate delivery and never regenerates automatically. Approval validation is
read-only; a crash before transactional commit cannot partially apply the review.
An ambiguous commit is resolved by the persisted run and approval states and
existing generation uniqueness, not another external call. External outreach and
calendar execution retain their separate reviewed domain commands, provider
idempotency/reconciliation and non-repeatable SMS/WhatsApp boundaries. Supervised
tasks reject autonomous campaign and follow-up bindings; no generic supervisor
can enqueue their customer contact.

## API and UI

POST `/api/v1/sales/success/agent-runs` adds optional `supervised: true`.
GET the same collection accepts `supervised=true` and persisted status filters,
20 records per page. Existing detail and `/control` routes are reused; supervised
controls require `revision`, UUID `commandId`, `action`, bounded `reason`, and
`assignedTo` only for REASSIGN. Exact last-command replay returns the recorded
state; older/stale commands conflict and cannot duplicate a transition.
GET `/agent-runs/overview` and `/:runId/history?page=1` are platform-only,
no-store, bounded metadata endpoints. Ordinary delegates cannot discover
supervised records even if assigned the CRM customer. Privileged audit records
remain platform-owned, never exposed through tenant audit scope.

The existing AI Agents screen contains overview, state filters, stage/attempt
detail, owner/reassignment, recovery explanation, confirmation dialog and paged
audit history. Confirmation retains the displayed revision and UUID while polls
continue; newer state rejects a stale confirmation. Financial source drill-down,
exact money and the existing approval form are reused. Unknown worker evidence
is shown as UNKNOWN; stale data/error states do not permit optimistic success.

## Observability and operating runbook

Overview is explicitly bounded to the latest 1,000 workloads and 2,000 selected
audit events in 24 hours; cap exhaustion is labeled incomplete. It reports
state counts, stale leases, recovery backlog, terminal failures, oldest approval
wait, queue/stage/recovery latency, lease expiration, retries/exhaustion,
escalation and evidence invalidation. Existing PlatformMonitorSignal records
heartbeat failures and stale-worker rejection with fixed labels, while existing
PlatformHeartbeat supplies actual worker presence. Structured transition logs
carry workload/generation/stage identifiers and explicitly say transaction
pending; only committed audit is evidence of completion. No model prose or
private financial data becomes a metric label.

Proposed operator thresholds (not an owner-approved production SLO): inspect
any stale worker heartbeat over 90 seconds, any unknown outcome, exhausted retry
or heartbeat failure; investigate a recovery backlog over 25 for two polls;
review approvals older than 12 hours before the default 24-hour deadline.
Inspect latest attempt, stage, policy and retained sources before acting. For
unknown external outcomes, inspect the existing provider/domain record outside
the supervisor, record a resolution and CLOSE; never retry or edit database
state to force execution. For changed evidence/policy, close and create a new
explicitly reviewed task if still justified. A normal worker restart resumes
the bounded scan without manual database edits.

Additive indexes: `sales_workload_due` (version/nextAt/id) and
`sales_workload_recent` (version/createdAt/id), installed by existing
`sales:create-indexes`. Historical records lack the optional supervision field.
New API/worker versions must be released together; do not roll back to old
workers with pending supervised Jobs. Keep switches OFF, drain or close them
first, retain all audit/proposals, then roll back binaries. No destructive
migration or historical adoption command exists.

Synthetic acceptance exercises eight simultaneous acquisitions of one workload,
strict source/index bounds, real transactional rollback and deterministic crash
boundaries. These are engineering checks, not a production throughput benchmark
or live provider SLA. Production capacity/alert tuning remains an owner-approved
staging operation. M4 should verify lead-to-paid-onboarding/retention attribution
without treating internal reviews or workload completion as monetary outcomes.

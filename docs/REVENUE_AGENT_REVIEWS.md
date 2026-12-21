# Evidence-bound revenue reviews — M3 first increment

Implemented contract, 2026-11-12. This extends M2's [subscription movement foundation](SUBSCRIPTION_REVENUE_HISTORY.md) and the existing Sales & Customer Success agent runtime. It does not complete all M3 orchestration, certify real provider completeness, authorize deployment or activate live customer contact.

## Administrator journey

In AI Agents, Revenue Supervisor and Retention & Experience Agent are available only to real platform administrators. Both use existing OFF-by-default `SALES_AGENT_*` switches, `SALES_AI_RUNTIME`, configured provider/cost limits, leases, retries and human approvals. `SALES_ANALYTICS` is also mandatory. Configure through existing Super Admin controls only in an authorized environment.

Select an existing canonical customer with a reviewed `LINKED` organization, an explicit reporting currency and closed Nairobi month. The Supervisor prepares one internal interpretation/investigation proposal for that customer's recorded movements and the currency's reconciled monthly bridge. Retention requires the customer's most recent event to be a positive-to-lower contraction, cancellation or expiration in that month. A later renewal/reactivation or other movement disqualifies that old trigger; no inferred churn score or forecast is used. This conservative first increment does not propose early/current-month interventions or scan/enroll portfolios automatically.

Run details separate AI prose from server-qualified financial evidence, exact money, immutable movement/source IDs, a SHA-256 fingerprint, the recorded CRM stage and consent, and independent contact-policy requirements. Source inspection reuses the existing audited Revenue source endpoint and a keyboard-accessible dialog. Proposals expire after 24 hours. APPROVE records an **internal review only**. It does not create a CRM note (which could expose financial data to delegates), an assistance request, a child task, a message, a billing change or an outbound approval.

## Evidence and execution contract

- Reuse `RevenueHistoryRepository.load` and `deriveRevenueHistory`; no second analytics store, queue or financial calculator. A complete and reconciled selected bridge, no current source gaps, no truncation, valid customer chain, matching current subscription state/commercial value, and an evidenced current paid-term boundary are required before generation. Empty, legacy, cross-currency, demo, open/future and incomplete histories fail closed. A completeFromStart flag alone cannot qualify a proposal.
- At most 100 customer events enter one proposal, within M2's 10,000-source report cap and the existing model input/token budget. The evidence fingerprint binds the selected bridge, a digest of its full bounded source set, all retained customer movement IDs/values/proof IDs, organization/customer identity, CRM stage/revision and consent/revision. Observation time is not hashed, allowing unchanged evidence to be reviewed later. Raw provider payloads, authorization codes and private contact addresses are not in financial context.
- The worker reauthorizes the original principal and checks analytics/runtime/agent configuration before model generation. Existing daily run/token/micro-USD limits still apply. Model output may use only `REVENUE_REVIEW`; research, campaign, calendar, outreach, assistance, financial and arbitrary tools are unavailable to these two agents.
- After generation, reload current financial/customer evidence and discard changed/incomplete output. Store the snapshot/hash with the existing run and bind the exact action plus evidence hash in the existing approval hash. Before approval, recheck the originating principal, live switches/configuration, retained snapshot integrity and current evidence. Stale output requires regeneration. Rejection/cancellation remains possible for obsolete evidence. Review, run state and audit commit together; a failed audit rolls the review back.
- These are point-in-time analytical observations, not locks on future business activity or authority for downstream automation. No downstream action can rely on an approved review as a payment, consent, contact-policy or spending grant.

## Privacy, permissions and contact boundary

Only `User.isPlatformAdmin` grants revenue-agent access; a role label or delegated CRM permission is insufficient. Ordinary staff cannot create/read/control these runs or see them in run/approval lists, even when assigned to the same lead. Detailed reads require SALES_ANALYTICS, are audited and return no-store. Frontend query keys include current principal/admin/preview state; development preview fetches no finance sources. Existing CRM agents and assigned-record behavior remain unchanged.

An opted-out customer can still receive an **internal administrative evidence review**. This neither changes opt-out nor authorizes contact. The snapshot labels channel eligibility `NOT_EVALUATED_NO_CONTACT_AUTHORITY`. Any later contact workflow requires its own current channel consent, suppression, assignment, permissions, fresh exact-content approval, quiet-hour, campaign, provider and spending checks. No contact workflow is invoked here. The model's suggestions remain untrusted prose and cannot change quotas, prices, policy, budget or access.

## API and storage

Existing POST `/api/v1/sales/success/agent-runs` accepts `REVENUE_SUPERVISOR` or `RETENTION_EXPERIENCE` with required `revenueSelection: { month: YYYY-MM, currency: KES|USD|NGN|GHS|ZAR }`. Other agents reject this field. Existing list/detail/control/approval endpoints retain their roles. Generated OpenAPI describes the extension.

`SalesAgentRun` has optional `revenueSelection`, `revenueEvidence`, and `revenueEvidenceHash`. `SalesAgent` accepts two additional keys; `SalesAgentApproval` accepts the internal review tool. All command, approval generation and Job indexes are reused. No new collection, index, environment secret, destructive migration, invoice rewrite or backfill. Old records without evidence cannot be promoted to a revenue review.

## Acceptance and owner actions

Unit tests cover exact money beyond Number safety, closed-month/chain/currency/source limits, current term and stale trigger rejection. Replica-set tests exercise real settlement/lifecycle writers, Job execution, source changes before/during/after generation, replay, audit rollback, expired/tampered approvals, disabled controls, revoked principals, delegated isolation and zero outbound artifacts. Frontend tests cover safe rendering and preview isolation. The real sales browser journey queues a task, executes the leased worker through private test IPC with a controlled model, opens source evidence, approves internal review and checks 320/390/834/1440 widths in both themes. No public test endpoint or production provider override exists.

Execution and exact hosted SHA acceptance are recorded in the [completion report](completion-reports/2026-11-14-revenue-agent-reviews.md). No owner action is needed to keep the agents OFF. Before a separately authorized rollout, complete M2 additive index rollout and provider reconciliation, release matching API/worker, review the existing AI provider credentials/privacy agreement and micro-USD rates/budget, and deliberately enable only the required switches. No real credentials, provider spending, database migration, deployment or outbound activation was performed for this increment.

## Next connected work

M3 remains open for the central workload supervisor, bounded stage-aware recovery orchestration, representative assignment/escalation policies and supervised experiment proposals. Reuse existing stage sources, follow-up policies and Jobs; keep financial triggers on this qualified evidence foundation. Define and prove independent permissions and contact-policy acceptance before connecting any proposal to customer-impacting commands. M4 lifecycle/retention attribution and M5–M8 verification/operational milestones remain separate.

## M3 durable workload supervision (2026-11-25)

Revenue Supervisor and Retention tasks can opt into durable M3 supervision. Recovery requalifies current ledger evidence before any new provider invocation; source publication and approval retain existing exact-hash checks. The supervisor cannot manufacture historical evidence, alter invoices, send messages or treat a review as a financial outcome.

Contract, recovery matrix and operating runbook: [M3 workload supervision](M3_WORKLOAD_SUPERVISION.md). Delivery evidence: [completion report](completion-reports/2026-11-25-workload-supervision.md).

## M4 retention evidence (2026-12-21)

Both revenue agents require the selected month's customer and cohort checks
to reconcile as well as the existing financial bridge and source gates.
A second activation after churn cannot be treated as new business, even
when the monetary equation alone balances. Reconciliation failure uses
REVENUE_EVIDENCE_INCOMPLETE before proposing any action. No new tools,
permissions or contact channels are enabled.

## M5 financial model inputs

The worker keeps two representations of a qualified review. Administrators
retain the full evidence, including organization, proof references and revisions,
for source inspection, change detection and approval. The model receives a
fixed review objective. The operator's free-text objective stays in the
access-controlled run record. It remains part of command replay validation.

Both agents receive the selected month, currency, trigger, customer movement
IDs for citation, kinds, effective dates, exact previous and new values,
subscription status, consent, opt-out and review restrictions. Only the
Supervisor receives the seven verified monthly bridge amounts across the
selected currency. Retention receives no portfolio totals. Neither agent
loads the general CRM timeline or meetings for generation. The request size
used for budget reservation reflects the projected input.

A queued financial review with campaign, calendar, research or follow-up
settings is blocked before connected tools or model spending. Approval still
requires the full current evidence fingerprint. The model input is sensitive
financial data even after minimization. Provider review remains required.

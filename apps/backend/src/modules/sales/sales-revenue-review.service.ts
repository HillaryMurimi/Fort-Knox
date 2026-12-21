import { createHash } from "node:crypto";
import { AppError } from "../../core/errors/AppError.js";
import { AuthorizationService } from "../../core/authorization/authorization.service.js";
import type { AuthenticatedUser } from "../../core/types/auth.js";
import { assertSwitchEnabled } from "../platform-control/platform-control.guard.js";
import { SuccessRepository } from "./sales-success.repository.js";
import { RevenueHistoryRepository } from "./revenue-history.repository.js";
import {
  deriveRevenueHistory,
  monthStart,
  nextMonth,
  type MovementEvidence,
  type EvidenceGap,
} from "./revenue-history.calculations.js";
import { revenueReviewSelection } from "./sales-agent.schemas.js";

export const revenueDigest = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");

/** Qualification precedes any model call; a persisted event flag alone is insufficient. */
export function qualifyRevenueReview(input: {
  events: MovementEvidence[];
  gaps: EvidenceGap[];
  truncated: boolean;
  organizationId: string;
  month: string;
  currency: string;
  now: Date;
  retention: boolean;
}) {
  const { events, gaps, truncated, organizationId, month, currency, now } =
    input;
  const report = deriveRevenueHistory(
    events,
    gaps,
    month,
    month,
    currency,
    now,
    truncated,
  );
  const bridge = report.bridges[0];
  if (
    !bridge?.complete ||
    !bridge.reconciled ||
    !report.retentionChecks[0]?.reconciled ||
    gaps.length ||
    truncated
  )
    throw new AppError(
      409,
      "REVENUE_EVIDENCE_INCOMPLETE",
      "Reconcile the closed period and current source evidence before requesting a revenue review",
    );
  const stream = events
    .filter(
      (e) => e.organizationId === organizationId && e.currency === currency,
    )
    .sort((a, b) => a.sequence - b.sequence);
  if (!stream.length || stream.length > 100)
    throw new AppError(
      409,
      "REVENUE_EVIDENCE_INCOMPLETE",
      "A complete bounded customer movement history is required",
    );
  // Validate the entire observed customer chain, including movements after the selected month.
  const lastMonth = new Date(now.getTime() + 3 * 3600000)
    .toISOString()
    .slice(0, 7);
  const current = deriveRevenueHistory(
    stream,
    [],
    lastMonth,
    lastMonth,
    currency,
    now,
  );
  if (
    current.bridges[0]?.reasons.some(
      (r) => r !== "PERIOD_NOT_CLOSED" && r !== "PAID_TERM_BOUNDARY_UNRECORDED",
    )
  )
    throw new AppError(
      409,
      "REVENUE_EVIDENCE_INCOMPLETE",
      "The current movement chain requires reconciliation",
    );
  const head = stream.at(-1)!;
  if (
    Date.parse(head.effectiveAt) > now.getTime() ||
    Date.parse(head.recordedAt) > now.getTime() ||
    (head.newMinor !== "0" &&
      (!head.paidThrough || Date.parse(head.paidThrough) <= now.getTime()))
  )
    throw new AppError(
      409,
      "REVENUE_EVIDENCE_INCOMPLETE",
      "The current paid-term boundary is not evidenced",
    );
  const selected = stream.filter(
    (e) =>
      Date.parse(e.effectiveAt) >= monthStart(month).getTime() &&
      Date.parse(e.effectiveAt) < monthStart(nextMonth(month)).getTime(),
  );
  if (!selected.length)
    throw new AppError(
      409,
      "REVENUE_TRIGGER_UNAVAILABLE",
      "No verified customer movement exists in the selected month",
    );
  if (
    input.retention &&
    (!selected.some((e) => e.id === head.id) ||
      !["CONTRACTION", "CANCELLATION", "EXPIRATION"].includes(head.kind) ||
      head.previousMinor === null ||
      BigInt(head.previousMinor) <= BigInt(head.newMinor))
  )
    throw new AppError(
      409,
      "REVENUE_TRIGGER_UNAVAILABLE",
      "Retention review requires a still-current contraction or churn movement in the selected closed month",
    );
  return {
    version: 1 as const,
    month,
    currency,
    organizationId,
    bridge,
    // Bind the bridge's full bounded source set, including other organizations,
    // without sending thousands of unrelated source records to the model.
    reportEvidenceHash: revenueDigest(events),
    trigger: input.retention ? head.kind : "CLOSED_MONTH_REVIEW",
    // Retain every contributing customer event and safe source ID. Provider secrets/reference payloads never enter model context.
    sources: stream.map((e) => ({
      id: e.id,
      subscriptionId: e.subscriptionId,
      sequence: e.sequence,
      kind: e.kind,
      effectiveAt: e.effectiveAt,
      recordedAt: e.recordedAt,
      previousMinor: e.previousMinor,
      newMinor: e.newMinor,
      paidThrough: e.paidThrough ?? null,
      invoiceId: e.invoiceId ?? null,
      contractId: e.contractId ?? null,
      billingEventId: e.billingEventId ?? null,
      webhookEventId: e.webhookEventId ?? null,
    })),
    providerCompleteness: "NOT_CERTIFIED" as const,
    customerContactAuthorized: false as const,
    financialMutationAuthorized: false as const,
    autonomousInterventionsEnabled: false as const,
  };
}

export async function loadRevenueReview(
  auth: AuthenticatedUser,
  leadId: string,
  agent: string,
  rawSelection: unknown,
) {
  AuthorizationService.assertPlatformAdmin(auth);
  await assertSwitchEnabled("SALES_ANALYTICS");
  const selection = revenueReviewSelection.parse(rawSelection);
  const lead = await SuccessRepository.load(auth, leadId, "sales.leads.read");
  if (!lead.organizationId || lead.identityState !== "LINKED")
    throw new AppError(
      409,
      "REVENUE_IDENTITY_REQUIRED",
      "A reviewed canonical organization link is required",
    );
  const now = new Date(),
    evidence = await RevenueHistoryRepository.load(selection.currency, now);
  const qualified = qualifyRevenueReview({
    ...evidence,
    ...selection,
    organizationId: String(lead.organizationId),
    now,
    retention: agent === "RETENTION_EXPERIENCE",
  });
  const head = qualified.sources.at(-1)!;
  const subscription = await RevenueHistoryRepository.currentSubscription(
    qualified.organizationId,
    head.subscriptionId,
  );
  const commercial = subscription?.metadata?.commercialSnapshot as
    { monthlyMinor?: unknown; currency?: unknown } | undefined;
  const expectedStatuses =
    head.newMinor !== "0"
      ? ["ACTIVE"]
      : head.kind === "CANCELLATION"
        ? ["CANCELLED"]
        : ["PAST_DUE", "EXPIRED"];
  if (
    !subscription ||
    !expectedStatuses.includes(subscription.status) ||
    (head.newMinor !== "0" &&
      (subscription.currentPeriodEnd?.toISOString() !== head.paidThrough ||
        typeof commercial?.monthlyMinor !== "number" ||
        !Number.isSafeInteger(commercial.monthlyMinor) ||
        String(commercial.monthlyMinor) !== head.newMinor ||
        commercial.currency !== selection.currency))
  )
    throw new AppError(
      409,
      "REVENUE_EVIDENCE_INCOMPLETE",
      "Current subscription state does not reconcile with the retained movement head",
    );
  const snapshot = {
    ...qualified,
    subscriptionState: {
      id: String(subscription._id),
      status: subscription.status,
      currentPeriodEnd: subscription.currentPeriodEnd?.toISOString() ?? null,
    },
    leadId,
    leadRevision: lead.revision,
    stage: lead.stage,
    qualification: lead.leadStatus,
    consent: lead.consent,
    consentRevision: lead.consentRevision,
    optedOut: !!lead.optedOutAt,
    nextStep: "INTERNAL_REVIEW_ONLY",
    contactPolicy: "NOT_EVALUATED_NO_CONTACT_AUTHORITY",
    requiredBeforeContact: [
      "Separate authorized customer-contact command",
      "Current channel consent and suppression checks",
      "Fresh exact-content approval",
      "Current assignment and permissions",
      "Quiet hours, campaign, provider and spending limits",
    ],
  };
  return {
    snapshot,
    hash: revenueDigest(snapshot),
    observedAt: now.toISOString(),
  };
}

/** The approval snapshot stays internal. Only movement IDs are needed for model citations. */
export function revenueModelInput(
  snapshot: Awaited<ReturnType<typeof loadRevenueReview>>["snapshot"],
) {
  const { bridge, trigger } = snapshot;
  const supervisor = trigger === "CLOSED_MONTH_REVIEW";
  return {
    objective: supervisor
      ? "Review the verified closed-month totals and selected customer movements internally."
      : "Review the verified customer loss event for internal investigation.",
    context: {
      verifiedRevenueReview: {
        month: snapshot.month,
        currency: snapshot.currency,
        trigger,
        ...(supervisor
          ? {
              bridge: {
                openingMinor: bridge.openingMinor,
                newMinor: bridge.newMinor,
                reactivationMinor: bridge.reactivationMinor,
                expansionMinor: bridge.expansionMinor,
                contractionMinor: bridge.contractionMinor,
                churnedMinor: bridge.churnedMinor,
                closingMinor: bridge.closingMinor,
              },
            }
          : {}),
        sources: snapshot.sources.map((source) => ({
          id: source.id,
          kind: source.kind,
          effectiveAt: source.effectiveAt,
          previousMinor: source.previousMinor,
          newMinor: source.newMinor,
        })),
        subscriptionStatus: snapshot.subscriptionState.status,
        consent: snapshot.consent,
        optedOut: snapshot.optedOut,
        providerCompleteness: snapshot.providerCompleteness,
        customerContactAuthorized: snapshot.customerContactAuthorized,
        financialMutationAuthorized: snapshot.financialMutationAuthorized,
        autonomousInterventionsEnabled: snapshot.autonomousInterventionsEnabled,
      },
    },
  };
}

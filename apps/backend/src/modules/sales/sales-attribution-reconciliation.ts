import { Types } from "mongoose";
import type { ClaimEvidence } from "./sales-attribution-reconciliation.repository.js";

const sameId = (a: unknown, b: unknown) =>
  a instanceof Types.ObjectId && b instanceof Types.ObjectId && a.equals(b);
const atOrBefore = (date: unknown, limit: unknown) =>
  date instanceof Date && limit instanceof Date && date <= limit;

function sameCohort(
  claim: ClaimEvidence,
  registration: ClaimEvidence["registrations"][number],
) {
  const fields = [
    "winningLinkId",
    "leadId",
    "journeyId",
    "firstCampaignId",
    "lastCampaignId",
    "referralCampaignId",
  ] as const;
  const links = claim.evidenceLinkIds ?? [];
  const frozen = registration.evidenceLinkIds ?? [];
  return (
    claim.status === registration.status &&
    claim.creditAgent === registration.creditAgent &&
    claim.creditTeam === registration.creditTeam &&
    !!registration.reason &&
    claim.reason === registration.reason &&
    atOrBefore(registration.observedAt, claim.observedAt) &&
    fields.every(
      (key) =>
        (claim[key] == null && registration[key] == null) ||
        sameId(claim[key], registration[key]),
    ) &&
    Array.isArray(links) &&
    Array.isArray(frozen) &&
    links.length === frozen.length &&
    links.every((id, index) => sameId(id, frozen[index])) &&
    (registration.status === "ATTRIBUTED"
      ? frozen.length > 0 &&
        fields.every(
          (key) =>
            key === "winningLinkId" ||
            registration[key] instanceof Types.ObjectId,
        ) &&
        sameId(registration.referralCampaignId, registration.lastCampaignId)
      : registration.status === "UNATTRIBUTED" &&
        !registration.referralCampaignId &&
        !registration.firstCampaignId &&
        !registration.lastCampaignId &&
        !frozen.length)
  );
}

// Match the retained claim against its own sources. Current inventory and
// current subscription status cannot establish what happened at observation.
export function reconcileAttribution(claim: ClaimEvidence, now: Date) {
  const issues: string[] = [];
  const registration = claim.registrations[0];
  const invoice = claim.invoices[0];
  const proof = claim.proofs[0];
  if (!registration) issues.push("REGISTRATION_MISSING");
  else if (!sameCohort(claim, registration)) issues.push("COHORT_CONFLICT");
  if (!atOrBefore(claim.observedAt, now))
    issues.push("INVALID_OBSERVATION_TIME");

  if (!invoice || !sameId(claim.invoiceId, invoice._id))
    issues.push("INVOICE_UNAVAILABLE");
  else {
    if (
      !invoice.commercialVerified ||
      typeof invoice.providerInvoiceId !== "string" ||
      !invoice.providerInvoiceId.trim()
    )
      issues.push("PAYMENT_UNVERIFIED");
    if (
      !atOrBefore(invoice.paidAt, claim.observedAt) ||
      (claim.milestone === "PAYMENT_VERIFIED" &&
        (!(claim.sourceOccurredAt instanceof Date) ||
          !(invoice.paidAt instanceof Date) ||
          invoice.paidAt.getTime() !== claim.sourceOccurredAt.getTime()))
    )
      issues.push("PAYMENT_TIME_CONFLICT");
  }
  if (
    !sameId(claim.contractId, claim.contracts[0]?._id) ||
    (invoice && !sameId(invoice.contractId, claim.contractId))
  )
    issues.push("SIGNED_CONTRACT_UNCONFIRMED");
  if (
    !sameId(claim.subscriptionId, claim.subscriptions[0]?._id) ||
    (invoice && !sameId(invoice.subscriptionId, claim.subscriptionId))
  )
    issues.push("SUBSCRIPTION_UNCONFIRMED");

  // A provider match discovered today cannot fill a missing historical binding.
  if (!claim.billingEventId) issues.push("BILLING_EVENT_LINK_MISSING");
  else if (
    !proof ||
    !sameId(proof._id, claim.billingEventId) ||
    !sameId(invoice?.verifiedEvent[0]?._id, proof._id)
  )
    issues.push("BILLING_EVENT_UNCONFIRMED");
  else if (
    !invoice ||
    !Number.isSafeInteger(invoice.totalMinor) ||
    invoice.totalMinor !== proof.totalMinor ||
    invoice.currency !== proof.currency ||
    proof.invoice !== String(invoice._id) ||
    proof.contract !== String(invoice.contractId)
  )
    issues.push("SETTLEMENT_DETAILS_UNCONFIRMED");
  else if (!atOrBefore(proof.processedAt, claim.observedAt))
    issues.push("PROCESSING_TIME_UNCONFIRMED");

  if (claim.milestone !== "PAYMENT_VERIFIED") {
    const movement = claim.activations[0];
    const snapshot = invoice?.commercialSnapshot;
    if (
      !movement ||
      !invoice ||
      !sameId(movement.invoiceId, claim.invoiceId) ||
      !sameId(movement.contractId, claim.contractId) ||
      !sameId(movement.subscriptionId, claim.subscriptionId) ||
      !sameId(movement.billingEventId, claim.billingEventId) ||
      movement.currency !== invoice.currency ||
      movement.sourceReference !== invoice.providerInvoiceId ||
      !atOrBefore(movement.effectiveAt, claim.observedAt) ||
      !atOrBefore(movement.recordedAt, claim.observedAt) ||
      !snapshot ||
      typeof snapshot.monthlyMinor !== "number" ||
      !Number.isSafeInteger(snapshot.monthlyMinor) ||
      snapshot.monthlyMinor < 0 ||
      movement.newMinor !== String(snapshot.monthlyMinor) ||
      snapshot.currency !== movement.currency
    )
      issues.push("ACTIVATION_UNCONFIRMED");
  }
  if (claim.milestone === "ONBOARDING_COMPLETED")
    issues.push("HISTORICAL_INVENTORY_UNAVAILABLE");

  return {
    claimId: String(claim._id),
    organizationId: String(claim.organizationId),
    milestone: claim.milestone,
    observedAt: atOrBefore(claim.observedAt, now) ? claim.observedAt : null,
    status: issues.length ? "REVIEW_REQUIRED" : "MATCHED",
    issues,
    // Only return identifiers resolved inside the owning organization.
    invoiceId:
      invoice && sameId(invoice._id, claim.invoiceId)
        ? String(invoice._id)
        : null,
    billingEventId:
      proof &&
      sameId(proof._id, claim.billingEventId) &&
      sameId(proof._id, invoice?.verifiedEvent[0]?._id)
        ? String(proof._id)
        : null,
  };
}

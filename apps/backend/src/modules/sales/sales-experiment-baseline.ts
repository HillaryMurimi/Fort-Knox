import { Types } from "mongoose";
import type { ClaimEvidence } from "./sales-attribution-reconciliation.repository.js";
import { reconcileAttribution } from "./sales-attribution-reconciliation.js";
import { matchesReferral, type Candidate } from "./sales-cash-allocation.js";
import { minimumGrowthSample } from "./sales-growth.recommendations.js";

export const registrationLimit = 1000;
const followUpDays = 30;
const followUpMs = followUpDays * 86400000;
type Registration = ClaimEvidence["registrations"][number] & { sourceOccurredAt?: Date };
export type RegistrationEvidence = {
  _id: Types.ObjectId;
  createdAt: Date;
  registrations: Registration[];
  links: Candidate["links"];
  claims: ClaimEvidence[];
  firstPaid: { _id: Types.ObjectId }[];
  firstMovement: { _id: Types.ObjectId }[];
};

function validDate(value: unknown): value is Date {
  return value instanceof Date && Number.isFinite(value.getTime());
}

// A referral is observational. Without preassigned variants, verified exposure
// and costs, even a large cohort cannot establish a winner or profitability.
export function experimentBaseline(rows: RegistrationEvidence[], currency: string, now: Date) {
  const policy = {
    rule: "REFERRED_ACTIVATION_30D_V1" as const, minimumRegistrations: minimumGrowthSample,
    followUpDays, currency, winner: null, profitability: null,
  };
  const withheld = (status: "LIMIT_EXCEEDED" | "EVIDENCE_CONFLICT" | "FOLLOW_UP_OPEN" | "INSUFFICIENT_SAMPLE") =>
    ({ ...policy, status, registrations: status === "LIMIT_EXCEEDED" || status === "EVIDENCE_CONFLICT" ? null : rows.length, outcomes: null });
  if (rows.length > registrationLimit) return withheld("LIMIT_EXCEEDED");

  const organizations = new Set<string>();
  const invoices = new Set<string>();
  const events = new Set<string>();
  let open = false, payingOrganizations = 0, newMrr = 0n;
  for (const row of rows) {
    const registration = row.registrations[0], link = row.links[0];
    if (!(row._id instanceof Types.ObjectId) || organizations.has(String(row._id)) ||
        !registration || row.registrations.length !== 1 || !link || row.links.length !== 1 ||
        !matchesReferral(registration, link) || !(registration.lastCampaignId instanceof Types.ObjectId) ||
        !link.campaignId.equals(registration.lastCampaignId) ||
        !(registration.journeyId instanceof Types.ObjectId) || !(registration.firstCampaignId instanceof Types.ObjectId) ||
        !validDate(row.createdAt) || !validDate(registration.sourceOccurredAt) ||
        registration.sourceOccurredAt.getTime() !== row.createdAt.getTime() ||
        !validDate(registration.observedAt) || registration.observedAt < row.createdAt || registration.observedAt > now)
      return withheld("EVIDENCE_CONFLICT");
    organizations.add(String(row._id));
    const end = row.createdAt.getTime() + followUpMs;
    if (end > now.getTime()) open = true;

    // Check the independent billing records too. Missing claims for an
    // organization with a payment must never turn into a silent non-conversion.
    if (!row.claims.length && !row.firstPaid.length && !row.firstMovement.length) continue;
    const payment = row.claims.find(c => c.milestone === "PAYMENT_VERIFIED");
    const activation = row.claims.find(c => c.milestone === "SUBSCRIPTION_ACTIVATED");
    const invoice = payment?.invoices[0], movement = activation?.activations[0];
    if (row.claims.length !== 2 || !payment || !activation || !invoice || !movement ||
        !row._id.equals(payment.organizationId) || !row._id.equals(activation.organizationId) ||
        !link._id.equals(payment.winningLinkId) || !link._id.equals(activation.winningLinkId) ||
        reconcileAttribution(payment, now).status !== "MATCHED" ||
        reconcileAttribution(activation, now).status !== "MATCHED" ||
        !invoice._id.equals(activation.invoiceId) || !invoice._id.equals(row.firstPaid[0]?._id) ||
        !movement._id.equals(row.firstMovement[0]?._id) || !movement.billingEventId.equals(payment.billingEventId) ||
        invoice.totalMinor <= 0 || invoice.paidAt < row.createdAt || movement.effectiveAt < row.createdAt ||
        !/^[1-9]\d*$/.test(movement.newMinor) ||
        invoices.has(String(invoice._id)) || events.has(String(movement.billingEventId)))
      return withheld("EVIDENCE_CONFLICT");
    invoices.add(String(invoice._id));
    events.add(String(movement.billingEventId));
    // Service may start before settlement. Both dates must independently qualify.
    if (invoice.currency !== currency || invoice.paidAt.getTime() >= end || movement.effectiveAt.getTime() >= end) continue;
    payingOrganizations++;
    newMrr += BigInt(movement.newMinor);
  }
  if (open) return withheld("FOLLOW_UP_OPEN");
  if (rows.length < minimumGrowthSample) return withheld("INSUFFICIENT_SAMPLE");
  return { ...policy, status: "BASELINE_ONLY" as const, registrations: rows.length,
    outcomes: { payingOrganizations, conversionBps: Math.floor(payingOrganizations * 10000 / rows.length),
      newMrrMinor: String(newMrr) } };
}

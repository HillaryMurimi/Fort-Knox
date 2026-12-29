import { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { experimentBaseline, registrationLimit, type RegistrationEvidence } from "./sales-experiment-baseline.js";
import type { ClaimEvidence } from "./sales-attribution-reconciliation.repository.js";

const id = () => new Types.ObjectId();
const start = new Date("2026-01-01T00:00:00Z");
const cutoff = new Date("2026-01-31T00:00:00Z");
const last = new Date(cutoff.getTime() - 1);
function registration(): RegistrationEvidence {
  const link = { _id: id(), campaignId: id(), leadId: id(), agent: "SALES_OUTREACH" };
  return {
    _id: id(), createdAt: start, links: [link], firstPaid: [], firstMovement: [], claims: [],
    registrations: [{
      sourceOccurredAt: start, observedAt: start, journeyId: id(), leadId: link.leadId,
      status: "ATTRIBUTED", reason: "CONSENTED_REFERRAL_AND_VERIFIED_OWNER",
      winningLinkId: link._id, evidenceLinkIds: [link._id], creditAgent: link.agent,
      firstCampaignId: link.campaignId, lastCampaignId: link.campaignId, referralCampaignId: link.campaignId,
    }],
  };
}

function conversion(paidAt: Date, effectiveAt: Date): RegistrationEvidence {
  const row = registration(), frozen = row.registrations[0];
  if (!frozen) throw new Error("Missing registration");
  const billingEventId = id(), contractId = id(), invoiceId = id(), subscriptionId = id(), movementId = id();
  const monthlyMinor = Number.MAX_SAFE_INTEGER;
  const settlement = { totalMinor: 10000, currency: "KES" };
  const claim: ClaimEvidence = {
    ...frozen, _id: id(), organizationId: row._id, milestone: "PAYMENT_VERIFIED",
    billingEventId, contractId, invoiceId, subscriptionId, observedAt: cutoff, sourceOccurredAt: paidAt,
    registrations: row.registrations, subscriptions: [{ _id: subscriptionId }], contracts: [{ _id: contractId }],
    proofs: [{ ...settlement, _id: billingEventId, processedAt: paidAt, invoice: String(invoiceId), contract: String(contractId) }],
    invoices: [{ ...settlement, _id: invoiceId, paidAt, contractId, subscriptionId, commercialVerified: true,
      providerInvoiceId: "reference", commercialSnapshot: { monthlyMinor, currency: "KES" }, verifiedEvent: [{ _id: billingEventId }] }],
    activations: [{ _id: movementId, billingEventId, invoiceId, contractId, subscriptionId,
      recordedAt: cutoff, effectiveAt, currency: "KES", sourceReference: "reference", newMinor: String(monthlyMinor) }],
  };
  row.firstPaid.push({ _id: invoiceId });
  row.firstMovement.push({ _id: movementId });
  row.claims.push(claim, { ...claim, _id: id(), milestone: "SUBSCRIPTION_ACTIVATED" });
  return row;
}

describe("referral baseline", () => {
  const measure = (rows: RegistrationEvidence[], now = cutoff) => experimentBaseline(rows, "KES", now);
  it("requires 20 complete observations and distinguishes a measured zero", () => {
    const rows = Array.from({ length: 20 }, registration);
    expect(measure(rows.slice(1))).toMatchObject({ status: "INSUFFICIENT_SAMPLE", outcomes: null });
    expect(measure(rows, last)).toMatchObject({ status: "FOLLOW_UP_OPEN", outcomes: null });
    expect(measure(rows)).toMatchObject({ status: "BASELINE_ONLY", outcomes: { payingOrganizations: 0, newMrrMinor: "0" } });
  });

  it("excludes both end boundaries and totals qualifying MRR beyond safe Number precision", () => {
    const report = measure([conversion(start, last), conversion(last, start), conversion(cutoff, start),
      conversion(start, cutoff), ...Array.from({ length: 16 }, registration)]);
    expect(report.outcomes).toEqual({ payingOrganizations: 2, conversionBps: 1000, newMrrMinor: "18014398509481982" });
    expect(report.winner).toBeNull();
    expect(report.profitability).toBeNull();
  });

  it("rejects duplicate organizations, duplicate claims and truncated sources", () => {
    const row = conversion(start, start);
    expect(measure([row, row]).status).toBe("EVIDENCE_CONFLICT");
    expect(measure([{ ...row, claims: row.claims.concat(row.claims) }]).status).toBe("EVIDENCE_CONFLICT");
    expect(measure(Array.from({ length: registrationLimit + 1 }, () => row))).toMatchObject({
      status: "LIMIT_EXCEEDED", registrations: null, outcomes: null,
    });
  });
});

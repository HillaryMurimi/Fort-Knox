import { Types, type PipelineStage } from "mongoose";
import { SalesAttribution } from "../../database/models/SalesCampaign.js";
import { Organization } from "../../database/models/Organization.js";
import { organizationJoin, organizationScope } from "../platform-control/platform-business.repository.js";
import { experimentBaseline, registrationLimit, type RegistrationEvidence } from "./sales-experiment-baseline.js";
import { businessQuery } from "../platform-control/platform-business.schemas.js";
import { commercialInvoiceEvidenceStages } from "./sales-customer-evidence.repository.js";

const live = businessQuery.parse({ dataset: "LIVE", plan: "ALL" });
const pageSize = 20;
const cohort = {
  status: 1,
  reason: 1,
  leadId: 1,
  journeyId: 1,
  firstCampaignId: 1,
  lastCampaignId: 1,
  referralCampaignId: 1,
  winningLinkId: 1,
  creditAgent: 1,
  creditTeam: 1,
  evidenceLinkIds: 1,
  observedAt: 1,
};
type Id = Types.ObjectId;
interface Cohort {
  status: "ATTRIBUTED" | "UNATTRIBUTED";
  reason: string;
  leadId?: Id;
  journeyId?: Id;
  firstCampaignId?: Id;
  lastCampaignId?: Id;
  referralCampaignId?: Id;
  winningLinkId?: Id;
  creditAgent?: string;
  creditTeam?: string;
  evidenceLinkIds?: Id[];
  observedAt: Date;
}
export interface ClaimEvidence extends Cohort {
  _id: Id;
  organizationId: Id;
  milestone:
    "PAYMENT_VERIFIED" | "SUBSCRIPTION_ACTIVATED" | "ONBOARDING_COMPLETED";
  invoiceId?: Id;
  contractId?: Id;
  subscriptionId?: Id;
  billingEventId?: Id;
  sourceOccurredAt?: Date;
  registrations: Cohort[];
  invoices: {
    _id: Id;
    paidAt: Date;
    totalMinor: number;
    currency: string;
    contractId?: Id;
    subscriptionId: Id;
    providerInvoiceId: string;
    commercialVerified: boolean;
    verifiedEvent: { _id: Id }[];
    commercialSnapshot?: { monthlyMinor?: number; currency?: string };
  }[];
  contracts: { _id: Id }[];
  subscriptions: { _id: Id }[];
  proofs: {
    _id: Id;
    processedAt?: Date;
    invoice?: string;
    contract?: string;
    totalMinor?: number;
    currency?: string;
  }[];
  activations: {
    _id: Id;
    invoiceId: Id;
    subscriptionId: Id;
    contractId: Id;
    billingEventId: Id;
    currency: string;
    newMinor: string;
    effectiveAt: Date;
    recordedAt: Date;
    sourceReference: string;
  }[];
}

// All joins, including the historical IDs recorded on the claim, are constrained
// by the owning organization. Only the first 21 eligible rows incur these joins.
function scoped(
  from: string,
  localField: string,
  as: string,
  stages: PipelineStage[],
  foreignField = "_id",
): PipelineStage {
  return {
    $lookup: {
      from,
      localField,
      foreignField,
      as,
      let: { owner: "$organizationId" },
      pipeline: [
        { $match: { $expr: { $eq: ["$organizationId", "$$owner"] } } },
        ...stages,
        { $limit: 1 },
      ] as NonNullable<PipelineStage.Lookup["$lookup"]["pipeline"]>,
    },
  };
}

export function claimSources(now: Date, paymentOnly = false): PipelineStage[] {
  const stages: PipelineStage[] = [
    {
      $project: {
        ...cohort,
        organizationId: 1,
        milestone: 1,
        invoiceId: 1,
        contractId: 1,
        subscriptionId: 1,
        billingEventId: 1,
        sourceOccurredAt: 1,
        paidSource: {
          $concat: [
            "paid:",
            { $convert: { input: "$invoiceId", to: "string", onError: null } },
          ],
        },
      },
    },
    scoped(
      "salesattributions",
      "organizationId",
      "registrations",
      [{ $match: { milestone: "REGISTERED" } }, { $project: cohort }],
      "organizationId",
    ),
    scoped("subscriptioninvoices", "invoiceId", "invoices", [
      ...commercialInvoiceEvidenceStages(now),
      {
        $project: {
          paidAt: 1,
          totalMinor: 1,
          currency: 1,
          contractId: 1,
          subscriptionId: 1,
          providerInvoiceId: 1,
          commercialVerified: 1,
          verifiedEvent: 1,
          "commercialSnapshot.monthlyMinor": 1,
          "commercialSnapshot.currency": 1,
        },
      },
    ]),
    scoped("organizationcontracts", "contractId", "contracts", [
      { $match: { status: "SIGNED" } },
      { $project: { _id: 1 } },
    ]),
    scoped("organizationsubscriptions", "subscriptionId", "subscriptions", [
      { $match: { provider: "PAYSTACK" } },
      { $project: { _id: 1 } },
    ]),
    scoped("billingevents", "billingEventId", "proofs", [
      {
        $match: {
          provider: "PAYSTACK",
          type: "INVOICE_PAID",
          status: "PROCESSED",
        },
      },
      {
        $project: {
          processedAt: 1,
          invoice: "$payload.invoiceId",
          contract: "$payload.contractId",
          totalMinor: "$payload.totalMinor",
          currency: "$payload.currency",
        },
      },
    ]),
  ];
  if (!paymentOnly)
    stages.push(
      scoped(
        "subscriptionmovements",
        "paidSource",
        "activations",
        [
          {
            $match: {
              dataset: "LIVE",
              kind: "ACTIVATION",
              sourceKind: "VERIFIED_PAYMENT",
              sequence: 1,
              previousMinor: "0",
              completeFromStart: true,
              gaps: { $size: 0 },
            },
          },
          {
            $project: {
              invoiceId: 1,
              subscriptionId: 1,
              contractId: 1,
              billingEventId: 1,
              currency: 1,
              newMinor: 1,
              effectiveAt: 1,
              recordedAt: 1,
              sourceReference: 1,
            },
          },
        ],
        "sourceKey",
      ),
    );
  return stages;
}

export async function referralBaseline(from: Date, to: Date, currency: string, now: Date, campaignId?: string) {
  // Start with indexed registration dates, never the date an attribution job ran.
  const rows = await Organization.aggregate<RegistrationEvidence>([
    { $match: { ...organizationScope(live), createdAt: { $gte: from, $lt: to, $lte: now } } },
    { $project: { createdAt: 1 } },
    { $lookup: {
      from: "salesattributions", localField: "_id", foreignField: "organizationId", as: "registrations",
      pipeline: [{ $match: { milestone: "REGISTERED" } }, { $limit: 2 }, { $project: { ...cohort, sourceOccurredAt: 1 } }],
    } },
    { $match: { registrations: { $elemMatch: { status: "ATTRIBUTED",
      ...(campaignId && { referralCampaignId: new Types.ObjectId(campaignId) }) } } } },
    { $limit: registrationLimit + 1 },
    { $lookup: {
      from: "salestrackinglinks", localField: "registrations.winningLinkId", foreignField: "_id", as: "links",
      pipeline: [{ $project: { agent: 1, campaignId: 1, leadId: 1 } }, { $limit: 2 }],
    } },
    { $lookup: {
      from: "salesattributions", localField: "_id", foreignField: "organizationId", as: "claims",
      pipeline: [
        { $match: { milestone: { $in: ["PAYMENT_VERIFIED", "SUBSCRIPTION_ACTIVATED"] } } },
        { $limit: 3 }, ...claimSources(now),
      ] as NonNullable<PipelineStage.Lookup["$lookup"]["pipeline"]>,
    } },
    { $lookup: {
      from: "subscriptioninvoices", localField: "_id", foreignField: "organizationId", as: "firstPaid",
      pipeline: [{ $match: { status: "PAID" } }, { $sort: { paidAt: 1, _id: 1 } }, { $limit: 1 }, { $project: { _id: 1 } }],
    } },
    { $lookup: {
      from: "subscriptionmovements", localField: "_id", foreignField: "organizationId", as: "firstMovement",
      pipeline: [{ $sort: { effectiveAt: 1, sequence: 1, _id: 1 } }, { $limit: 1 }, { $project: { _id: 1 } }],
    } },
  ]).readConcern("snapshot").option({ maxTimeMS: 15000 });
  return experimentBaseline(rows, currency, now);
}

export async function attributionEvidence(
  now: Date,
  after?: string,
  organizationId?: string,
) {
  const rows = await SalesAttribution.aggregate<ClaimEvidence>([
    {
      $match: {
        $expr: {
          $and: [
            { $eq: [{ $type: "$_id" }, "objectId"] },
            {
              $in: [
                "$milestone",
                [
                  "PAYMENT_VERIFIED",
                  "SUBSCRIPTION_ACTIVATED",
                  "ONBOARDING_COMPLETED",
                ],
              ],
            },
          ],
        },
        ...(after && { _id: { $lt: new Types.ObjectId(after) } }),
        ...(organizationId && {
          organizationId: new Types.ObjectId(organizationId),
        }),
      },
    },
    { $sort: { _id: -1 } },
    ...organizationJoin(live),
    { $limit: pageSize + 1 },
    ...claimSources(now),
  ])
    .readConcern("snapshot")
    .option({ maxTimeMS: 15000 });
  const claims = rows.slice(0, pageSize);
  return {
    claims,
    nextCursor:
      rows.length > pageSize ? String(claims[pageSize - 1]?._id) : null,
  };
}

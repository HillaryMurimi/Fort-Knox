import { Types, type PipelineStage } from "mongoose";
import { agentKeySchema } from "./sales-agent.schemas.js";
import { revenueTeamCode } from "./sales-campaign.schemas.js";
import {
  claimSources,
  type ClaimEvidence,
} from "./sales-attribution-reconciliation.repository.js";
import { reconcileAttribution } from "./sales-attribution-reconciliation.js";

type Total = { count: number; amountMinor: string };
type Credit = Total & { agent: string; team: string | null };
export type Candidate = ClaimEvidence & {
  links: {
    _id: Types.ObjectId;
    campaignId: Types.ObjectId;
    agent: string;
    leadId: Types.ObjectId;
  }[];
};
const limit = 1000;

// This facet starts from the very same qualifying invoices as gross cash.
// A registration alone cannot assign a renewal or a second invoice.
export function allocationStages(
  from: Date,
  to: Date,
  now: Date,
): PipelineStage.Facet["$facet"][string] {
  return [
    { $match: { paidAt: { $gte: from, $lt: to } } },
    {
      $lookup: {
        from: "salesattributions",
        as: "payment",
        let: { org: "$organizationId", invoice: "$_id" },
        pipeline: [
          {
            $match: {
              milestone: "PAYMENT_VERIFIED",
              $expr: {
                $and: [
                  { $eq: ["$organizationId", "$$org"] },
                  { $eq: ["$invoiceId", "$$invoice"] },
                  { $eq: [{ $type: "$winningLinkId" }, "objectId"] },
                  { $eq: ["$milestone", "PAYMENT_VERIFIED"] },
                ],
              },
            },
          },
          { $limit: 2 },
        ],
      },
    },
    { $match: { payment: { $size: 1 } } },
    { $limit: limit + 1 },
    { $replaceWith: { $first: "$payment" } },
    ...(claimSources(now, true) as PipelineStage.Facet["$facet"][string]),
    {
      $lookup: {
        from: "salestrackinglinks",
        localField: "winningLinkId",
        foreignField: "_id",
        as: "links",
        pipeline: [{ $project: { agent: 1, campaignId: 1, leadId: 1 } }],
      },
    },
  ];
}

const add = (total: Total, amount: bigint) => {
  total.count++;
  total.amountMinor = String(BigInt(total.amountMinor) + amount);
};

export function matchesReferral(
  row: ClaimEvidence["registrations"][number],
  link: Candidate["links"][number],
) {
  return (
    link._id instanceof Types.ObjectId &&
    link.campaignId instanceof Types.ObjectId &&
    link.leadId instanceof Types.ObjectId &&
    row.status === "ATTRIBUTED" &&
    row.reason === "CONSENTED_REFERRAL_AND_VERIFIED_OWNER" &&
    row.winningLinkId instanceof Types.ObjectId &&
    row.referralCampaignId instanceof Types.ObjectId &&
    row.leadId instanceof Types.ObjectId &&
    link._id.equals(row.winningLinkId) &&
    Array.isArray(row.evidenceLinkIds) &&
    row.evidenceLinkIds.some((id) => id instanceof Types.ObjectId && id.equals(link._id)) &&
    link.campaignId.equals(row.referralCampaignId) &&
    link.leadId.equals(row.leadId) &&
    link.agent === row.creditAgent &&
    agentKeySchema.safeParse(link.agent).success &&
    (row.creditTeam == null || revenueTeamCode.safeParse(row.creditTeam).success)
  );
}

export function allocateCash(rows: Candidate[], cash: Total, now: Date) {
  if (rows.length > limit) return null;
  const groups = new Map<string, Credit>();
  const assigned = { count: 0, amountMinor: "0" };
  const seen = new Set<string>();
  for (const row of rows) {
    const link = row.links[0],
      invoice = row.invoices[0];
    if (
      !link ||
      !invoice ||
      !(row.organizationId instanceof Types.ObjectId) ||
      !matchesReferral(row, link) ||
      reconcileAttribution(row, now).status !== "MATCHED"
    )
      continue;
    // The unique organization/milestone index normally enforces this.
    // Fail closed if a damaged source would assign the same acquisition twice.
    const org = String(row.organizationId);
    if (seen.has(org)) return null;
    seen.add(org);
    const team = row.creditTeam ?? null;
    const key = link.agent + ":" + (team ?? "");
    const group = groups.get(key) ?? {
      agent: link.agent,
      team,
      count: 0,
      amountMinor: "0",
    };
    const amount = BigInt(invoice.totalMinor);
    add(group, amount);
    add(assigned, amount);
    groups.set(key, group);
  }
  const remaining = BigInt(cash.amountMinor) - BigInt(assigned.amountMinor);
  if (remaining < 0n || assigned.count > cash.count) return null;
  const credits = [...groups.values()].sort(
    (a, b) =>
      b.count - a.count ||
      a.agent.localeCompare(b.agent) ||
      (a.team ?? "").localeCompare(b.team ?? ""),
  );
  return {
    credits,
    assigned,
    unassigned: {
      count: cash.count - assigned.count,
      amountMinor: String(remaining),
    },
  };
}

export function attributedActual(
  allocation: ReturnType<typeof allocateCash>,
  scope: "AGENT" | "TEAM",
  id?: string,
) {
  const rows = allocation?.credits.filter(
    (c) => (scope === "AGENT" ? c.agent : c.team) === id,
  );
  return rows?.length
    ? String(rows.reduce((sum, c) => sum + BigInt(c.amountMinor), 0n))
    : null;
}

export function allocationSummary(allocation: ReturnType<typeof allocateCash>) {
  if (!allocation) return null;
  const { credits, ...totals } = allocation;
  const other = credits.slice(20);
  return {
    ...totals,
    credits: credits.slice(0, 20),
    other: {
      count: other.reduce((sum, c) => sum + c.count, 0),
      amountMinor: String(
        other.reduce((sum, c) => sum + BigInt(c.amountMinor), 0n),
      ),
    },
  };
}

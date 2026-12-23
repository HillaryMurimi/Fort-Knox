import mongoose, {
  type ClientSession,
  type Types,
  type PipelineStage,
} from "mongoose";
import {
  SalesAgent,
  SalesAgentRun,
  SalesAgentApproval,
} from "../../database/models/SalesAgent.js";
import { Job } from "../../database/models/Job.js";
import { User } from "../../database/models/User.js";
import { AppError } from "../../core/errors/AppError.js";
import { buildAuthContext } from "../access-control/access-control.service.js";
import type { AuthenticatedUser } from "../../core/types/auth.js";
import { SalesLead } from "../../database/models/SalesLead.js";
import { SuccessRepository, assertSuccessPermission, hasSuccessPermission } from "./sales-success.repository.js";
import type { AgentKey } from "./sales-agent.schemas.js";
export async function salesTransaction<T>(
  work: (session: ClientSession) => Promise<T>,
) {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(() => work(session));
  } finally {
    await session.endSession();
  }
}
export const SalesAgentRepository = {
  async principal(id: Types.ObjectId): Promise<AuthenticatedUser> {
    const user = await User.findOne({ _id: id, status: "ACTIVE" })
      .select("isPlatformAdmin")
      .lean();
    if (!user)
      throw new AppError(
        403,
        "AGENT_ACTOR_REVOKED",
        "Task owner is no longer active",
      );
    return buildAuthContext(id, user.isPlatformAdmin);
  },
  async onboardingScope(auth: AuthenticatedUser, leadId: string, session?: ClientSession) {
    assertSuccessPermission(auth, "sales.leads.read");
    const lead = await SuccessRepository.load(auth, leadId, "sales.onboarding.read", session);
    if (!lead.organizationId || lead.identityState !== "LINKED")
      throw new AppError(409, "ASSISTANCE_ORGANIZATION_CHANGED", "Review the customer organization link before requesting onboarding guidance");
    return {
      contextOrganizationId: lead.organizationId,
      onboardingAssignedTo: lead.assignedTo ?? null,
      consent: lead.consent,
      optedOut: !!lead.optedOutAt,
    };
  },
  async checkOnboardingScope(
    auth: AuthenticatedUser,
    run: { leadId: Types.ObjectId; contextOrganizationId?: Types.ObjectId | null; onboardingAssignedTo?: Types.ObjectId | null },
    session?: ClientSession,
  ) {
    const current = await this.onboardingScope(auth, String(run.leadId), session);
    if (!current.contextOrganizationId.equals(run.contextOrganizationId) ||
        String(current.onboardingAssignedTo) !== String(run.onboardingAssignedTo))
      throw new AppError(409, "ASSISTANCE_ORGANIZATION_CHANGED", "Regenerate guidance for the current organization and assignment");
    if (session) {
      // Serialize publication and approval with concurrent reassignment or relinking
      // without changing CRM activity timestamps or the business revision.
      const locked = await SalesLead.updateOne(
        { _id: run.leadId, organizationId: current.contextOrganizationId, assignedTo: current.onboardingAssignedTo, identityState: "LINKED" },
        { $inc: { __v: 1 } },
        { session, timestamps: false },
      );
      if (!locked.matchedCount) throw new AppError(409, "ASSISTANCE_ORGANIZATION_CHANGED", "Customer scope changed");
    }
    return current;
  },
  scopePipeline(auth: AuthenticatedUser, permission: string, approvals = false): PipelineStage[] {
    assertSuccessPermission(auth, permission);
    if (auth.isPlatformAdmin) return [];
    const onboardingAccess = ["sales.onboarding.read", "sales.leads.read", "sales.notes.read", "sales.meetings.read"]
      .every(key => hasSuccessPermission(auth, key));
    // Approvals carry only the parent run ID. Use its original scope before pagination.
    const parent: PipelineStage[] = approvals ? [
      { $lookup: {
        from: SalesAgentRun.collection.name, localField: "runId", foreignField: "_id",
        pipeline: [{ $project: { agent: 1, contextOrganizationId: 1, onboardingAssignedTo: 1, leadId: 1 } }],
        as: "origin",
      } },
      { $unwind: "$origin" },
      { $match: { $expr: { $eq: ["$leadId", "$origin.leadId"] } } },
    ] : [];
    const prefix = approvals ? "$origin." : "$";
    return [
      // Financial proposals must never inherit delegated CRM visibility.
      { $match: { supervision: { $exists: false }, supervised: { $ne: true }, agent: { $nin: ['REVENUE_SUPERVISOR', 'RETENTION_EXPERIENCE'] }, tool: { $ne: 'REVENUE_REVIEW' } } },
      ...parent,
      {
        $lookup: {
          from: "salesleads",
          let: {
            lead: "$leadId", agent: prefix + "agent", org: prefix + "contextOrganizationId",
            originalAssignee: prefix + "onboardingAssignedTo",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$_id", "$$lead"] },
                    { $eq: ["$assignedTo", auth.userId] },
                    { $or: [
                      { $ne: ["$$agent", "ONBOARDING_SUCCESS"] },
                      { $and: [
                        onboardingAccess,
                        { $eq: ["$identityState", "LINKED"] },
                        { $eq: [{ $type: "$organizationId" }, "objectId"] },
                        { $eq: ["$organizationId", "$$org"] },
                        { $eq: ["$assignedTo", "$$originalAssignee"] },
                      ] },
                    ] },
                  ],
                },
              },
            },
            { $project: { _id: 1 } },
          ],
          as: "authorizedLead",
        },
      },
      { $match: { "authorizedLead.0": { $exists: true } } },
      { $unset: ["authorizedLead", "origin"] },
    ];
  },
  async enqueue(
    runId: Types.ObjectId,
    actor: Types.ObjectId,
    suffix: string,
    session: ClientSession,
    generation?: number,
    availableAt = new Date(),
  ) {
    await Job.updateOne(
      { dedupeKey: `sales-agent:${runId}:${suffix}` },
      {
        $setOnInsert: {
          type: "sales.agent.execute",
          payload: { runId: String(runId), ...(generation !== undefined ? { generation } : {}) },
          createdBy: actor,
          status: "QUEUED",
          availableAt,
          maxAttempts: 3,
        },
      },
      { upsert: true, session },
    );
  },
  config(key: AgentKey) {
    return SalesAgent.findOne({ key });
  },
  delivery(runId: Types.ObjectId, generation: number, session: ClientSession) {
    const suffix = generation === 0 ? 'initial' : `supervised:${generation}`;
    return Job.findOne({ dedupeKey: `sales-agent:${runId}:${suffix}`, type: 'sales.agent.execute' })
      .select('status attempts maxAttempts').session(session).lean();
  },
  run(id: string) {
    return SalesAgentRun.findById(id);
  },
  approvals: SalesAgentApproval,
};

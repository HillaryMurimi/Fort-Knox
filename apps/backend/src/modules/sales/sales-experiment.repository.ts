import mongoose, { type ClientSession, type Types } from 'mongoose';
import { AuditLog } from '../../database/models/AuditLog.js';
import { Organization } from '../../database/models/Organization.js';
import { DEMO_DATASET } from '../platform-control/platform-business.schemas.js';
import { SalesExperiment } from '../../database/models/SalesExperiment.js';
import { User } from '../../database/models/User.js';
import type { experimentPlan } from './sales-experiment.schemas.js';

const demoScope = {
  status: 'ACTIVE' as const, 'settings.platformDemoDataset': DEMO_DATASET,
  slug: /^platform-bi-demo-[0-9]+$/,
};

export const experiments = {
  databaseName: () => mongoose.connection.name,
  approval: (id: Types.ObjectId, reviewer: Types.ObjectId, designHash: string, session: ClientSession) =>
    AuditLog.exists({ resourceType: 'SalesExperiment', resourceId: id, action: 'sales.experiment.reviewed',
      actorUserId: reviewer, 'metadata.decision': 'APPROVED', 'metadata.designHash': designHash }).session(session),
  nextDemo: (excluded: Types.ObjectId[], session: ClientSession) =>
    Organization.findOne({
      _id: { $nin: excluded }, ...demoScope,
    }).select('_id').sort({ _id: 1 }).session(session).lean(),
  activeDemo: (id: Types.ObjectId, session: ClientSession) =>
    Organization.exists({ _id: id, ...demoScope }).session(session),
  savePreview: (id: Types.ObjectId, designHash: string, index: number, commandId: string,
    preview: { actorUserId: Types.ObjectId; issuedAt: Date; contentHash: string; proofHash: string; confirmedAt?: Date },
    session: ClientSession) => {
    const path = 'demoAssignments.' + index;
    return SalesExperiment.findOneAndUpdate({
      _id: id, status: 'APPROVED', designHash, demoStoppedAt: null,
      [path + '.commandId']: commandId, [path + '.preview.confirmedAt']: { $exists: false },
      ...(preview.confirmedAt && { [path + '.preview.proofHash']: preview.proofHash }),
    }, { $set: { [path + '.preview']: preview } }, { session, returnDocument: 'after', runValidators: true }).lean();
  },
  assignDemo: (id: Types.ObjectId, designHash: string, count: number, entry: {
    actorUserId: Types.ObjectId; commandId: string; organizationId: Types.ObjectId; arm: 'A' | 'B'; assignedAt: Date;
  }, session: ClientSession) => SalesExperiment.findOneAndUpdate({
    _id: id, status: 'APPROVED', designHash, demoStoppedAt: null,
    'demoAssignments.organizationId': { $ne: entry.organizationId },
    'demoAssignments.commandId': { $ne: entry.commandId },
    $expr: { $eq: [{ $size: { $ifNull: ['$demoAssignments', []] } }, count] },
  }, { $push: { demoAssignments: entry } }, { session, returnDocument: 'after', runValidators: true }).lean(),
  stopDemo: (id: Types.ObjectId, designHash: string, now: Date, session: ClientSession) =>
    SalesExperiment.findOneAndUpdate({ _id: id, status: 'APPROVED', designHash, demoStoppedAt: null },
      { $set: { demoStoppedAt: now } }, { session, returnDocument: 'after', runValidators: true }).lean(),
  indexes: () => SalesExperiment.collection.indexes(),
  async list(page: number) {
    // The digest binds commandId. Keep it for verification and project only public fields in the service.
    const rows = await SalesExperiment.find().select('-__v').sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * 20).limit(21).lean();
    return { items: rows.slice(0, 20), page, hasNext: rows.length > 20 };
  },
  command: (requestedBy: Types.ObjectId, commandId: string) =>
    SalesExperiment.findOne({ requestedBy, commandId }).select('designHash').lean(),
  create: (input: { requestedBy: Types.ObjectId; commandId: string; plan: ReturnType<typeof experimentPlan>; designHash: string },
    session: ClientSession) => SalesExperiment.create([input], { session }),
  load: (id: string, session: ClientSession) => SalesExperiment.findById(id).session(session).lean(),
  currentOwner: (id: Types.ObjectId, session: ClientSession) =>
    User.exists({ _id: id, status: 'ACTIVE', isPlatformAdmin: true }).session(session),
  decide: (id: string, designHash: string, reviewedBy: Types.ObjectId, status: 'APPROVED' | 'REJECTED',
    reason: string, session: ClientSession) => SalesExperiment.findOneAndUpdate(
    { _id: id, designHash, requestedBy: { $ne: reviewedBy }, status: 'PENDING_REVIEW' },
    { $set: { reviewedBy, reviewedAt: new Date(), reason, status } },
    { session, returnDocument: 'after', runValidators: true },
  ),
};

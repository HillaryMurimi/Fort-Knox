import type { ClientSession, Types } from 'mongoose';
import { SalesExperiment } from '../../database/models/SalesExperiment.js';
import { User } from '../../database/models/User.js';
import type { experimentPlan } from './sales-experiment.schemas.js';

export const experiments = {
  indexes: () => SalesExperiment.collection.indexes(),
  async list(page: number) {
    const rows = await SalesExperiment.find().select('-commandId -__v').sort({ createdAt: -1, _id: -1 })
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

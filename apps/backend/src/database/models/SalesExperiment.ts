import { model, Schema } from 'mongoose';

// Platform-owned design records only. There is no enrollment or delivery state.
const schema = new Schema({
  requestedBy: { type: Schema.Types.ObjectId, required: true, immutable: true, ref: 'User' },
  commandId: { type: String, required: true, immutable: true },
  designHash: { type: String, required: true, immutable: true },
  plan: { type: Schema.Types.Mixed, required: true, immutable: true },
  status: { type: String, enum: ['PENDING_REVIEW', 'APPROVED', 'REJECTED'], required: true, default: 'PENDING_REVIEW' },
  reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: Date,
  reason: { type: String, maxlength: 500 },
}, { timestamps: true, strict: 'throw' });

schema.index({ requestedBy: 1, commandId: 1 }, { unique: true, name: 'sales_experiment_command_unique' });
schema.index({ createdAt: -1, _id: -1 });
export const SalesExperiment = model('SalesExperiment', schema);

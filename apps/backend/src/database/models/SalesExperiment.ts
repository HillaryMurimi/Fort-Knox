import { model, Schema } from 'mongoose';

const demoPreview = new Schema({
  actorUserId: { type: Schema.Types.ObjectId, required: true },
  issuedAt: { type: Date, required: true },
  contentHash: { type: String, required: true },
  proofHash: { type: String, required: true },
  confirmedAt: Date,
}, { _id: false, strict: 'throw' });

// Bounded, synthetic assignments only. These records never grant customer access.
const demoAssignment = new Schema({
  organizationId: { type: Schema.Types.ObjectId, required: true },
  actorUserId: { type: Schema.Types.ObjectId, required: true },
  commandId: { type: String, required: true },
  arm: { type: String, required: true, enum: ['A', 'B'] },
  assignedAt: { type: Date, required: true },
  preview: demoPreview,
}, { _id: false, strict: 'throw' });

const schema = new Schema({
  requestedBy: { type: Schema.Types.ObjectId, required: true, immutable: true, ref: 'User' },
  commandId: { type: String, required: true, immutable: true },
  designHash: { type: String, required: true, immutable: true },
  plan: { type: Schema.Types.Mixed, required: true, immutable: true },
  status: { type: String, enum: ['PENDING_REVIEW', 'APPROVED', 'REJECTED'], required: true, default: 'PENDING_REVIEW' },
  reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: Date,
  reason: { type: String, maxlength: 500 },
  demoAssignments: { type: [demoAssignment], default: undefined },
  demoStoppedAt: Date,
}, { timestamps: true, strict: 'throw' });

schema.index({ requestedBy: 1, commandId: 1 }, { unique: true, name: 'sales_experiment_command_unique' });
schema.index({ createdAt: -1, _id: -1 });
export const SalesExperiment = model('SalesExperiment', schema);

import mongoose from 'mongoose';

export const PROJECT_STATUSES = ['draft', 'onboarding', 'active', 'on_hold', 'under_review', 'go_live', 'ongoing', 'completed', 'cancelled', 'archived'];
export const RUNNING_STATUSES = ['onboarding', 'active', 'under_review', 'go_live', 'ongoing'];

const { ObjectId } = mongoose;
const projectSchema = new mongoose.Schema({
  organization: { type: ObjectId, ref: 'Organization', required: true },
  code: { type: String, required: true },
  name: { type: String, required: true },
  client: { type: ObjectId, ref: 'Client', required: true },
  projectManager: { type: ObjectId, ref: 'Employee', required: true },
  /** Optional while pods are switched off (search PODS OFF). */
  pod: { type: ObjectId, ref: 'Pod' },
  /** People picked for the project when it was created. */
  members: [{ type: ObjectId, ref: 'Employee' }],
  status: { type: String, enum: PROJECT_STATUSES, default: 'draft' },
  priority: { type: String, enum: ['low', 'medium', 'high', 'urgent'], default: 'medium' },
  startDate: Date,
  expectedCompletionDate: Date,
  description: String,
  services: [String],
  expectedGoLiveDate: Date,
  completedAt: Date,
  template: { type: ObjectId, ref: 'WorkflowTemplate' },
  workflowVersion: { type: ObjectId, ref: 'WorkflowVersion' },
  workflowNumber: Number,
  currentStage: { order: Number, name: String },
  stages: [{ _id: false, key: String, order: Number, title: String, projectStatus: String, plannedStart: Date, plannedEnd: Date, clearedAt: Date, signedOffAt: Date, signedOffBy: { type: ObjectId, ref: 'User' } }],
  workstreams: [{ _id: false, key: String, stageKey: String, title: String }],
  /** Who holds each role on this project, decided once when it is created. */
  allocations: [{ _id: false, role: String, employee: { type: ObjectId, ref: 'Employee' }, via: String }],
  /** Raised by every workflow change, so two changes to one project can never interleave. */
  revision: { type: Number, default: 0 },
  idempotencyKey: String,
  isDemo: { type: Boolean, default: false },
}, { timestamps: true, optimisticConcurrency: true });
projectSchema.index({ organization: 1, code: 1 }, { unique: true });
projectSchema.index({ organization: 1, status: 1, expectedCompletionDate: 1 });
projectSchema.index({ organization: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } });
projectSchema.index({ projectManager: 1, status: 1 });
projectSchema.index({ pod: 1, status: 1 });

export const Project = mongoose.model('Project', projectSchema);

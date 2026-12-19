import mongoose from 'mongoose';

const { ObjectId } = mongoose;
const organization = { type: ObjectId, ref: 'Organization', required: true };

export const WorkflowTemplate = mongoose.model('WorkflowTemplate', new mongoose.Schema({
  organization, name: { type: String, required: true }, description: String,
  status: { type: String, enum: ['active', 'archived'], default: 'active' },
  isDemo: { type: Boolean, default: false },
}, { timestamps: true }).index({ organization: 1, name: 1 }, { unique: true }));

/** The fields a task carries in a template and in the library. */
export const taskFields = {
  title: String, description: String, executionRole: String, checkerRole: String, estimatedMinutes: Number,
  priority: { type: String, enum: ['low', 'medium', 'high', 'urgent'], default: 'medium' },
  requiredReport: String, evidenceRequired: Boolean, acceptanceCriteria: { type: [String], default: undefined }, optional: Boolean,
};

const versionSchema = new mongoose.Schema({
  organization, template: { type: ObjectId, ref: 'WorkflowTemplate', required: true },
  number: { type: Number, required: true },
  status: { type: String, enum: ['draft', 'published'], default: 'draft' },
  publishedAt: Date, publishedBy: { type: ObjectId, ref: 'User' },
  stages: [{
    _id: false, key: String, title: String, dayStart: Number, dayEnd: Number, projectStatus: String,
    workstreams: [{ _id: false, key: String, title: String, service: String }],
  }],
  /** Flat tree: a node without a parentKey is a task card. */
  nodes: [{ _id: false, key: String, parentKey: String, stageKey: String, workstreamKey: String, order: Number, startDay: Number, dueDay: Number, dependsOn: { type: [String], default: undefined }, ...taskFields }],
}, { timestamps: true, optimisticConcurrency: true, collection: 'workflowVersions' });
versionSchema.index({ template: 1, number: 1 }, { unique: true });
// Published versions never change, so running projects keep the workflow they started with (BR-019).
versionSchema.pre('save', async function immutable() {
  if (!this.isNew && (await this.constructor.exists({ _id: this._id, status: 'published' }))) throw new Error('A published workflow version cannot be changed.');
});
export const WorkflowVersion = mongoose.model('WorkflowVersion', versionSchema);

export const LibraryTask = mongoose.model('LibraryTask', new mongoose.Schema({
  organization, ...taskFields, title: { type: String, required: true }, category: String, tags: [String], subtasks: [String],
  isArchived: { type: Boolean, default: false }, isDemo: { type: Boolean, default: false },
}, { timestamps: true, collection: 'taskTemplates' }).index({ organization: 1, isArchived: 1, title: 1 }));

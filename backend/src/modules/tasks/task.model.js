import mongoose from 'mongoose';

export const TASK_STATUSES = ['waiting', 'ready', 'assigned', 'in_progress', 'submitted', 'changes_required', 'checker_approved', 'completed', 'deferred', 'skipped'];
/** Still to be finished. Deferred work is parked, so it is counted separately. */
export const PENDING_STATUSES = ['waiting', 'ready', 'assigned', 'in_progress', 'submitted', 'changes_required', 'checker_approved'];
/** Still needs effort from the person doing it. */
export const EFFORT_STATUSES = ['waiting', 'ready', 'assigned', 'in_progress', 'changes_required'];
export const PRIORITIES = ['low', 'medium', 'high', 'urgent'];

const { ObjectId } = mongoose;
/**
 * One collection holds the whole tree. A card is the unit that is assigned, submitted, checked and completed.
 * Its leaves are the activities counted for progress (BR-016); they follow the status of their card.
 * A card without subtasks is also its own leaf.
 */
const taskSchema = new mongoose.Schema({
  organization: { type: ObjectId, ref: 'Organization', required: true },
  code: { type: String, required: true },
  title: { type: String, required: true },
  description: String,
  project: { type: ObjectId, ref: 'Project', required: true },
  kind: { type: String, enum: ['workflow', 'adhoc', 'recurring'], default: 'workflow' },
  templateKey: String,
  stage: { order: Number, name: String },
  workstreamKey: String,
  workstream: String,
  isCard: { type: Boolean, default: true },
  isLeaf: { type: Boolean, default: true },
  card: { type: ObjectId, ref: 'Task', default: null },
  parent: { type: ObjectId, ref: 'Task', default: null },
  order: { type: Number, default: 0 },
  executionRole: String,
  checkerRole: String,
  assignee: { type: ObjectId, ref: 'Employee' },
  checker: { type: ObjectId, ref: 'Employee' },
  assignedBy: { type: ObjectId, ref: 'User' },
  priority: { type: String, enum: PRIORITIES, default: 'medium' },
  status: { type: String, enum: TASK_STATUSES, default: 'waiting' },
  /** Subtasks only: done by the assignee, before checking. */
  ticked: { type: Boolean, default: false },
  /** Subtasks only: skipped on its own, so it stays skipped whatever happens to the card. */
  skippedAlone: { type: Boolean, default: false },
  estimatedMinutes: Number,
  actualMinutes: Number,
  plannedStartDate: Date,
  dueDate: Date,
  startedAt: Date,
  submittedAt: Date,
  completedAt: Date,
  /** Cards point at cards. Subtasks point at subtasks of the same card. */
  dependsOn: [{ type: ObjectId, ref: 'Task' }],
  requiredReport: String,
  evidenceRequired: { type: Boolean, default: false },
  acceptanceCriteria: [String],
  optional: { type: Boolean, default: false },
  labels: [String],
  watchers: [{ type: ObjectId, ref: 'User' }],
  reason: String,
  recurrence: { rule: { type: ObjectId, ref: 'RecurringRule' }, date: String },
  isDemo: { type: Boolean, default: false },
}, { timestamps: true, optimisticConcurrency: true, collection: 'projectTasks' });

taskSchema.pre('validate', function checkerIsSomeoneElse() {
  if (this.assignee && this.checker && this.assignee.equals(this.checker)) {
    this.invalidate('checker', 'The checker must be a different person (BR-006).');
  }
});
taskSchema.index({ project: 1, isCard: 1, 'stage.order': 1, order: 1 });
taskSchema.index({ project: 1, isLeaf: 1, status: 1 });
taskSchema.index({ card: 1, order: 1 });
taskSchema.index({ dependsOn: 1 });
taskSchema.index({ organization: 1, isCard: 1, status: 1, dueDate: 1 });
taskSchema.index({ organization: 1, isCard: 1, completedAt: -1 });
taskSchema.index({ assignee: 1, isCard: 1, status: 1, dueDate: 1 });
taskSchema.index({ checker: 1, isCard: 1, status: 1, submittedAt: 1 });
taskSchema.index({ 'recurrence.rule': 1, 'recurrence.date': 1 }, { unique: true, partialFilterExpression: { 'recurrence.rule': { $exists: true } } });
taskSchema.index({ title: 'text', code: 'text' });
export const Task = mongoose.model('Task', taskSchema);

/** History of everything that happened to a task. Never edited. */
const eventSchema = new mongoose.Schema({
  organization: { type: ObjectId, required: true },
  project: { type: ObjectId, ref: 'Project' },
  task: { type: ObjectId, ref: 'Task' },
  actor: { type: ObjectId, ref: 'User' },
  type: { type: String, required: true },
  from: String, to: String, reason: String,
  details: mongoose.Mixed,
  at: { type: Date, default: Date.now },
}, { collection: 'taskHistory' });
eventSchema.index({ task: 1, at: -1 });
eventSchema.index({ project: 1, at: -1 });
eventSchema.index({ organization: 1, at: -1 });
export const TaskEvent = mongoose.model('TaskEvent', eventSchema);

const submissionSchema = new mongoose.Schema({
  organization: { type: ObjectId, required: true },
  task: { type: ObjectId, ref: 'Task', required: true },
  number: { type: Number, required: true },
  report: String,
  actualMinutes: Number,
  submittedBy: { type: ObjectId, ref: 'Employee' },
  checker: { type: ObjectId, ref: 'Employee' },
  submittedAt: { type: Date, default: Date.now },
  decision: { type: String, enum: ['approved', 'changes_requested'] },
  comment: String,
  decidedBy: { type: ObjectId, ref: 'Employee' },
  decidedAt: Date,
}, { collection: 'taskSubmissions' });
submissionSchema.index({ task: 1, number: 1 }, { unique: true });
submissionSchema.index({ organization: 1, decidedBy: 1, decidedAt: -1 });
export const Submission = mongoose.model('Submission', submissionSchema);

const commentSchema = new mongoose.Schema({
  organization: { type: ObjectId, required: true },
  task: { type: ObjectId, ref: 'Task', required: true },
  author: { type: ObjectId, ref: 'User', required: true },
  text: { type: String, required: true, maxlength: 5000 },
  mentions: [{ type: ObjectId, ref: 'User' }],
}, { timestamps: true, collection: 'taskComments' });
commentSchema.index({ task: 1, createdAt: 1 });
export const Comment = mongoose.model('Comment', commentSchema);

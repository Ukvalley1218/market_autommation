import mongoose from 'mongoose';

const { ObjectId } = mongoose;
const organization = { type: ObjectId, ref: 'Organization', required: true };
export const CATEGORIES = { assignments: 'Assignments', reviews: 'Reviews', deadlines: 'Deadlines', projects: 'Projects and stages', meetings: 'Meetings', approvals: 'Client approvals', comments: 'Comments and mentions', escalations: 'Escalations', digest: 'Summaries' };
/** Everything is emailed until a person turns a category off in their preferences. */
export const DEFAULT_EMAIL = Object.keys(CATEGORIES);

const notificationSchema = new mongoose.Schema({
  organization, user: { type: ObjectId, ref: 'User', required: true }, category: { type: String, enum: Object.keys(CATEGORIES), required: true },
  title: { type: String, required: true }, body: String, link: String, readAt: { type: Date, default: null }, dedupeKey: { type: String, required: true },
}, { timestamps: true });
// The unique key is what makes a repeated job or event harmless.
notificationSchema.index({ user: 1, dedupeKey: 1 }, { unique: true });
notificationSchema.index({ user: 1, readAt: 1, createdAt: -1 });
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 86_400 });
export const Notification = mongoose.model('Notification', notificationSchema);

export const NotificationPreference = mongoose.model('NotificationPreference', new mongoose.Schema({ organization, user: { type: ObjectId, ref: 'User', required: true, unique: true }, off: [String], email: { type: [String], default: DEFAULT_EMAIL } }, { timestamps: true }));

/** Outgoing messages and their delivery history. Doubles as the queue, so nothing is lost if a process stops. */
const logSchema = new mongoose.Schema({
  organization, channel: { type: String, enum: ['email', 'whatsapp', 'webhook'], required: true }, to: { type: String, required: true }, subject: String, text: String, payload: mongoose.Mixed,
  webhook: { type: ObjectId, ref: 'Webhook' }, project: { type: ObjectId, ref: 'Project' }, client: { type: ObjectId, ref: 'Client' },
  status: { type: String, enum: ['queued', 'sending', 'sent', 'failed'], default: 'queued' }, attempts: { type: Number, default: 0 }, nextAttemptAt: { type: Date, default: Date.now }, error: String, sentAt: Date, dedupeKey: { type: String, required: true },
}, { timestamps: true, collection: 'communicationLogs' });
logSchema.index({ organization: 1, dedupeKey: 1 }, { unique: true });
logSchema.index({ status: 1, nextAttemptAt: 1 });
logSchema.index({ organization: 1, createdAt: -1 });
export const CommunicationLog = mongoose.model('CommunicationLog', logSchema);

export const NotificationTemplate = mongoose.model('NotificationTemplate', new mongoose.Schema({ organization, key: { type: String, required: true }, name: String, subject: { type: String, required: true }, body: { type: String, required: true }, variables: [String] }, { timestamps: true }).index({ organization: 1, key: 1 }, { unique: true }));

/** Seeds the editable templates. {{name}} is replaced when a message is sent. */
export const DEFAULT_TEMPLATES = [
  { key: 'notification', name: 'Notification email', subject: '{{title}}', body: 'Hello {{name}},\n\n{{title}}\n{{body}}\n\n{{link}}', variables: ['name', 'title', 'body', 'link'] },
  { key: 'manager_digest', name: 'Daily project manager summary', subject: 'Your projects today, {{date}}', body: 'Hello {{name}},\n\nReady to assign: {{ready}}\nWaiting for review: {{reviews}}\nApproved, waiting for you to mark done: {{approved}}\nOverdue: {{overdue}}\n\n{{link}}', variables: ['name', 'date', 'ready', 'reviews', 'approved', 'overdue', 'link'] },
  { key: 'weekly_summary', name: 'Weekly management summary', subject: 'Weekly summary, {{date}}', body: 'Hello {{name}},\n\nActive projects: {{projects}}\nOff track: {{offTrack}}\nTasks completed in the last 7 days: {{completed}}\nOverdue tasks: {{overdue}}\n\n{{link}}', variables: ['name', 'date', 'projects', 'offTrack', 'completed', 'overdue', 'link'] },
  { key: 'client_report', name: 'Weekly client report', subject: '{{project}}: weekly progress', body: 'Hello {{name}},\n\n{{project}} is {{completion}}% complete.\nCurrent stage: {{stage}}\nCompleted in the last 7 days: {{completed}}\n\n{{organization}}', variables: ['name', 'project', 'completion', 'stage', 'completed', 'organization'] },
];

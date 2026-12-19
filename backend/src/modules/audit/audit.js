import mongoose from 'mongoose';

const auditSchema = new mongoose.Schema({
  organization: { type: mongoose.ObjectId, ref: 'Organization' },
  actor: { type: mongoose.ObjectId, ref: 'User' },
  action: { type: String, required: true },
  module: { type: String, required: true },
  recordId: mongoose.ObjectId,
  before: mongoose.Mixed,
  after: mongoose.Mixed,
  reason: String,
  requestId: String,
}, { timestamps: { createdAt: true, updatedAt: false }, collection: 'auditLogs' });
auditSchema.index({ organization: 1, createdAt: -1 });
auditSchema.index({ module: 1, recordId: 1, createdAt: -1 });

// Append-only: the application has no way to change or remove an entry.
const refuse = () => { throw new Error('Audit records cannot be changed.'); };
auditSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'findOneAndReplace', 'replaceOne', 'deleteOne', 'deleteMany', 'findOneAndDelete'], refuse);

export const AuditLog = mongoose.model('AuditLog', auditSchema);

/** Never pass passwords, tokens or other secrets in before/after. */
export const audit = (req, entry) => AuditLog.create({
  organization: req.user?.organization, actor: req.user?._id, requestId: req.id, ...entry,
});

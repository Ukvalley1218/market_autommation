import mongoose from 'mongoose';

const { ObjectId } = mongoose;
const schema = new mongoose.Schema({
  organization: { type: ObjectId, ref: 'Organization', required: true },
  name: { type: String, required: true },
  /** Folder path when a whole folder was uploaded. */
  folder: String,
  category: { type: String, enum: ['general', 'brief', 'evidence', 'creative', 'report', 'contract', 'meeting'], default: 'general' },
  mime: { type: String, required: true },
  size: { type: Number, required: true },
  storageKey: { type: String, required: true, unique: true },
  project: { type: ObjectId, ref: 'Project' },
  task: { type: ObjectId, ref: 'Task' },
  client: { type: ObjectId, ref: 'Client' },
  uploadedBy: { type: ObjectId, ref: 'User', required: true },
  /** pending until the bytes arrive and pass checks; deleted keeps the history but removes access. */
  status: { type: String, enum: ['pending', 'stored', 'deleted'], default: 'pending' },
  /** Versions of one file share a family. */
  family: { type: ObjectId, required: true },
  number: { type: Number, default: 1 },
  isLatest: { type: Boolean, default: false },
  downloads: { type: Number, default: 0 },
}, { timestamps: true });
schema.index({ organization: 1, status: 1, isLatest: 1, createdAt: -1 });
schema.index({ task: 1, status: 1 });
schema.index({ project: 1, status: 1 });
schema.index({ family: 1, number: -1 });

export const Attachment = mongoose.model('Attachment', schema);

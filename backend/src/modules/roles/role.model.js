import mongoose from 'mongoose';
import { PERMISSIONS, SCOPES } from '../permissions/catalogue.js';

const roleSchema = new mongoose.Schema({
  organization: { type: mongoose.ObjectId, ref: 'Organization', required: true },
  key: { type: String, required: true },
  name: { type: String, required: true },
  description: String,
  isSystem: { type: Boolean, default: false },
  isActive: { type: Boolean, default: true },
  /** Super Admin only: also covers permissions added later. */
  grantsAll: { type: Boolean, default: false },
  grants: [{ _id: false, permission: { type: String, enum: PERMISSIONS }, scope: { type: String, enum: SCOPES } }],
}, { timestamps: true });
roleSchema.index({ organization: 1, key: 1 }, { unique: true });

export const Role = mongoose.model('Role', roleSchema);

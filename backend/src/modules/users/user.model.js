import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  organization: { type: mongoose.ObjectId, ref: 'Organization', required: true },
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, lowercase: true, trim: true, unique: true },
  passwordHash: { type: String, select: false },
  status: { type: String, enum: ['invited', 'active', 'deactivated'], default: 'invited' },
  roles: [{ type: mongoose.ObjectId, ref: 'Role' }],
  employee: { type: mongoose.ObjectId, ref: 'Employee' },
  lastLoginAt: Date,
  isDemo: { type: Boolean, default: false },
}, { timestamps: true });
userSchema.index({ organization: 1, status: 1, name: 1 });

export const User = mongoose.model('User', userSchema);

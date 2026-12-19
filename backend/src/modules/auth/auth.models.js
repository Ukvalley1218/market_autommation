import mongoose from 'mongoose';

const { ObjectId } = mongoose;

const sessionSchema = new mongoose.Schema({
  user: { type: ObjectId, ref: 'User', required: true, index: true },
  userAgent: String,
  ip: String,
  lastSeenAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true },
  revokedAt: { type: Date, default: null },
  revokedReason: String,
}, { timestamps: true });
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 30 * 86_400 });
export const Session = mongoose.model('Session', sessionSchema);

const refreshSchema = new mongoose.Schema({
  session: { type: ObjectId, ref: 'Session', required: true, index: true },
  tokenHash: { type: String, required: true, unique: true },
  usedAt: { type: Date, default: null },
  expiresAt: { type: Date, required: true },
}, { timestamps: true, collection: 'refreshTokens' });
refreshSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const RefreshToken = mongoose.model('RefreshToken', refreshSchema);

const linkSchema = new mongoose.Schema({
  user: { type: ObjectId, ref: 'User', required: true, index: true },
  purpose: { type: String, enum: ['activate', 'reset'], required: true },
  tokenHash: { type: String, required: true, unique: true },
  usedAt: { type: Date, default: null },
  expiresAt: { type: Date, required: true },
}, { timestamps: true, collection: 'passwordResetTokens' });
linkSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const LinkToken = mongoose.model('LinkToken', linkSchema);

const loginSchema = new mongoose.Schema({
  user: { type: ObjectId, ref: 'User', index: true },
  outcome: { type: String, enum: ['success', 'wrong_password', 'deactivated'], required: true },
  ip: String,
  userAgent: String,
}, { timestamps: { createdAt: true, updatedAt: false }, collection: 'loginHistory' });
loginSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 86_400 });
export const LoginHistory = mongoose.model('LoginHistory', loginSchema);

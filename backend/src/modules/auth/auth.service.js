import { hash, verify } from '@node-rs/argon2';
import { env } from '../../config/env.js';
import { sendMailNow } from '../../services/mailer.js';
import { badRequest, unauthorized, AppError } from '../../utils/errors.js';
import { User } from '../users/user.model.js';
import { LinkToken, LoginHistory, RefreshToken, Session } from './auth.models.js';
import { ACCESS_TTL_SECONDS, hashToken, newOpaqueToken, signAccessToken } from './token.service.js';

const SESSION_MS = 14 * 86_400_000;
const SHORT_SESSION_MS = 12 * 3_600_000;
const LINK_MS = { reset: 30 * 60_000, activate: 72 * 3_600_000 };
/** Two tabs can refresh at the same moment with one cookie; that is not theft. */
const REUSE_GRACE_MS = 10_000;

export const hashPassword = (password) => hash(password);
const decoyHash = hash('decoy password, never matches');

async function issue(session, userId) {
  const refreshToken = newOpaqueToken();
  await RefreshToken.create({ session: session._id, tokenHash: hashToken(refreshToken), expiresAt: session.expiresAt });
  return {
    refreshToken, expiresAt: session.expiresAt, sessionId: session._id,
    accessToken: await signAccessToken(userId, session._id), expiresIn: ACCESS_TTL_SECONDS,
  };
}

export async function login({ email, password, remember }, { ip, userAgent }) {
  const user = await User.findOne({ email }).select('+passwordHash');
  // Verify against a decoy when there is no such account, so timing does not reveal which emails exist.
  const matches = await verify(user?.passwordHash ?? (await decoyHash), password);
  const record = (outcome) => user && LoginHistory.create({ user: user._id, outcome, ip, userAgent });
  if (!user?.passwordHash || !matches) {
    await record('wrong_password');
    throw unauthorized('The email or password is incorrect.', 'INVALID_CREDENTIALS');
  }
  if (user.status !== 'active') {
    await record('deactivated');
    throw new AppError(403, 'ACCOUNT_DEACTIVATED', 'This account is deactivated. Contact your administrator.');
  }
  const session = await Session.create({ user: user._id, ip, userAgent, expiresAt: new Date(Date.now() + (remember ? SESSION_MS : SHORT_SESSION_MS)) });
  await Promise.all([record('success'), User.updateOne({ _id: user._id }, { lastLoginAt: new Date() })]);
  return { user, ...(await issue(session, user._id)) };
}

export async function refresh(token) {
  const ended = () => unauthorized('Your session has ended. Sign in again.', 'SESSION_ENDED');
  if (!token) throw ended();
  const now = new Date();
  const tokenHash = hashToken(token);
  let record = await RefreshToken.findOneAndUpdate({ tokenHash, usedAt: null, expiresAt: { $gt: now } }, { usedAt: now });
  if (!record) {
    record = await RefreshToken.findOne({ tokenHash });
    if (!record) throw ended();
    if (!record.usedAt || now - record.usedAt > REUSE_GRACE_MS) {
      await revokeSessions({ _id: record.session }, 'refresh_token_reuse');
      throw ended();
    }
  }
  const session = await Session.findOneAndUpdate({ _id: record.session, revokedAt: null, expiresAt: { $gt: now } }, { lastSeenAt: now });
  if (!session || !(await User.exists({ _id: session.user, status: 'active' }))) throw ended();
  return issue(session, session.user);
}

export const revokeSessions = (filter, reason) =>
  Session.updateMany({ ...filter, revokedAt: null }, { revokedAt: new Date(), revokedReason: reason });

export async function logout(token) {
  const record = token && (await RefreshToken.findOne({ tokenHash: hashToken(token) }));
  if (record) await revokeSessions({ _id: record.session }, 'signed_out');
}

export async function sendAccountLink(user, purpose) {
  const token = newOpaqueToken();
  // Only the newest link works.
  await LinkToken.deleteMany({ user: user._id, purpose });
  await LinkToken.create({ user: user._id, purpose, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + LINK_MS[purpose]) });
  const reset = purpose === 'reset';
  // The token sits in the fragment, which browsers never send to servers or in Referer.
  const url = `${env.WEB_ORIGIN}/${reset ? 'reset-password' : 'activate'}#token=${token}`;
  await sendMailNow({
    to: user.email,
    subject: reset ? 'Reset your Growth Valley password' : 'Activate your Growth Valley account',
    text: `Hello ${user.name},\n\n${reset
      ? 'Use this link within 30 minutes to choose a new password. If you did not ask for it, ignore this email.'
      : 'An account was created for you. Use this link within 72 hours to choose your password.'}\n\n${url}\n`,
  });
}

export async function requestReset(email) {
  const user = await User.findOne({ email, status: 'active' });
  if (user) await sendAccountLink(user, 'reset');
}

export async function setPasswordWithLink({ token, password }, purpose) {
  const invalid = () => badRequest('This link is invalid or has expired. Ask for a new one.');
  const now = new Date();
  const link = await LinkToken.findOneAndUpdate({ tokenHash: hashToken(token), purpose, usedAt: null, expiresAt: { $gt: now } }, { usedAt: now });
  if (!link) throw invalid();
  const requiredStatus = purpose === 'activate' ? 'invited' : 'active';
  const user = await User.findOneAndUpdate({ _id: link.user, status: requiredStatus }, { passwordHash: await hashPassword(password), status: 'active' });
  if (!user) throw invalid();
  await revokeSessions({ user: user._id }, 'password_reset');
  return user;
}

export async function changePassword(userId, sessionId, { currentPassword, newPassword }) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!(await verify(user.passwordHash, currentPassword))) {
    throw new AppError(422, 'VALIDATION_FAILED', 'Some fields need attention.', [{ field: 'currentPassword', message: 'The current password is incorrect.' }]);
  }
  await User.updateOne({ _id: userId }, { passwordHash: await hashPassword(newPassword) });
  await revokeSessions({ user: userId, _id: { $ne: sessionId } }, 'password_changed');
}

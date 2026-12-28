import { Router } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { authenticate, requireAppHeader } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { inBackground } from '../../services/events.js';
import { AppError, notFound } from '../../utils/errors.js';
import { objectId, ok } from '../../utils/http.js';
import { audit } from '../audit/audit.js';
import { User } from '../users/user.model.js';
import { LoginHistory, Session } from './auth.models.js';
import * as auth from './auth.service.js';

const COOKIE = 'gv_refresh';
const cookieOptions = { httpOnly: true, secure: env.isProduction, sameSite: 'strict', path: '/api/v1/auth' };

const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.'));
const password = z.string().min(10, 'Use at least 10 characters.').max(128)
  .regex(/[A-Za-z]/, 'Include at least one letter.').regex(/\d/, 'Include at least one number.');
const linkBody = z.object({ token: z.string().min(20).max(200), password });

const limiter = (limit, keyGenerator) => rateLimit({
  windowMs: 15 * 60_000, limit, keyGenerator, standardHeaders: 'draft-8', legacyHeaders: false, skip: () => env.isTest && !process.env.TEST_RATE_LIMIT,
  handler: () => { throw new AppError(429, 'RATE_LIMITED', 'Too many attempts. Wait 15 minutes and try again.'); },
});
const perAccount = limiter(10, (req) => `${ipKeyGenerator(req.ip)}:${String(req.body?.email ?? '').toLowerCase()}`);
const perAddress = limiter(60, (req) => ipKeyGenerator(req.ip));

const client = (req) => ({ ip: req.ip, userAgent: req.get('user-agent')?.slice(0, 300) });
const respondWithTokens = (res, { refreshToken, expiresAt, accessToken, expiresIn }) => {
  res.cookie(COOKIE, refreshToken, { ...cookieOptions, expires: expiresAt });
  ok(res, { accessToken, expiresIn });
};

export const authRoutes = Router();

authRoutes.post('/login', perAddress, perAccount, validate({ body: z.object({ email, password: z.string().min(1, 'Enter your password.').max(128), remember: z.boolean().default(false) }) }), async (req, res) => {
  const result = await auth.login(req.valid.body, client(req));
  await audit(req, { organization: result.user.organization, actor: result.user._id, action: 'login', module: 'auth', recordId: result.user._id });
  respondWithTokens(res, result);
});

authRoutes.post('/refresh', requireAppHeader, async (req, res) => {
  try {
    respondWithTokens(res, await auth.refresh(req.cookies[COOKIE]));
  } catch (err) {
    if (err.code === 'SESSION_ENDED') res.clearCookie(COOKIE, cookieOptions);
    throw err;
  }
});

authRoutes.post('/logout', requireAppHeader, async (req, res) => {
  await auth.logout(req.cookies[COOKIE]);
  res.clearCookie(COOKIE, cookieOptions);
  ok(res, { signedOut: true });
});

authRoutes.post('/forgot-password', perAddress, perAccount, validate({ body: z.object({ email }) }), (req, res) => {
  // Answer first, so neither the reply nor its timing shows whether the account exists.
  ok(res, { sent: true });
  inBackground(() => auth.requestReset(req.valid.body.email), (err) => req.log.error({ err }, 'Password reset mail failed'));
});

for (const [path, purpose] of [['/reset-password', 'reset'], ['/activate', 'activate']]) {
  authRoutes.post(path, perAddress, validate({ body: linkBody }), async (req, res) => {
    const user = await auth.setPasswordWithLink(req.valid.body, purpose);
    await audit(req, { organization: user.organization, actor: user._id, action: `password.${purpose}`, module: 'auth', recordId: user._id });
    ok(res, { email: user.email });
  });
}

authRoutes.use(authenticate);

authRoutes.get('/me', (req, res) => {
  const { _id, name, email: address, roles, employee, lastLoginAt } = req.user;
  ok(res, {
    id: _id, name, email: address, lastLoginAt, permissions: req.permissions,
    roles: roles.filter((r) => r.isActive).map((r) => ({ key: r.key, name: r.name })),
    employee: employee && { id: employee._id, code: employee.code, designation: employee.designation },
  });
});

authRoutes.patch('/me', validate({ body: z.object({ name: z.string().trim().min(2, 'Enter your name.').max(80) }) }), async (req, res) => {
  const { name } = req.valid.body;
  await User.updateOne({ _id: req.user._id }, { name });
  await audit(req, { action: 'profile.updated', module: 'users', recordId: req.user._id, before: { name: req.user.name }, after: { name } });
  ok(res, { name });
});

authRoutes.post('/change-password', perAddress, validate({ body: z.object({ currentPassword: z.string().min(1, 'Enter your current password.'), newPassword: password }) }), async (req, res) => {
  await auth.changePassword(req.user._id, req.sessionId, req.valid.body);
  await audit(req, { action: 'password.changed', module: 'auth', recordId: req.user._id });
  ok(res, { changed: true });
});

authRoutes.get('/sessions', async (req, res) => {
  const sessions = await Session.find({ user: req.user._id, revokedAt: null, expiresAt: { $gt: new Date() } }).sort('-lastSeenAt').limit(50).lean();
  ok(res, sessions.map((s) => ({ id: s._id, userAgent: s.userAgent, ip: s.ip, lastSeenAt: s.lastSeenAt, createdAt: s.createdAt, isCurrent: String(s._id) === req.sessionId })));
});

authRoutes.delete('/sessions/:id', validate({ params: z.object({ id: objectId }) }), async (req, res) => {
  const { modifiedCount } = await auth.revokeSessions({ _id: req.valid.params.id, user: req.user._id }, 'revoked_by_user');
  if (!modifiedCount) throw notFound('Session');
  await audit(req, { action: 'session.revoked', module: 'auth', recordId: req.valid.params.id });
  ok(res, { revoked: true });
});

authRoutes.get('/login-history', async (req, res) => {
  const entries = await LoginHistory.find({ user: req.user._id }).sort('-createdAt').limit(20).lean();
  ok(res, entries.map((e) => ({ id: e._id, outcome: e.outcome, ip: e.ip, userAgent: e.userAgent, at: e.createdAt })));
});

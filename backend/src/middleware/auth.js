import { verifyAccessToken } from '../modules/auth/token.service.js';
import { Session } from '../modules/auth/auth.models.js';
import { User } from '../modules/users/user.model.js';
import { mergeGrants } from '../modules/permissions/permission.service.js';
import { forbidden, unauthorized } from '../utils/errors.js';

/** Token -> user, live session and merged permissions. Read on every request, so revocation is immediate. */
export async function identify(token, options) {
  if (!token) throw unauthorized();
  const claims = await verifyAccessToken(token, options);
  const [session, user] = await Promise.all([
    Session.findOne({ _id: claims.sid, user: claims.sub, revokedAt: null, expiresAt: { $gt: new Date() } }).lean(),
    User.findById(claims.sub).populate('roles').populate('employee').lean(),
  ]);
  if (!session || user?.status !== 'active') throw unauthorized('Your session has ended. Sign in again.', 'SESSION_ENDED');
  return { user, sessionId: String(session._id), permissions: mergeGrants(user.roles) };
}

export async function authenticate(req, _res, next) {
  // Routers mounted inside others may ask twice; once is enough.
  if (!req.user) Object.assign(req, await identify(req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]));
  next();
}

/** Route guard. Sets req.scope to the widest scope the user holds for the permission. `permission` on the guard lets the API documents name it. */
export const requirePermission = (permission) => Object.assign((req, _res, next) => {
  const scope = req.permissions[permission];
  if (!scope) throw forbidden();
  req.scope = scope;
  next();
}, { permission });

/** Cookie-authenticated routes need a header that a cross-site form cannot send. */
export const requireAppHeader = (req, _res, next) => {
  if (req.get('x-requested-with') !== 'growth-valley') throw forbidden('This request did not come from the application.');
  next();
};

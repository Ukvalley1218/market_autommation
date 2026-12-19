import { createHash, randomBytes } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { env } from '../../config/env.js';
import { unauthorized } from '../../utils/errors.js';

const key = new TextEncoder().encode(env.JWT_SECRET);
const issuer = 'growth-valley';
export const ACCESS_TTL_SECONDS = 15 * 60;

export const signAccessToken = (userId, sessionId) =>
  new SignJWT({ sid: String(sessionId) }).setProtectedHeader({ alg: 'HS256' }).setSubject(String(userId)).setIssuer(issuer)
    .setIssuedAt().setExpirationTime(`${ACCESS_TTL_SECONDS}s`).sign(key);

/** `ignoreExpiry` is for an open socket, which re-checks its session instead. */
export async function verifyAccessToken(token, { ignoreExpiry = false } = {}) {
  try {
    return (await jwtVerify(token, key, { issuer, algorithms: ['HS256'], ...(ignoreExpiry && { clockTolerance: 30 * 86_400 }) })).payload;
  } catch {
    throw unauthorized('Your access has expired.', 'TOKEN_EXPIRED');
  }
}

export const newOpaqueToken = () => randomBytes(32).toString('base64url');
export const hashToken = (token) => createHash('sha256').update(token).digest('hex');

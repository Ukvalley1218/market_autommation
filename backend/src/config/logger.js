import { createRequire } from 'node:module';
import pino from 'pino';
import { env } from './env.js';

// pino-pretty is a dev-only package. Use it only when it is installed, so a server
// started with NODE_ENV=development from a production install still boots.
function hasPrettyPrinter() {
  try {
    createRequire(import.meta.url).resolve('pino-pretty');
    return true;
  } catch {
    return false;
  }
}

export const logger = pino({
  level: env.isTest ? 'silent' : 'info',
  redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
  transport:
    env.NODE_ENV === 'development' && hasPrettyPrinter()
      ? { target: 'pino-pretty', options: { ignore: 'pid,hostname', singleLine: true } }
      : undefined,
});

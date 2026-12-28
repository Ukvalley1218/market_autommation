import { mkdir, writeFile } from 'node:fs/promises';
import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/errors.js';

const transport = env.SMTP_HOST && nodemailer.createTransport({
  host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_PORT === 465,
  // Fail in seconds, not minutes, when the server cannot be reached.
  connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
  auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
});

/** Without a mail server nothing may be reported as sent. Tests capture their mail instead. */
export const canSendMail = () => env.isTest || Boolean(transport);

/** Messages captured while testing. */
export const testOutbox = [];

/** Turns a mail server failure into something the person on screen can act on. The server's own words go to the log. */
export function mailProblem(err) {
  logger.error({ err }, 'Mail could not be sent');
  const reason = { EAUTH: 'the mail server refused the user name or password', ESOCKET: 'the mail server could not be reached', ECONNECTION: 'the mail server could not be reached', ETIMEDOUT: 'the mail server did not answer', EDNS: 'the mail server address was not found', EENVELOPE: 'the mail server refused the sender or recipient address' }[err.code] ?? 'the mail server reported a problem';
  return new AppError(502, 'MAIL_FAILED', `The email was not sent: ${reason}.`);
}

const PATIENCE_MS = 10_000;
/** For someone waiting at the screen: gives up after ten seconds, whatever the mail server is doing. */
export async function sendMailNow(message) {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('The mail server took too long.'), { code: 'ETIMEDOUT' })), PATIENCE_MS); });
  try { await Promise.race([sendMail(message), late]); } finally { clearTimeout(timer); }
}

export async function sendMail(message) {
  if (env.isTest) return void testOutbox.push(message);
  if (transport) return void (await transport.sendMail({ from: env.MAIL_FROM, ...message }));
  // Development without SMTP: write a file, because links must never reach the logs.
  const dir = new URL('../../.dev-mail/', import.meta.url);
  await mkdir(dir, { recursive: true });
  const name = `${Date.now()}-${message.to.replace(/[^\w.@-]/g, '_')}.txt`;
  await writeFile(new URL(name, dir), `To: ${message.to}\nSubject: ${message.subject}\n\n${message.text}`);
  logger.info(`Mail saved to backend/.dev-mail/${name}`);
}

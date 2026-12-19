import { mkdir, writeFile } from 'node:fs/promises';
import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

const transport = env.SMTP_HOST && nodemailer.createTransport({
  host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_PORT === 465,
  auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
});

/** Messages captured while testing. */
export const testOutbox = [];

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

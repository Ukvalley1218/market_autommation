import { createHmac } from 'node:crypto';
import { lookup } from 'node:dns';
import https from 'node:https';
import { BlockList, isIPv6 } from 'node:net';
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { mailProblem, sendMailNow } from '../../services/mailer.js';
import { decrypt, encrypt } from '../../services/secrets.js';
import { crud } from '../../utils/crud.js';
import { conflict } from '../../utils/errors.js';
import { ok } from '../../utils/http.js';
import { audit } from '../audit/audit.js';

const organization = { type: mongoose.ObjectId, ref: 'Organization', required: true };
export const Integration = mongoose.model('Integration', new mongoose.Schema({ organization, key: { type: String, required: true }, isActive: { type: Boolean, default: false }, config: mongoose.Mixed, secret: String }, { timestamps: true }).index({ organization: 1, key: 1 }, { unique: true }));
export const Webhook = mongoose.model('Webhook', new mongoose.Schema({ organization, name: { type: String, required: true }, url: { type: String, required: true }, secret: { type: String, required: true }, isActive: { type: Boolean, default: true } }, { timestamps: true, collection: 'webhookConfigurations' }));

/* Webhooks may only reach public addresses. The check runs on the address actually connected to, so DNS tricks do not help. */
const blocked = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) blocked.addSubnet(net, bits);
for (const [net, bits] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['64:ff9b::', 96]]) blocked.addSubnet(net, bits, 'ipv6');
export function isPrivateAddress(address) {
  const mapped = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i)?.[1];
  return mapped ? blocked.check(mapped) : blocked.check(address, isIPv6(address) ? 'ipv6' : 'ipv4');
}
const publicLookup = (host, options, done) => lookup(host, { ...options, all: true }, (err, found) => {
  if (err) return done(err);
  if (found.some((a) => isPrivateAddress(a.address))) return done(new Error('Private addresses are not allowed.'));
  return options.all ? done(null, found) : done(null, found[0].address, found[0].family);
});

export function postWebhook({ url, secret }, payload) {
  const body = JSON.stringify(payload);
  const target = new URL(url);
  if (isPrivateAddressLiteral(target.hostname)) return Promise.reject(new Error('Private addresses are not allowed.'));
  return new Promise((resolve, reject) => {
    const req = https.request(target, { method: 'POST', lookup: publicLookup, timeout: 10_000, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'x-signature-256': `sha256=${createHmac('sha256', decrypt(secret)).update(body).digest('hex')}` } }, (res) => {
      res.resume();
      if (res.statusCode >= 200 && res.statusCode < 300) resolve(); else reject(new Error(`The receiver answered ${res.statusCode}.`));
    });
    req.on('timeout', () => req.destroy(new Error('The receiver did not answer in time.'))).on('error', reject).end(body);
  });
}
// An address typed directly is never looked up, so it is checked here.
function isPrivateAddressLiteral(host) {
  const bare = host.replace(/^\[|\]$/g, '');
  try { return isPrivateAddress(bare); } catch { return false; }
}

/** WhatsApp Business Cloud API. Business-initiated messages must use an approved template with one text variable. */
export async function sendWhatsApp(organizationId, { to, text }) {
  const saved = await Integration.findOne({ organization: organizationId, key: 'whatsapp', isActive: true }).lean();
  if (!saved?.secret) throw new Error('WhatsApp is not connected.');
  const { phoneNumberId, templateName, language } = saved.config;
  const res = await fetch(`https://graph.facebook.com/v23.0/${phoneNumberId}/messages`, {
    method: 'POST', signal: AbortSignal.timeout(10_000), headers: { authorization: `Bearer ${decrypt(saved.secret)}`, 'content-type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: to.replace(/\D/g, ''), type: 'template', template: { name: templateName, language: { code: language }, components: [{ type: 'body', parameters: [{ type: 'text', text: text.replace(/\s+/g, ' ').slice(0, 1000) }] }] } }),
  });
  if (!res.ok) throw new Error(`WhatsApp answered ${res.status}.`);
}

export const integrationRoutes = Router();
integrationRoutes.use(authenticate);
integrationRoutes.get('/', requirePermission('integrations.view'), async (req, res) => {
  const whatsapp = await Integration.findOne({ organization: req.user.organization, key: 'whatsapp' }).lean();
  ok(res, {
    email: { isConnected: Boolean(env.SMTP_HOST), from: env.MAIL_FROM }, storage: { kind: env.STORAGE }, jobs: { kind: env.REDIS_URL ? 'BullMQ' : 'Built-in scheduler' },
    whatsapp: { isActive: whatsapp?.isActive ?? false, hasToken: Boolean(whatsapp?.secret), phoneNumberId: whatsapp?.config?.phoneNumberId ?? '', templateName: whatsapp?.config?.templateName ?? '', language: whatsapp?.config?.language ?? 'en' },
  });
});
integrationRoutes.put('/whatsapp', requirePermission('integrations.configure'), validate({ body: z.object({ isActive: z.boolean(), phoneNumberId: z.string().trim().regex(/^\d{5,30}$/, 'Enter the numeric phone number ID.'), templateName: z.string().trim().regex(/^[a-z0-9_]{1,100}$/, 'Use the template name as shown in Meta.'), language: z.string().trim().min(2).max(10), token: z.string().trim().max(1000).optional() }) }), async (req, res) => {
  const { token, isActive, ...config } = req.valid.body;
  await Integration.findOneAndUpdate({ organization: req.user.organization, key: 'whatsapp' }, { isActive, config, ...(token && { secret: encrypt(token) }) }, { upsert: true });
  await audit(req, { action: 'integration.updated', module: 'integrations', after: { key: 'whatsapp', isActive, ...config, tokenChanged: Boolean(token) } });
  ok(res, { saved: true });
});
integrationRoutes.post('/email/test', requirePermission('integrations.configure'), async (req, res) => {
  if (!env.SMTP_HOST && !env.isTest) throw conflict('No mail server is set. Fill in SMTP_HOST, SMTP_USER and SMTP_PASSWORD in the server’s environment, then restart it.');
  // Sent at once, not queued, so the answer says whether it really worked.
  try { await sendMailNow({ to: req.user.email, subject: 'Growth Valley test email', text: 'Email delivery works.' }); } catch (err) { throw mailProblem(err); }
  ok(res, { sent: true, to: req.user.email });
});
integrationRoutes.use('/webhooks', crud({
  Model: Webhook, module: 'integrations', permissions: { create: 'integrations.configure', edit: 'integrations.configure', remove: 'integrations.configure' }, remove: true,
  body: z.object({ name: z.string().trim().min(2, 'Enter a name.').max(80), url: z.url({ protocol: /^https$/, error: 'Enter an address that starts with https://' }), secret: z.string().min(16, 'Use at least 16 characters.').max(200), isActive: z.boolean().default(true) }),
  prepare: (v) => (v.secret ? { ...v, secret: encrypt(v.secret) } : v),
}));

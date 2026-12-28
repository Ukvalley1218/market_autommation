import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { crud, idParam, listPage } from '../../utils/crud.js';
import { conflict, notFound } from '../../utils/errors.js';
import { ok, pageQuery } from '../../utils/http.js';
import { CATEGORIES, CommunicationLog, DEFAULT_EMAIL, Notification, NotificationPreference, NotificationTemplate } from './notification.models.js';

const category = z.enum(Object.keys(CATEGORIES));
export const notificationRoutes = Router();
notificationRoutes.use(authenticate);

notificationRoutes.get('/', validate({ query: pageQuery.extend({ unread: z.enum(['true']).optional(), category: category.optional() }) }), async (req, res) => {
  const { page, pageSize, unread, category: only } = req.valid.query;
  const [[rows, meta], count] = await Promise.all([
    listPage(Notification, { user: req.user._id, ...(unread && { readAt: null }), ...(only && { category: only }) }, { page, pageSize, sort: '-createdAt' }, [], '-dedupeKey'),
    Notification.countDocuments({ user: req.user._id, readAt: null }),
  ]);
  ok(res, rows, { ...meta, unread: count });
});
notificationRoutes.post('/read-all', async (req, res) => { const r = await Notification.updateMany({ user: req.user._id, readAt: null }, { readAt: new Date() }); ok(res, { read: r.modifiedCount }); });
notificationRoutes.post('/:id/read', validate({ ...idParam, body: z.object({ read: z.boolean().default(true) }) }), async (req, res) => {
  const r = await Notification.updateOne({ _id: req.valid.params.id, user: req.user._id }, { readAt: req.valid.body.read ? new Date() : null });
  if (!r.matchedCount) throw notFound('Notification');
  ok(res, { read: req.valid.body.read });
});
notificationRoutes.get('/preferences', async (req, res) => {
  const saved = (await NotificationPreference.findOne({ user: req.user._id }).lean()) ?? { off: [], email: DEFAULT_EMAIL };
  ok(res, Object.entries(CATEGORIES).map(([key, label]) => ({ key, label, inApp: !saved.off.includes(key), email: saved.email.includes(key) })));
});
notificationRoutes.put('/preferences', validate({ body: z.object({ preferences: z.array(z.object({ key: category, inApp: z.boolean(), email: z.boolean() })) }) }), async (req, res) => {
  const { preferences } = req.valid.body;
  await NotificationPreference.findOneAndUpdate({ user: req.user._id }, { organization: req.user.organization, off: preferences.filter((p) => !p.inApp).map((p) => p.key), email: preferences.filter((p) => p.email).map((p) => p.key) }, { upsert: true });
  ok(res, { saved: true });
});

export const communicationRoutes = crud({
  Model: CommunicationLog, module: 'communication', search: ['to', 'subject'], sort: '-createdAt', select: '-payload -dedupeKey', filters: { status: z.enum(['queued', 'sending', 'sent', 'failed']), channel: z.enum(['email', 'whatsapp', 'webhook']) },
  extend: (router) => router.post('/:id/retry', requirePermission('communication.configure'), validate(idParam), async (req, res) => {
    const r = await CommunicationLog.updateOne({ _id: req.valid.params.id, organization: req.user.organization, status: 'failed' }, { status: 'queued', attempts: 0, nextAttemptAt: new Date(), error: null });
    if (!r.matchedCount) throw conflict('Only failed messages can be sent again.');
    ok(res, { queued: true });
  }),
});
export const notificationTemplateRoutes = crud({
  Model: NotificationTemplate, module: 'communication', body: z.object({ subject: z.string().trim().min(1, 'Enter a subject.').max(200), body: z.string().trim().min(1, 'Enter the message.').max(5000) }), permissions: { create: 'communication.unavailable', edit: 'communication.configure' },
});

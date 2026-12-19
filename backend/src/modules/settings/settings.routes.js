import { Router } from 'express';
import { z } from 'zod';
import { databaseReady } from '../../config/db.js';
import { env } from '../../config/env.js';
import { jobStatus } from '../../jobs/jobs.js';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { ok, objectId, pageMeta, pageQuery, escapeRegex } from '../../utils/http.js';
import { present } from '../../utils/present.js';
import { addDays, startOfDay } from '../../utils/time.js';
import { assertVersion } from '../../utils/crud.js';
import { audit, AuditLog } from '../audit/audit.js';
import { CommunicationLog } from '../notifications/notification.models.js';
import { Organization } from '../organization/organization.models.js';
import { Project, RUNNING_STATUSES } from '../projects/project.model.js';
import { inTransaction, settle } from '../tasks/task.service.js';

const isZone = (tz) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } };
export const settingsRoutes = Router();
settingsRoutes.use(authenticate);
/** What every signed-in page needs: zone, working week, upload limits. No permission required. */
settingsRoutes.get('/basics', async (req, res) => { const { name, timeZone, workingDays, uploads, dailyCapacityMinutes, requireStageSignOff } = await Organization.findById(req.user.organization).lean(); ok(res, { name, timeZone, workingDays, uploads, dailyCapacityMinutes, requireStageSignOff }); });
settingsRoutes.get('/', requirePermission('settings.view'), async (req, res) => ok(res, present(await Organization.findById(req.user.organization).lean())));
const body = z.object({
  name: z.string().trim().min(2, 'Enter a name.').max(100), timeZone: z.string().refine(isZone, 'Choose a valid time zone.'), workingDays: z.array(z.number().int().min(0).max(6)).min(1, 'Choose at least one working day.').max(7), dailyCapacityMinutes: z.number().int().min(30).max(1440), requireStageSignOff: z.boolean(),
  uploads: z.object({ maxFilesPerTask: z.number().int().min(1).max(500), maxFileMiB: z.number().int().min(1).max(1024), maxSvgMiB: z.number().int().min(1).max(20), allowOffice: z.boolean() }),
  escalation: z.object({ isActive: z.boolean(), overdueDays: z.number().int().min(1).max(60), reviewHours: z.number().int().min(1).max(720), blockedDays: z.number().int().min(1).max(60), capacityPercent: z.number().int().min(50).max(500), recipients: z.array(z.enum(['assignee', 'checker', 'manager', 'operations'])) }),
  features: z.object({ whatsapp: z.boolean(), webhooks: z.boolean(), automation: z.boolean() }),
}).partial().extend({ version: z.number().int().optional() });
/** Stages finished before sign-off was required count as signed off, so running projects carry on. */
async function applySignOffPolicy(org) {
  const projects = { organization: org._id, status: { $in: [...RUNNING_STATUSES, 'on_hold'] } };
  if (org.requireStageSignOff) await Project.updateMany(projects, { $set: { 'stages.$[done].signedOffAt': new Date() } }, { arrayFilters: [{ 'done.clearedAt': { $exists: true, $ne: null }, 'done.signedOffAt': null }] });
  for (const id of await Project.distinct('_id', projects)) await inTransaction((session, emit) => settle(id, session, emit));
}
settingsRoutes.patch('/', requirePermission('settings.configure'), validate({ body }), async (req, res) => {
  const { version, ...values } = req.valid.body;
  const org = await Organization.findById(req.user.organization);
  assertVersion(org, version);
  const before = Object.fromEntries(Object.keys(values).map((k) => [k, org.toObject()[k]]));
  const signOffChanged = values.requireStageSignOff !== undefined && values.requireStageSignOff !== org.requireStageSignOff;
  org.set(values);
  org.increment();
  await org.save();
  if (signOffChanged) await applySignOffPolicy(org);
  await audit(req, { action: 'settings.updated', module: 'settings', recordId: org._id, before, after: values });
  ok(res, present(org));
});
settingsRoutes.get('/system', requirePermission('settings.view'), async (req, res) => {
  const [jobs, queued, failed] = await Promise.all([jobStatus(), CommunicationLog.countDocuments({ organization: req.user.organization, status: 'queued' }), CommunicationLog.countDocuments({ organization: req.user.organization, status: 'failed' })]);
  ok(res, { database: databaseReady(), environment: env.NODE_ENV, uptimeSeconds: Math.round(process.uptime()), jobs: jobs.map((j) => ({ name: j._id, lastRunAt: j.lastRunAt, lastError: j.lastError, ms: j.ms })), messages: { queued, failed } });
});

export const auditRoutes = Router();
auditRoutes.use(authenticate);
auditRoutes.get('/', requirePermission('audit.view'), validate({ query: pageQuery.extend({ module: z.string().max(40).optional(), actor: objectId.optional(), search: z.string().trim().max(100).optional(), from: z.iso.date().optional(), to: z.iso.date().optional() }) }), async (req, res) => {
  const { page, pageSize, module, actor, search, from, to } = req.valid.query;
  const { timeZone } = await Organization.findById(req.user.organization).lean();
  const filter = { organization: req.user.organization, ...(module && { module }), ...(actor && { actor }), ...(search && { action: { $regex: escapeRegex(search), $options: 'i' } }), ...((from || to) && { createdAt: { ...(from && { $gte: startOfDay(from, timeZone) }), ...(to && { $lt: startOfDay(addDays(to, 1), timeZone) }) } }) };
  const [rows, total, modules] = await Promise.all([AuditLog.find(filter).sort('-createdAt').skip((page - 1) * pageSize).limit(pageSize).populate('actor', 'name').lean(), AuditLog.countDocuments(filter), AuditLog.distinct('module', { organization: req.user.organization })]);
  ok(res, present(rows), { ...pageMeta({ page, pageSize }, total), modules });
});

import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { accessFor, orgClock } from '../services/access.js';
import { drainEvents, publish } from '../services/events.js';
import { canSendMail, sendMail } from '../services/mailer.js';
import { storage } from '../services/storage.js';
import { addDays, atHour, startOfDay, weekday } from '../utils/time.js';
import { Client } from '../modules/clients/client.model.js';
import { projectCards } from '../modules/dashboard/projectCards.js';
import { Attachment } from '../modules/documents/attachment.model.js';
import { postWebhook, sendWhatsApp, Webhook } from '../modules/integrations/integration.js';
import { Meeting } from '../modules/meetings/meeting.model.js';
import { CommunicationLog } from '../modules/notifications/notification.models.js';
import { usersWithRole } from '../modules/notifications/handlers.js';
import { notify, queueMessage, renderTemplate, usersOf } from '../modules/notifications/notify.js';
import { Employee, Leave, Organization } from '../modules/organization/organization.models.js';
import { Project, RUNNING_STATUSES } from '../modules/projects/project.model.js';
import { generateRecurring } from '../modules/recurring/recurring.js';
import { PENDING_STATUSES, Task } from '../modules/tasks/task.model.js';
import { workload } from '../modules/workload/workload.service.js';

/** Remembers what a scan already reported, so each fact is announced once. */
const Mark = mongoose.model('ScanMark', new mongoose.Schema({ key: { type: String, required: true, unique: true }, createdAt: { type: Date, default: Date.now, expires: 120 * 86_400 } }, { collection: 'scanMarks' }));
async function firstTime(key) { try { await Mark.create({ key }); return true; } catch (err) { if (err.code === 11000) return false; throw err; } }

const MAX_ATTEMPTS = 5;
const STALE_MS = 3 * 86_400_000;
/** Sends queued messages. Each is claimed before sending, so two workers never send the same one. */
export async function deliverMessages() {
  // A message left in "sending" by a stopped process is retried after ten minutes.
  await CommunicationLog.updateMany({ status: 'sending', updatedAt: { $lt: new Date(Date.now() - 600_000) } }, { status: 'queued' });
  // After a long time without a mail server, old reminders are not sent all at once. They can still be sent again by hand.
  await CommunicationLog.updateMany({ status: 'queued', nextAttemptAt: { $lt: new Date(Date.now() - STALE_MS) } }, { status: 'failed', error: 'Not sent within three days.' });
  // Without a mail server, email stays queued for a process that has one and shares this database.
  const channels = canSendMail() ? {} : { channel: { $ne: 'email' } };
  for (let i = 0; i < 100; i += 1) {
    const message = await CommunicationLog.findOneAndUpdate({ status: 'queued', nextAttemptAt: { $lte: new Date() }, ...channels }, { status: 'sending', $inc: { attempts: 1 } }, { sort: 'nextAttemptAt', returnDocument: 'after' });
    if (!message) return i;
    try {
      if (message.channel === 'email') await sendMail({ to: message.to, subject: message.subject, text: message.text });
      else if (message.channel === 'whatsapp') await sendWhatsApp(message.organization, message);
      else { const hook = await Webhook.findOne({ _id: message.webhook, isActive: true }).lean(); if (!hook) throw new Error('The webhook was removed or turned off.'); await postWebhook(hook, { id: message._id, ...message.payload }); }
      message.set({ status: 'sent', sentAt: new Date(), error: undefined });
    } catch (err) {
      message.set({ status: message.attempts >= MAX_ATTEMPTS ? 'failed' : 'queued', error: err.message.slice(0, 300), nextAttemptAt: new Date(Date.now() + 60_000 * 2 ** message.attempts) });
    }
    await message.save();
  }
  return 100;
}

const eachOrganization = async (work) => { for (const { _id } of await Organization.find().select('_id').lean()) await work(await orgClock(_id)); };
const runningProjects = (organization) => Project.find({ organization, status: { $in: RUNNING_STATUSES } }).lean();

/** Reports work that became overdue, reviews that wait too long, blocked work and overload; escalates by the organisation's rules. */
export async function scanDeadlines() {
  await eachOrganization(async ({ org, now, today, todayKey, calendar }) => {
    const projects = new Map((await runningProjects(org._id)).map((p) => [String(p._id), p]));
    const ids = [...projects.values()].map((p) => p._id);
    const base = { organization: org._id, project: { $in: ids }, isCard: true };
    const rules = org.escalation;
    const escalate = async (task, key, title) => {
      if (!rules.isActive || !(await firstTime(key))) return;
      const project = projects.get(String(task.project));
      const to = [rules.recipients.includes('assignee') && task.assignee, rules.recipients.includes('checker') && task.checker, rules.recipients.includes('manager') && project.projectManager];
      const users = [...(await usersOf(to)), ...(rules.recipients.includes('operations') ? await usersWithRole(org._id, ['OD']) : [])];
      await notify({ organization: org._id, users, category: 'escalations', title, body: project.name, link: `/tasks/${task._id}`, dedupeKey: key });
    };
    const tomorrow = startOfDay(addDays(todayKey, 1), org.timeZone);
    const working = ['assigned', 'in_progress', 'changes_required'];
    for (const t of await Task.find({ ...base, status: { $in: working }, dueDate: { $gte: today, $lt: tomorrow } }).lean()) await notify({ organization: org._id, users: await usersOf([t.assignee]), category: 'deadlines', title: `Due today: ${t.title}`, body: projects.get(String(t.project)).name, link: `/tasks/${t._id}`, dedupeKey: `due:${t._id}:${+t.dueDate}` });
    for (const t of await Task.find({ ...base, status: { $in: PENDING_STATUSES.filter((s) => s !== 'waiting') }, dueDate: { $lt: today } }).lean()) {
      const stamp = `${t._id}:${+t.dueDate}`;
      if (await firstTime(`overdue:${stamp}`)) {
        await notify({ organization: org._id, users: await usersOf([t.assignee]), category: 'deadlines', title: `Overdue: ${t.title}`, body: projects.get(String(t.project)).name, link: `/tasks/${t._id}`, dedupeKey: `overdue:${stamp}` });
        publish({ id: `overdue:${stamp}`, type: 'task.overdue', organization: org._id, project: t.project, task: t._id });
      }
      if (today - t.dueDate >= (rules.overdueDays - 1) * 86_400_000) await escalate(t, `escalate:overdue:${stamp}`, `Escalated, overdue: ${t.title}`);
    }
    for (const t of await Task.find({ ...base, status: 'submitted', submittedAt: { $lt: new Date(now - rules.reviewHours * 3_600_000) } }).lean()) {
      if (await firstTime(`review:${t._id}:${+t.submittedAt}`)) publish({ id: `review:${t._id}:${+t.submittedAt}`, type: 'review.overdue', organization: org._id, project: t.project, task: t._id });
      await escalate(t, `escalate:review:${t._id}:${+t.submittedAt}`, `Review waiting too long: ${t.title}`);
    }
    for (const t of await Task.find({ ...base, status: 'waiting', plannedStartDate: { $lt: new Date(now - rules.blockedDays * 86_400_000) } }).lean()) await escalate(t, `escalate:blocked:${t._id}:${+t.plannedStartDate}`, `Still blocked: ${t.title}`);
    for (const p of projects.values()) for (const s of p.stages) if (!s.clearedAt && s.plannedEnd < today && s.order === p.currentStage?.order && rules.isActive) await notify({ organization: org._id, users: [...(await usersOf([p.projectManager])), ...(await usersWithRole(org._id, ['OD']))], category: 'escalations', title: `Stage running late: ${s.title}`, body: p.name, link: `/projects/${p._id}`, dedupeKey: `stage-late:${p._id}:${s.order}:${+s.plannedEnd}` });
    if (rules.isActive) {
      const { people } = await workload({ organization: org._id }, { org, todayKey, calendar });
      for (const p of people.filter((x) => x.capacity && x.utilization > rules.capacityPercent)) await notify({ organization: org._id, users: await usersWithRole(org._id, ['OD']), category: 'escalations', title: `${p.name} is at ${p.utilization}% of capacity`, body: 'Next 5 working days', link: '/workload', dedupeKey: `capacity:${p.id}:${addDays(todayKey, -((weekday(todayKey) + 6) % 7))}` });
    }
  });
}

/** Keeps each person's availability in step with their approved leave. */
export async function syncAvailability() {
  await eachOrganization(async ({ org, todayKey }) => {
    const away = await Leave.find({ organization: org._id, status: 'approved', from: { $lte: todayKey }, to: { $gte: todayKey } }).lean();
    for (const l of away) {
      const changed = await Employee.updateOne({ _id: l.employee, availability: 'available' }, { availability: l.type === 'leave' ? 'on_leave' : 'unavailable' });
      if (changed.modifiedCount) publish({ id: `away:${l._id}`, type: 'employee.unavailable', organization: org._id, employee: l.employee });
    }
    const ended = await Leave.distinct('employee', { organization: org._id, status: { $in: ['approved', 'cancelled'] }, $or: [{ to: { $lt: todayKey } }, { status: 'cancelled' }] });
    await Employee.updateMany({ _id: { $in: ended, $nin: away.map((l) => l.employee) }, availability: { $ne: 'available' } }, { availability: 'available' });
  });
}

export async function remindMeetings() {
  const soon = await Meeting.find({ status: 'scheduled', startsAt: { $gt: new Date(), $lt: new Date(Date.now() + 30 * 60_000) } }).populate('project', 'name projectManager').lean();
  for (const m of soon) await notify({ organization: m.organization, users: await usersOf([...(m.participants ?? []), m.organizer, m.project?.projectManager]), category: 'meetings', title: `Starting soon: ${m.title}`, body: m.project?.name, link: '/meetings', dedupeKey: `meeting:${m._id}:${+m.startsAt}` });
}

/** Daily manager summaries, and on Mondays the management summary and opted-in client reports. Sent once, after 8 in the morning. */
export async function sendSummaries() {
  await eachOrganization(async (clock) => {
    const { org, now, todayKey, today, calendar } = clock;
    if (now < atHour(todayKey, 8, org.timeZone) || !calendar.workingDays.includes(weekday(todayKey)) || calendar.holidays.has(todayKey)) return;
    const managers = await Project.distinct('projectManager', { organization: org._id, status: { $in: RUNNING_STATUSES } });
    for (const manager of managers) {
      const key = `digest:${manager}:${todayKey}`;
      if (!(await firstTime(key))) continue;
      const projects = await Project.distinct('_id', { projectManager: manager, status: { $in: RUNNING_STATUSES } });
      const count = (filter) => Task.countDocuments({ project: { $in: projects }, isCard: true, ...filter });
      const [ready, reviews, approved, overdue] = await Promise.all([count({ status: 'ready' }), count({ status: 'submitted' }), count({ status: 'checker_approved' }), count({ status: { $in: PENDING_STATUSES }, dueDate: { $lt: today } })]);
      await notify({ organization: org._id, users: await usersOf([manager]), category: 'digest', title: 'Your projects today', body: `${ready} ready to assign, ${reviews} in review, ${approved} to mark done, ${overdue} overdue`, link: '/', dedupeKey: key, template: { key: 'manager_digest', values: { date: todayKey, ready, reviews, approved, overdue } } });
    }
    if (weekday(todayKey) !== 1 || !(await firstTime(`weekly:${org._id}:${todayKey}`))) return;
    const { project } = await accessFor({ user: { organization: org._id }, scope: 'organization' });
    const cards = await projectCards({ ...project, status: { $in: RUNNING_STATUSES } }, clock, {});
    const since = new Date(now - 7 * 86_400_000);
    const done = (filter) => Task.countDocuments({ organization: org._id, isCard: true, status: 'completed', completedAt: { $gte: since }, ...filter });
    const values = { date: todayKey, projects: cards.length, offTrack: cards.filter((p) => p.health === 'off_track').length, completed: await done({}), overdue: cards.reduce((a, p) => a + p.overdue, 0) };
    await notify({ organization: org._id, users: await usersWithRole(org._id, ['FND', 'OD']), category: 'digest', title: 'Weekly summary', body: `${values.projects} active projects, ${values.offTrack} off track, ${values.completed} tasks completed`, link: '/reports', dedupeKey: `weekly:${todayKey}`, template: { key: 'weekly_summary', values } });
    for (const p of cards) {
      const client = await Client.findById(p.clientId).lean();
      if (!client?.weeklyReport || !client.email || client.isDemo) continue;
      await queueMessage({ organization: org._id, channel: 'email', to: client.email, project: p.id, client: client._id, dedupeKey: `client:${p.id}:${todayKey}`, ...(await renderTemplate(org._id, 'client_report', { name: client.contactPerson || client.companyName, project: p.name, completion: p.completion, stage: p.stage?.name ?? '', completed: await done({ project: p.id }), organization: org.name })) });
    }
  });
}

/** Removes unfinished uploads after a day and deleted files after 30 days. */
export async function cleanFiles() {
  const old = (days) => ({ $lt: new Date(Date.now() - days * 86_400_000) });
  for (const f of await Attachment.find({ $or: [{ status: 'pending', createdAt: old(1) }, { status: 'deleted', updatedAt: old(30) }] }).limit(500)) { await storage.remove(f.storageKey); await f.deleteOne(); }
}

const minute = 60_000;
export const JOBS = {
  'deliver-messages': { run: deliverMessages, every: minute / 2 }, 'generate-recurring': { run: generateRecurring, every: 10 * minute }, 'scan-deadlines': { run: scanDeadlines, every: 5 * minute },
  'sync-availability': { run: syncAvailability, every: 10 * minute }, 'remind-meetings': { run: remindMeetings, every: 5 * minute }, 'send-summaries': { run: sendSummaries, every: 10 * minute }, 'clean-files': { run: cleanFiles, every: 360 * minute },
};

const Lease = mongoose.model('JobLease', new mongoose.Schema({ _id: String, until: Date, lastRunAt: Date, lastError: String, ms: Number }, { collection: 'jobLeases' }));
export const jobStatus = () => Lease.find().sort('_id').lean();
async function runOnce(name) {
  const now = new Date();
  // Only one process holds a job at a time; the lease runs out if that process stops.
  try { if (!(await Lease.findOneAndUpdate({ _id: name, until: { $lte: now } }, { until: new Date(+now + 10 * minute) }, { upsert: true, setDefaultsOnInsert: true, returnDocument: 'after' }))) return; } catch (err) { if (err.code === 11000) return; throw err; }
  let lastError = null;
  try { await JOBS[name].run(); } catch (err) { lastError = err.message; logger.error({ err, job: name }, 'Job failed'); }
  await Lease.updateOne({ _id: name }, { until: new Date(), lastRunAt: now, lastError, ms: Date.now() - now });
}

/** Runs every job once, for hosting without a long-running process. Messages go last, so they include what the other jobs queued. */
export async function runAllJobs() {
  for (const name of Object.keys(JOBS)) if (name !== 'deliver-messages') await runOnce(name);
  await drainEvents();
  await runOnce('deliver-messages');
}

/** Starts the schedule: BullMQ when REDIS_URL is set, otherwise timers in this process. Returns a stop function. */
export async function startJobs() {
  await Lease.updateMany({ until: { $gt: new Date(Date.now() + 10 * minute) } }, { until: new Date() });
  if (env.REDIS_URL) {
    const { Queue, Worker } = await import('bullmq');
    const url = new URL(env.REDIS_URL);
    const connection = { host: url.hostname, port: Number(url.port || 6379), username: url.username || undefined, password: url.password ? decodeURIComponent(url.password) : undefined, tls: url.protocol === 'rediss:' ? {} : undefined, maxRetriesPerRequest: null };
    const queue = new Queue('growth-valley', { connection });
    for (const [name, { every }] of Object.entries(JOBS)) await queue.upsertJobScheduler(name, { every }, { name, opts: { removeOnComplete: 50, removeOnFail: 200 } });
    const worker = new Worker('growth-valley', (job) => runOnce(job.name), { connection, concurrency: 3 });
    worker.on('error', (err) => logger.error({ err }, 'Queue connection problem'));
    return async () => { await worker.close(); await queue.close(); };
  }
  const active = new Set();
  const launch = (name) => { if (active.has(name)) return; active.add(name); runOnce(name).catch((err) => logger.error({ err, job: name }, 'Job failed')).finally(() => active.delete(name)); };
  const timers = Object.entries(JOBS).map(([name, { every }], i) => { setTimeout(() => launch(name), 2000 + i * 500).unref(); return setInterval(() => launch(name), every); });
  return async () => { timers.forEach(clearInterval); for (let i = 0; i < 50 && active.size; i += 1) await new Promise((r) => { setTimeout(r, 100); }); };
}

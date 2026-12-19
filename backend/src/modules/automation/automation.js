import mongoose from 'mongoose';
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { onEvent } from '../../services/events.js';
import { crud, idParam } from '../../utils/crud.js';
import { notFound } from '../../utils/errors.js';
import { objectId, ok, pageMeta, pageQuery } from '../../utils/http.js';
import { present } from '../../utils/present.js';
import { dayKey, addDays } from '../../utils/time.js';
import { Webhook } from '../integrations/integration.js';
import { usersWithRole } from '../notifications/handlers.js';
import { fill, notify, queueMessage, usersOf } from '../notifications/notify.js';
import { Employee, Organization } from '../organization/organization.models.js';
import { Project } from '../projects/project.model.js';
import { Task } from '../tasks/task.model.js';
import { createAdhoc } from '../tasks/task.routes.js';
import { perform } from '../tasks/task.service.js';

const { ObjectId } = mongoose;
export const TRIGGERS = {
  'project.created': 'Project created', 'client.handed_over': 'Client handed over', 'dependency.completed': 'Tasks became ready', 'stage.completed': 'Stage finished',
  'task.assign': 'Task assigned', 'task.start': 'Task started', 'task.submit': 'Task submitted', 'task.approve': 'Task approved', 'task.complete': 'Task completed', 'task.skip': 'Task skipped',
  'task.overdue': 'Task overdue', 'review.overdue': 'Review overdue', 'employee.unavailable': 'Employee unavailable', 'recurring.created': 'Recurring task created',
};
export const FIELDS = { project: 'Project', pod: 'Pod', status: 'Task status', priority: 'Priority', workstream: 'Workstream', executionRole: 'Execution role', assignee: 'Assigned to', estimatedMinutes: 'Estimated minutes', overdueDays: 'Days overdue' };
export const ACTION_TYPES = ['notify', 'assign_task', 'create_task', 'email', 'whatsapp', 'webhook'];
const RECIPIENTS = ['assignee', 'checker', 'manager', 'operations', 'founders'];

const ruleSchema = new mongoose.Schema({
  organization: { type: ObjectId, ref: 'Organization', required: true }, name: { type: String, required: true }, description: String, isActive: { type: Boolean, default: false }, trigger: { type: String, enum: Object.keys(TRIGGERS), required: true },
  conditions: [{ _id: false, field: String, operator: { type: String, enum: ['is', 'is_not', 'more_than', 'less_than'] }, value: String }], actions: [mongoose.Mixed],
}, { timestamps: true, collection: 'automationRules' });
ruleSchema.index({ organization: 1, trigger: 1, isActive: 1 });
export const AutomationRule = mongoose.model('AutomationRule', ruleSchema);

const runSchema = new mongoose.Schema({
  organization: { type: ObjectId, required: true }, rule: { type: ObjectId, ref: 'AutomationRule', required: true }, event: { type: String, required: true }, trigger: String, task: { type: ObjectId, ref: 'Task' }, project: { type: ObjectId, ref: 'Project' },
  status: { type: String, enum: ['running', 'succeeded', 'failed'], default: 'running' }, results: [mongoose.Mixed], attempts: { type: Number, default: 1 },
}, { timestamps: true, collection: 'automationExecutions' });
// One run per rule and event, however often the event is seen.
runSchema.index({ rule: 1, event: 1 }, { unique: true });
runSchema.index({ organization: 1, createdAt: -1 });
export const AutomationRun = mongoose.model('AutomationRun', runSchema);

export function matches(conditions, facts) {
  return conditions.every(({ field, operator, value }) => {
    const actual = facts[field];
    if (operator === 'is') return String(actual ?? '') === value;
    if (operator === 'is_not') return String(actual ?? '') !== value;
    return actual != null && (operator === 'more_than' ? Number(actual) > Number(value) : Number(actual) < Number(value));
  });
}

async function factsFor(event) {
  const [task, project] = await Promise.all([event.task && Task.findById(event.task).populate('assignee checker', 'name phone').lean(), event.project && Project.findById(event.project).populate('projectManager', 'name').lean()]);
  return {
    task, projectDoc: project, project: project && String(project._id), pod: project && String(project.pod), status: task?.status, priority: task?.priority, workstream: task?.workstream, executionRole: task?.executionRole,
    assignee: task?.assignee && String(task.assignee._id), estimatedMinutes: task?.estimatedMinutes, overdueDays: task?.dueDate && task.dueDate < new Date() ? Math.floor((Date.now() - task.dueDate) / 86_400_000) : 0,
  };
}

async function recipients(names, organization, facts) {
  const users = [];
  for (const name of names) {
    if (name === 'assignee') users.push(...(await usersOf([facts.task?.assignee?._id])));
    if (name === 'checker') users.push(...(await usersOf([facts.task?.checker?._id])));
    if (name === 'manager') users.push(...(await usersOf([facts.projectDoc?.projectManager?._id])));
    if (name === 'operations') users.push(...(await usersWithRole(organization, ['OD'])));
    if (name === 'founders') users.push(...(await usersWithRole(organization, ['FND'])));
  }
  return users;
}

/** Runs one action. Task changes go through the same engine as a person's, so no rule can be bypassed (BR-029). */
async function runAction(action, event, facts, key) {
  const { organization } = event;
  const values = { task: facts.task?.title, project: facts.projectDoc?.name, assignee: facts.task?.assignee?.name, status: facts.task?.status, manager: facts.projectDoc?.projectManager?.name };
  const text = fill(action.message ?? '', values);
  const link = event.task ? `/tasks/${event.task}` : event.project ? `/projects/${event.project}` : '/';
  // Acts with the project manager's own role: exactly what they could do by hand.
  const asManager = async () => ({ automated: true, user: { organization, employee: { _id: facts.projectDoc.projectManager._id } }, permissions: { 'tasks.assign': 'projects', 'tasks.create': 'projects' } });
  if (action.type === 'notify') { await notify({ organization, users: await recipients(action.to, organization, facts), category: 'escalations', title: text, link, dedupeKey: key }); return 'Notified'; }
  if (action.type === 'assign_task') {
    if (facts.task?.status !== 'ready') return 'Nothing to assign: the task is not ready';
    await perform(await asManager(), event.task, 'assign'); return 'Assigned';
  }
  if (action.type === 'create_task') {
    if (!facts.projectDoc) return 'Nothing created: there is no project';
    const { timeZone } = await Organization.findById(organization).lean();
    const card = await createAdhoc(await asManager(), { project: facts.projectDoc._id, title: fill(action.title, values), assignee: action.assignee, checker: action.checker, priority: 'medium', dueDate: addDays(dayKey(new Date(), timeZone), action.dueInDays), subtasks: [], dependsOn: [], labels: ['Automation'] });
    return `Created ${card.code}`;
  }
  if (action.type === 'email') return (await queueMessage({ organization, channel: 'email', to: action.address, subject: fill(action.subject, values), text, project: event.project, dedupeKey: key })) ? 'Email queued' : 'Already sent';
  if (action.type === 'whatsapp') {
    const phone = (await Employee.findById(facts.task?.assignee?._id).lean())?.phone;
    if (!phone) return 'Not sent: the person has no phone number';
    await queueMessage({ organization, channel: 'whatsapp', to: phone, text, project: event.project, dedupeKey: key }); return 'WhatsApp queued';
  }
  const hook = await Webhook.findOne({ _id: action.webhook, organization, isActive: true }).lean();
  if (!hook) return 'Not sent: the webhook is turned off or was removed';
  await queueMessage({ organization, channel: 'webhook', to: hook.name, webhook: hook._id, project: event.project, dedupeKey: key, payload: { event: event.type, at: new Date(), task: facts.task && { id: facts.task._id, code: facts.task.code, title: facts.task.title, status: facts.task.status }, project: facts.projectDoc && { id: facts.projectDoc._id, name: facts.projectDoc.name } } });
  return 'Webhook queued';
}

async function execute(rule, event, facts, run) {
  const results = [...(run.results ?? [])];
  for (const [i, action] of rule.actions.entries()) {
    if (results[i]?.ok) continue;
    try { results[i] = { type: action.type, ok: true, message: await runAction(action, event, facts, `rule:${rule._id}:${event.id}:${i}`) }; } catch (err) { results[i] = { type: action.type, ok: false, message: err.message }; }
  }
  await AutomationRun.updateOne({ _id: run._id }, { results, status: results.every((r) => r.ok) ? 'succeeded' : 'failed' });
}

onEvent(async (event) => {
  // What a rule does never sets off another rule, so rules cannot loop.
  if (event.automated || !(event.type in TRIGGERS)) return;
  const rules = await AutomationRule.find({ organization: event.organization, trigger: event.type, isActive: true }).lean();
  if (!rules.length || !(await Organization.findById(event.organization).lean()).features.automation) return;
  // "Tasks became ready" carries several tasks; rules see them one at a time.
  const events = event.tasks ? event.tasks.map((task) => ({ ...event, id: `${event.id}:${task}`, task })) : [event];
  for (const one of events) {
    const facts = await factsFor(one);
    for (const rule of rules.filter((r) => matches(r.conditions, facts))) {
      try {
        const run = await AutomationRun.create({ organization: one.organization, rule: rule._id, event: one.id, trigger: one.type, task: one.task, project: one.project });
        await execute(rule, one, facts, run);
      } catch (err) { if (err.code !== 11000) throw err; }
    }
  }
});

const message = z.string().trim().min(1, 'Write the message.').max(500);
const action = z.discriminatedUnion('type', [
  z.object({ type: z.literal('notify'), to: z.array(z.enum(RECIPIENTS)).min(1, 'Choose who to notify.'), message }),
  z.object({ type: z.literal('assign_task') }),
  z.object({ type: z.literal('create_task'), title: z.string().trim().min(2, 'Enter a title.').max(200), assignee: objectId, checker: objectId, dueInDays: z.number().int().min(0).max(365) }),
  z.object({ type: z.literal('email'), address: z.email('Enter a valid email address.'), subject: z.string().trim().min(1, 'Enter a subject.').max(200), message }),
  z.object({ type: z.literal('whatsapp'), message }),
  z.object({ type: z.literal('webhook'), webhook: objectId }),
]);
const body = z.object({
  name: z.string().trim().min(2, 'Enter a name.').max(100), description: z.string().trim().max(500).optional(), isActive: z.boolean().default(false), trigger: z.enum(Object.keys(TRIGGERS)),
  conditions: z.array(z.object({ field: z.enum(Object.keys(FIELDS)), operator: z.enum(['is', 'is_not', 'more_than', 'less_than']), value: z.string().trim().min(1, 'Enter a value.').max(200) })).max(10).default([]), actions: z.array(action).min(1, 'Add at least one action.').max(10),
});

export const automationRoutes = Router();
automationRoutes.use(authenticate);
automationRoutes.get('/options', requirePermission('automation.view'), async (req, res) => ok(res, { triggers: TRIGGERS, fields: FIELDS, recipients: RECIPIENTS, webhooks: present(await Webhook.find({ organization: req.user.organization, isActive: true }).select('name').lean()) }));
automationRoutes.get('/runs', requirePermission('automation.view'), validate({ query: pageQuery.extend({ rule: objectId.optional(), status: z.enum(['running', 'succeeded', 'failed']).optional() }) }), async (req, res) => {
  const { page, pageSize, ...equal } = req.valid.query;
  const filter = { organization: req.user.organization, ...Object.fromEntries(Object.entries(equal).filter(([, v]) => v)) };
  const [rows, total] = await Promise.all([AutomationRun.find(filter).sort('-createdAt').skip((page - 1) * pageSize).limit(pageSize).populate('rule', 'name').populate('task', 'title code').populate('project', 'name').lean(), AutomationRun.countDocuments(filter)]);
  ok(res, present(rows), pageMeta({ page, pageSize }, total));
});
automationRoutes.post('/runs/:id/retry', requirePermission('automation.configure'), validate(idParam), async (req, res) => {
  const run = await AutomationRun.findOneAndUpdate({ _id: req.valid.params.id, organization: req.user.organization, status: 'failed' }, { status: 'running', $inc: { attempts: 1 } }).lean();
  const rule = run && (await AutomationRule.findById(run.rule).lean());
  if (!rule) throw notFound('Failed run');
  const event = { id: run.event, type: run.trigger, organization: run.organization, task: run.task, project: run.project };
  await execute(rule, event, await factsFor(event), run);
  ok(res, present(await AutomationRun.findById(run._id).lean()));
});
/** Dry run: shows whether a rule would act on a task, and changes nothing. */
automationRoutes.post('/test', requirePermission('automation.configure'), validate({ body: z.object({ conditions: body.shape.conditions, task: objectId }) }), async (req, res) => {
  const task = await Task.findOne({ _id: req.valid.body.task, organization: req.user.organization }).lean();
  if (!task) throw notFound('Task');
  const facts = await factsFor({ task: task._id, project: task.project });
  ok(res, { wouldRun: matches(req.valid.body.conditions, facts), checks: req.valid.body.conditions.map((c) => ({ ...c, actual: String(facts[c.field] ?? ''), passes: matches([c], facts) })) });
});
automationRoutes.use('/rules', crud({ Model: AutomationRule, module: 'automation', body, sort: 'name', permissions: { create: 'automation.configure', edit: 'automation.configure', remove: 'automation.configure' }, remove: true }));

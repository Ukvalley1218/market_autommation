import mongoose from 'mongoose';
import { z } from 'zod';
import { accessFor, orgClock } from '../../services/access.js';
import { publish } from '../../services/events.js';
import { crud } from '../../utils/crud.js';
import { badRequest } from '../../utils/errors.js';
import { objectId } from '../../utils/http.js';
import { addDays, atHour, isWorkingDay, shiftWorkingDays, weekday } from '../../utils/time.js';
import { Employee } from '../organization/organization.models.js';
import { Project } from '../projects/project.model.js';
import { allocationProblem } from '../tasks/allocation.js';
import { PRIORITIES, Task, TaskEvent } from '../tasks/task.model.js';
import { assertManages } from '../tasks/task.service.js';

const { ObjectId } = mongoose;
const schema = new mongoose.Schema({
  organization: { type: ObjectId, ref: 'Organization', required: true }, project: { type: ObjectId, ref: 'Project', required: true }, title: { type: String, required: true }, description: String,
  assignee: { type: ObjectId, ref: 'Employee', required: true }, checker: { type: ObjectId, ref: 'Employee', required: true }, priority: { type: String, default: 'medium' }, estimatedMinutes: Number, requiredReport: String, acceptanceCriteria: [String], subtasks: [String],
  frequency: { type: String, enum: ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'], required: true }, every: { type: Number, default: 1 }, weekdays: [Number],
  startDate: { type: String, required: true }, endDate: String, workingDaysOnly: { type: Boolean, default: true }, dueInDays: { type: Number, default: 0 },
  status: { type: String, enum: ['active', 'paused', 'cancelled'], default: 'active' }, generatedThrough: String, isDemo: Boolean,
}, { timestamps: true, collection: 'recurringTaskRules' });
schema.index({ status: 1 });
schema.index({ organization: 1, project: 1 });
export const RecurringRule = mongoose.model('RecurringRule', schema);

const months = { monthly: 1, quarterly: 3, yearly: 12 };
/** The n-th date of a month-based rule. Day 31 becomes the last day of a shorter month. */
function monthStep(start, n) {
  const [y, m, d] = start.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}
/** Dates a rule falls on within [from, to]. Pure. Days off move to the next working day when the rule says so. */
export function occurrences(rule, from, to, calendar) {
  const end = rule.endDate && rule.endDate < to ? rule.endDate : to;
  const found = [];
  if (months[rule.frequency]) {
    for (let n = 0; ; n += months[rule.frequency] * rule.every) { const date = monthStep(rule.startDate, n); if (date > end) break; if (date >= from) found.push(date); }
  } else {
    const firstWeek = addDays(rule.startDate, -weekday(rule.startDate));
    for (let date = rule.startDate > from ? rule.startDate : from; date <= end; date = addDays(date, 1)) {
      const passed = Math.round((Date.parse(date) - Date.parse(rule.frequency === 'daily' ? rule.startDate : firstWeek)) / 86_400_000);
      const fits = rule.frequency === 'daily' ? passed % rule.every === 0 && (!rule.workingDaysOnly || isWorkingDay(date, calendar)) : Math.floor(passed / 7) % rule.every === 0 && (rule.weekdays?.length ? rule.weekdays : [weekday(rule.startDate)]).includes(weekday(date));
      if (fits) found.push(date);
    }
  }
  return found.map((date) => ({ date, startsOn: rule.workingDaysOnly ? shiftWorkingDays(date, 0, calendar) : date }));
}

/** Creates the tasks that are due. The unique index on rule and date makes a repeated run harmless (BR-028). */
export async function generateRecurring() {
  let made = 0;
  const rules = await RecurringRule.find({ status: 'active' }).lean();
  const clocks = new Map();
  for (const rule of rules) {
    const key = String(rule.organization);
    if (!clocks.has(key)) clocks.set(key, await orgClock(rule.organization));
    const { calendar, todayKey, org } = clocks.get(key);
    const from = rule.generatedThrough ? addDays(rule.generatedThrough, 1) : rule.startDate;
    if (from > todayKey) continue;
    const project = await Project.findById(rule.project).lean();
    if (!project || ['on_hold', 'completed', 'cancelled', 'archived'].includes(project.status)) continue;
    // After a long pause or outage, catch up on the latest month at most.
    const start = from < addDays(todayKey, -31) ? addDays(todayKey, -31) : from;
    for (const { date, startsOn } of occurrences(rule, start, todayKey, calendar)) {
      if (await allocationProblem(rule.organization, rule.assignee, rule.checker)) { publish({ id: `recurring-blocked:${rule._id}:${date}`, type: 'recurring.blocked', organization: rule.organization, project: rule.project }); continue; }
      const _id = new mongoose.Types.ObjectId();
      const code = `${project.code}-R${String(rule._id).slice(-4).toUpperCase()}-${date.replaceAll('-', '')}`;
      const shared = {
        organization: rule.organization, project: rule.project, kind: 'recurring', workstream: 'Recurring', stage: project.currentStage, assignee: rule.assignee, checker: rule.checker, priority: rule.priority, status: 'assigned', isDemo: rule.isDemo,
        plannedStartDate: atHour(startsOn, 9, org.timeZone), dueDate: atHour(rule.dueInDays ? shiftWorkingDays(startsOn, rule.dueInDays, calendar) : startsOn, 18, org.timeZone),
      };
      try {
        await Task.create({ ...shared, _id, code, title: rule.title, description: rule.description, estimatedMinutes: rule.estimatedMinutes, requiredReport: rule.requiredReport, acceptanceCriteria: rule.acceptanceCriteria, isLeaf: !rule.subtasks.length, recurrence: { rule: rule._id, date } });
      } catch (err) { if (err.code === 11000) continue; throw err; }
      if (rule.subtasks.length) await Task.insertMany(rule.subtasks.map((title, i) => ({ ...shared, code: `${code}.${i + 1}`, title, isCard: false, isLeaf: true, card: _id, parent: _id, order: i })));
      const entry = await TaskEvent.create({ organization: rule.organization, project: rule.project, task: _id, type: 'assign', to: 'assigned', details: { recurring: true } });
      publish({ id: String(entry._id), type: 'task.assign', organization: rule.organization, project: rule.project, task: _id }, { id: `recurring:${rule._id}:${date}`, type: 'recurring.created', organization: rule.organization, project: rule.project, task: _id });
      made += 1;
    }
    await RecurringRule.updateOne({ _id: rule._id }, { generatedThrough: todayKey });
  }
  return made;
}

const date = z.iso.date('Choose a date.');
export const recurringRoutes = crud({
  Model: RecurringRule, module: 'recurring', search: ['title'], sort: 'title', references: { project: Project, assignee: Employee, checker: Employee }, filters: { project: objectId, status: z.enum(['active', 'paused', 'cancelled']) },
  populate: [{ path: 'project', select: 'name' }, { path: 'assignee', select: 'name' }, { path: 'checker', select: 'name' }],
  access: async (req) => (req.scope === 'organization' ? { organization: req.user.organization } : { organization: req.user.organization, project: { $in: await Project.distinct('_id', (await accessFor(req)).project) } }),
  body: z.object({
    project: objectId, title: z.string().trim().min(2, 'Enter a title.').max(300), description: z.string().trim().max(5000).optional(), assignee: objectId, checker: objectId, priority: z.enum(PRIORITIES).default('medium'), estimatedMinutes: z.number().int().min(0).max(100_000).optional(),
    requiredReport: z.string().trim().max(1000).optional(), acceptanceCriteria: z.array(z.string().trim().min(1).max(1000)).max(50).default([]), subtasks: z.array(z.string().trim().min(1).max(300)).max(50).default([]),
    frequency: z.enum(['daily', 'weekly', 'monthly', 'quarterly', 'yearly']), every: z.number().int().min(1, 'Use 1 or more.').max(52).default(1), weekdays: z.array(z.number().int().min(0).max(6)).max(7).default([]), startDate: date, endDate: date.optional(), workingDaysOnly: z.boolean().default(true), dueInDays: z.number().int().min(0).max(90).default(0), status: z.enum(['active', 'paused', 'cancelled']).default('active'),
  }),
  prepare: async (values, req, doc) => {
    const next = { ...doc?.toObject(), ...values };
    await assertManages(req, next.project, doc ? 'recurring.edit' : 'recurring.create');
    if (doc?.status === 'cancelled') throw badRequest('A cancelled rule cannot be changed. Create a new one.');
    if (next.endDate && next.endDate < next.startDate) throw badRequest('Some fields need attention.', [{ field: 'endDate', message: 'The end date is before the start date.' }]);
    const problem = await allocationProblem(req.user.organization, next.assignee, next.checker);
    if (problem) throw badRequest(problem);
    return values;
  },
});

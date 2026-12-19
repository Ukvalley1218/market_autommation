import { Client } from '../modules/clients/client.model.js';
import { Meeting } from '../modules/meetings/meeting.model.js';
import { Employee, Leave, Position } from '../modules/organization/organization.models.js';
import { Project } from '../modules/projects/project.model.js';
import { Role } from '../modules/roles/role.model.js';
import { Submission, Task, TaskEvent } from '../modules/tasks/task.model.js';
import { User } from '../modules/users/user.model.js';
import { hashPassword } from '../modules/auth/auth.service.js';
import { Notification } from '../modules/notifications/notification.models.js';
import { createProject } from '../modules/projects/project.service.js';
import { RecurringRule } from '../modules/recurring/recurring.js';
import { inTransaction, settle } from '../modules/tasks/task.service.js';
import { rolesOf } from '../modules/workflows/workflow.routes.js';
import { WorkflowTemplate, WorkflowVersion } from '../modules/workflows/workflow.models.js';
import { drainEvents } from '../services/events.js';
import { addDays, atHour, dayKey, shiftWorkingDays } from '../utils/time.js';
import { POSITIONS } from './organization.js';
import { seedSampleWorkflow } from './workflow.js';

/*
 * DEMONSTRATION DATA. Every name, client, project and task here is fictional and stored with isDemo: true.
 * The tasks are samples, not the approved 2,433 activities: those come only from pm.json (BR-031).
 * The sample workflow's checkers are placeholders, not the FRD checker matrix.
 */
const PEOPLE = {
  FND1: 'Arjun Mehta', FND2: 'Kavya Rao', OD1: 'Rohan Kulkarni', PO1: 'Neha Batra', HR1: 'Farah Khan',
  PM1: 'Ananya Iyer', SM1: 'Dev Malhotra', SM2: 'Isha Kapoor', SM5: 'Karan Sethi', GD1: 'Meera Nair', PF1: 'Vikram Joshi', SE1: 'Tara Bose', MR1: 'Nikhil Verma', DV1: 'Sameer Pillai',
  PM2: 'Rahul Desai', SM3: 'Pooja Chawla', SM4: 'Aditya Ghosh', PF2: 'Simran Gill', SE2: 'Manav Reddy', MR2: 'Leela Thomas', DV2: 'Yash Agarwal', CO1: 'Ritu Saxena', SU1: 'Omar Sheikh',
};
const LOGIN_ROLES = { FND1: ['founder'], OD1: ['operations_director'], PM1: ['project_manager'], PM2: ['project_manager'], HR1: ['hr_executive'] };

/** client, industry, project, pod, working days since start, status, priority, how far behind (share of current work left late) */
const PROJECTS = [
  ['Saffron & Sage', 'Food and beverage', 'Restaurant launch campaign', 'Pod A', 7, 'active', 'high', 0.15],
  ['Northwind Clinics', 'Healthcare', 'Patient growth programme', 'Pod A', 3, 'active', 'medium', 0.05],
  ['Lumen Interiors', 'Home and design', 'Showroom digital launch', 'Pod A', 14, 'ongoing', 'medium', 0.1],
  ['Bluebird Academy', 'Education', 'Admissions campaign', 'Pod B', 8, 'active', 'urgent', 0.45],
  ['Verdant Cycles', 'Retail', 'E-bike brand launch', 'Pod B', 4, 'active', 'medium', 0.1],
  ['Harbour Legal', 'Professional services', 'Lead generation setup', 'Pod B', 1, 'onboarding', 'low', 0],
  ['Saffron & Sage', 'Food and beverage', 'Catering website', 'Pod B', 9, 'on_hold', 'low', 0.2],
  ['Lumen Interiors', 'Home and design', 'Catalogue refresh', 'Pod A', 32, 'completed', 'medium', 0],
];

/** Repeatable pseudo-random numbers, so every demo looks the same. */
function randomFrom(seed) {
  let s = seed;
  return () => { s = (s * 1_103_515_245 + 12_345) % 2 ** 31; return s / 2 ** 31; };
}

export async function seedDemo({ org, departments, pods, positions }, password) {
  const organization = org._id;
  const passwordHash = await hashPassword(password);
  const roles = Object.fromEntries((await Role.find({ organization })).map((r) => [r.key, r._id]));
  const random = randomFrom(20_261);
  const tz = org.timeZone;
  const now = new Date();
  const todayKey = dayKey(now, tz);
  const staff = {};
  const logins = new Map();
  for (const [i, p] of POSITIONS.filter((x) => PEOPLE[x.code]).entries()) {
    const email = `${p.code.toLowerCase()}@demo.growthvalley.local`;
    staff[p.code] = await Employee.create({
      organization, code: `GV-${String(i + 1).padStart(3, '0')}`, name: PEOPLE[p.code], email, designation: p.title, isDemo: true,
      department: departments[p.department]._id, pod: p.pod && pods[p.pod]._id, availability: p.code === 'SM4' ? 'on_leave' : 'available',
    });
    await Position.updateOne({ _id: positions[p.code]._id }, { holder: staff[p.code]._id });
    const login = await User.create({
      organization, name: PEOPLE[p.code], email, passwordHash, status: 'active', isDemo: true, employee: staff[p.code]._id,
      roles: (LOGIN_ROLES[p.code] ?? ['employee', 'checker']).map((k) => roles[k]),
    });
    logins.set(String(staff[p.code]._id), login._id);
  }
  const clients = {};
  for (const [companyName, industry, , , , status] of PROJECTS) {
    clients[companyName] ??= await Client.create({
      organization, code: `CL-${String(Object.keys(clients).length + 1).padStart(3, '0')}`, companyName, industry, status: status === 'onboarding' ? 'onboarding' : 'active', isDemo: true,
    });
  }

  const template = await seedSampleWorkflow(organization, await rolesOf(organization));
  const services = ['SEO', 'Social media', 'Website', 'Paid advertising'];
  const calendar = { workingDays: org.workingDays, holidays: new Set() };
  let made = 0;
  for (const [company, , name, podName, age, status, priority, late] of PROJECTS) {
    const start = shiftWorkingDays(todayKey, -age, calendar);
    const manager = staff[podName === 'Pod A' ? 'PM1' : 'PM2'];
    const project = await createProject({ organization, isDemo: true, input: { name, client: clients[company]._id, projectManager: manager._id, pod: pods[podName]._id, priority, services, template: template._id, startDate: start } });
    await Client.updateOne({ _id: clients[company]._id }, { projectManager: manager._id, pod: pods[podName]._id, services });
    // Plays the project forward to today, keeping every prerequisite satisfied.
    const cards = await Task.find({ project: project._id, isCard: true }).sort('stage.order order').lean();
    const state = new Map();
    let openStage = true, stageNow = 1;
    for (const card of cards) {
      if (card.stage.order !== stageNow) { openStage = openStage && cards.filter((c) => c.stage.order === stageNow).every((c) => ['completed', 'skipped'].includes(state.get(String(c._id)))); stageNow = card.stage.order; }
      const free = openStage && card.dependsOn.every((d) => ['completed', 'skipped'].includes(state.get(String(d))));
      const roll = random();
      const last = cards.filter((c) => c.stage.order === card.stage.order).at(-1);
      const stageIsPast = last.dueDate < now && cards.filter((c) => c.stage.order === card.stage.order).every((c) => c.dueDate < now);
      let next = null;
      if (status === 'completed' || (free && card.dueDate < now)) next = roll < 0.05 ? 'skipped' : !stageIsPast && roll > 1 - late ? 'in_progress' : 'completed';
      else if (free && card.plannedStartDate <= now) next = roll < 0.2 ? 'submitted' : roll < 0.3 ? 'changes_required' : roll < 0.36 ? 'checker_approved' : roll < 0.62 ? 'in_progress' : roll < 0.82 ? 'assigned' : null;
      state.set(String(card._id), next);
      if (!next) continue;
      const doneAt = new Date(Math.min(atHour(dayKey(card.dueDate, tz), 10 + random() * 7, tz), now - (5 + random() * 300) * 60_000));
      const values = { status: next, ...(next === 'completed' && { completedAt: doneAt, submittedAt: new Date(doneAt - 2 * 3_600_000) }), ...(['submitted', 'checker_approved'].includes(next) && { submittedAt: new Date(now - (1 + random() * 20) * 3_600_000) }) };
      const ticked = ['submitted', 'checker_approved', 'completed'].includes(next);
      await Task.updateOne({ _id: card._id }, { ...values, ...(next === 'skipped' && { reason: 'Not needed for this client' }) });
      await Task.updateMany({ card: card._id }, { ...values, ticked });
      if (next === 'in_progress') await Task.updateOne({ card: card._id }, { ticked: true });
      const submittedAt = values.submittedAt ?? new Date(now - 26 * 3_600_000);
      if (['submitted', 'checker_approved', 'completed', 'changes_required'].includes(next)) {
        await Submission.create({ organization, task: card._id, number: 1, report: 'Work finished as briefed. Files are in the shared folder.', submittedBy: card.assignee, checker: card.checker, submittedAt, ...(next !== 'submitted' && { decision: next === 'changes_required' ? 'changes_requested' : 'approved', comment: next === 'changes_required' ? 'Please match the wording to the brand guide.' : 'Looks good.', decidedBy: card.checker, decidedAt: new Date(+submittedAt + 3_600_000) }) });
        await TaskEvent.create({ organization, project: project._id, task: card._id, actor: logins.get(String(card.assignee)), type: 'submit', from: 'in_progress', to: 'submitted', at: submittedAt });
      }
      if (next === 'completed') await TaskEvent.create({ organization, project: project._id, task: card._id, actor: logins.get(String(manager._id)), type: 'complete', from: 'checker_approved', to: 'completed', at: doneAt });
    }
    await inTransaction((session, emit) => settle(project._id, session, emit));
    await drainEvents();
    if (status === 'on_hold' || status === 'completed') await Project.updateOne({ _id: project._id }, { status, ...(status === 'completed' && { completedAt: now }) });
    made += await Task.countDocuments({ project: project._id, isLeaf: true });
    for (const [title, offset] of [['Meeting 1', 1], ['Meeting 2', 5], ['Meeting 3', 10]]) {
      const key = shiftWorkingDays(start, offset, calendar);
      await Meeting.create({ organization, title: `${title} · ${company}`, project: project._id, client: clients[company]._id, organizer: manager._id, participants: [manager._id, staff.OD1._id], startsAt: atHour(key, 11, tz), status: key < todayKey ? 'held' : 'scheduled', isDemo: true });
    }
    if (status === 'ongoing') await RecurringRule.create({ organization, project: project._id, title: 'Weekly social media report', assignee: staff.SM1._id, checker: staff.SM2._id, estimatedMinutes: 90, requiredReport: 'Reach, engagement and the best post of the week.', frequency: 'weekly', weekdays: [1], startDate: start, isDemo: true });
  }
  await Leave.create({ organization, employee: staff.SM4._id, from: todayKey, to: addDays(todayKey, 2), reason: 'Demonstration leave', status: 'approved' });
  // Building the history must not leave a pile of unread messages.
  await Notification.deleteMany({ organization });
  return { people: Object.keys(staff).length, projects: PROJECTS.length, tasks: made };
}

/** Removes everything marked as demonstration data, and what hangs off it. */
export async function clearDemo() {
  const [people, projects, templates] = await Promise.all([Employee, Project, WorkflowTemplate].map((M) => M.find({ isDemo: true }).distinct('_id')));
  const tasks = await Task.find({ project: { $in: projects } }).distinct('_id');
  await Position.updateMany({ holder: { $in: people } }, { holder: null });
  await Promise.all([
    TaskEvent.deleteMany({ project: { $in: projects } }), Submission.deleteMany({ task: { $in: tasks } }), Task.deleteMany({ project: { $in: projects } }), RecurringRule.deleteMany({ project: { $in: projects } }), Leave.deleteMany({ employee: { $in: people } }),
    WorkflowVersion.collection.deleteMany({ template: { $in: templates } }), ...[Meeting, Project, Client, User, Employee, WorkflowTemplate].map((M) => M.deleteMany({ isDemo: true })),
  ]);
}

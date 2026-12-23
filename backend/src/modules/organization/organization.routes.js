import { Router } from 'express';
import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { accessFor, accessWith, orgClock } from '../../services/access.js';
import { publish } from '../../services/events.js';
import { toCsv } from '../../utils/csv.js';
import { assertReferences, crud, idParam, inOrganization, listPage } from '../../utils/crud.js';
import { badRequest, conflict, forbidden, notFound } from '../../utils/errors.js';
import { created, objectId, ok, pageQuery } from '../../utils/http.js';
import { present } from '../../utils/present.js';
import { audit } from '../audit/audit.js';
import { revokeSessions } from '../auth/auth.service.js';
import { Project, RUNNING_STATUSES } from '../projects/project.model.js';
import { nextEmployeeCode } from '../projects/project.service.js';
import { PENDING_STATUSES, Task, TaskEvent } from '../tasks/task.model.js';
import { reassign } from '../tasks/task.service.js';
import { User } from '../users/user.model.js';
import { workload } from '../workload/workload.service.js';
import { Delegation, Department, Designation, Employee, Holiday, Leave, Pod, Position } from './organization.models.js';

const name = z.string().trim().min(2, 'Enter a name.').max(120);
const active = { isActive: z.enum(['true', 'false']).transform((v) => v === 'true') };

export const departmentRoutes = crud({ Model: Department, module: 'departments', body: z.object({ name, isActive: z.boolean().default(true) }), filters: active });
export const designationRoutes = crud({
  Model: Designation, module: 'designations', search: ['name', 'key'], sorts: ['key'], filters: active, references: { department: Department }, populate: [{ path: 'department', select: 'name' }],
  body: z.object({
    key: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9_]{1,11}$/, 'Use 2 to 12 capital letters or numbers.'), name, department: objectId.optional(), canExecute: z.boolean().default(true), canCheck: z.boolean().default(true), requiredSkills: z.array(z.string().trim().min(1).max(60)).max(30).default([]), dailyCapacityMinutes: z.number().int().min(0).max(1440).optional(), isActive: z.boolean().default(true),
  }),
  prepare: (values, _req, doc) => { if (doc && values.key && values.key !== doc.key) throw badRequest('Some fields need attention.', [{ field: 'key', message: 'Workflows use this key, so it cannot change.' }]); return values; },
});
export const holidayRoutes = crud({ Model: Holiday, module: 'settings', sort: 'date', sorts: ['name'], body: z.object({ name, date: z.iso.date('Choose a date.') }), permissions: { create: 'settings.configure', edit: 'settings.configure', remove: 'settings.configure' }, remove: true });

/* Pods and positions */
const seatPopulate = [{ path: 'holder', select: 'name designation availability code employmentStatus' }, { path: 'designation', select: 'name key' }, { path: 'department', select: 'name' }, { path: 'pod', select: 'name' }, { path: 'backupPosition', select: 'code title holder', populate: { path: 'holder', select: 'name' } }];
async function podStats(organization) {
  const clock = await orgClock(organization);
  const [seats, projects, tasks, load] = await Promise.all([
    Position.find({ organization }).sort('code').populate(seatPopulate).lean(), Project.find({ organization, status: { $in: RUNNING_STATUSES } }).select('pod').lean(),
    Task.aggregate([{ $match: { organization, isCard: true, status: { $in: PENDING_STATUSES } } }, { $lookup: { from: 'projects', localField: 'project', foreignField: '_id', as: 'p', pipeline: [{ $project: { pod: 1 } }] } }, { $group: { _id: { $first: '$p.pod' }, pending: { $sum: 1 }, overdue: { $sum: { $cond: [{ $lt: ['$dueDate', clock.today] }, 1, 0] } } } }]),
    workload({ organization }, clock),
  ]);
  return (pod) => {
    const mine = seats.filter((s) => (pod ? s.pod?._id.equals(pod) : !s.pod));
    const people = load.people.filter((p) => mine.some((s) => s.holder?._id.equals(p.id)) && p.capacity);
    const sum = (k) => people.reduce((a, p) => a + p[k], 0);
    const t = tasks.find((x) => x._id && pod && x._id.equals(pod));
    return { positions: present(mine), filled: mine.filter((s) => s.isOccupied).length, vacant: mine.filter((s) => !s.isOccupied).length, activeProjects: projects.filter((p) => pod && p.pod.equals(pod)).length, pendingTasks: t?.pending ?? 0, overdueTasks: t?.overdue ?? 0, utilization: sum('capacity') ? Math.round((sum('planned') / sum('capacity')) * 100) : null };
  };
}
export const podRoutes = crud({
  Model: Pod, module: 'pods', body: z.object({ name, description: z.string().trim().max(500).optional(), isActive: z.boolean().default(true) }),
  extend: (router) => router.get('/overview', requirePermission('pods.view'), async (req, res) => {
    const [pods, stats] = await Promise.all([Pod.find(inOrganization(req)).sort('name').lean(), podStats(req.user.organization)]);
    ok(res, [...pods.map((p) => ({ ...present(p), ...stats(p._id) })), { id: 'shared', name: 'Shared positions', isShared: true, ...stats(null) }]);
  }),
});

/** Gives a seat to someone or empties it. Past work keeps its owner (BR-020). */
async function fillSeat(req, seat, holderId) {
  const before = seat.holder;
  if (holderId) {
    const person = await Employee.findOne({ _id: holderId, organization: req.user.organization, employmentStatus: 'active' });
    if (!person) throw badRequest('Some fields need attention.', [{ field: 'holder', message: 'Choose an active employee.' }]);
    if (seat.holder?.equals(holderId)) return;
    if (seat.holder) throw conflict('This position is already filled. Empty it first.');
    await Position.updateMany({ holder: person._id }, { holder: null, isOccupied: false });
    person.set({ designation: seat.title, department: seat.department, pod: seat.pod });
    await person.save();
  }
  seat.set({ holder: holderId, isOccupied: Boolean(holderId) });
  await seat.save();
  await audit(req, { action: holderId ? 'position.filled' : 'position.vacated', module: 'pods', recordId: seat._id, before: { holder: before }, after: { holder: holderId } });
}
const seatBody = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9]{1,9}$/, 'Use letters then numbers, such as GD3.'), title: name, designation: objectId, department: objectId, pod: objectId.nullish(), backupPosition: objectId.nullish(), reportsTo: objectId.nullish(), canCheck: z.boolean().default(true),
});
/** Follows a chain of positions to make sure it never comes back to where it started. */
async function assertNoLoop(organization, id, field, next) {
  const seats = new Map((await Position.find({ organization }).select(field).lean()).map((s) => [String(s._id), s[field]]));
  for (let at = next, i = 0; at && i <= seats.size; i += 1) { if (String(at) === String(id)) throw badRequest('Some fields need attention.', [{ field, message: 'This would make the positions point back at each other.' }]); at = seats.get(String(at)); }
}
export const positionRoutes = crud({
  Model: Position, module: 'pods', search: ['code', 'title'], sort: 'code', sorts: ['title'], populate: seatPopulate, filters: { pod: objectId }, body: seatBody, references: { designation: Designation, department: Department, pod: Pod, backupPosition: Position, reportsTo: Position },
  prepare: async (values, req, doc) => {
    if (doc) for (const field of ['backupPosition', 'reportsTo']) if (values[field]) await assertNoLoop(req.user.organization, doc._id, field, values[field]);
    return doc ? values : { ...values, isOccupied: false };
  },
  extend: (router) => router.post('/:id/holder', requirePermission('pods.assign'), validate({ ...idParam, body: z.object({ holder: objectId.nullable() }) }), async (req, res) => {
    const seat = await Position.findOne({ _id: req.valid.params.id, ...inOrganization(req) });
    if (!seat) throw notFound('Position');
    await fillSeat(req, seat, req.valid.body.holder);
    ok(res, { saved: true });
  }),
});

/** Everyone and every seat, with reporting and backup lines, for the organisation chart. */
export const treeRoutes = Router();
treeRoutes.get('/', authenticate, requirePermission('pods.view'), async (req, res) => {
  const clock = await orgClock(req.user.organization);
  const [seats, load] = await Promise.all([Position.find(inOrganization(req)).sort('code').populate(seatPopulate).lean(), workload(inOrganization(req), clock)]);
  ok(res, seats.map((s) => { const l = load.people.find((p) => s.holder?._id.equals(p.id)); return { ...present(s), reportsTo: s.reportsTo, tasks: l?.tasks ?? 0, utilization: l?.utilization ?? null }; }));
});

/* Employees */
const employeeBody = z.object({
  name, email: z.union([z.literal(''), z.email('Enter a valid email address.')]).optional(), phone: z.string().trim().regex(/^[+\d][\d\s()-]{5,20}$/, 'Enter a valid phone number.').or(z.literal('')).optional(), joiningDate: z.iso.date().or(z.literal('')).optional(),
  skills: z.array(z.string().trim().min(1).max(60)).max(50).default([]), dailyCapacityMinutes: z.number().int().min(0).max(1440).optional(), notes: z.string().trim().max(3000).optional(), department: objectId.optional(),
});
/** Checks a position chosen on the employee form before anything is saved. Leaves the change in req.seatChange when there is one. */
async function readSeatChange(req, position, person) {
  const held = person && await Position.findOne({ holder: person._id });
  if (String(held?._id ?? '') === (position ?? '')) return;
  if (!req.permissions['pods.assign']) throw forbidden('You cannot give people positions.');
  const refuse = (message) => badRequest('Some fields need attention.', [{ field: 'position', message }]);
  if (person && person.employmentStatus !== 'active') throw refuse('Reactivate this person before giving them a position.');
  const next = position && await Position.findOne({ _id: position, ...inOrganization(req) });
  if (next?.holder) throw refuse(`${next.code} is already filled. Choose a vacant position.`);
  req.seatChange = next ? { seat: next, holder: true } : { seat: held, holder: false };
}
const CSV_COLUMNS = ['code', 'name', 'email', 'phone', 'joiningDate', 'department', 'position', 'skills'];
const openCards = (employee) => Task.find({ isCard: true, status: { $nin: ['completed', 'skipped', 'checker_approved'] }, $or: [{ assignee: employee }, { checker: employee }] });

export const employeeRoutes = crud({
  Model: Employee, module: 'employees', search: ['name', 'email', 'code', 'designation', 'skills'], sorts: ['code', 'joiningDate', 'designation'], body: employeeBody.extend({ position: objectId.nullish() }), references: { department: Department, position: Position }, populate: [{ path: 'department', select: 'name' }, { path: 'pod', select: 'name' }, { path: 'position', select: 'code title holder' }],
  filters: { department: objectId, pod: objectId, employmentStatus: z.enum(['active', 'inactive']), availability: z.enum(['available', 'on_leave', 'unavailable']), designation: z.string().max(120) },
  access: async (req) => (await accessFor(req)).employee, prepare: async ({ position, ...values }, req, doc) => {
    if (position !== undefined) await readSeatChange(req, position, doc);
    return doc ? values : { ...values, code: await nextEmployeeCode(req.user.organization) };
  },
  afterChange: async (person, req) => { if (req.seatChange) await fillSeat(req, req.seatChange.seat, req.seatChange.holder ? String(person._id) : null); },
  extend: (router) => {
    router.get('/cards', requirePermission('employees.view'), async (req, res) => {
      const { employee } = await accessFor(req);
      const [load, reviews, projects] = await Promise.all([workload(employee, await orgClock(req.user.organization)), Task.aggregate([{ $match: { organization: req.user.organization, isCard: true, status: 'submitted' } }, { $group: { _id: '$checker', n: { $sum: 1 } } }]), Task.aggregate([{ $match: { organization: req.user.organization, isCard: true, status: { $in: PENDING_STATUSES } } }, { $group: { _id: { who: '$assignee', project: '$project' } } }, { $group: { _id: '$_id.who', n: { $sum: 1 } } }])]);
      const of = (rows, id) => rows.find((r) => r._id?.equals(id))?.n ?? 0;
      ok(res, load.people.map(({ days: _d, ...p }) => ({ ...p, reviews: of(reviews, p.id), projects: of(projects, p.id) })));
    });
    router.get('/export', requirePermission('employees.export'), async (req, res) => {
      const [rows, seats] = await Promise.all([Employee.find(inOrganization(req)).sort('code').populate('department').lean(), Position.find(inOrganization(req)).lean()]);
      res.type('text/csv').attachment('employees.csv').send(toCsv(CSV_COLUMNS, rows.map((e) => [e.code, e.name, e.email, e.phone, e.joiningDate, e.department?.name, seats.find((s) => s.holder?.equals(e._id))?.code, e.skills?.join('; ')])));
    });
    /** Checks every row first. Nothing is saved until `commit` is true and no row has a problem. */
    router.post('/import', requirePermission('employees.import'), validate({ body: z.object({ csv: z.string().min(1).max(900_000), commit: z.boolean().default(false) }) }), async (req, res) => {
      let records;
      try { records = parse(req.valid.body.csv, { columns: (h) => h.map((c) => c.trim()), skip_empty_lines: true, trim: true, bom: true }); } catch (err) { throw badRequest(`The file could not be read: ${err.message}`); }
      const [departments, seats, existing] = await Promise.all([Department.find(inOrganization(req)).lean(), Position.find(inOrganization(req)), Employee.find(inOrganization(req)).select('email').lean()]);
      const taken = new Set(existing.map((e) => e.email?.toLowerCase()).filter(Boolean));
      const usedSeats = new Set();
      const rows = records.map((r, i) => {
        const problems = [];
        const parsed = employeeBody.safeParse({ name: r.name ?? '', email: r.email ?? '', phone: r.phone ?? '', joiningDate: r.joiningDate ?? '', skills: (r.skills ?? '').split(';').map((s) => s.trim()).filter(Boolean) });
        if (!parsed.success) problems.push(...parsed.error.issues.map((x) => `${x.path[0]}: ${x.message}`));
        const department = departments.find((d) => d.name.toLowerCase() === r.department?.toLowerCase());
        if (r.department && !department) problems.push(`department: “${r.department}” does not exist.`);
        const seat = seats.find((s) => s.code === r.position?.toUpperCase());
        if (r.position && !seat) problems.push(`position: “${r.position}” does not exist.`);
        if (seat && (seat.holder || usedSeats.has(seat.code))) problems.push(`position: ${seat.code} is already filled.`);
        if (seat) usedSeats.add(seat.code);
        if (r.email && taken.has(r.email.toLowerCase())) problems.push('email: already used.');
        if (r.email) taken.add(r.email.toLowerCase());
        return { line: i + 2, name: r.name, problems, values: parsed.data && { ...parsed.data, department: department?._id }, seat };
      });
      const isValid = rows.length > 0 && rows.every((r) => !r.problems.length);
      if (req.valid.body.commit) {
        if (!isValid) throw conflict('Fix the problems in the file first.');
        for (const r of rows) {
          const person = await Employee.create({ ...r.values, organization: req.user.organization, code: await nextEmployeeCode(req.user.organization) });
          if (r.seat) await fillSeat(req, r.seat, String(person._id));
        }
        await audit(req, { action: 'employees.imported', module: 'employees', after: { count: rows.length } });
      }
      ok(res, { isValid, imported: req.valid.body.commit ? rows.length : 0, rows: rows.map(({ line, name: n, problems, seat }) => ({ line, name: n, problems, position: seat?.code })) });
    });
    router.get('/:id/profile', requirePermission('employees.view'), validate(idParam), async (req, res) => {
      const { employee } = await accessFor(req);
      const person = await Employee.findOne({ $and: [employee, { _id: req.valid.params.id }] }).populate('department pod', 'name').lean();
      if (!person) throw notFound('Employee');
      const [seat, load, open, user, leaves, projects] = await Promise.all([Position.findOne({ holder: person._id }).populate(seatPopulate).populate({ path: 'reportsTo', select: 'code title holder', populate: { path: 'holder', select: 'name' } }).lean(), workload({ _id: person._id }, await orgClock(person.organization), 10), openCards(person._id).select('assignee checker').lean(), User.findOne({ employee: person._id }).select('email status').lean(), Leave.find({ employee: person._id }).sort('-from').limit(20).lean(), Task.distinct('project', { isCard: true, $or: [{ assignee: person._id }, { checker: person._id }] })]);
      const activity = user ? await TaskEvent.find({ actor: user._id }).sort('-at').limit(30).populate('actor', 'name').populate('task', 'title').lean() : [];
      ok(res, { ...present(person), activity: present(activity), position: present(seat), workload: load, openTasks: open.filter((t) => t.assignee?.equals(person._id)).length, openReviews: open.filter((t) => t.checker?.equals(person._id)).length, account: present(user), leaves: present(leaves), projects: present(await Project.find({ _id: { $in: projects } }).select('name code status').lean()) });
    });
    /** BR-035: open work must be handed to someone before a person leaves. */
    router.post('/:id/deactivate', requirePermission('employees.edit'), validate({ ...idParam, body: z.object({ replacement: objectId.optional(), reason: z.string().trim().min(3, 'Give a reason.').max(500) }) }), async (req, res) => {
      const person = await Employee.findOne({ _id: req.valid.params.id, ...inOrganization(req), employmentStatus: 'active' });
      if (!person) throw notFound('Active employee');
      if (person._id.equals(req.user.employee?._id)) throw badRequest('You cannot deactivate yourself.');
      const managing = await Project.countDocuments({ projectManager: person._id, status: { $in: [...RUNNING_STATUSES, 'on_hold', 'draft'] } });
      if (managing) throw conflict(`${person.name} manages ${managing} open ${managing === 1 ? 'project' : 'projects'}. Give ${managing === 1 ? 'it' : 'them'} another project manager first.`);
      const { replacement, reason } = req.valid.body;
      const cards = await openCards(person._id).lean();
      if (cards.length && !replacement) throw conflict(`${person.name} has ${cards.length} open tasks or reviews. Choose who takes them over.`);
      const moved = await moveWork(req, cards, person._id, replacement, reason);
      if (moved.problems.length) throw conflict(`${moved.count} of ${cards.length} tasks were moved. These were not: ${moved.problems.slice(0, 3).join(' ')}`);
      await Position.updateMany({ holder: person._id }, { holder: null, isOccupied: false });
      person.employmentStatus = 'inactive';
      await person.save();
      const user = await User.findOneAndUpdate({ employee: person._id }, { status: 'deactivated' });
      if (user) await revokeSessions({ user: user._id }, 'deactivated');
      await audit(req, { action: 'employee.deactivated', module: 'employees', recordId: person._id, reason, after: { moved: moved.count, replacement } });
      ok(res, { moved: moved.count });
    });
    router.post('/:id/reactivate', requirePermission('employees.edit'), validate(idParam), async (req, res) => {
      const r = await Employee.updateOne({ _id: req.valid.params.id, ...inOrganization(req), employmentStatus: 'inactive' }, { employmentStatus: 'active', pod: null });
      if (!r.matchedCount) throw conflict('This person is already active.');
      await audit(req, { action: 'employee.reactivated', module: 'employees', recordId: req.valid.params.id });
      ok(res, { saved: true });
    });
  },
});

/** Moves open doing and checking work from one person to another through the normal reassignment rules. */
async function moveWork(req, cards, from, to, reason) {
  const system = { user: req.user, permissions: req.permissions, system: true };
  let count = 0;
  const problems = [];
  for (const card of cards) {
    const change = { ...(card.assignee?.equals(from) && { assignee: to }), ...(card.checker?.equals(from) && { checker: to }) };
    try { await reassign(system, card._id, { ...change, reason }); count += 1; } catch (err) { if (!err.status) throw err; problems.push(`${card.code}: ${err.message}`); }
  }
  return { count, problems };
}

/* Availability: leave and delegation */
export const availabilityRoutes = Router();
availabilityRoutes.use(authenticate);
const mine = async (req) => { const { employee } = await accessWith(req, 'availability.view'); return Employee.distinct('_id', employee); };
const listBody = { query: pageQuery.extend({ status: z.enum(['pending', 'approved', 'rejected', 'cancelled']).optional(), employee: objectId.optional() }) };
availabilityRoutes.get('/leave', requirePermission('availability.view'), validate(listBody), async (req, res) => {
  const { page, pageSize, status, employee } = req.valid.query;
  const [rows, meta] = await listPage(Leave, { $and: [inOrganization(req), { employee: { $in: await mine(req) } }, status ? { status } : {}, employee ? { employee } : {}] }, { page, pageSize, sort: '-from' }, [{ path: 'employee', select: 'name designation' }, { path: 'decidedBy', select: 'name' }]);
  ok(res, rows, meta);
});
availabilityRoutes.post('/leave', requirePermission('availability.edit'), validate({ body: z.object({ employee: objectId.optional(), type: z.enum(['leave', 'unavailable']).default('leave'), from: z.iso.date('Choose a date.'), to: z.iso.date('Choose a date.'), reason: z.string().trim().max(500).optional() }) }), async (req, res) => {
  const { employee = String(req.user.employee?._id ?? ''), from, to, ...rest } = req.valid.body;
  const allowed = await Employee.findOne({ $and: [(await accessWith(req, 'availability.edit')).employee, { _id: employee || null }] });
  if (!allowed) throw badRequest('Some fields need attention.', [{ field: 'employee', message: 'Choose an employee.' }]);
  if (to < from) throw badRequest('Some fields need attention.', [{ field: 'to', message: 'The end is before the start.' }]);
  if (await Leave.exists({ employee, status: { $in: ['pending', 'approved'] }, from: { $lte: to }, to: { $gte: from } })) throw conflict('There is already a request for some of these days.');
  const leave = await Leave.create({ organization: req.user.organization, employee, from, to, ...rest });
  publish({ id: `leave:${leave._id}`, type: 'leave.requested', organization: req.user.organization, actor: req.user._id, title: `${allowed.name} asked for time off`, body: `${from} to ${to}` });
  created(res, present(leave));
});
availabilityRoutes.post('/leave/:id/decide', requirePermission('availability.approve'), validate({ ...idParam, body: z.object({ status: z.enum(['approved', 'rejected']) }) }), async (req, res) => {
  const { status } = req.valid.body;
  const leave = await Leave.findOne({ _id: req.valid.params.id, ...inOrganization(req), status: 'pending' });
  if (!leave) throw conflict('This request was already decided.');
  if (leave.employee.equals(req.user.employee?._id)) throw forbidden('Someone else must decide your own request.');
  leave.set({ status, decidedBy: req.user._id, decidedAt: new Date() });
  await leave.save();
  const { org } = await orgClock(req.user.organization);
  const affected = status === 'approved' ? await Task.countDocuments({ assignee: leave.employee, isCard: true, status: { $in: PENDING_STATUSES }, dueDate: { $gte: new Date(`${leave.from}T00:00:00Z`), $lte: new Date(`${leave.to}T23:59:59Z`) } }) : 0;
  await audit(req, { action: `leave.${status}`, module: 'availability', recordId: leave._id });
  publish({ id: `leave-decided:${leave._id}`, type: 'leave.decided', organization: org._id, actor: req.user._id, employee: leave.employee, title: `Your time off was ${status}`, body: `${leave.from} to ${leave.to}` });
  ok(res, { status, affectedTasks: affected });
});
availabilityRoutes.post('/leave/:id/cancel', requirePermission('availability.edit'), validate(idParam), async (req, res) => {
  const people = await Employee.distinct('_id', (await accessWith(req, 'availability.edit')).employee);
  const r = await Leave.updateOne({ _id: req.valid.params.id, employee: { $in: people }, status: { $in: ['pending', 'approved'] } }, { status: 'cancelled' });
  if (!r.matchedCount) throw conflict('This request cannot be cancelled.');
  await audit(req, { action: 'leave.cancelled', module: 'availability', recordId: req.valid.params.id });
  ok(res, { status: 'cancelled' });
});
export const delegationRoutes = Router();
delegationRoutes.use(authenticate);
delegationRoutes.get('/', requirePermission('availability.view'), validate(listBody), async (req, res) => {
  const ids = await mine(req);
  const { page, pageSize, status } = req.valid.query;
  const [rows, meta] = await listPage(Delegation, { $and: [inOrganization(req), { $or: [{ from: { $in: ids } }, { to: { $in: ids } }] }, status ? { status } : {}] }, { page, pageSize, sort: '-createdAt' }, [{ path: 'from', select: 'name' }, { path: 'to', select: 'name' }, { path: 'decidedBy', select: 'name' }]);
  ok(res, rows, meta);
});
delegationRoutes.post('/', requirePermission('availability.edit'), validate({ body: z.object({ from: objectId.optional(), to: objectId, startDate: z.iso.date('Choose a date.'), endDate: z.iso.date('Choose a date.'), reason: z.string().trim().min(3, 'Give a reason.').max(500) }) }), async (req, res) => {
  const { from = String(req.user.employee?._id ?? ''), ...rest } = req.valid.body;
  if (!(await Employee.exists({ $and: [(await accessWith(req, 'availability.edit')).employee, { _id: from || null }] }))) throw badRequest('Some fields need attention.', [{ field: 'from', message: 'Choose an employee.' }]);
  await assertReferences(req.user.organization, rest, { to: Employee });
  if (from === rest.to) throw badRequest('Some fields need attention.', [{ field: 'to', message: 'Choose someone else.' }]);
  if (rest.endDate < rest.startDate) throw badRequest('Some fields need attention.', [{ field: 'endDate', message: 'The end is before the start.' }]);
  created(res, present(await Delegation.create({ organization: req.user.organization, from, ...rest })));
});
/** Approval moves the tasks due in the period that are not submitted yet. Anything that breaks a rule stays and is reported. */
delegationRoutes.post('/:id/decide', requirePermission('availability.approve'), validate({ ...idParam, body: z.object({ status: z.enum(['approved', 'rejected']) }) }), async (req, res) => {
  const doc = await Delegation.findOne({ _id: req.valid.params.id, ...inOrganization(req), status: 'pending' });
  if (!doc) throw conflict('This request was already decided.');
  let result = { count: 0, problems: [] };
  if (req.valid.body.status === 'approved') {
    const cards = await Task.find({ isCard: true, assignee: doc.from, status: { $in: ['waiting', 'ready', 'assigned', 'in_progress', 'changes_required'] }, dueDate: { $gte: new Date(`${doc.startDate}T00:00:00Z`), $lte: new Date(`${doc.endDate}T23:59:59Z`) } }).select('code assignee').lean();
    result = await moveWork(req, cards, doc.from, doc.to, `Delegation: ${doc.reason}`);
  }
  doc.set({ status: req.valid.body.status, decidedBy: req.user._id, decidedAt: new Date(), movedTasks: result.count });
  await doc.save();
  await audit(req, { action: `delegation.${doc.status}`, module: 'availability', recordId: doc._id, after: { moved: result.count } });
  ok(res, { status: doc.status, moved: result.count, problems: result.problems });
});

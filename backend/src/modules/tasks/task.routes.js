import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { accessFor, accessWith, orgClock } from '../../services/access.js';
import { publish } from '../../services/events.js';
import { assertReferences, assertVersion, idParam, listPage, searchFilter } from '../../utils/crud.js';
import { badRequest, conflict, notFound } from '../../utils/errors.js';
import { created, objectId, ok, pageQuery } from '../../utils/http.js';
import { present } from '../../utils/present.js';
import { atHour } from '../../utils/time.js';
import { Attachment } from '../documents/attachment.model.js';
import { Employee } from '../organization/organization.models.js';
import { Project } from '../projects/project.model.js';
import { User } from '../users/user.model.js';
import { allocationProblem } from './allocation.js';
import { ACTIONS, blockers, checklist, downstream } from './engine.js';
import { Comment, PENDING_STATUSES, PRIORITIES, Submission, Task, TASK_STATUSES, TaskEvent } from './task.model.js';
import * as tasks from './task.service.js';

const people = [{ path: 'assignee', select: 'name designation availability' }, { path: 'checker', select: 'name designation availability' }];
export const cardPopulate = [...people, { path: 'project', select: 'name code projectManager' }];
const reason = z.string().trim().max(1000).optional();

/** Adds subtask, comment and file counts to a list of cards. */
export async function withCounts(cards) {
  const ids = cards.map((c) => c.id ?? c._id);
  const [leaves, comments, files, unreviewed] = await Promise.all([
    Task.aggregate([{ $match: { card: { $in: ids }, isLeaf: true, status: { $ne: 'skipped' } } }, { $group: { _id: '$card', total: { $sum: 1 }, ticked: { $sum: { $cond: ['$ticked', 1, 0] } } } }]),
    Comment.aggregate([{ $match: { task: { $in: ids } } }, { $group: { _id: '$task', n: { $sum: 1 } } }]),
    Attachment.aggregate([{ $match: { task: { $in: ids }, status: 'stored', isLatest: true } }, { $group: { _id: '$task', n: { $sum: 1 } } }]),
    tasks.finishedWithoutReview(cards.filter((c) => c.status === 'completed').map((c) => c.id)),
  ]);
  const of = (rows, id) => rows.find((r) => r._id.equals(id));
  return cards.map((c) => { const l = of(leaves, c.id); return { ...c, subtasks: l ? { total: l.total, ticked: l.ticked } : null, comments: of(comments, c.id)?.n ?? 0, files: of(files, c.id)?.n ?? 0, reviewSkipped: unreviewed.has(String(c.id)) }; });
}

/** Actions open to this person on this card right now. */
function availableActions(req, card, manages) {
  const me = String(req.user.employee?._id ?? '');
  const is = { manager: manages, assignee: String(card.assignee?._id) === me, checker: String(card.checker?._id) === me };
  return Object.entries(ACTIONS).filter(([, a]) => a.from.includes(card.status) && req.permissions[a.permission] && is[a.by]).map(([key, a]) => ({ key, label: a.label, needsReason: Boolean(a.needsReason) }));
}

export const taskRoutes = Router();
taskRoutes.use(authenticate);

const listQuery = pageQuery.extend({
  search: z.string().trim().max(100).optional(), project: objectId.optional(), assignee: objectId.optional(), checker: objectId.optional(),
  status: z.enum([...TASK_STATUSES, 'pending']).optional(), priority: z.enum(PRIORITIES).optional(), kind: z.enum(['workflow', 'adhoc', 'recurring']).optional(),
  mine: z.enum(['doing', 'checking']).optional(), due: z.enum(['overdue', 'today', 'week']).optional(),
  from: z.iso.date().optional(), to: z.iso.date().optional(), sort: z.enum(['dueDate', '-dueDate', 'title', '-title', 'priority', 'submittedAt', '-completedAt']).default('dueDate'),
});
taskRoutes.get('/', requirePermission('tasks.view'), validate({ query: listQuery }), async (req, res) => {
  const { search, mine, due, status, from, to, page, pageSize, sort, ...equal } = req.valid.query;
  const [{ anyTask }, { today }] = await Promise.all([accessFor(req), orgClock(req.user.organization)]);
  const me = req.user.employee?._id ?? null;
  const day = 86_400_000;
  const filter = { $and: [
    anyTask, { isCard: true }, searchFilter(search, ['title', 'code', 'workstream']), Object.fromEntries(Object.entries(equal).filter(([, v]) => v)),
    mine === 'doing' ? { assignee: me, status: { $nin: ['waiting', 'ready'] } } : mine === 'checking' ? { checker: me } : {},
    status === 'pending' ? { status: { $in: PENDING_STATUSES } } : status ? { status } : {},
    due ? { status: { $in: PENDING_STATUSES }, dueDate: { overdue: { $lt: today }, today: { $gte: today, $lt: new Date(+today + day) }, week: { $gte: today, $lt: new Date(+today + 7 * day) } }[due] } : {},
    from ? { dueDate: { $gte: new Date(from) } } : {}, to ? { dueDate: { $lt: new Date(+new Date(to) + day) } } : {},
  ] };
  const [rows, meta] = await listPage(Task, filter, { page, pageSize, sort }, cardPopulate, '-description -acceptanceCriteria');
  ok(res, await withCounts(rows), meta);
});

/** Work created by hand inside a running project. */
const adhocBody = z.object({
  project: objectId, title: z.string().trim().min(2, 'Enter a title.').max(300), description: z.string().trim().max(5000).optional(), stageOrder: z.number().int().optional(),
  assignee: objectId, checker: objectId, priority: z.enum(PRIORITIES).default('medium'), estimatedMinutes: z.number().int().min(0).max(100_000).optional(), dueDate: z.iso.date(),
  requiredReport: z.string().trim().max(1000).optional(), subtasks: z.array(z.string().trim().min(1).max(300)).max(50).default([]), dependsOn: z.array(objectId).max(50).default([]), labels: z.array(z.string().trim().max(40)).max(10).default([]),
});
export function createAdhoc(req, input) {
  return tasks.inTransaction(async (session, emit) => {
    const project = await Project.findById(input.project).session(session);
    const problem = await allocationProblem(project.organization, input.assignee, input.checker);
    if (problem) throw badRequest(problem);
    const stage = project.stages.find((s) => s.order === (input.stageOrder ?? project.currentStage?.order)) ?? project.stages.at(-1);
    if (stage.clearedAt) throw conflict('That stage is already finished. Choose the current stage or a later one.');
    if (input.dependsOn.length && (await Task.countDocuments({ _id: { $in: input.dependsOn }, project: project._id, isCard: true, 'stage.order': { $lte: stage.order } }).session(session)) !== input.dependsOn.length) throw badRequest('A prerequisite must be a task of this project in the same stage or an earlier one.');
    const count = await Task.countDocuments({ project: project._id, isCard: true }).session(session);
    const { org } = await orgClock(project.organization);
    const shared = {
      organization: project.organization, project: project._id, kind: 'adhoc', stage: { order: stage.order, name: stage.title }, workstream: 'Added tasks', priority: input.priority,
      assignee: input.assignee, checker: input.checker, dueDate: atHour(input.dueDate, 18, org.timeZone), plannedStartDate: new Date(), status: 'waiting', isDemo: project.isDemo,
    };
    const code = `${project.code}-T${String(count + 1).padStart(3, '0')}`;
    const [card] = await Task.create([{ ...shared, code, title: input.title, description: input.description, estimatedMinutes: input.estimatedMinutes, requiredReport: input.requiredReport, labels: input.labels, dependsOn: input.dependsOn, order: 10_000 + count, isLeaf: !input.subtasks.length }], { session });
    if (input.subtasks.length) await Task.insertMany(input.subtasks.map((title, i) => ({ ...shared, code: `${code}.${i + 1}`, title, isCard: false, isLeaf: true, card: card._id, parent: card._id, order: i })), { session });
    await TaskEvent.create([{ organization: project.organization, project: project._id, task: card._id, actor: req.user?._id, type: 'created' }], { session });
    await tasks.settle(project._id, session, emit, { actor: req.user, automated: req.automated });
    return Task.findById(card._id).session(session).lean();
  });
}
taskRoutes.post('/', requirePermission('tasks.create'), validate({ body: adhocBody }), async (req, res) => {
  await assertReferences(req.user.organization, req.valid.body, { project: Project, assignee: Employee, checker: Employee });
  await tasks.assertManages(req, req.valid.body.project, 'tasks.create');
  created(res, present(await createAdhoc(req, req.valid.body)));
});

/** Loads a card the caller may see. A subtask id leads to its card. */
export async function visibleCard(req, id, permission = 'tasks.view') {
  const { anyTask } = await accessWith(req, permission);
  const found = await Task.findOne({ $and: [anyTask, { _id: id }] }).select('card isCard').lean();
  if (!found) throw notFound('Task');
  return found.isCard ? found._id : found.card;
}

taskRoutes.get('/:id', requirePermission('tasks.view'), validate(idParam), async (req, res) => {
  const id = await visibleCard(req, req.valid.params.id);
  const card = await Task.findById(id).populate(people).populate('assignedBy', 'name').populate({ path: 'project', populate: [{ path: 'projectManager', select: 'name' }, { path: 'client', select: 'companyName' }] }).lean();
  const [nodes, submissions, comments, history, files, cards, { org }] = await Promise.all([
    Task.find({ card: id }).sort('order').select('title status ticked skippedAlone isLeaf parent order dependsOn reason').lean(),
    Submission.find({ task: id }).sort('-number').populate('submittedBy decidedBy checker', 'name').lean(),
    Comment.find({ task: id }).sort('createdAt').populate('author', 'name').lean(),
    TaskEvent.find({ task: id }).sort('-at').limit(100).populate('actor', 'name').lean(),
    Attachment.find({ task: id, status: 'stored', isLatest: true }).sort('-createdAt').populate('uploadedBy', 'name').lean(),
    tasks.workflowCards(card.project._id), orgClock(req.user.organization),
  ]);
  const { project } = await accessWith(req, 'tasks.assign');
  const manages = Boolean(await Project.exists({ $and: [project, { _id: card.project._id }] }));
  const link = (c) => ({ id: c._id, code: c.code, title: c.title, status: c.status });
  const opensNext = cards.filter((c) => c.dependsOn?.some((d) => d.equals(id)));
  const waiting = card.status === 'waiting' ? blockers(card, cards, card.project.stages, { requireSignOff: org.requireStageSignOff }) : null;
  const { stages: _s, allocations: _a, workstreams: _w, ...projectView } = card.project;
  ok(res, {
    ...present({ ...card, project: projectView }), subtasks: present(nodes), checklist: checklist(nodes.filter((n) => n.isLeaf)),
    submissions: present(submissions), commentList: present(comments), history: present(history), files: present(files),
    waitsOn: cards.filter((c) => card.dependsOn?.some((d) => d.equals(c._id))).map(link), opensNext: opensNext.map(link),
    blockedBy: waiting && { stageLocked: waiting.stageLocked, tasks: waiting.tasks.map(link) },
    actions: availableActions(req, card, manages), canReassign: manages && Boolean(req.permissions['tasks.reassign']) && !['completed', 'skipped', 'checker_approved'].includes(card.status),
    canEdit: manages && Boolean(req.permissions['tasks.edit']), canTick: card.status === 'in_progress' && String(card.assignee?._id) === String(req.user.employee?._id), canSkipSubtasks: manages && Boolean(req.permissions['tasks.skip']),
    reviewSkipped: card.status === 'completed' && (await tasks.finishedWithoutReview([id])).has(String(id)),
    isWatching: (card.watchers ?? []).some((w) => w.equals(req.user._id)),
  });
});

taskRoutes.get('/:id/dependencies', requirePermission('tasks.view'), validate(idParam), async (req, res) => {
  const id = await visibleCard(req, req.valid.params.id);
  const { project } = await Task.findById(id).select('project').lean();
  const after = downstream(id, await tasks.workflowCards(project));
  const view = (c) => ({ id: c._id, code: c.code, title: c.title, status: c.status });
  ok(res, { downstream: after.map(view), affectedByReopening: after.filter((c) => !['waiting', 'ready'].includes(c.status)).map(view) });
});

const editBody = z.object({
  title: z.string().trim().min(2).max(300), description: z.string().trim().max(5000), priority: z.enum(PRIORITIES), dueDate: z.iso.date(), estimatedMinutes: z.number().int().min(0).max(100_000),
  labels: z.array(z.string().trim().min(1).max(40)).max(10), requiredReport: z.string().trim().max(1000),
}).partial().extend({ version: z.number().int().optional() });
taskRoutes.patch('/:id', requirePermission('tasks.edit'), validate({ ...idParam, body: editBody }), async (req, res) => {
  const { version, dueDate, ...values } = req.valid.body;
  const task = await Task.findOne({ _id: req.valid.params.id, organization: req.user.organization, isCard: true });
  if (!task) throw notFound('Task');
  await tasks.assertManages(req, task.project, 'tasks.edit');
  assertVersion(task, version);
  if (['completed', 'skipped'].includes(task.status)) throw conflict('This task is finished. Reopen it to make changes.');
  if (dueDate) {
    const { org } = await orgClock(task.organization);
    values.dueDate = atHour(dueDate, 18, org.timeZone);
    // A task cannot be due before the work it waits for.
    const before = await Task.findOne({ _id: { $in: task.dependsOn }, status: { $nin: ['completed', 'skipped'] }, dueDate: { $gt: values.dueDate } }).lean();
    if (before) throw badRequest('Some fields need attention.', [{ field: 'dueDate', message: `This waits on “${before.title}”, which is due later.` }]);
  }
  const previous = Object.fromEntries(Object.keys(values).map((k) => [k, task.get(k)]));
  task.set(values);
  task.increment();
  await task.save();
  if (values.dueDate) await Task.updateMany({ card: task._id }, { dueDate: values.dueDate });
  const entry = await TaskEvent.create({ organization: task.organization, project: task.project, task: task._id, actor: req.user._id, type: 'edited', details: { previous, next: values } });
  publish({ id: String(entry._id), type: 'task.edited', organization: task.organization, project: task.project, task: task._id, actor: req.user._id });
  ok(res, present(task));
});

/** One endpoint per action, as listed in the engine: POST /tasks/:id/assign, /start, /submit, /approve and so on. */
const actionBody = z.object({ reason, report: z.string().trim().max(20_000).optional(), actualMinutes: z.number().int().min(0).max(100_000).optional(), assignee: objectId.optional(), checker: objectId.optional() });
for (const [action, rule] of Object.entries(ACTIONS)) {
  taskRoutes.post(`/:id/${action.replaceAll('_', '-')}`, requirePermission(rule.permission), validate({ ...idParam, body: actionBody }), async (req, res) => ok(res, present(await tasks.perform(req, req.valid.params.id, action, req.valid.body))));
}
taskRoutes.post('/:id/reassign', requirePermission('tasks.reassign'), validate({ ...idParam, body: z.object({ assignee: objectId.optional(), checker: objectId.optional(), reason: z.string().trim().min(3, 'Give a reason.').max(1000) }) }), async (req, res) => ok(res, present(await tasks.reassign(req, req.valid.params.id, req.valid.body))));
taskRoutes.post('/:id/tick', requirePermission('tasks.submit'), validate({ ...idParam, body: z.object({ ticked: z.boolean() }) }), async (req, res) => ok(res, await tasks.tick(req, req.valid.params.id, req.valid.body.ticked)));
taskRoutes.post('/:id/skip-subtask', requirePermission('tasks.skip'), validate({ ...idParam, body: z.object({ skip: z.boolean(), reason }) }), async (req, res) => ok(res, await tasks.skipSubtask(req, req.valid.params.id, req.valid.body)));

taskRoutes.post('/:id/watch', requirePermission('tasks.view'), validate({ ...idParam, body: z.object({ watching: z.boolean() }) }), async (req, res) => {
  const id = await visibleCard(req, req.valid.params.id);
  await Task.updateOne({ _id: id }, { [req.valid.body.watching ? '$addToSet' : '$pull']: { watchers: req.user._id } });
  ok(res, req.valid.body);
});

taskRoutes.post('/:id/comments', requirePermission('tasks.view'), validate({ ...idParam, body: z.object({ text: z.string().trim().min(1, 'Write a comment.').max(5000), mentions: z.array(objectId).max(20).default([]) }) }), async (req, res) => {
  const id = await visibleCard(req, req.valid.params.id);
  const { text, mentions } = req.valid.body;
  await assertReferences(req.user.organization, { mentions }, { mentions: User });
  const task = await Task.findById(id).lean();
  const comment = await Comment.create({ organization: task.organization, task: id, author: req.user._id, text, mentions });
  publish({ id: String(comment._id), type: 'task.comment', organization: task.organization, project: task.project, task: id, actor: req.user._id, mentions, text });
  created(res, present(comment));
});

/** People who can be mentioned or chosen on tasks. Names only, so it needs no access to employee records. */
export const peopleRoutes = Router();
peopleRoutes.use(authenticate);
peopleRoutes.get('/employees', async (req, res) => ok(res, (await Employee.find({ organization: req.user.organization, employmentStatus: 'active' }).sort('name').populate('pod', 'name').lean()).map((e) => ({ id: e._id, name: e.name, designation: e.designation, pod: e.pod?.name ?? null, podId: e.pod?._id ?? null, availability: e.availability }))));
peopleRoutes.get('/users', async (req, res) => ok(res, (await User.find({ organization: req.user.organization, status: 'active' }).sort('name').select('name').lean()).map((u) => ({ id: u._id, name: u.name }))));

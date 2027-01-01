import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { accessFor, accessWith, orgClock } from '../../services/access.js';
import { assertVersion, idParam, searchFilter } from '../../utils/crud.js';
import { conflict, notFound } from '../../utils/errors.js';
import { created, objectId, ok, pageMeta, pageQuery } from '../../utils/http.js';
import { present } from '../../utils/present.js';
import { atHour } from '../../utils/time.js';
import { audit } from '../audit/audit.js';
import { projectCards } from '../dashboard/projectCards.js';
import { progressOf } from '../dashboard/metrics.js';
import { evaluate } from '../tasks/engine.js';
import { PENDING_STATUSES, PRIORITIES, Task, TaskEvent } from '../tasks/task.model.js';
import { cardPopulate, withCounts } from '../tasks/task.routes.js';
import { assignReady, signOffStage, workflowCards } from '../tasks/task.service.js';
import { Project, PROJECT_STATUSES } from './project.model.js';
import { activeTemplates, createProject, previewProject, templateServices } from './project.service.js';

export const projectRoutes = Router();
projectRoutes.use(authenticate);

projectRoutes.get('/', requirePermission('projects.view'), validate({ query: pageQuery.extend({ search: z.string().trim().max(100).optional(), status: z.enum(PROJECT_STATUSES).optional(), pod: objectId.optional(), client: objectId.optional(), projectManager: objectId.optional(), priority: z.enum(PRIORITIES).optional(), sort: z.enum(['expectedCompletionDate', '-expectedCompletionDate', 'name', '-name', '-startDate']).default('expectedCompletionDate') }) }), async (req, res) => {
  const { page, pageSize, sort, search, ...equal } = req.valid.query;
  const { project } = await accessFor(req);
  const filter = { $and: [project, Object.fromEntries(Object.entries(equal).filter(([, v]) => v)), equal.status ? {} : { status: { $ne: 'archived' } }, searchFilter(search, ['name', 'code'])] };
  const [rows, total] = await Promise.all([projectCards(filter, await orgClock(req.user.organization), { sort, skip: (page - 1) * pageSize, limit: pageSize }), Project.countDocuments(filter)]);
  ok(res, rows, pageMeta({ page, pageSize }, total));
});

/* Creation wizard */
const planBody = z.object({ template: objectId, pod: objectId.optional(), members: z.array(objectId).max(50).default([]), services: z.array(z.string().max(100)).max(50).default([]), startDate: z.iso.date('Choose a start date.'), overrides: z.record(z.string(), objectId).default({}) });
projectRoutes.get('/options/templates', requirePermission('projects.create'), async (req, res) => ok(res, present(await activeTemplates(req.user.organization))));
projectRoutes.get('/options/services/:id', requirePermission('projects.create'), validate(idParam), async (req, res) => ok(res, await templateServices(req.user.organization, req.valid.params.id)));
projectRoutes.post('/preview', requirePermission('projects.create'), validate({ body: planBody }), async (req, res) => ok(res, await previewProject(req.user.organization, req.valid.body)));
projectRoutes.post('/', requirePermission('projects.create'), validate({ body: planBody.extend({ name: z.string().trim().min(2, 'Enter a project name.').max(150), description: z.string().trim().max(3000).optional(), client: objectId, projectManager: objectId, priority: z.enum(PRIORITIES).default('medium'), expectedCompletionDate: z.iso.date().optional(), idempotencyKey: z.string().min(8).max(100).optional() }) }), async (req, res) => {
  const input = req.valid.body;
  if (req.scope !== 'organization' && String(req.user.employee?._id) !== input.projectManager) throw conflict('You can only create projects that you manage.');
  const project = await createProject({ organization: req.user.organization, user: req.user, input });
  await audit(req, { action: 'project.created', module: 'projects', recordId: project._id, after: { name: input.name, code: project.code } });
  created(res, { id: project._id, code: project.code });
});

/** Loads a project inside the caller's scope for the permission on the route. */
async function load(req) {
  const { project } = await accessFor(req);
  const found = await Project.findOne({ $and: [project, { _id: req.valid.params.id }] });
  if (!found) throw notFound('Project');
  return found;
}

async function stageSummary(project) {
  const [{ org }, cards, leaves] = await Promise.all([
    orgClock(project.organization), workflowCards(project._id),
    Task.aggregate([{ $match: { project: project._id, isLeaf: true, kind: { $ne: 'recurring' } } }, { $group: { _id: { stage: '$stage.order', status: '$status' }, n: { $sum: 1 } } }]),
  ]);
  const state = evaluate(cards, project.stages, { requireSignOff: org.requireStageSignOff });
  return {
    isFinished: state.isFinished, requireSignOff: org.requireStageSignOff,
    stages: project.stages.map((s) => {
      const of = state.stages.find((x) => x.order === s.order);
      const mine = cards.filter((c) => c.stage.order === s.order);
      const counts = Object.groupBy(mine, (c) => c.status);
      return {
        ...present(s), state: of.isCleared ? (of.awaitsSignOff ? 'sign_off' : 'cleared') : of.isOpen ? 'open' : 'locked',
        ...progressOf(Object.fromEntries(leaves.filter((l) => l._id.stage === s.order).map((l) => [l._id.status, l.n]))),
        tasks: mine.length, byStatus: Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, v.length])),
      };
    }),
  };
}

projectRoutes.get('/:id', requirePermission('projects.view'), validate(idParam), async (req, res) => {
  const project = await load(req);
  await project.populate([{ path: 'client', select: 'companyName industry code' }, { path: 'projectManager', select: 'name designation' }, { path: 'pod', select: 'name' }, { path: 'members', select: 'name designation availability' }, { path: 'template', select: 'name' }, { path: 'allocations.employee', select: 'name designation availability' }]);
  const [card] = await projectCards({ _id: project._id }, await orgClock(project.organization), {});
  const manages = async (permission) => Boolean(req.permissions[permission]) && Boolean(await Project.exists({ $and: [(await accessWith(req, permission)).project, { _id: project._id }] }));
  ok(res, { ...present(project), ...(await stageSummary(project)), summary: card, can: { edit: await manages('projects.edit'), assign: await manages('tasks.assign'), create: await manages('tasks.create') } });
});

/** The PM Board: every stage, plus the cards of one stage. Subtasks load when a card is opened. */
projectRoutes.get('/:id/board', requirePermission('projects.view'), validate({ ...idParam, query: z.object({ stage: z.coerce.number().int().optional() }) }), async (req, res) => {
  const project = await load(req);
  const summary = await stageSummary(project);
  const order = req.valid.query.stage ?? project.currentStage?.order ?? 1;
  const { anyTask } = await accessWith(req, 'tasks.view');
  const { today } = await orgClock(project.organization);
  const cards = await Task.find({ $and: [anyTask, { project: project._id, isCard: true, kind: { $ne: 'recurring' }, 'stage.order': order }] }).sort('order').select('-description -acceptanceCriteria').populate(cardPopulate).lean();
  const isOverdue = (c) => PENDING_STATUSES.includes(c.status) && c.dueDate < today;
  ok(res, { ...summary, stage: order, cards: (await withCounts(present(cards))).map((c) => ({ ...c, isOverdue: isOverdue(c) })) });
});

/** Every card with its dates and dependencies, for the roadmap and Gantt. */
projectRoutes.get('/:id/roadmap', requirePermission('projects.view'), validate(idParam), async (req, res) => {
  const project = await load(req);
  const [summary, cards] = await Promise.all([stageSummary(project), Task.find({ project: project._id, isCard: true, kind: { $ne: 'recurring' } }).sort('stage.order order').select('code title status stage workstream plannedStartDate dueDate startedAt completedAt dependsOn assignee').populate('assignee', 'name').lean()]);
  ok(res, { ...summary, startDate: project.startDate, cards: present(cards) });
});

projectRoutes.get('/:id/activity', requirePermission('projects.view'), validate({ ...idParam, query: pageQuery }), async (req, res) => {
  const project = await load(req);
  const { page, pageSize } = req.valid.query;
  const filter = { project: project._id };
  const [rows, total] = await Promise.all([TaskEvent.find(filter).sort('-at').skip((page - 1) * pageSize).limit(pageSize).populate('actor', 'name').populate('task', 'title code').lean(), TaskEvent.countDocuments(filter)]);
  ok(res, present(rows), pageMeta({ page, pageSize }, total));
});

const editBody = z.object({ name: z.string().trim().min(2).max(150), description: z.string().trim().max(3000), priority: z.enum(PRIORITIES), expectedCompletionDate: z.iso.date(), status: z.enum(['active', 'on_hold', 'completed', 'cancelled', 'archived']) }).partial().extend({ version: z.number().int().optional() });
projectRoutes.patch('/:id', requirePermission('projects.edit'), validate({ ...idParam, body: editBody }), async (req, res) => {
  const project = await load(req);
  const { version, status, expectedCompletionDate, ...values } = req.valid.body;
  assertVersion(project, version);
  const { org, now } = await orgClock(project.organization);
  if (expectedCompletionDate) values.expectedCompletionDate = atHour(expectedCompletionDate, 18, org.timeZone);
  if (status) {
    const { isFinished } = await stageSummary(project);
    if (status === 'completed' && !isFinished) throw conflict('Finish or skip every task before completing the project.');
    // Leaving a hold returns the project to whatever its current stage calls for.
    values.status = status === 'active' ? project.stages.find((s) => s.order === project.currentStage?.order)?.projectStatus ?? 'active' : status;
    values.completedAt = status === 'completed' ? now : undefined;
  }
  const before = Object.fromEntries(Object.keys(values).map((k) => [k, project.get(k)]));
  project.set(values);
  await project.save();
  await audit(req, { action: 'project.updated', module: 'projects', recordId: project._id, before, after: values });
  ok(res, { version: project.__v, status: project.status });
});

projectRoutes.post('/:id/assign-ready', requirePermission('tasks.assign'), validate({ ...idParam, body: z.object({ employee: objectId.optional() }) }), async (req, res) => ok(res, await assignReady(req, req.valid.params.id, req.valid.body.employee)));
projectRoutes.post('/:id/stages/:order/sign-off', requirePermission('tasks.complete'), validate({ params: z.object({ id: objectId, order: z.coerce.number().int() }) }), async (req, res) => ok(res, await signOffStage(req, req.valid.params.id, req.valid.params.order)));

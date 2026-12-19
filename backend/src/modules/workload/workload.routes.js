import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { accessFor, orgClock } from '../../services/access.js';
import { objectId, ok } from '../../utils/http.js';
import { present } from '../../utils/present.js';
import { Designation, Pod, Position } from '../organization/organization.models.js';
import { latestPublished } from '../projects/project.service.js';
import { PENDING_STATUSES, Task } from '../tasks/task.model.js';
import { indexNodes } from '../workflows/definition.js';
import { WorkflowTemplate } from '../workflows/workflow.models.js';
import { simulate } from './simulate.js';
import { workload } from './workload.service.js';

export const workloadRoutes = Router();
workloadRoutes.use(authenticate);
workloadRoutes.get('/', requirePermission('workload.view'), validate({ query: z.object({ days: z.coerce.number().int().min(1).max(20).default(10) }) }), async (req, res) => {
  const [access, clock] = await Promise.all([accessFor(req), orgClock(req.user.organization)]);
  const [load, unallocated, vacancies] = await Promise.all([
    workload(access.employee, clock, req.valid.query.days),
    Task.find({ $and: [access.task, { isCard: true, status: { $in: PENDING_STATUSES }, $or: [{ assignee: null }, { checker: null }] }] }).limit(50).select('code title').lean(),
    req.permissions['pods.view'] ? Position.find({ organization: req.user.organization, isOccupied: false }).populate('pod', 'name').populate({ path: 'backupPosition', select: 'code', populate: { path: 'holder', select: 'name' } }).lean() : [],
  ]);
  ok(res, { ...load, unallocated: present(unallocated), vacancies: present(vacancies) });
});
workloadRoutes.get('/options', requirePermission('workload.configure'), async (req, res) => {
  const [templates, roles] = await Promise.all([WorkflowTemplate.find({ organization: req.user.organization, status: 'active' }).sort('name').lean(), Designation.find({ organization: req.user.organization, isActive: true, canExecute: true }).sort('name').lean()]);
  ok(res, { templates: present(templates), roles: roles.map((r) => ({ key: r.key, name: r.name })) });
});
workloadRoutes.post('/simulate', requirePermission('workload.configure'), validate({ body: z.object({
  template: objectId, projects: z.number().int().min(1).max(6), startGap: z.number().int().min(0).max(10), extraPods: z.number().int().min(0).max(5).default(0), extraPeople: z.record(z.string(), z.number().int().min(0).max(20)).default({}), hoursPerDay: z.number().min(1).max(16).default(8), effortFactor: z.number().min(0.1).max(5).default(1), defaultMinutes: z.number().int().min(0).max(5000).default(60),
}) }), async (req, res) => {
  const { template, hoursPerDay, ...input } = req.valid.body;
  const organization = req.user.organization;
  const [version, seats, roles, pods] = await Promise.all([latestPublished(organization, template), Position.find({ organization, isOccupied: true }).populate('designation pod').lean(), Designation.find({ organization }).lean(), Pod.find({ organization, isActive: true }).sort('name').lean()]);
  const stages = new Map(version.stages.map((s) => [s.key, s]));
  const index = indexNodes(version.nodes);
  const inside = new Map();
  for (const n of version.nodes) if (n.parentKey && index.isLeaf(n.key)) inside.set(index.cardOf(n.key), (inside.get(index.cardOf(n.key)) ?? 0) + (n.estimatedMinutes ?? 0));
  const cards = version.nodes.filter((n) => !n.parentKey).map((n) => { const s = stages.get(n.stageKey); const startDay = n.startDay ?? s.dayStart; return { role: n.executionRole, startDay, dueDay: Math.max(startDay, n.dueDay ?? s.dayEnd), minutes: n.estimatedMinutes || inside.get(n.key) || 0 }; });
  ok(res, { ...simulate({ ...input, cards, minutesPerDay: hoursPerDay * 60, pods: pods.map((p) => p.name), seats: seats.map((s) => ({ role: s.designation?.key, pod: s.pod?.name ?? null })), roles: Object.fromEntries(roles.map((r) => [r.key, r.name])) }), withoutEstimate: cards.filter((c) => !c.minutes).length });
});

import mongoose from 'mongoose';
import { orgClock } from '../../services/access.js';
import { badRequest, conflict, notFound } from '../../utils/errors.js';
import { atHour, shiftWorkingDays } from '../../utils/time.js';
import { Client } from '../clients/client.model.js';
import { Employee, Pod } from '../organization/organization.models.js';
import { loadSeats, resolveRole } from '../tasks/allocation.js';
import { Task, TaskEvent } from '../tasks/task.model.js';
import { inTransaction, settle } from '../tasks/task.service.js';
import { indexNodes, splitDependencies, summarise } from '../workflows/definition.js';
import { WorkflowTemplate, WorkflowVersion } from '../workflows/workflow.models.js';
import { Project } from './project.model.js';

export async function latestPublished(organization, template) {
  const version = await WorkflowVersion.findOne({ organization, template, status: 'published' }).sort('-number').lean();
  if (!version) throw badRequest('Some fields need attention.', [{ field: 'template', message: 'This workflow has no published version yet.' }]);
  return version;
}

/** Keeps the workstreams that always apply and those of the chosen services. */
function forServices({ stages, nodes }, services) {
  const wanted = stages.map((s) => ({ ...s, workstreams: s.workstreams.filter((w) => !w.service || services.includes(w.service)) }));
  const keys = new Set(wanted.flatMap((s) => s.workstreams.map((w) => w.key)));
  return { stages: wanted, nodes: nodes.filter((n) => keys.has(n.workstreamKey)) };
}

/** Resolves who does and who checks each kind of work in a workflow. `overrides` maps "doer" or "doer>checker" to an employee id. */
function allocate(nodes, pod, seats, overrides = {}, staff = new Map(), members = []) {
  const pairs = new Map();
  for (const card of nodes.filter((n) => !n.parentKey)) {
    const id = `${card.executionRole}>${card.checkerRole}`;
    const entry = pairs.get(id) ?? { id, executionRole: card.executionRole, checkerRole: card.checkerRole, tasks: 0 };
    entry.tasks += 1;
    pairs.set(id, entry);
  }
  for (const entry of pairs.values()) {
    const chosen = (key) => overrides[key] && staff.get(String(overrides[key]));
    const doer = chosen(entry.executionRole) ? { employee: chosen(entry.executionRole), via: 'manual' } : resolveRole(entry.executionRole, pod, seats, { members });
    const checker = chosen(entry.id) ? { employee: chosen(entry.id), via: 'manual' } : resolveRole(entry.checkerRole, pod, seats, { checking: true, not: doer.employee?._id, members });
    if (checker.employee && doer.employee && String(checker.employee._id) === String(doer.employee._id)) checker.problem = 'The checker must be a different person.';
    Object.assign(entry, { doer, checker });
  }
  return pairs;
}

const podStaff = async (organization) => new Map((await Employee.find({ organization, employmentStatus: 'active' }).lean()).map((e) => [String(e._id), e]));
const person = (r) => ({ employee: r.employee && { id: r.employee._id, name: r.employee.name }, via: r.via, problem: r.problem ?? null, warning: r.warning ?? null });

/** Steps 7 to 9 of the wizard: what would be created, who would do it and what is unresolved. Changes nothing. */
export async function previewProject(organization, { template, pod, members, services = [], startDate, overrides }) {
  const [version, seats, staff, clock] = await Promise.all([latestPublished(organization, template), loadSeats(organization), podStaff(organization), orgClock(organization)]);
  const definition = forServices(version, services);
  const pairs = [...allocate(definition.nodes, pod, seats, overrides, staff, members).values()];
  const summary = summarise(definition);
  return {
    version: version.number, summary,
    stages: definition.stages.map((s, i) => ({ ...summary.perStage[i], startsOn: shiftWorkingDays(startDate, s.dayStart, clock.calendar), endsOn: shiftWorkingDays(startDate, s.dayEnd, clock.calendar) })),
    allocations: pairs.map((p) => ({ id: p.id, executionRole: p.executionRole, checkerRole: p.checkerRole, tasks: p.tasks, doer: person(p.doer), checker: person(p.checker) })),
    unresolved: pairs.filter((p) => p.doer.problem || p.checker.problem).length,
  };
}

const nextCode = async (Model, prefix, organization, session) => {
  const last = await Model.findOne({ organization, code: { $regex: `^${prefix}-\\d+$` } }).sort('-code').select('code').collation({ locale: 'en', numericOrdering: true }).session(session).lean();
  return `${prefix}-${String(Number(last?.code.split('-')[1] ?? 0) + 1).padStart(3, '0')}`;
};
export const nextClientCode = (organization) => nextCode(Client, 'CL', organization, null);
export const nextEmployeeCode = (organization) => nextCode(Employee, 'GV', organization, null);

/** Creates a project with its own copy of the workflow, people already resolved, and the first tasks ready. */
export async function createProject({ organization, user, input, isDemo = false }) {
  if (input.idempotencyKey) {
    const existing = await Project.findOne({ organization, idempotencyKey: input.idempotencyKey });
    if (existing) return existing;
  }
  const [client, manager, pod, version, seats, staff, clock] = await Promise.all([
    Client.findOne({ _id: input.client, organization }), Employee.findOne({ _id: input.projectManager, organization, employmentStatus: 'active' }), input.pod ? Pod.findOne({ _id: input.pod, organization, isActive: true }) : null,
    latestPublished(organization, input.template), loadSeats(organization), podStaff(organization), orgClock(organization),
  ]);
  if (!client) throw notFound('Client');
  if (input.pod && !pod) throw notFound('Pod');
  const members = [...new Set(input.members ?? [])];
  if (members.some((id) => !staff.has(id))) throw badRequest('Some fields need attention.', [{ field: 'members', message: 'Choose only active employees.' }]);
  if (!manager || !seats.some((s) => s.designation?.key === 'PM' && s.holder?._id.equals(manager._id))) throw badRequest('Some fields need attention.', [{ field: 'projectManager', message: 'Choose someone who holds a Project Manager position.' }]);

  const { stages, nodes } = forServices(version, input.services ?? []);
  if (!nodes.length) throw badRequest('This workflow has no tasks for the chosen services.');
  const pairs = allocate(nodes, pod?._id, seats, input.overrides, staff, members);
  const unresolved = [...pairs.values()].filter((p) => p.doer.problem || p.checker.problem);
  if (unresolved.length) throw conflict(`${unresolved.length} allocations are unresolved. Choose a person for each before creating the project.`);

  const day = (n) => shiftWorkingDays(input.startDate, n, clock.calendar);
  const days = new Map();
  const dayOf = (n) => { if (!days.has(n)) days.set(n, day(n)); return days.get(n); };
  const tz = clock.org.timeZone;
  const index = indexNodes(nodes);
  const { cards, inner } = splitDependencies(nodes, index);
  const ids = new Map(nodes.map((n) => [n.key, new mongoose.Types.ObjectId()]));
  const stageAt = new Map(stages.map((s, i) => [s.key, { ...s, order: i + 1 }]));
  const streamTitle = new Map(stages.flatMap((s) => s.workstreams.map((w) => [w.key, w.title])));
  const leafMinutes = new Map();
  for (const n of nodes) if (n.parentKey && index.isLeaf(n.key)) { const c = index.cardOf(n.key); leafMinutes.set(c, (leafMinutes.get(c) ?? 0) + (n.estimatedMinutes ?? 0)); }
  const goLive = stages.find((s) => s.projectStatus === 'go_live');
  const lastDay = Math.max(...stages.map((s) => s.dayEnd));

  return inTransaction(async (session, emit) => {
    const code = await nextCode(Project, 'PRJ', organization, session);
    const [project] = await Project.create([{
      organization, code, name: input.name, description: input.description, client: client._id, projectManager: manager._id, pod: pod?._id, members, priority: input.priority, services: input.services, isDemo,
      status: stages[0].projectStatus ?? 'active', template: version.template, workflowVersion: version._id, workflowNumber: version.number, idempotencyKey: input.idempotencyKey,
      startDate: atHour(dayOf(0), 9, tz), expectedGoLiveDate: goLive && atHour(dayOf(goLive.dayEnd), 18, tz), expectedCompletionDate: input.expectedCompletionDate ? atHour(input.expectedCompletionDate, 18, tz) : atHour(dayOf(lastDay), 18, tz),
      stages: stages.map((s, i) => ({ key: s.key, order: i + 1, title: s.title, projectStatus: s.projectStatus, plannedStart: atHour(dayOf(s.dayStart), 9, tz), plannedEnd: atHour(dayOf(s.dayEnd), 18, tz) })),
      workstreams: stages.flatMap((s) => s.workstreams.map((w) => ({ key: w.key, stageKey: s.key, title: w.title }))),
      allocations: [...pairs.values()].flatMap((p) => [{ role: p.executionRole, employee: p.doer.employee._id, via: p.doer.via }, { role: p.id, employee: p.checker.employee._id, via: p.checker.via }]),
    }], { session });

    let number = 0;
    const rows = nodes.map((n, i) => {
      const cardNode = index.byKey.get(index.cardOf(n.key));
      const stage = stageAt.get(n.stageKey);
      const { doer, checker } = pairs.get(`${cardNode.executionRole}>${cardNode.checkerRole}`);
      const isCard = !n.parentKey;
      if (isCard) number += 1;
      return {
        _id: ids.get(n.key), organization, project: project._id, isDemo, code: isCard ? `${code}-T${String(number).padStart(3, '0')}` : `${code}-${n.key}`, templateKey: n.key,
        title: n.title, description: n.description, stage: { order: stage.order, name: stage.title }, workstreamKey: n.workstreamKey, workstream: streamTitle.get(n.workstreamKey),
        isCard, isLeaf: index.isLeaf(n.key), card: isCard ? null : ids.get(cardNode.key), parent: isCard ? null : ids.get(n.parentKey), order: isCard ? i : n.order,
        executionRole: cardNode.executionRole, checkerRole: cardNode.checkerRole, assignee: doer.employee._id, checker: checker.employee._id, priority: n.priority ?? 'medium', status: 'waiting',
        estimatedMinutes: n.estimatedMinutes || (isCard && leafMinutes.get(n.key)) || undefined,
        plannedStartDate: atHour(dayOf(n.startDay ?? cardNode.startDay ?? stage.dayStart), 9, tz), dueDate: atHour(dayOf(n.dueDay ?? cardNode.dueDay ?? stage.dayEnd), 18, tz),
        dependsOn: (isCard ? cards.get(n.key) : inner.get(n.key) ?? []).map((k) => ids.get(k)),
        requiredReport: n.requiredReport, evidenceRequired: n.evidenceRequired, acceptanceCriteria: n.acceptanceCriteria, optional: n.optional,
      };
    });
    await Task.insertMany(rows, { session });
    await TaskEvent.create([{ organization, project: project._id, actor: user?._id, type: 'project_created' }], { session });
    const settled = await settle(project._id, session, emit, { actor: user });
    emit({ id: `created:${project._id}`, type: 'project.created', organization, project: project._id, actor: user?._id });
    return settled.project;
  });
}

export async function templateServices(organization, template) {
  const version = await latestPublished(organization, template);
  return [...new Set(version.stages.flatMap((s) => s.workstreams.map((w) => w.service)).filter(Boolean))].sort();
}
export const activeTemplates = (organization) => WorkflowTemplate.find({ organization, status: 'active' }).sort('name').lean();

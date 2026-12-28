import mongoose from 'mongoose';
import { accessWith } from '../../services/access.js';
import { publish } from '../../services/events.js';
import { badRequest, conflict, forbidden, notFound } from '../../utils/errors.js';
import { Organization } from '../organization/organization.models.js';
import { Project } from '../projects/project.model.js';
import { allocationProblem } from './allocation.js';
import { ACTIONS, blockers, checklist, downstream, evaluate } from './engine.js';
import { Submission, Task, TaskEvent } from './task.model.js';

const cardFields = 'status stage dependsOn title code assignee checker kind dueDate order';
/** The cards that decide stages and unlocking. Recurring work runs beside the workflow and never blocks it. */
export const workflowCards = (project, session = null) => Task.find({ project, isCard: true, kind: { $ne: 'recurring' } }).select(cardFields).session(session).lean();

/** Runs `work(session, emit)` in a transaction and publishes the collected events only after it commits. */
export async function inTransaction(work) {
  let events, result;
  await mongoose.connection.transaction(async (session) => {
    events = [];
    result = await work(session, (event) => { events.push(event); return event; });
  });
  publish(events);
  return result;
}

/** Records history and prepares the matching event. */
async function record(session, emit, { actor, automated }, task, type, details = {}) {
  const [entry] = await TaskEvent.create([{ organization: task.organization, project: task.project, task: task._id, actor: actor?._id, type, ...details }], { session });
  emit({ id: String(entry._id), type: `task.${type}`, organization: task.organization, project: task.project, task: task._id, actor: actor?._id, automated, ...details });
}

/** Writes the same change to a card and its subtasks. Subtasks skipped on their own stay skipped. */
async function change(session, card, values, cardOnly = {}) {
  const done = await Task.updateOne({ _id: card._id, status: card.status }, { $set: { ...values, ...cardOnly }, $inc: { __v: 1 } }, { session });
  if (!done.matchedCount) throw conflict('This task just changed. Reload to see its current status.');
  await Task.updateMany({ card: card._id, skippedAlone: { $ne: true } }, { $set: values }, { session });
}

/**
 * Recalculates a project after a change: opens and closes cards, marks cleared stages, moves the project on.
 * Raising `revision` first makes two simultaneous changes to one project run one after the other.
 */
export async function settle(projectId, session, emit, by = {}) {
  const project = await Project.findOneAndUpdate({ _id: projectId }, { $inc: { revision: 1 } }, { session, returnDocument: 'after' });
  const { requireStageSignOff } = await Organization.findById(project.organization).session(session).lean();
  const cards = await workflowCards(projectId, session);
  const result = evaluate(cards, project.stages, { requireSignOff: requireStageSignOff });
  const move = (ids, from, to) => ids.length && Task.updateMany({ $or: [{ _id: { $in: ids }, status: from }, { card: { $in: ids }, status: from }] }, { $set: { status: to } }, { session });
  await move(result.open, 'waiting', 'ready');
  await move(result.close, 'ready', 'waiting');
  if (result.open.length) emit({ id: `ready:${projectId}:${project.revision}`, type: 'dependency.completed', organization: project.organization, project: project._id, tasks: result.open, actor: by.actor?._id, automated: by.automated });

  for (const state of result.stages) {
    const stage = project.stages.find((s) => s.order === state.order);
    if (state.isCleared && !stage.clearedAt) {
      stage.clearedAt = new Date();
      emit({ id: `stage:${projectId}:${state.order}:${project.revision}`, type: 'stage.completed', organization: project.organization, project: project._id, stage: { order: stage.order, title: stage.title }, awaitsSignOff: state.awaitsSignOff, actor: by.actor?._id, automated: by.automated });
    } else if (!state.isCleared && stage.clearedAt) { stage.clearedAt = undefined; stage.signedOffAt = undefined; stage.signedOffBy = undefined; }
  }
  const current = project.stages.find((s) => s.order === result.currentOrder);
  if (current) {
    project.currentStage = { order: current.order, name: current.title };
    const automatic = ['draft', 'onboarding', 'active', 'under_review', 'go_live', 'ongoing'];
    if (current.projectStatus && automatic.includes(project.status)) project.status = current.projectStatus;
  }
  await project.save({ session });
  return { project, ...result };
}

/** Finds a card the caller may act on as `by`, or explains why not. */
async function loadCard(req, id, action, session) {
  const rule = ACTIONS[action];
  const task = await Task.findOne({ _id: id, organization: req.user.organization, isCard: true }).session(session);
  if (!task) throw notFound('Task');
  const me = req.user.employee?._id;
  if (!req.permissions[rule.permission]) throw forbidden();
  if (rule.by === 'assignee' && !task.assignee?.equals(me)) throw forbidden('Only the person doing this task can do that.');
  if (rule.by === 'checker' && !task.checker?.equals(me)) throw forbidden('Only the checker of this task can do that.');
  if (rule.by === 'checker' && task.assignee?.equals(me)) throw forbidden('You cannot check your own work.');
  if (rule.by === 'manager') await assertManages(req, task.project, rule.permission);
  if (!rule.from.includes(task.status)) throw conflict(`This task is ${task.status.replaceAll('_', ' ')}, so you cannot ${rule.label.toLowerCase()} it.`);
  return task;
}

export async function assertManages(req, projectId, permission) {
  const { project } = await accessWith(req, permission);
  const found = await Project.findOne({ $and: [project, { _id: projectId }] }).select('status').lean();
  if (!found) throw forbidden('This project is not yours to manage.');
  if (['archived', 'cancelled'].includes(found.status)) throw conflict('This project is closed.');
}

/** Ids, as text, of the given finished cards that were recorded as done elsewhere, so nobody checked them. */
export async function finishedWithoutReview(ids) {
  const last = await TaskEvent.aggregate([{ $match: { task: { $in: ids }, type: { $in: ['complete', 'complete_external'] } } }, { $sort: { at: 1 } }, { $group: { _id: '$task', type: { $last: '$type' } } }]);
  return new Set(last.filter((e) => e.type === 'complete_external').map((e) => String(e._id)));
}

/** Work that was assigned when it was put off goes back to that person, unless they or the task are no longer able to start. */
async function wasAssigned(task, session) {
  const put = await TaskEvent.findOne({ task: task._id, type: 'defer' }).sort('-at').session(session).lean();
  if (put?.from !== 'assigned' || (await allocationProblem(task.organization, task.assignee, task.checker))) return false;
  if (task.kind === 'recurring') return true;
  const project = await Project.findById(task.project).session(session).lean();
  const { requireStageSignOff } = await Organization.findById(task.organization).session(session).lean();
  const waits = blockers(task, await workflowCards(task.project, session), project.stages, { requireSignOff: requireStageSignOff });
  return !waits.stageLocked && !waits.tasks.length;
}

const actor = (req) => ({ actor: req.user, automated: req.automated });

export function perform(req, id, action, input = {}) {
  const rule = ACTIONS[action];
  return inTransaction(async (session, emit) => {
    const task = await loadCard(req, id, action, session);
    if (rule.needsReason && !input.reason?.trim()) throw badRequest('Some fields need attention.', [{ field: 'reason', message: 'Give a reason.' }]);
    const now = new Date();
    const values = { status: rule.to };
    const cardOnly = { reason: input.reason ?? null };
    const details = { from: task.status, to: rule.to, reason: input.reason };

    if (action === 'assign') {
      const assignee = input.assignee ?? task.assignee, checker = input.checker ?? task.checker;
      const problem = await allocationProblem(task.organization, assignee, checker);
      if (problem) throw badRequest(problem);
      Object.assign(values, { assignee, checker });
      cardOnly.assignedBy = req.user._id;
      if (input.dueDate) values.dueDate = input.dueDate;
    }
    if (action === 'bring_back' && (await wasAssigned(task, session))) { values.status = 'assigned'; details.to = 'assigned'; }
    if (action === 'start' && !task.startedAt) cardOnly.startedAt = now;
    if (action === 'submit') {
      const leaves = await Task.find({ card: task._id, isLeaf: true }).session(session).lean();
      if (!checklist(leaves).isDone) throw badRequest('Tick every subtask before you submit.');
      if (task.requiredReport && !input.report?.trim()) throw badRequest('Some fields need attention.', [{ field: 'report', message: 'This task needs a report.' }]);
      if (task.evidenceRequired && !(await mongoose.model('Attachment').exists({ task: task._id, status: 'stored' }).session(session))) throw badRequest('This task needs at least one file as evidence.');
      const number = (await Submission.countDocuments({ task: task._id }).session(session)) + 1;
      await Submission.create([{ organization: task.organization, task: task._id, number, report: input.report, actualMinutes: input.actualMinutes, submittedBy: task.assignee, checker: task.checker }], { session });
      values.submittedAt = now;
      if (input.actualMinutes) cardOnly.actualMinutes = input.actualMinutes;
      details.details = { submission: number };
    }
    if (action === 'approve' || action === 'request_changes') {
      const saved = await Submission.findOneAndUpdate({ task: task._id, decision: null }, { decision: action === 'approve' ? 'approved' : 'changes_requested', comment: input.reason, decidedBy: task.checker, decidedAt: now }, { session, sort: { number: -1 } });
      details.details = { submission: saved?.number };
    }
    if (rule.to === 'completed') values.completedAt = now;
    if (action === 'reopen') {
      values.completedAt = null;
      details.details = { affected: downstream(task._id, await workflowCards(task.project, session)).filter((c) => !['waiting', 'ready'].includes(c.status)).map((c) => c.code) };
    }
    await change(session, task, values, cardOnly);
    if (action === 'reopen' || action === 'undo_skip') await Task.updateMany({ card: task._id, skippedAlone: { $ne: true } }, { $set: { ticked: false } }, { session });
    await record(session, emit, actor(req), task, action, details);
    if (task.kind !== 'recurring') await settle(task.project, session, emit, actor(req));
    return Task.findById(task._id).session(session).lean();
  });
}

/** Assigns every ready card of a project (or of one person) that has a valid doer and checker. */
export async function assignReady(req, projectId, employee) {
  await assertManages(req, projectId, 'tasks.assign');
  const ready = await Task.find({ project: projectId, isCard: true, status: 'ready', ...(employee && { assignee: employee }) }).lean();
  const checked = new Map();
  let assigned = 0;
  const skipped = [];
  for (const task of ready) {
    const pair = `${task.assignee}:${task.checker}`;
    if (!checked.has(pair)) checked.set(pair, await allocationProblem(task.organization, task.assignee, task.checker));
    if (checked.get(pair)) { skipped.push({ code: task.code, title: task.title, reason: checked.get(pair) }); continue; }
    try { await perform(req, task._id, 'assign'); assigned += 1; } catch (err) { if (err.status !== 409) throw err; }
  }
  return { assigned, skipped };
}

/** Changes the doer or checker and keeps the earlier ownership in history (BR-020). */
export function reassign(req, id, { assignee, checker, reason }) {
  return inTransaction(async (session, emit) => {
    const task = await Task.findOne({ _id: id, organization: req.user.organization, isCard: true }).session(session);
    if (!task) throw notFound('Task');
    if (!req.system) {
      if (!req.permissions['tasks.reassign']) throw forbidden();
      await assertManages(req, task.project, 'tasks.reassign');
    }
    if (['completed', 'skipped', 'checker_approved'].includes(task.status)) throw conflict('Finished or approved work keeps its owner. Reopen it first.');
    const next = { assignee: assignee ?? task.assignee, checker: checker ?? task.checker };
    const problem = await allocationProblem(task.organization, next.assignee, next.checker);
    if (problem) throw badRequest(problem);
    if (task.status === 'submitted' && assignee && !task.assignee?.equals(assignee)) throw conflict('This work is being checked. Wait for the decision before changing who does it.');
    if (checker && task.status === 'submitted') await Submission.updateOne({ task: task._id, decision: null }, { checker }, { session });
    await change(session, task, next);
    await record(session, emit, actor(req), task, 'reassign', { reason, details: { previous: { assignee: task.assignee, checker: task.checker }, next } });
    return Task.findById(task._id).session(session).lean();
  });
}

/** Ticks a subtask, or every eligible subtask under a group. Prerequisites inside the card are respected (BR-017). */
export function tick(req, id, ticked) {
  return inTransaction(async (session, emit) => {
    const node = await Task.findOne({ _id: id, organization: req.user.organization, isCard: false }).session(session).lean();
    if (!node) throw notFound('Subtask');
    const card = await Task.findById(node.card).session(session);
    if (!card.assignee?.equals(req.user.employee?._id)) throw forbidden('Only the person doing this task can tick its subtasks.');
    if (card.status !== 'in_progress') throw conflict('Start the task before ticking its subtasks.');
    const all = await Task.find({ card: card._id }).session(session).lean();
    const children = Map.groupBy(all, (t) => String(t.parent));
    const leavesOf = (t) => (t.isLeaf ? [t] : (children.get(String(t._id)) ?? []).flatMap(leavesOf));
    const targets = leavesOf(node).filter((t) => t.status !== 'skipped');
    const byId = new Map(all.map((t) => [String(t._id), t]));
    const changing = new Set(targets.map((t) => String(t._id)));
    const doneAfter = (t) => t.status === 'skipped' || (changing.has(String(t._id)) ? ticked : t.ticked);
    for (const t of ticked ? targets : all.filter((x) => x.isLeaf && x.ticked && !changing.has(String(x._id)))) {
      const waits = [t, ...(t.parent && !t.parent.equals(card._id) ? [byId.get(String(t.parent))] : [])].flatMap((x) => x.dependsOn ?? []).map((d) => byId.get(String(d))).filter(Boolean).flatMap(leavesOf).find((d) => !doneAfter(d));
      if (waits) throw conflict(ticked ? `Finish “${waits.title}” first.` : `“${t.title}” depends on this. Untick it first.`);
    }
    await Task.updateMany({ _id: { $in: [...changing] } }, { $set: { ticked } }, { session });
    await Task.updateOne({ _id: card._id }, { $inc: { __v: 1 } }, { session });
    emit({ id: `tick:${id}:${Date.now()}`, type: 'task.progress', organization: card.organization, project: card.project, task: card._id, actor: req.user._id });
    return { ticked: changing.size };
  });
}

/** Skips or restores one subtask, or brings a subtask group with it. */
export function skipSubtask(req, id, { skip, reason }) {
  return inTransaction(async (session, emit) => {
    const node = await Task.findOne({ _id: id, organization: req.user.organization, isCard: false }).session(session);
    if (!node) throw notFound('Subtask');
    await assertManages(req, node.project, 'tasks.skip');
    if (!node.isLeaf) throw badRequest('Skip the subtasks inside this group one by one.');
    if (skip && !reason?.trim()) throw badRequest('Some fields need attention.', [{ field: 'reason', message: 'Give a reason.' }]);
    const card = await Task.findById(node.card).session(session);
    if (['submitted', 'checker_approved', 'completed', 'skipped'].includes(card.status)) throw conflict('This task is past the point where its subtasks can change.');
    if (skip && (await Task.countDocuments({ card: card._id, isLeaf: true, status: { $ne: 'skipped' } }).session(session)) <= 1) throw conflict('This is the last subtask. Skip the whole task instead.');
    node.set({ status: skip ? 'skipped' : card.status, skippedAlone: skip, reason: skip ? reason : null, ticked: false });
    await node.save({ session });
    await record(session, emit, actor(req), card, skip ? 'subtask_skipped' : 'subtask_restored', { reason, details: { subtask: node.title } });
    return { done: true };
  });
}

export function signOffStage(req, projectId, order) {
  return inTransaction(async (session, emit) => {
    await assertManages(req, projectId, 'tasks.complete');
    const project = await Project.findById(projectId).session(session);
    const stage = project.stages.find((s) => s.order === order);
    if (!stage) throw notFound('Stage');
    if (!stage.clearedAt) throw conflict('Finish or skip every task in this stage first.');
    if (stage.signedOffAt) throw conflict('This stage is already signed off.');
    stage.signedOffAt = new Date();
    stage.signedOffBy = req.user._id;
    await project.save({ session });
    await TaskEvent.create([{ organization: project.organization, project: project._id, actor: req.user._id, type: 'stage_signed_off', details: { stage: stage.title } }], { session });
    await settle(projectId, session, emit, actor(req));
    return { signedOff: true };
  });
}

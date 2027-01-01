import { beforeAll, describe, expect, it } from 'vitest';
import { deliverMessages, scanDeadlines } from '../src/jobs/jobs.js';
import { AutomationRun } from '../src/modules/automation/automation.js';
import { Client } from '../src/modules/clients/client.model.js';
import { CATEGORIES, CommunicationLog, Notification, NotificationPreference } from '../src/modules/notifications/notification.models.js';
import { notify } from '../src/modules/notifications/notify.js';
import { testOutbox } from '../src/services/mailer.js';
import { Employee, Pod, Position } from '../src/modules/organization/organization.models.js';
import { Project } from '../src/modules/projects/project.model.js';
import { generateRecurring, RecurringRule } from '../src/modules/recurring/recurring.js';
import { REPORTS } from '../src/modules/reports/report.service.js';
import { loadSeats, resolveRole } from '../src/modules/tasks/allocation.js';
import { Task, TaskEvent } from '../src/modules/tasks/task.model.js';
import { Role } from '../src/modules/roles/role.model.js';
import { User } from '../src/modules/users/user.model.js';
import { WorkflowTemplate, WorkflowVersion } from '../src/modules/workflows/workflow.models.js';
import { drainEvents } from '../src/services/events.js';
import { sampleWorkflow } from '../src/seed/workflow.js';
import { address, signIn, useSeededDatabase } from './helpers.js';

useSeededDatabase();
const s = {};
const who = async (code) => Employee.findOne({ email: address(code) }).lean();
const byId = new Map();
/** Session of the person who holds a task. */
const as = async (employeeId) => {
  const person = await Employee.findById(employeeId).lean();
  const code = person.email.split('@')[0];
  if (!byId.has(code)) byId.set(code, await signIn(code));
  return byId.get(code);
};
const ok = (res, status = 200) => { if (res.status !== status) throw new Error(`${res.status} ${JSON.stringify(res.body)}`); return res.body.data; };
const act = async (session, id, action, body = {}) => session.post(`/tasks/${id}/${action}`).send(body);
const titled = (title) => Task.findOne({ project: s.project, title, isCard: true }).lean();

async function finish(id) {
  const task = await Task.findById(id).lean();
  ok(await act(s.pm, id, 'assign'));
  const doer = await as(task.assignee);
  ok(await act(doer, id, 'start'));
  for (const leaf of await Task.find({ card: id, isLeaf: true })) ok(await doer.post(`/tasks/${leaf._id}/tick`).send({ ticked: true }));
  ok(await act(doer, id, 'submit', { report: 'Done', actualMinutes: 30 }));
  ok(await act(await as(task.checker), id, 'approve'));
  return ok(await act(s.pm, id, 'complete'));
}

beforeAll(async () => {
  for (const code of ['fnd1', 'od1', 'pm1', 'pm2', 'gd1', 'hr1']) { s[code] = await signIn(code); byId.set(code, s[code]); }
  s.pm = s.pm1;
  const founder = await User.findOne({ email: address('fnd1') }).select('+passwordHash');
  await User.create({ organization: founder.organization, name: 'Root', email: address('root'), passwordHash: founder.passwordHash, status: 'active', roles: [await Role.findOne({ key: 'super_admin' })] });
  s.admin = await signIn('root');
  const [client, template, pod, pm] = await Promise.all([Client.findOne(), WorkflowTemplate.findOne(), Pod.findOne({ name: 'Pod A' }), who('pm1')]);
  s.plan = { template: String(template._id), pod: String(pod._id), services: ['SEO', 'Social media', 'Website', 'Paid advertising'], startDate: '2026-12-21' };
  s.input = { ...s.plan, name: 'Test launch', client: String(client._id), projectManager: String(pm._id), idempotencyKey: 'key-12345678' };
});

describe('creating a project', () => {
  it('previews without saving anything', async () => {
    const before = await Project.countDocuments();
    const preview = ok(await s.pm.post('/projects/preview').send(s.plan));
    expect(preview.unresolved).toBe(0);
    expect(preview.stages).toHaveLength(8);
    expect(await Project.countDocuments()).toBe(before);
  });
  it('creates it once even when sent twice', async () => {
    const a = ok(await s.pm.post('/projects').send(s.input), 201);
    const b = ok(await s.pm.post('/projects').send(s.input), 201);
    expect(b.id).toBe(a.id);
    s.project = a.id;
  });
  it('makes only the handover task ready, with valid people on every task', async () => {
    const ready = await Task.find({ project: s.project, isCard: true, status: 'ready' });
    expect(ready.map((t) => t.title)).toEqual(['Client handed over to the PM']);
    expect(await Task.countDocuments({ project: s.project, $or: [{ assignee: null }, { checker: null }, { $expr: { $eq: ['$assignee', '$checker'] } }] })).toBe(0);
  });
  it('leaves out work for services that were not chosen', async () => {
    const preview = ok(await s.pm.post('/projects/preview').send({ ...s.plan, services: [] }));
    expect(preview.summary.cards).toBeLessThan(await Task.countDocuments({ project: s.project, isCard: true }));
  });
  it('creates a project for people picked directly, without a pod', async () => {
    const { pod: _planPod, ...plan } = s.plan;
    const { pod: _inputPod, ...input } = s.input;
    const usual = ok(await s.pm.post('/projects/preview').send(plan)).allocations;
    // Someone who holds the same role as the usual doer, so picking them changes who is chosen.
    const seats = await loadSeats((await Project.findById(s.project)).organization);
    const [role, picked] = usual.flatMap((a) => seats.filter((x) => x.designation?.key === a.executionRole && x.holder && String(x.holder._id) !== String(a.doer.employee.id)).map((x) => [a.executionRole, x.holder]))[0];
    const preview = ok(await s.pm.post('/projects/preview').send({ ...plan, members: [String(picked._id)] }));
    expect(preview.allocations.find((a) => a.executionRole === role).doer).toMatchObject({ employee: { id: String(picked._id) }, via: 'member' });
    const { id } = ok(await s.pm.post('/projects').send({ ...input, members: [String(picked._id)], idempotencyKey: 'key-no-pod-1' }), 201);
    const project = await Project.findById(id).lean();
    expect(project.pod).toBeUndefined();
    expect(project.members.map(String)).toEqual([String(picked._id)]);
    expect(await Task.countDocuments({ project: id, assignee: picked._id })).toBeGreaterThan(0);
    await Task.deleteMany({ project: id });
    await Project.deleteOne({ _id: id });
  });
  it('does not let one project manager create projects for another', async () => {
    expect((await s.pm2.post('/projects').send({ ...s.input, idempotencyKey: 'key-87654321' })).status).toBe(409);
  });
});

describe('doing the work', () => {
  it('enforces who may do what and in which order', async () => {
    const first = await titled('Client handed over to the PM');
    const doer = await as(first.assignee), checker = await as(first.checker);
    expect((await act(doer, first._id, 'start')).status).toBe(409);
    expect((await act(s.pm2, first._id, 'assign')).status).toBe(403);
    expect((await act(doer, first._id, 'assign')).status).toBe(403);
    ok(await act(s.pm, first._id, 'assign'));
    expect((await act(checker, first._id, 'start')).status).toBe(403);
    ok(await act(doer, first._id, 'start'));
    expect((await act(s.pm, first._id, 'complete')).status).toBe(409);
    ok(await act(doer, first._id, 'submit', { report: 'Here' }));
    expect((await act(doer, first._id, 'approve')).status).toBe(403);
    expect((await act(checker, first._id, 'request-changes')).status).toBe(422);
    ok(await act(checker, first._id, 'request-changes', { reason: 'Add the phone number' }));
    ok(await act(doer, first._id, 'start'));
    ok(await act(doer, first._id, 'submit', { report: 'Fixed' }));
    ok(await act(checker, first._id, 'approve'));
    expect((await titled('Collect brand assets')).status).toBe('waiting');
    ok(await act(s.pm, first._id, 'complete'));
    const detail = ok(await s.pm.get(`/tasks/${first._id}`));
    expect(detail.submissions.map((x) => x.decision)).toEqual(['approved', 'changes_requested']);
  });
  it('unlocks independent tasks together once', async () => {
    expect([(await titled('Collect brand assets')).status, (await titled('Confirm access details')).status]).toEqual(['ready', 'ready']);
  });
  it('needs every subtask before submission (BR-017)', async () => {
    const card = await titled('Collect brand assets');
    const doer = await as(card.assignee);
    ok(await act(s.pm, card._id, 'assign'));
    ok(await act(doer, card._id, 'start'));
    expect((await act(doer, card._id, 'submit', { report: 'x' })).status).toBe(400);
    const leaves = await Task.find({ card: card._id, isLeaf: true }).sort('order');
    for (const leaf of leaves.slice(1)) ok(await doer.post(`/tasks/${leaf._id}/tick`).send({ ticked: true }));
    ok(await s.pm.post(`/tasks/${leaves[0]._id}/skip-subtask`).send({ skip: true, reason: 'Client has no logo' }));
    ok(await act(doer, card._id, 'submit', { report: 'x' }));
    ok(await act(await as(card.checker), card._id, 'approve'));
    ok(await act(s.pm, card._id, 'complete'));
    expect((await Task.findById(leaves[0]._id)).status).toBe('skipped');
  });
  it('opens the next stage only when this one is cleared, and skipping counts (BR-011, BR-014)', async () => {
    expect((await titled('Prepare kick-off notes')).status).toBe('waiting');
    const last = await titled('Confirm access details');
    expect((await act(s.pm, last._id, 'skip')).status).toBe(422);
    ok(await act(s.pm, last._id, 'skip', { reason: 'Access already works' }));
    expect((await titled('Prepare kick-off notes')).status).toBe('ready');
    expect((await Project.findById(s.project)).currentStage.order).toBe(2);
    ok(await act(s.pm, last._id, 'undo-skip'));
    expect([(await titled('Confirm access details')).status, (await titled('Prepare kick-off notes')).status]).toEqual(['ready', 'waiting']);
    await finish(last._id);
    expect((await titled('Prepare kick-off notes')).status).toBe('ready');
  });
  it('deferred work blocks what follows until it comes back (BR-013)', async () => {
    const card = await titled('Prepare kick-off notes');
    ok(await act(s.pm, card._id, 'defer', { reason: 'Client away' }));
    expect((await titled('Share meeting summary')).status).toBe('waiting');
    expect(ok(await act(s.pm, card._id, 'bring-back')).status).toBe('ready');
  });
  it('brings assigned work back to the person who had it', async () => {
    const card = await titled('Prepare kick-off notes');
    ok(await act(s.pm, card._id, 'assign'));
    ok(await act(s.pm, card._id, 'defer', { reason: 'Client away' }));
    expect(ok(await act(s.pm, card._id, 'bring-back'))).toMatchObject({ status: 'assigned', assignee: String(card.assignee) });
    ok(await act(s.pm, card._id, 'take-back'));
  });
  it('says when the review was skipped, until the task is reopened', async () => {
    const card = await titled('Prepare kick-off notes');
    const shown = async () => { const one = ok(await s.pm.get(`/tasks/${card._id}`)), all = ok(await s.pm.get(`/tasks?search=${card.code}`)); return [one.reviewSkipped, all.find((t) => t.id === String(card._id)).reviewSkipped]; };
    expect(await shown()).toEqual([false, false]);
    ok(await act(s.pm, card._id, 'complete-external', { reason: 'Done by phone' }));
    expect(await shown()).toEqual([true, true]);
    ok(await act(s.pm, card._id, 'reopen', { reason: 'Not finished' }));
    expect(await shown()).toEqual([false, false]);
    ok(await act(s.pm, card._id, 'take-back'));
  });
  it('lets only one of two simultaneous clicks win', async () => {
    const card = await titled('Prepare kick-off notes');
    const results = await Promise.all([act(s.pm, card._id, 'assign'), act(s.pm, card._id, 'assign'), act(s.pm, card._id, 'defer', { reason: 'Twice' })]);
    expect(results.filter((r) => r.status === 200).length).toBeLessThanOrEqual(2);
    expect(results.every((r) => [200, 409].includes(r.status))).toBe(true);
    const now = await titled('Prepare kick-off notes');
    if (now.status === 'deferred') ok(await act(s.pm, card._id, 'bring-back'));
    if (now.status === 'assigned') ok(await act(s.pm, card._id, 'take-back'));
    expect((await titled('Prepare kick-off notes')).status).toBe('ready');
  });
  it('reassigns with a reason, keeps history and refuses the checker as doer', async () => {
    const card = await titled('Prepare kick-off notes');
    expect((await s.pm.post(`/tasks/${card._id}/reassign`).send({ assignee: String(card.checker), reason: 'Try it' })).status).toBe(400);
    expect((await s.pm.post(`/tasks/${card._id}/reassign`).send({ assignee: String((await who('pm2'))._id), reason: 'Try it' })).status).toBe(400);
    ok(await s.pm.post(`/tasks/${card._id}/reassign`).send({ assignee: String((await who('gd1'))._id), reason: 'Cover for leave' }));
    const entry = await TaskEvent.findOne({ task: card._id, type: 'reassign' }).lean();
    expect(String(entry.details.previous.assignee)).toBe(String(card.assignee));
  });
  it('reopens finished work and shows what it affects', async () => {
    const card = await titled('Confirm access details');
    ok(await act(s.pm, card._id, 'reopen', { reason: 'Password changed' }));
    expect((await titled('Prepare kick-off notes')).status).toBe('waiting');
    expect((await act(s.pm, card._id, 'complete-external')).status).toBe(422);
    ok(await act(s.pm, card._id, 'complete-external', { reason: 'Fixed by phone' }));
    expect((await titled('Prepare kick-off notes')).status).toBe('ready');
  });
  it('assigns everything that is ready', async () => {
    const result = ok(await s.pm.post(`/projects/${s.project}/assign-ready`).send({}));
    expect(result.assigned).toBeGreaterThan(0);
    expect(await Task.countDocuments({ project: s.project, isCard: true, status: 'ready' })).toBe(0);
  });
  it('holds the stage back when sign-off is required', async () => {
    ok(await s.admin.patch('/settings').send({ requireStageSignOff: true }));
    const first = await titled('Prepare kick-off notes');
    expect(first.status).toBe('assigned');
    ok(await act(s.pm, first._id, 'take-back'));
    await finish(first._id);
    await finish((await titled('Share meeting summary'))._id);
    expect((await titled('Run keyword research')).status).toBe('waiting');
    ok(await s.pm.post(`/projects/${s.project}/stages/2/sign-off`).send({}));
    expect((await titled('Run keyword research')).status).toBe('ready');
    ok(await s.admin.patch('/settings').send({ requireStageSignOff: false }));
  });
});

describe('who sees what', () => {
  it('hides tasks, projects and files from people without access (BR-022)', async () => {
    const mine = await who('gd1');
    const other = await Task.findOne({ isCard: true, assignee: { $ne: mine._id }, checker: { $ne: mine._id } });
    expect((await s.gd1.get(`/tasks/${other._id}`)).status).toBe(404);
    expect((await s.pm2.get(`/projects/${s.project}`)).status).toBe(404);
    const list = ok(await s.gd1.get('/tasks?pageSize=100'));
    expect(list.every((t) => [t.assignee?.id, t.checker?.id].includes(String(mine._id)))).toBe(true);
    const found = ok(await s.gd1.get(`/search?q=${encodeURIComponent('Test launch')}`));
    expect(found.flatMap((g) => g.items).some((i) => i.id === String(other._id))).toBe(false);
  });
  it('closes every management address to an employee', async () => {
    for (const path of ['/audit-logs', '/settings', '/integrations', '/automation/rules', '/users', '/communications', '/workload/options']) expect([path, (await s.gd1.get(path)).status]).toEqual([path, 403]);
  });
  it('answers 401 everywhere without a token', async () => {
    const { ROUTES, createApp } = await import('../src/app.js');
    const { default: request } = await import('supertest');
    for (const path of Object.keys(ROUTES).filter((p) => !['auth', 'files', 'people'].includes(p))) expect([path, [401, 404].includes((await request(createApp()).get(`/api/v1/${path}`)).status)]).toEqual([path, true]);
  });
});

describe('files', () => {
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000000020001e221bc330000000049454e44ae426082', 'hex');
  const upload = async (session, body, bytes) => {
    const { default: request } = await import('supertest');
    const { app } = await import('./helpers.js');
    const link = ok(await session.post('/attachments/upload-url').send({ size: bytes.length, ...body }), 201);
    ok(await request(app).put(link.url).set('content-type', 'application/octet-stream').send(bytes));
    return session.post(`/attachments/${link.id}/complete`).send({});
  };
  it('stores, versions and serves a file only to people with access', async () => {
    const first = ok(await upload(s.pm, { name: 'logo.png', project: s.project }, png));
    const second = ok(await upload(s.pm, { name: 'logo.png', replaces: first.id }, png));
    expect(second.number).toBe(2);
    expect(ok(await s.pm.get(`/attachments/${second.id}/versions`))).toHaveLength(2);
    expect((await s.pm2.get(`/attachments/${second.id}/link`)).status).toBe(404);
    const { url } = ok(await s.pm.get(`/attachments/${second.id}/link`));
    const { default: request } = await import('supertest');
    const { app } = await import('./helpers.js');
    const file = await request(app).get(url);
    expect([file.status, file.headers['content-type'], file.headers['content-disposition']]).toEqual([200, 'image/png', "attachment; filename*=UTF-8''logo.png"]);
    expect((await request(app).get(`${url}x`)).status).toBe(403);
  });
  it('refuses disallowed types, sizes and disguised content', async () => {
    for (const body of [{ name: 'run.exe', size: 10 }, { name: 'plan.docx', size: 10 }, { name: 'big.png', size: 33 * 1024 * 1024 }, { name: 'big.svg', size: 3 * 1024 * 1024 }]) expect((await s.pm.post('/attachments/upload-url').send({ ...body, project: s.project })).status).toBe(400);
    expect((await s.pm.post('/attachments/upload-url').send({ name: '../x.png', size: 10, project: s.project })).status).toBe(422);
    expect((await upload(s.pm, { name: 'fake.pdf', project: s.project }, png)).status).toBe(400);
  });
});

describe('workflow versions', () => {
  it('imports, publishes, then never changes a published version (BR-019)', async () => {
    const file = sampleWorkflow();
    const dry = ok(await s.admin.post('/workflow-templates/import').send({ file }));
    expect(dry.isValid).toBe(true);
    const made = ok(await s.admin.post('/workflow-templates/import').send({ file, name: 'Imported', commit: true }), 201);
    ok(await s.admin.post(`/workflow-versions/${made.versionId}/publish`).send({}));
    const { stages, nodes, version } = ok(await s.admin.get(`/workflow-versions/${made.versionId}`));
    expect((await s.admin.put(`/workflow-versions/${made.versionId}`).send({ stages, nodes, version })).status).toBe(409);
    const doc = await WorkflowVersion.findById(made.versionId);
    doc.stages[0].title = 'Changed';
    await expect(doc.save()).rejects.toThrow('published');
    const { versionId } = ok(await s.admin.post(`/workflow-templates/${made.id}/draft`).send({}), 201);
    const draft = ok(await s.admin.get(`/workflow-versions/${versionId}`));
    draft.stages[0].title = 'Onboarding, renamed';
    ok(await s.admin.put(`/workflow-versions/${versionId}`).send({ stages: draft.stages, nodes: draft.nodes, version: draft.version }));
    expect((await s.admin.put(`/workflow-versions/${versionId}`).send({ stages: draft.stages, nodes: draft.nodes, version: draft.version })).status).toBe(409);
  });
});

describe('people', () => {
  it('imports only when every row is right', async () => {
    const csv = 'name,email,position\nNew Person,new@example.com,SU2\n,bad,XX9';
    expect(ok(await s.hr1.post('/employees/import').send({ csv })).rows.map((r) => r.problems.length > 0)).toEqual([false, true]);
    expect((await s.hr1.post('/employees/import').send({ csv, commit: true })).status).toBe(409);
    expect(ok(await s.hr1.post('/employees/import').send({ csv: csv.split('\n').slice(0, 2).join('\n'), commit: true })).imported).toBe(1);
  });
  it('counts a position as filled only when someone holds it', async () => {
    const shared = ok(await s.admin.get('/pods/overview')).find((p) => p.isShared);
    expect([shared.filled, shared.vacant]).toEqual([shared.positions.filter((p) => p.holder).length, shared.positions.filter((p) => !p.holder).length]);
    const seat = await Position.create({ organization: (await Position.findOne().lean()).organization, code: 'ZZ9', title: 'Nobody', department: (await Position.findOne().lean()).department });
    expect(ok(await s.admin.get('/pods/overview')).find((p) => p.isShared).vacant).toBe(shared.vacant + 1);
    await seat.deleteOne();
  });
  it('treats a position whose pod is gone as shared', async () => {
    const seat = await Position.findOne({ code: 'CO1' }).lean();
    const other = await Pod.create({ organization: seat.organization, name: 'Brand new pod' });
    const find = async () => resolveRole('CO', String(other._id), await loadSeats(seat.organization));
    try {
      expect((await find()).problem).toBeTruthy();
      await Position.updateOne({ _id: seat._id }, { pod: '0123456789abcdef01234567' });
      expect(await find()).toMatchObject({ via: 'shared', seat: 'CO1' });
    } finally { await Position.updateOne({ _id: seat._id }, { pod: seat.pod }); await other.deleteOne(); }
  });
  it('gives, changes and clears a position from the employee form', async () => {
    const [{ department }, first] = [await Position.findOne().lean(), await Position.findOne({ holder: { $ne: null } }).lean()];
    const seat = async (code) => String((await Position.create({ organization: first.organization, code, title: `Seat ${code}`, department }))._id);
    const [a, b] = [await seat('ZZ1'), await seat('ZZ2')];
    const taken = await s.hr1.post('/employees').send({ name: 'Refused Person', position: String(first._id) });
    expect([taken.status, taken.body.error.details[0].field]).toEqual([422, 'position']);
    expect(await Employee.exists({ name: 'Refused Person' })).toBeNull();
    const { id } = ok(await s.hr1.post('/employees').send({ name: 'Seated Person', position: a }), 201);
    const row = async () => ok(await s.hr1.get('/employees?search=Seated')).find((e) => e.id === id);
    expect((await row()).position.code).toBe('ZZ1');
    ok(await s.hr1.patch(`/employees/${id}`).send({ name: 'Seated Person', position: b, version: (await row()).version }));
    expect((await row()).position.code).toBe('ZZ2');
    expect(await Position.findById(a).lean()).toMatchObject({ holder: null });
    ok(await s.hr1.patch(`/employees/${id}`).send({ notes: 'Position not sent' }));
    expect((await row()).position.code).toBe('ZZ2');
    ok(await s.hr1.patch(`/employees/${id}`).send({ position: null }));
    expect((await row()).position ?? null).toBeNull();
    await Position.deleteMany({ _id: { $in: [a, b] } });
  });
  it('asks for a replacement before someone leaves, then moves the work (BR-035)', async () => {
    const leaver = await who('se1'), replacement = await who('dv2');
    expect((await s.hr1.post(`/employees/${leaver._id}/deactivate`).send({ reason: 'Leaving' })).status).toBe(409);
    const res = await s.hr1.post(`/employees/${leaver._id}/deactivate`).send({ reason: 'Leaving', replacement: String(replacement._id) });
    if (res.status === 409) expect(res.body.error.message).toMatch('were not');
    else { expect(await Task.countDocuments({ isCard: true, assignee: leaver._id, status: { $nin: ['completed', 'skipped', 'checker_approved'] } })).toBe(0); expect((await User.findOne({ employee: leaver._id })).status).toBe('deactivated'); }
  });
  it('does not let people approve their own leave', async () => {
    const leave = ok(await s.hr1.post('/availability/leave').send({ from: '2027-01-04', to: '2027-01-05' }), 201);
    expect((await s.hr1.post(`/availability/leave/${leave.id}/decide`).send({ status: 'approved' })).status).toBe(403);
    expect((await s.hr1.post('/availability/leave').send({ from: '2027-01-05', to: '2027-01-06' })).status).toBe(409);
  });
});

describe('automation, recurring work and messages', () => {
  it('creates each recurring task once, apart from project progress (BR-028)', async () => {
    await generateRecurring();
    const count = await Task.countDocuments({ kind: 'recurring', isCard: true });
    expect(count).toBeGreaterThan(0);
    await RecurringRule.updateMany({}, { $unset: { generatedThrough: 1 } });
    await generateRecurring();
    expect(await Task.countDocuments({ kind: 'recurring', isCard: true })).toBe(count);
  });
  it('runs a rule once per event and records it', async () => {
    ok(await s.admin.post('/automation/rules').send({ name: 'Tell the manager', trigger: 'task.assign', isActive: true, conditions: [], actions: [{ type: 'notify', to: ['manager'], message: '{{task}} was assigned' }] }), 201);
    const ready = await Task.findOne({ project: s.project, isCard: true, status: 'ready' });
    ok(await act(s.pm, ready._id, 'assign'));
    await drainEvents();
    expect(await AutomationRun.countDocuments({ status: 'succeeded' })).toBe(1);
    expect(await Notification.countDocuments({ title: `${ready.title} was assigned` })).toBe(1);
  });
  it('tells the person who got the task, not the person who assigned it', async () => {
    const pm = await User.findOne({ email: address('pm1') });
    expect(await Notification.countDocuments({ title: /^New task/ })).toBeGreaterThan(0);
    expect(await Notification.countDocuments({ user: pm._id, title: /^New task/ })).toBe(0);
  });
  it('emails every kind of notification unless the person turned it off', async () => {
    const person = await User.findOne({ email: address('gd1') });
    await User.updateOne({ _id: person._id }, { isDemo: false });
    const tell = (category) => notify({ organization: person.organization, users: [person._id], category, title: `About ${category}`, link: '/', dedupeKey: `mail-test:${category}` });
    try {
      for (const category of Object.keys(CATEGORIES)) await tell(category);
      const queued = await CommunicationLog.find({ to: person.email }).lean();
      expect(queued.map((m) => m.subject).sort()).toEqual(Object.keys(CATEGORIES).map((c) => `About ${c}`).sort());
      await deliverMessages();
      expect(testOutbox.filter((m) => m.to === person.email && m.subject.startsWith('About '))).toHaveLength(queued.length);
      expect(await CommunicationLog.countDocuments({ to: person.email, status: 'sent' })).toBe(queued.length);
      await NotificationPreference.create({ organization: person.organization, user: person._id, email: ['reviews'] });
      await notify({ organization: person.organization, users: [person._id], category: 'comments', title: 'Not by email', dedupeKey: 'mail-test:off' });
      expect(await CommunicationLog.countDocuments({ to: person.email })).toBe(queued.length);
    } finally {
      await NotificationPreference.deleteOne({ user: person._id });
      await User.updateOne({ _id: person._id }, { isDemo: true });
    }
  });
  it('does not send mail that waited more than three days', async () => {
    const { organization } = await User.findOne({ email: address('gd1') });
    const old = await CommunicationLog.create({ organization, channel: 'email', to: 'old@example.com', subject: 'Old', text: 'x', dedupeKey: 'mail-test:old', nextAttemptAt: new Date(Date.now() - 4 * 86_400_000) });
    await deliverMessages();
    expect((await CommunicationLog.findById(old._id)).status).toBe('failed');
    expect(testOutbox.some((m) => m.to === 'old@example.com')).toBe(false);
  });
  it('does not repeat alerts when the scan runs again', async () => {
    await scanDeadlines(); await drainEvents();
    const count = await Notification.countDocuments();
    await scanDeadlines(); await drainEvents();
    expect(await Notification.countDocuments()).toBe(count);
    await deliverMessages();
  });
  it('never returns a webhook secret', async () => {
    const hook = ok(await s.admin.post('/integrations/webhooks').send({ name: 'CRM', url: 'https://example.com/hook', secret: 'a-very-long-secret' }), 201);
    expect(JSON.stringify([hook, ok(await s.admin.get('/integrations/webhooks')), ok(await s.admin.get('/audit-logs'))])).not.toContain('very-long-secret');
    expect((await s.admin.post('/integrations/webhooks').send({ name: 'Bad', url: 'http://example.com', secret: 'a-very-long-secret' })).status).toBe(422);
  });
});

describe('reports, calendar and approvals', () => {
  it('runs every report in every format', async () => {
    for (const key of Object.keys(REPORTS)) {
      const data = ok(await s.admin.get(`/reports/${key}`));
      expect([key, data.columns.length > 1, Boolean(data.note)]).toEqual([key, true, true]);
      for (const format of ['csv', 'xlsx', 'pdf']) expect([key, format, (await s.admin.get(`/reports/${key}?format=${format}`)).status]).toEqual([key, format, 200]);
    }
    expect((await s.gd1.get('/reports/pending?format=csv')).status).toBe(403);
  });
  it('records client decisions in order', async () => {
    const doc = ok(await s.pm.post('/approvals').send({ title: 'Brand guide', project: s.project, approver: 'Client owner' }), 201);
    const move = (status, comment) => s.pm.post(`/approvals/${doc.id}/status`).send({ status, comment });
    expect((await move('approved')).status).toBe(409);
    ok(await move('pending'));
    expect((await move('changes_requested')).status).toBe(422);
    ok(await move('changes_requested', 'Lighter green'));
    ok(await move('pending'));
    expect(ok(await move('approved')).history).toHaveLength(4);
  });
  it('turns a meeting action into a task', async () => {
    const [owner, checker] = [await who('gd1'), await who('sm1')];
    const meeting = ok(await s.pm.post('/meetings').send({ title: 'Weekly', project: s.project, startsAt: '2027-01-04T05:30:00.000Z', actionItems: [{ title: 'Send banner', owner: String(owner._id), dueDate: '2027-01-08' }] }), 201);
    const task = ok(await s.pm.post(`/meetings/${meeting.id}/actions/${meeting.actionItems[0].id}/task`).send({ checker: String(checker._id) }), 201);
    expect((await Task.findById(task.id)).status).toBe('ready');
    expect(ok(await s.pm.get('/calendar?from=2027-01-01&to=2027-01-31')).some((e) => e.type === 'meeting')).toBe(true);
  });
  it('hands a client over and lets only the receiving manager acknowledge', async () => {
    const client = ok(await s.od1.post('/clients').send({ companyName: 'New Client' }), 201);
    const handover = ok(await s.od1.post('/handovers').send({ client: client.id, projectManager: s.input.projectManager, pod: s.plan.pod }), 201);
    expect((await s.pm2.post(`/handovers/${handover.id}/acknowledge`).send({})).status).toBe(404);
    ok(await s.pm.post(`/handovers/${handover.id}/acknowledge`).send({}));
    expect((await Client.findById(client.id)).status).toBe('active');
  });
  it('simulates without touching real work (BR-032)', async () => {
    const before = await Task.countDocuments();
    const result = ok(await s.od1.post('/workload/simulate').send({ template: s.plan.template, projects: 4, startGap: 1 }));
    expect(result.rows.length).toBeGreaterThan(5);
    expect(await Task.countDocuments()).toBe(before);
  });
  it('protects roles from self-change and over-granting', async () => {
    const { roles } = ok(await s.admin.get('/roles'));
    const own = (await User.findOne({ email: address('root') }).populate('roles')).roles[0];
    expect((await s.admin.patch(`/roles/${own._id}`).send({ permissions: {} })).status).toBe(409);
    expect((await s.admin.patch(`/roles/${roles.find((r) => r.grantsAll).id}`).send({ permissions: {} })).status).toBe(409);
    ok(await s.admin.post('/roles').send({ name: 'Guest', permissions: { 'projects.view': 'assigned' } }), 201);
  });
});

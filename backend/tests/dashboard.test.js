import { describe, expect, it } from 'vitest';
import { Employee, Position } from '../src/modules/organization/organization.models.js';
import { Project } from '../src/modules/projects/project.model.js';
import { METRIC_KEYS } from '../src/modules/dashboard/dashboard.service.js';
import { Task } from '../src/modules/tasks/task.model.js';
import { seedOrganization } from '../src/seed/organization.js';
import { signIn, useSeededDatabase } from './helpers.js';

useSeededDatabase();
const load = async (code) => {
  const session = await signIn(code);
  return { session, data: (await session.get('/dashboard').expect(200)).body.data };
};

describe('seed', () => {
  it('creates 27 positions, 4 of them vacant and covered by the right backup', async () => {
    expect(await Position.countDocuments()).toBe(27);
    const vacant = await Position.find({ isOccupied: false }).sort('code').populate('backupPosition');
    expect(vacant.map((p) => `${p.code}>${p.backupPosition.code}`)).toEqual(['CO2>CO1', 'GD2>GD1', 'SM6>SM5', 'SU2>SU1']);
  });
  it('can run again without duplicating anything', async () => {
    await seedOrganization();
    expect(await Position.countDocuments()).toBe(27);
  });
  it('keeps the ownership rules (BR-006, BR-007, BR-008)', async () => {
    expect(await Task.countDocuments({ $expr: { $eq: ['$assignee', '$checker'] } })).toBe(0);
    const leaders = await Employee.find({ designation: { $in: ['Project Manager', 'Operations Director'] } }).distinct('_id');
    expect(await Task.countDocuments({ assignee: { $in: leaders } })).toBe(0);
      });
  it('rejects a task checked by the person doing it', async () => {
    const task = await Task.findOne();
    task.checker = task.assignee;
    await expect(task.save()).rejects.toThrow('BR-006');
  });
});

describe('dashboard', () => {
  it('shows founders the whole organisation', async () => {
    const { data } = await load('fnd1');
    expect(data).toMatchObject({ variant: 'founder', scope: 'organization', hasDemoData: true });
    expect(data.kpis.total).toBe(await Task.countDocuments({ isLeaf: true, kind: { $ne: 'recurring' } }));
    expect(data.pods).toHaveLength(2);
    expect(data.vacancies).toHaveLength(4);
    expect(data.trend.days).toHaveLength(14);
    expect(data.workload.people).toHaveLength(23);
  });
  it('matches every figure to the records behind it', async () => {
    const { session, data } = await load('fnd1');
    for (const key of METRIC_KEYS) {
      const { body } = await session.get(`/dashboard/records/${key}?pageSize=5`).expect(200);
      expect([key, body.meta.total]).toEqual([key, data.kpis[key]]);
    }
  });
  it('limits a project manager to their own projects', async () => {
    const { data } = await load('pm1');
    const me = await Employee.findOne({ email: /^pm1@/ });
    const mine = await Project.find({ projectManager: me._id }).distinct('_id');
    expect(data.variant).toBe('manager');
    expect(data.kpis.total).toBe(await Task.countDocuments({ project: { $in: mine }, isLeaf: true, kind: { $ne: 'recurring' } }));
    expect(data.projects.every((p) => p.manager === me.name)).toBe(true);
    expect(data.pods).toEqual([]);
  });
  it('limits an employee to their own work and hides other people', async () => {
    const { session, data } = await load('gd1');
    const me = await Employee.findOne({ email: /^gd1@/ });
    expect(data.variant).toBe('employee');
    expect(data.kpis.total).toBe(await Task.countDocuments({ assignee: me._id, isLeaf: true, kind: { $ne: 'recurring' } }));
    expect(data.kpis.pendingReviews).toBe(await Task.countDocuments({ checker: me._id, isCard: true, status: 'submitted' }));
    expect(data.workload.people.map((p) => p.name)).toEqual([me.name]);
    expect(data.vacancies).toEqual([]);
    const { body } = await session.get('/dashboard/records/pendingTasks?pageSize=100');
    expect(body.data.every((t) => t.subtitle.endsWith(me.name))).toBe(true);
  });
  it('rejects unknown figures and oversized pages', async () => {
    const { session } = await load('gd1');
    expect((await session.get('/dashboard/records/salaries')).status).toBe(422);
    expect((await session.get('/dashboard/records/pendingTasks?pageSize=5000')).status).toBe(422);
  });
});

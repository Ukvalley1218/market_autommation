import { describe, expect, it } from 'vitest';
import { healthOf, plannedProgress, progressOf, trend } from '../src/modules/dashboard/metrics.js';
import { PERMISSIONS } from '../src/modules/permissions/catalogue.js';
import { covers, mergeGrants } from '../src/modules/permissions/permission.service.js';
import { DEFAULT_ROLES } from '../src/modules/roles/role.defaults.js';
import { dayKey, startOfDay, workingDaysFrom } from '../src/utils/time.js';

const role = (grants, extra) => ({ isActive: true, grants, ...extra });

describe('permissions', () => {
  it('keeps the widest scope when roles overlap', () => {
    const merged = mergeGrants([role([{ permission: 'tasks.view', scope: 'own' }]), role([{ permission: 'tasks.view', scope: 'pod' }])]);
    expect(merged).toEqual({ 'tasks.view': 'pod' });
  });
  it('ignores inactive roles', () => expect(mergeGrants([role([{ permission: 'tasks.view', scope: 'own' }], { isActive: false })])).toEqual({}));
  it('gives Super Admin every permission', () => expect(Object.keys(mergeGrants([role([], { grantsAll: true })]))).toEqual(PERMISSIONS));
  it('refuses a wider scope or a missing permission', () => {
    expect(covers({ 'tasks.view': 'pod' }, { 'tasks.view': 'own' })).toBe(true);
    expect(covers({ 'tasks.view': 'pod' }, { 'tasks.view': 'organization' })).toBe(false);
    expect(covers({ 'tasks.view': 'pod' }, { 'tasks.edit': 'own' })).toBe(false);
  });
  it('only grants permissions that exist', () => {
    for (const r of DEFAULT_ROLES) for (const g of r.grants) expect(PERMISSIONS).toContain(g.permission);
  });
  it('never lets a PM or the Operations Director submit execution work (BR-007, BR-008)', () => {
    for (const key of ['project_manager', 'operations_director']) {
      expect(mergeGrants([role(DEFAULT_ROLES.find((r) => r.key === key).grants)])['tasks.submit']).toBeUndefined();
    }
  });
});

describe('metrics', () => {
  it('counts completed and skipped separately (BR-025)', () => {
    expect(progressOf({ completed: 5, skipped: 2, waiting: 3 })).toEqual({ total: 10, completed: 5, skipped: 2, completion: 50, clearance: 70 });
    expect(progressOf({}).completion).toBe(0);
  });
  it('has no trend without earlier data', () => { expect(trend(5, 0)).toBeNull(); expect(trend(12, 10)).toBe(20); });
  it('rates project health', () => {
    const today = new Date('2026-06-10');
    const base = { status: 'active', expectedCompletionDate: new Date('2026-07-01'), pending: 10, overdue: 0, completion: 50, planned: 50 };
    expect(healthOf(base, today)).toBe('on_track');
    expect(healthOf({ ...base, overdue: 1 }, today)).toBe('at_risk');
    expect(healthOf({ ...base, planned: 70 }, today)).toBe('at_risk');
    expect(healthOf({ ...base, overdue: 2 }, today)).toBe('off_track');
    expect(healthOf({ ...base, expectedCompletionDate: new Date('2026-06-01') }, today)).toBe('off_track');
    expect(healthOf({ ...base, status: 'on_hold', overdue: 9 }, today)).toBe('paused');
  });
  it('clamps planned progress', () => {
    const p = { startDate: new Date('2026-01-01'), expectedCompletionDate: new Date('2026-01-11') };
    expect(plannedProgress(p, new Date('2026-01-06'))).toBe(50);
    expect(plannedProgress(p, new Date('2027-01-01'))).toBe(100);
    expect(plannedProgress({}, new Date())).toBeNull();
  });
});

describe('time', () => {
  it('finds day boundaries in the organisation zone', () => {
    expect(startOfDay('2026-06-10', 'Asia/Kolkata').toISOString()).toBe('2026-06-09T18:30:00.000Z');
    expect(startOfDay('2026-03-08', 'America/New_York').toISOString()).toBe('2026-03-08T05:00:00.000Z');
    expect(dayKey(new Date('2026-06-09T20:00:00Z'), 'Asia/Kolkata')).toBe('2026-06-10');
  });
  it('skips days off', () => expect(workingDaysFrom('2026-06-13', 2, { workingDays: [1, 2, 3, 4, 5] })).toEqual(['2026-06-15', '2026-06-16']));
});

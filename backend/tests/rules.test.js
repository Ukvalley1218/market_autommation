import { describe, expect, it } from 'vitest';
import { matches } from '../src/modules/automation/automation.js';
import { contentMatches } from '../src/modules/documents/fileTypes.js';
import { isPrivateAddress } from '../src/modules/integrations/integration.js';
import { occurrences } from '../src/modules/recurring/recurring.js';
import { resolveRole } from '../src/modules/tasks/allocation.js';
import { blockers, downstream, evaluate } from '../src/modules/tasks/engine.js';
import { checkDefinition, readImport, summarise, toExport } from '../src/modules/workflows/definition.js';
import { simulate } from '../src/modules/workload/simulate.js';
import { DESIGNATIONS } from '../src/seed/organization.js';
import { sampleWorkflow } from '../src/seed/workflow.js';
import { decrypt, encrypt } from '../src/services/secrets.js';
import { toCsv } from '../src/utils/csv.js';

const roles = new Map(DESIGNATIONS.map(([key, , , canExecute, canCheck]) => [key, { canExecute, canCheck }]));
const codes = (definition, expected) => checkDefinition(definition, roles, expected).problems.filter((p) => p.level === 'error').map((p) => p.code);
const card = (_id, order, status, dependsOn = []) => ({ _id, stage: { order }, status, dependsOn });
const stages = [{ order: 1 }, { order: 2 }];

describe('dependency engine', () => {
  it('opens independent work together and keeps later stages closed (BR-010, BR-014)', () => {
    const cards = [card('a', 1, 'waiting'), card('b', 1, 'waiting'), card('c', 1, 'waiting', ['a']), card('d', 2, 'waiting')];
    expect(evaluate(cards, stages).open).toEqual(['a', 'b']);
  });
  it('treats skipped as done and deferred as not done (BR-011, BR-013)', () => {
    expect(evaluate([card('a', 1, 'skipped'), card('c', 1, 'waiting', ['a'])], stages).open).toEqual(['c']);
    expect(evaluate([card('a', 1, 'deferred'), card('c', 1, 'waiting', ['a'])], stages).open).toEqual([]);
  });
  it('does not unlock on approval alone', () => expect(evaluate([card('a', 1, 'checker_approved'), card('c', 1, 'waiting', ['a'])], stages).open).toEqual([]));
  it('closes ready work when a prerequisite reopens but never work already started', () => {
    const cards = [card('a', 1, 'assigned'), card('b', 1, 'ready', ['a']), card('c', 1, 'in_progress', ['a'])];
    expect(evaluate(cards, stages).close).toEqual(['b']);
  });
  it('waits for sign-off when the organisation asks for it', () => {
    const cards = [card('a', 1, 'completed'), card('d', 2, 'waiting')];
    expect(evaluate(cards, stages).open).toEqual(['d']);
    expect(evaluate(cards, stages, { requireSignOff: true }).open).toEqual([]);
    expect(evaluate(cards, [{ order: 1, signedOffAt: new Date() }, { order: 2 }], { requireSignOff: true }).open).toEqual(['d']);
  });
  it('explains what blocks a task and what follows from it', () => {
    const cards = [card('a', 1, 'ready'), card('b', 1, 'waiting', ['a']), card('c', 2, 'waiting', ['b'])];
    expect(blockers(cards[1], cards, stages)).toMatchObject({ stageLocked: false, tasks: [{ _id: 'a' }] });
    expect(blockers(cards[2], cards, stages).stageLocked).toBe(true);
    expect(downstream('a', cards).map((c) => c._id)).toEqual(['b', 'c']);
  });
});

describe('workflow definitions', () => {
  const sample = () => readImport(sampleWorkflow());
  it('accepts the sample and survives export and import unchanged', () => {
    const definition = sample();
    expect(codes(definition)).toEqual([]);
    const again = readImport(JSON.parse(JSON.stringify(toExport(definition))));
    expect(summarise(again)).toEqual(summarise(definition));
  });
  it('reports duplicates, unknown roles, missing dependencies, cycles and wrong counts', () => {
    const broken = (edit) => { const d = sample(); edit(d.nodes.filter((n) => !n.parentKey), d); return codes(d); };
    expect(broken((c) => { c[1].key = c[0].key; })).toContain('duplicate');
    expect(broken((c) => { c[0].executionRole = 'XX'; })).toContain('invalid_role');
    expect(broken((c) => { c[0].executionRole = 'PM'; })).toContain('invalid_role');
    expect(broken((c) => { c[0].dependsOn = ['nope']; })).toContain('missing_dependency');
    expect(broken((c) => { c[0].dependsOn = [c[1].key]; })).toContain('cycle');
    expect(broken((c) => { c[0].dependsOn = [c.at(-1).key]; })).toContain('deadlock');
    expect(broken((_c, d) => { d.nodes.at(-1).parentKey = 'ghost'; })).toContain('hierarchy');
    expect(codes(sample(), { activities: 2433 })).toEqual(['count']);
  });
  it('reads a file with mistakes without failing', () => expect(readImport({ stages: [{ workstreams: 'x' }] }).problems.length).toBeGreaterThan(0));
  it('handles 2,500 activities and a very long chain', () => {
    const tasks = Array.from({ length: 2500 }, (_, i) => ({ key: `k${i}`, title: `T${i}`, executionRole: 'GD', checkerRole: 'SMF', estimatedMinutes: 5, dependsOn: i ? [`k${i - 1}`] : [] }));
    const d = readImport({ stages: [{ title: 'S', workstreams: [{ title: 'W', tasks }] }] });
    expect(codes(d, { activities: 2500 })).toEqual([]);
  });
});

describe('allocation', () => {
  const person = (id) => ({ _id: id, name: id, employmentStatus: 'active', availability: 'available' });
  const seat = (code, key, pod, holder, extra) => ({ _id: code, code, designation: { key }, pod, holder: holder && person(holder), ...extra });
  const seats = [seat('GD1', 'GD', 'A', 'ann'), seat('GD2', 'GD', 'B', null, { backupPosition: 'GD1' }), seat('CO1', 'CO', null, 'cy'), seat('MR2', 'MR', 'B', 'mo', { canCheck: false })];
  it('uses the pod seat, shared seats and backups (BR-015)', () => {
    expect(resolveRole('GD', 'A', seats)).toMatchObject({ via: 'seat', seat: 'GD1' });
    expect(resolveRole('GD', 'B', seats)).toMatchObject({ via: 'backup', seat: 'GD1' });
    expect(resolveRole('CO', 'B', seats)).toMatchObject({ via: 'shared' });
  });
  it('never returns the doer or a learner as checker', () => {
    expect(resolveRole('GD', 'A', seats, { checking: true, not: 'ann' }).problem).toMatch('own work');
    expect(resolveRole('MR', 'B', seats, { checking: true }).problem).toMatch('cannot check');
    expect(resolveRole('ZZ', 'A', seats).problem).toBeTruthy();
  });
});

describe('recurring dates', () => {
  const calendar = { workingDays: [1, 2, 3, 4, 5], holidays: new Set(['2026-01-26']) };
  const dates = (rule, from, to) => occurrences({ every: 1, workingDaysOnly: false, ...rule }, from, to, calendar).map((o) => o.date);
  it('uses the last day of short months without drifting', () => expect(dates({ frequency: 'monthly', startDate: '2026-01-31' }, '2026-01-01', '2026-04-30')).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']));
  it('skips days off for daily rules and moves others to a working day', () => {
    expect(dates({ frequency: 'daily', startDate: '2026-01-23', workingDaysOnly: true }, '2026-01-23', '2026-01-28')).toEqual(['2026-01-23', '2026-01-27', '2026-01-28']);
    expect(occurrences({ every: 1, frequency: 'weekly', weekdays: [1], startDate: '2026-01-26', workingDaysOnly: true }, '2026-01-26', '2026-01-26', calendar)).toEqual([{ date: '2026-01-26', startsOn: '2026-01-27' }]);
  });
  it('supports every second week', () => expect(dates({ frequency: 'weekly', every: 2, weekdays: [3], startDate: '2026-01-05' }, '2026-01-05', '2026-02-05')).toEqual(['2026-01-07', '2026-01-21', '2026-02-04']));
});

describe('workload simulator', () => {
  const base = { cards: [{ role: 'GD', startDay: 0, dueDay: 1, minutes: 960 }], seats: [{ role: 'GD', pod: 'A' }], roles: {}, pods: ['A'], startGap: 0, extraPods: 0, extraPeople: {}, minutesPerDay: 480, effortFactor: 1, defaultMinutes: 60 };
  it('finds overload, hires and delay', () => {
    expect(simulate({ ...base, projects: 1 }).rows[0]).toMatchObject({ peak: 100, overloadedDays: 0, delayDays: 0 });
    expect(simulate({ ...base, projects: 2 })).toMatchObject({ hires: [{ role: 'GD', more: 1 }], delayDays: 2 });
    expect(simulate({ ...base, projects: 2, extraPeople: { GD: 1 } }).hires).toEqual([]);
    expect(simulate({ ...base, projects: 2, extraPods: 1 }).hires).toEqual([]);
  });
});

describe('safety helpers', () => {
  it('blocks private webhook addresses in every form', () => {
    for (const a of ['127.0.0.1', '10.1.1.1', '169.254.169.254', '192.168.1.1', '::1', 'fd00::1', '::ffff:127.0.0.1']) expect([a, isPrivateAddress(a)]).toEqual([a, true]);
    expect(isPrivateAddress('93.184.216.34')).toBe(false);
  });
  it('refuses content that does not match its extension', async () => {
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex');
    expect(await contentMatches('a.png', png)).toBe(true);
    expect(await contentMatches('a.pdf', png)).toBe(false);
    expect(await contentMatches('a.txt', Buffer.from('MZ\0\0'))).toBe(false);
    expect(await contentMatches('a.svg', Buffer.from('hello'))).toBe(false);
  });
  it('encrypts secrets and neutralises spreadsheet formulas', () => {
    expect(encrypt('abc')).not.toContain('abc');
    expect(decrypt(encrypt('abc'))).toBe('abc');
    expect(toCsv(['a'], [['=1+1'], [-5]])).toContain("'=1+1\r\n-5");
  });
  it('compares automation conditions', () => {
    const when = (operator, value) => matches([{ field: 'overdueDays', operator, value }], { overdueDays: 3 });
    expect([when('is', '3'), when('more_than', '2'), when('less_than', '2')]).toEqual([true, true, false]);
  });
});

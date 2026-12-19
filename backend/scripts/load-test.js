/**
 * Measures the API at the size the specification asks for: 30 projects of 2,433 activities (72,990).
 * The activities are numbered fillers made only for timing. They are not the approved Growth Valley plan (BR-031).
 * Uses its own database, emptied before and after: npm run load-test -w backend
 */
import { performance } from 'node:perf_hooks';

const url = new URL(process.env.LOAD_MONGODB_URI ?? 'mongodb://127.0.0.1:27018/growth_valley?replicaSet=rs0');
if (!url.pathname.endsWith('_load')) throw new Error('The load test needs a database whose name ends in _load.');
Object.assign(process.env, { NODE_ENV: 'production', LOG_LEVEL: 'silent', MONGODB_URI: url.href, JWT_SECRET: 'load-test-only-'.repeat(3), SMTP_HOST: 'localhost', RUN_JOBS: 'false', SEED_ADMIN_PASSWORD: 'Load-test-only-1', PORT: '4300' });
const PROJECTS = Number(process.env.LOAD_PROJECTS ?? 30);

const { default: mongoose } = await import('mongoose');
const { createApp } = await import('../src/app.js');
const { connectDatabase, disconnectDatabase } = await import('../src/config/db.js');
const { logger } = await import('../src/config/logger.js');
const { seedOrganization } = await import('../src/seed/organization.js');
const { seedDemo } = await import('../src/seed/demo.js');
const { STAGES } = await import('../src/seed/workflow.js');
const { WorkflowTemplate, WorkflowVersion } = await import('../src/modules/workflows/workflow.models.js');
const { Employee, Pod } = await import('../src/modules/organization/organization.models.js');
const { Client } = await import('../src/modules/clients/client.model.js');
const { createProject } = await import('../src/modules/projects/project.service.js');
const { Task } = await import('../src/modules/tasks/task.model.js');
logger.level = 'silent';

const say = (line) => process.stdout.write(`${line}\n`);
/** [workstreams, leaf activities] of each stage. */
const SIZE = [[2, 6], [2, 15], [10, 1360], [3, 18], [16, 345], [1, 15], [4, 29], [32, 645]];
const PAIRS = [['GD', 'SMF'], ['SE', 'DV'], ['SMF', 'SML'], ['DV', 'SE'], ['PF', 'PO'], ['SML', 'SMF'], ['MR', 'PO'], ['SMV', 'GD']];

function fillers() {
  const nodes = [];
  const stages = STAGES.map(([title, dayStart, dayEnd, projectStatus], s) => {
    const [streams, leaves] = SIZE[s];
    return { key: `S${s}`, title, dayStart, dayEnd: dayEnd ?? dayStart, projectStatus, workstreams: Array.from({ length: streams }, (_, w) => {
      const workstreamKey = `S${s}W${w}`, count = Math.floor(leaves / streams) + (w < leaves % streams ? 1 : 0), at = { stageKey: `S${s}`, workstreamKey };
      for (let i = 0, card = 0; i < count; card += 1) {
        const key = `${workstreamKey}T${card}`, children = Math.min(5, count - i), [executionRole, checkerRole] = PAIRS[(w + card) % PAIRS.length];
        nodes.push({ ...at, key, parentKey: null, order: card, title: `Filler task ${key}`, executionRole, checkerRole, estimatedMinutes: 60, priority: 'medium', startDay: dayStart, dueDay: dayEnd ?? dayStart, ...(card % 4 === 1 && { dependsOn: [`${workstreamKey}T${card - 1}`] }) });
        if (children > 1) for (let c = 0; c < children; c += 1) nodes.push({ ...at, key: `${key}.${c}`, parentKey: key, order: c, title: `Filler step ${key}.${c}`, priority: 'medium' });
        i += children;
      }
      return { key: workstreamKey, title: `Filler workstream ${workstreamKey}` };
    }) };
  });
  return { stages, nodes };
}

await connectDatabase();
try {
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.createIndexes()));
  const context = await seedOrganization();
  await seedDemo(context, 'Load-test-only-1');
  const organization = context.org._id;
  const { User } = await import('../src/modules/users/user.model.js');
  const template = await WorkflowTemplate.create({ organization, name: 'Load test fillers', status: 'active' });
  await WorkflowVersion.create({ organization, template: template._id, number: 1, status: 'published', publishedAt: new Date(), ...fillers() });
  const client = await Client.findOne({ organization });
  const pods = await Pod.find({ organization }).sort('name');
  const managers = await Employee.find({ organization, email: /^pm[12]@/ }).sort('email');
  const user = await User.findOne({ organization, email: /^od1@/ });
  const made = [];
  for (let i = 0; i < PROJECTS; i += 1) {
    const from = performance.now(), n = i % 2;
    const project = await createProject({ organization, user, input: { template: String(template._id), pod: String(pods[n]._id), projectManager: String(managers[n]._id), client: String(client._id), name: `Load ${i + 1}`, services: [], startDate: new Date().toISOString().slice(0, 10), priority: 'medium', overrides: {}, idempotencyKey: crypto.randomUUID() } });
    made.push({ id: project._id, ms: performance.now() - from });
  }
  const leaves = await Task.countDocuments({ project: { $in: made.map((m) => m.id) }, isLeaf: true });
  say(`${PROJECTS} projects, ${leaves} activities, ${await Task.countDocuments()} task records in all`);
  say(`Creating one project: ${Math.round(made.reduce((a, m) => a + m.ms, 0) / made.length)} ms on average`);

  const server = createApp().listen(4300);
  const base = 'http://localhost:4300/api/v1';
  const login = async (email) => (await (await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'Load-test-only-1' }) })).json()).data.accessToken;
  const [manager, founder] = [await login('pm1@demo.growthvalley.local'), await login('fnd1@demo.growthvalley.local')];
  const one = made[0].id;
  const task = await Task.findOne({ project: one, isCard: true, status: 'ready' });
  const CASES = [['Dashboard, whole organisation', founder, '/dashboard'], ['Dashboard, project manager', manager, '/dashboard'], ['Project list', founder, '/projects'], ['Board, opening a project', manager, `/projects/${one}/board`], ['Board, stage of 1,360 activities', manager, `/projects/${one}/board?stage=3`], ['Roadmap', manager, `/projects/${one}/roadmap`], ['Task list, first page', founder, '/tasks'], ['Task search', founder, '/tasks?search=S4W2'], ['One task', manager, `/tasks/${task._id}`], ['Workload', founder, '/workload'], ['Report: pods', founder, '/reports/pods']];
  say('\n| Request | Typical (ms) | Slowest of 20 (ms) | 10 at once (ms) | Size (kB) |\n|---|---|---|---|---|');
  for (const [name, token, path] of CASES) {
    let size = 0;
    const call = async () => { const from = performance.now(); const res = await fetch(base + path, { headers: { authorization: `Bearer ${token}` } }); size = (await res.arrayBuffer()).byteLength; if (!res.ok) throw new Error(`${path}: ${res.status}`); return performance.now() - from; };
    await call();
    const times = [];
    for (let i = 0; i < 20; i += 1) times.push(await call());
    times.sort((a, b) => a - b);
    const together = Math.max(...await Promise.all(Array.from({ length: 10 }, call)));
    say(`| ${name} | ${Math.round(times[10])} | ${Math.round(times[19])} | ${Math.round(together)} | ${Math.round(size / 1024)} |`);
  }
  server.close(); server.closeAllConnections();
} finally {
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
}
process.exit(0);

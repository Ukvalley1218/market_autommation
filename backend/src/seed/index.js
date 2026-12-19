import { randomBytes } from 'node:crypto';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { env } from '../config/env.js';
import { hashPassword } from '../modules/auth/auth.service.js';
import { Role } from '../modules/roles/role.model.js';
import { User } from '../modules/users/user.model.js';
import { clearDemo, seedDemo } from './demo.js';
import { seedOrganization } from './organization.js';

const say = (line) => process.stdout.write(`${line}\n`);
const newPassword = () => `${randomBytes(9).toString('base64url')}7a`;
const wantsRemoval = process.argv.includes('--remove-demo');
const wantsDemo = process.argv.includes('--demo');

if (wantsDemo && env.isProduction) {
  say('Demonstration data cannot be loaded in production.');
  process.exit(1);
}

await connectDatabase();
try {
  const context = await seedOrganization();
  say('Organisation ready: 8 roles, 13 departments, 2 pods, 27 positions (23 occupied, 4 vacant).');

  const organization = context.org._id;
  if (!(await User.exists({ email: env.SEED_ADMIN_EMAIL.toLowerCase() }))) {
    const password = env.SEED_ADMIN_PASSWORD ?? newPassword();
    const role = await Role.findOne({ organization, key: 'super_admin' });
    await User.create({ organization, name: 'Administrator', email: env.SEED_ADMIN_EMAIL, passwordHash: await hashPassword(password), status: 'active', roles: [role._id] });
    say(`Administrator: ${env.SEED_ADMIN_EMAIL}`);
    if (!env.SEED_ADMIN_PASSWORD) say(`Password (shown once, change it after signing in): ${password}`);
  }
  if (wantsRemoval) { await clearDemo(); say('Demonstration data removed.'); }
  if (wantsDemo) {
    const password = env.SEED_DEMO_PASSWORD ?? newPassword();
    await clearDemo();
    const made = await seedDemo(context, password);
    say(`Demonstration data loaded: ${made.people} people, ${made.projects} projects, ${made.tasks} sample tasks.`);
    say(`Demo accounts: fnd1, od1, pm1, gd1, hr1 ... @demo.growthvalley.local${env.SEED_DEMO_PASSWORD ? '' : `  password: ${password}`}`);
  }
} finally {
  await disconnectDatabase();
}

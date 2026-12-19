import { env } from '../config/env.js';
import { DEFAULT_TEMPLATES, NotificationTemplate } from '../modules/notifications/notification.models.js';
import { Department, Designation, Organization, Pod, Position } from '../modules/organization/organization.models.js';
import { DEFAULT_ROLES } from '../modules/roles/role.defaults.js';
import { Role } from '../modules/roles/role.model.js';

const DEPARTMENTS = ['Leadership', 'Operations', 'Project Management', 'Marketing', 'Social Media', 'Graphic Design', 'Performance Marketing', 'SEO', 'Research', 'Development', 'Client Onboarding', 'Support', 'Human Resources'];

/** Job titles and role keys used by workflows: key, name, department, can execute, can check. */
export const DESIGNATIONS = [
  ['FND', 'Founder', 'Leadership', false, true], ['OD', 'Operations Director', 'Operations', false, true], ['PM', 'Project Manager', 'Project Management', false, true], ['PO', 'Paid and Marketing Operations', 'Marketing', true, true],
  ['SMF', 'Facebook and Instagram Executive', 'Social Media', true, true], ['SML', 'LinkedIn and Pinterest Executive', 'Social Media', true, true], ['SMV', 'YouTube and Video Executive', 'Social Media', true, true], ['GD', 'Graphic Designer', 'Graphic Design', true, true],
  ['PF', 'Performance Marketer', 'Performance Marketing', true, true], ['SE', 'SEO / AEO / GEO Executive', 'SEO', true, true], ['MR', 'Market Researcher', 'Research', true, true], ['DV', 'Full-stack Developer', 'Development', true, true],
  ['CO', 'Client Onboarding Executive', 'Client Onboarding', true, true], ['SU', 'Support Executive', 'Support', true, true], ['HR', 'HR Executive', 'Human Resources', true, true],
];
const SOCIAL = { SM1: 'SMF', SM3: 'SMF', SM2: 'SML', SM4: 'SML', SM5: 'SMV', SM6: 'SMV' };
const roleOf = (code) => SOCIAL[code] ?? code.replace(/\d+$/, '');

const A = 'Pod A', B = 'Pod B';
/** The 27 approved positions: code, title, department, pod (null = shared), backup for a vacant seat. */
export const POSITIONS = [
  ['PM1', 'Project Manager', 'Project Management', A],
  ['SM1', 'Facebook and Instagram Executive', 'Social Media', A],
  ['SM2', 'LinkedIn and Pinterest Executive', 'Social Media', A],
  ['SM5', 'YouTube and Video Executive', 'Social Media', A],
  ['GD1', 'Graphic Designer', 'Graphic Design', A],
  ['PF1', 'Performance Marketer', 'Performance Marketing', A],
  ['SE1', 'SEO / AEO / GEO Executive', 'SEO', A],
  ['MR1', 'Experienced Market Researcher', 'Research', A],
  ['DV1', 'Full-stack Developer', 'Development', A],
  ['CO2', 'Client Onboarding Executive', 'Client Onboarding', A, 'CO1'],
  ['SU2', 'Support Executive', 'Support', A, 'SU1'],
  ['PM2', 'Project Manager', 'Project Management', B],
  ['SM3', 'Facebook and Instagram Executive', 'Social Media', B],
  ['SM4', 'LinkedIn and Pinterest Executive', 'Social Media', B],
  ['SM6', 'YouTube and Video Executive', 'Social Media', B, 'SM5'],
  ['GD2', 'Graphic Designer', 'Graphic Design', B, 'GD1'],
  ['PF2', 'Performance Marketer', 'Performance Marketing', B],
  ['SE2', 'SEO / AEO / GEO Executive', 'SEO', B],
  ['MR2', 'Market Researcher (learning)', 'Research', B],
  ['DV2', 'Full-stack Developer', 'Development', B],
  ['CO1', 'Client Onboarding Executive', 'Client Onboarding', B],
  ['SU1', 'Support Executive', 'Support', B],
  ['FND1', 'Founder', 'Leadership', null],
  ['FND2', 'Founder', 'Leadership', null],
  ['OD1', 'Operations Director', 'Operations', null],
  ['PO1', 'Paid and Marketing Operations', 'Marketing', null],
  ['HR1', 'HR Executive', 'Human Resources', null],
].map(([code, title, department, pod, backup]) => ({ code, title, department, pod, backup }));

/** Creates whatever is missing. Existing records keep any changes administrators have made. */
export async function seedOrganization() {
  const insert = (Model, key, values) => Model.findOneAndUpdate(key, { $setOnInsert: values }, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true });
  const org = await insert(Organization, { slug: 'growth-valley' }, { name: env.ORG_NAME, timeZone: env.ORG_TIME_ZONE });
  // Writes defaults of settings added since this organisation was created.
  await org.save();
  const organization = org._id;
  for (const { key, ...role } of DEFAULT_ROLES) await insert(Role, { organization, key }, { ...role, isSystem: true });
  // A built-in role nobody has edited follows its default when the product gains permissions.
  for (const { key, grants } of DEFAULT_ROLES) await Role.updateOne({ organization, key, __v: { $in: [0, null] } }, { grants });

  const departments = {}, pods = {}, positions = {};
  for (const name of DEPARTMENTS) departments[name] = await insert(Department, { organization, name }, {});
  for (const name of [A, B]) pods[name] = await insert(Pod, { organization, name }, {});
  const designations = {};
  for (const [key, name, department, canExecute, canCheck] of DESIGNATIONS) designations[key] = await insert(Designation, { organization, key }, { name, department: departments[department]._id, canExecute, canCheck });
  for (const { key, ...template } of DEFAULT_TEMPLATES) await insert(NotificationTemplate, { organization, key }, template);
  // Links are written once, so a change made in the app is never undone by a later seed.
  const linked = new Set(await Position.find({ organization, designation: { $ne: null } }).distinct('code'));
  for (const p of POSITIONS) {
    positions[p.code] = await insert(Position, { organization, code: p.code }, {
      title: p.title, department: departments[p.department]._id, pod: p.pod && pods[p.pod]._id, isOccupied: !p.backup,
    });
  }
  // Proposed reporting lines: docs/OPEN_DECISIONS.md (D-08).
  const boss = (p) => (p.code.startsWith('FND') ? null : p.code === 'OD1' ? 'FND1' : !p.pod || p.code.startsWith('PM') ? 'OD1' : p.pod === A ? 'PM1' : 'PM2');
  for (const p of POSITIONS.filter((x) => !linked.has(x.code))) {
    await Position.updateOne({ _id: positions[p.code]._id }, {
      // MR2 is still learning, so others check their research.
      designation: designations[roleOf(p.code)]._id, canCheck: p.code !== 'MR2',
      reportsTo: boss(p) && positions[boss(p)]._id, ...(p.backup && { backupPosition: positions[p.backup]._id }),
    });
  }
  return { org, designations, departments, pods, positions };
}

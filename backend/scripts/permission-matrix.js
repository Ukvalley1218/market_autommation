import { writeFile } from 'node:fs/promises';
import { MODULES } from '../src/modules/permissions/catalogue.js';
import { mergeGrants } from '../src/modules/permissions/permission.service.js';
import { DEFAULT_ROLES } from '../src/modules/roles/role.defaults.js';

const roles = DEFAULT_ROLES.map((r) => ({ ...r, held: mergeGrants([{ ...r, isActive: true }]) }));
const short = { organization: 'Org', department: 'Dept', pod: 'Pod', projects: 'Projects', assigned: 'Assigned', own: 'Own' };
const lines = [
  '# Role and permission matrix', '',
  'Generated from `backend/src/modules/roles/role.defaults.js` by `npm run docs:permissions`. Do not edit by hand.', '',
  'Each cell is the access scope. **Org** = all records, **Projects** = projects the person manages, **Assigned** = records assigned to them. When someone has several roles, the widest scope wins.', '',
  'These defaults are proposals until the FRD is supplied (OPEN_DECISIONS D-04). The Client role is not created because the client portal is not enabled.', '',
  `| Permission | ${roles.map((r) => r.name).join(' | ')} |`, `|---|${roles.map(() => '---').join('|')}|`,
  ...Object.entries(MODULES).flatMap(([m, actions]) => actions.map((a) => `| ${m}.${a} | ${roles.map((r) => short[r.held[`${m}.${a}`]] ?? '–').join(' | ')} |`)), '',
];
await writeFile(new URL('../../docs/ROLE_PERMISSION_MATRIX.md', import.meta.url), lines.join('\n'));

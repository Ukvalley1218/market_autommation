import { MODULES } from '../permissions/catalogue.js';

const grant = (scope, spec) => Object.entries(spec).flatMap(([module, actions]) =>
  (actions === '*' ? MODULES[module] : actions.split(' ')).map((a) => ({ permission: `${module}.${a}`, scope })));
const everythingView = Object.fromEntries(
  Object.keys(MODULES).filter((m) => !['users', 'roles', 'audit', 'settings', 'automation', 'communication', 'integrations'].includes(m)).map((m) => [m, 'view']));

/** Proposed defaults. The FRD has not been supplied, so these await sign-off: docs/OPEN_DECISIONS.md (D-04). */
export const DEFAULT_ROLES = [
  { key: 'super_admin', name: 'Super Admin', description: 'Full access, including security settings.', grantsAll: true, grants: [] },
  {
    key: 'founder', name: 'Founder / Director', description: 'Company-wide visibility and reporting.',
    grants: grant('organization', { ...everythingView, reports: '*', audit: 'view', settings: 'view', users: 'view', roles: 'view' }),
  },
  {
    key: 'operations_director', name: 'Operations Director', description: 'Handovers, allocation and delivery. Never owns execution tasks.',
    grants: grant('organization', {
      ...everythingView, employees: 'view create edit export', pods: '*', availability: '*', clients: 'view create edit export', handovers: '*',
      projects: 'view create edit assign export', workflows: '*', library: '*', recurring: '*', departments: '*', designations: '*', tasks: 'view create edit assign reassign skip defer', communication: 'view', approvals: '*', documents: 'view create edit',
      meetings: '*', workload: '*', automation: '*', reports: '*', users: 'view',
    }),
  },
  {
    key: 'project_manager', name: 'Project Manager', description: 'Owns assigned projects end to end. Never owns execution tasks.',
    grants: [
      ...grant('projects', {
        dashboard: 'view', clients: 'view', handovers: 'view approve', projects: 'view create edit assign', tasks: 'view create edit assign reassign complete skip defer',
        reviews: 'view', approvals: 'view create approve reject', documents: 'view create edit', meetings: '*', reports: 'view export', recurring: '*',
      }),
      ...grant('pod', { employees: 'view', pods: 'view', availability: 'view', workload: 'view' }),
      ...grant('organization', { workflows: 'view', library: 'view', departments: 'view', designations: 'view' }),
    ],
  },
  {
    key: 'employee', name: 'Employee', description: 'Executes assigned tasks.',
    grants: [
      ...grant('own', { dashboard: 'view', availability: 'view edit', workload: 'view' }),
      ...grant('assigned', { projects: 'view', tasks: 'view submit', documents: 'view create', meetings: 'view' }),
    ],
  },
  {
    key: 'checker', name: 'Checker / Reviewer', description: 'Additional responsibility: reviews other people’s work.',
    grants: [...grant('own', { dashboard: 'view' }), ...grant('assigned', { projects: 'view', tasks: 'view', documents: 'view', reviews: '*' })],
  },
  {
    key: 'hr_executive', name: 'HR Executive', description: 'People records, availability and capacity.',
    grants: grant('organization', { dashboard: 'view', employees: '*', departments: '*', designations: '*', pods: 'view edit assign', availability: '*', workload: 'view', reports: 'view' }),
  },
  { key: 'viewer', name: 'Viewer', description: 'Read-only access.', grants: grant('organization', everythingView) },
];

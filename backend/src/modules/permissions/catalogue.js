/** Narrowest to widest. When two roles grant the same permission, the wider scope wins. */
export const SCOPES = ['own', 'assigned', 'projects', 'pod', 'department', 'organization'];

export const ACTIONS = ['view', 'create', 'edit', 'delete', 'assign', 'reassign', 'submit', 'review', 'approve', 'reject', 'complete', 'skip', 'defer', 'export', 'import', 'configure', 'manage'];

/** Module -> the actions that mean something for it. */
export const MODULES = {
  dashboard: ['view'],
  employees: ['view', 'create', 'edit', 'delete', 'export', 'import'],
  departments: ['view', 'create', 'edit'],
  designations: ['view', 'create', 'edit'],
  pods: ['view', 'create', 'edit', 'assign'],
  availability: ['view', 'edit', 'approve'],
  clients: ['view', 'create', 'edit', 'delete', 'export'],
  handovers: ['view', 'create', 'approve'],
  projects: ['view', 'create', 'edit', 'delete', 'assign', 'export'],
  workflows: ['view', 'create', 'edit', 'import', 'export', 'approve'],
  library: ['view', 'create', 'edit', 'import', 'export'],
  tasks: ['view', 'create', 'edit', 'assign', 'reassign', 'submit', 'complete', 'skip', 'defer'],
  reviews: ['view', 'review', 'approve', 'reject'],
  approvals: ['view', 'create', 'approve', 'reject'],
  documents: ['view', 'create', 'edit', 'delete'],
  meetings: ['view', 'create', 'edit', 'delete'],
  workload: ['view', 'configure'],
  recurring: ['view', 'create', 'edit'],
  automation: ['view', 'configure'],
  reports: ['view', 'export'],
  users: ['view', 'create', 'edit'],
  roles: ['view', 'manage'],
  audit: ['view', 'export'],
  communication: ['view', 'configure'],
  integrations: ['view', 'configure'],
  settings: ['view', 'configure'],
};

export const PERMISSIONS = Object.entries(MODULES).flatMap(([module, actions]) => actions.map((a) => `${module}.${a}`));

const json = (schema) => ({ content: { 'application/json': { schema } } });
const str = { type: 'string' };
const object = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required });

const op = (tag, summary, { body, params = [], query = [], open = false, status = 200 } = {}) => ({
  tags: [tag], summary,
  ...(open ? { security: [] } : {}),
  parameters: [
    ...params.map((name) => ({ name, in: 'path', required: true, schema: str })),
    ...query.map((name) => ({ name, in: 'query', schema: str })),
  ],
  ...(body ? { requestBody: { required: true, ...json(body) } } : {}),
  responses: { [status]: { description: 'Success: { data, meta? }' }, default: { description: 'Failure', ...json({ $ref: '#/components/schemas/Error' }) } },
});
const link = object({ token: str, password: str });

export const openapi = {
  openapi: '3.1.0',
  info: { title: 'Growth Valley API', version: '0.1.0', description: 'Project and operations management.' },
  servers: [{ url: '/api/v1' }],
  security: [{ bearer: [] }],
  components: {
    securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: { Error: object({ error: object({ code: str, message: str, requestId: str, details: { type: 'array', items: object({ field: str, message: str }) } }, ['code', 'message']) }) },
  },
  paths: {
    '/auth/login': { post: op('Auth', 'Sign in', { open: true, body: object({ email: str, password: str, remember: { type: 'boolean' } }, ['email', 'password']) }) },
    '/auth/refresh': { post: op('Auth', 'Rotate the refresh cookie (needs X-Requested-With: growth-valley)', { open: true }) },
    '/auth/logout': { post: op('Auth', 'End the session (needs X-Requested-With: growth-valley)', { open: true }) },
    '/auth/forgot-password': { post: op('Auth', 'Email a reset link', { open: true, body: object({ email: str }) }) },
    '/auth/reset-password': { post: op('Auth', 'Choose a new password with a reset link', { open: true, body: link }) },
    '/auth/activate': { post: op('Auth', 'Activate an invited account', { open: true, body: link }) },
    '/auth/me': { get: op('Auth', 'Current user and permissions'), patch: op('Auth', 'Update own profile', { body: object({ name: str }) }) },
    '/auth/change-password': { post: op('Auth', 'Change own password and end other sessions', { body: object({ currentPassword: str, newPassword: str }) }) },
    '/auth/sessions': { get: op('Auth', 'Own live sessions') },
    '/auth/sessions/{id}': { delete: op('Auth', 'Revoke one of your sessions', { params: ['id'] }) },
    '/auth/login-history': { get: op('Auth', 'Own recent sign-ins') },
    '/users': {
      get: op('Users', 'List users (users.view)', { query: ['page', 'pageSize', 'search', 'status', 'sort'] }),
      post: op('Users', 'Invite a user (users.create)', { status: 201, body: object({ name: str, email: str, roleIds: { type: 'array', items: str } }) }),
    },
    '/users/{id}/resend-invitation': { post: op('Users', 'Send a new activation link (users.edit)', { params: ['id'] }) },
    '/users/{id}/deactivate': { post: op('Users', 'Deactivate and sign out everywhere (users.edit)', { params: ['id'] }) },
    '/users/{id}/reactivate': { post: op('Users', 'Reactivate (users.edit)', { params: ['id'] }) },
    '/roles': { get: op('Roles', 'Roles and their permissions (roles.view)') },
    '/roles/assignable': { get: op('Roles', 'Roles the caller may grant (users.create)') },
    '/dashboard': { get: op('Dashboard', 'Dashboard, limited to the caller’s scope (dashboard.view)') },
    '/dashboard/records/{metric}': { get: op('Dashboard', 'The records behind a figure (dashboard.view)', { params: ['metric'], query: ['page', 'pageSize'] }) },
  },
};

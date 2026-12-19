import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { assertVersion, idParam } from '../../utils/crud.js';
import { conflict, forbidden, notFound } from '../../utils/errors.js';
import { created, ok } from '../../utils/http.js';
import { audit } from '../audit/audit.js';
import { MODULES, PERMISSIONS, SCOPES } from '../permissions/catalogue.js';
import { User } from '../users/user.model.js';
import { covers, mergeGrants } from '../permissions/permission.service.js';
import { Role } from './role.model.js';

export const roleRoutes = Router();
roleRoutes.use(authenticate);

/** Roles the caller may hand out: only those whose access the caller already has. */
roleRoutes.get('/assignable', requirePermission('users.create'), async (req, res) => {
  const roles = await Role.find({ organization: req.user.organization, isActive: true }).sort('name').lean();
  ok(res, roles.filter((r) => covers(req.permissions, mergeGrants([r]))).map((r) => ({ id: r._id, key: r.key, name: r.name, description: r.description })));
});

roleRoutes.get('/', requirePermission('roles.view'), async (req, res) => {
  const [roles, use] = await Promise.all([Role.find({ organization: req.user.organization }).sort('name').lean(), User.aggregate([{ $match: { organization: req.user.organization, status: { $ne: 'deactivated' } } }, { $unwind: '$roles' }, { $group: { _id: '$roles', n: { $sum: 1 } } }])]);
  ok(res, { modules: MODULES, scopes: SCOPES, roles: roles.map((r) => ({ id: r._id, key: r.key, name: r.name, description: r.description, isSystem: r.isSystem, isActive: r.isActive, grantsAll: r.grantsAll, version: r.__v, users: use.find((u) => u._id.equals(r._id))?.n ?? 0, permissions: mergeGrants([{ ...r, isActive: true }]) })) });
});

const body = z.object({ name: z.string().trim().min(2, 'Enter a name.').max(60), description: z.string().trim().max(300).optional(), permissions: z.partialRecord(z.enum(PERMISSIONS), z.enum(SCOPES)) });
const toGrants = (permissions) => Object.entries(permissions).map(([permission, scope]) => ({ permission, scope }));
const assertCovers = (req, permissions) => { if (!covers(req.permissions, permissions)) throw forbidden('You cannot grant more access than you have.'); };

roleRoutes.post('/', requirePermission('roles.manage'), validate({ body }), async (req, res) => {
  const { permissions, ...values } = req.valid.body;
  assertCovers(req, permissions);
  const key = `custom_${values.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
  const role = await Role.create({ ...values, key, organization: req.user.organization, grants: toGrants(permissions) });
  await audit(req, { action: 'role.created', module: 'roles', recordId: role._id, after: { ...values, permissions } });
  created(res, { id: role._id });
});
roleRoutes.patch('/:id', requirePermission('roles.manage'), validate({ ...idParam, body: body.partial().extend({ isActive: z.boolean().optional(), version: z.number().int().optional() }) }), async (req, res) => {
  const { permissions, version, ...values } = req.valid.body;
  const role = await Role.findOne({ _id: req.valid.params.id, organization: req.user.organization });
  if (!role) throw notFound('Role');
  assertVersion(role, version);
  if (role.grantsAll) throw conflict('Super Admin always has full access and cannot be changed.');
  if (role.isSystem && (values.name || values.isActive === false)) throw conflict('Built-in roles keep their name and stay active. Create a custom role instead.');
  if (req.user.roles.some((r) => r._id.equals(role._id))) throw conflict('You cannot change a role that you hold yourself.');
  const before = mergeGrants([{ ...role.toObject(), isActive: true }]);
  assertCovers(req, before);
  if (permissions) { assertCovers(req, permissions); role.grants = toGrants(permissions); }
  role.set(values);
  role.increment();
  await role.save();
  await audit(req, { action: 'role.updated', module: 'roles', recordId: role._id, before: { permissions: before }, after: { ...values, permissions } });
  ok(res, { version: role.__v });
});

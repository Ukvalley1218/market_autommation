import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { badRequest, conflict, forbidden, notFound } from '../../utils/errors.js';
import { created, escapeRegex, objectId, ok, pageMeta, pageQuery } from '../../utils/http.js';
import { audit } from '../audit/audit.js';
import { revokeSessions, sendAccountLink } from '../auth/auth.service.js';
import { covers, mergeGrants } from '../permissions/permission.service.js';
import { Role } from '../roles/role.model.js';
import { mailProblem } from '../../services/mailer.js';
import { dropUser } from '../../services/realtime.js';
import { Employee } from '../organization/organization.models.js';
import { User } from './user.model.js';

const view = (u) => ({
  id: u._id, name: u.name, email: u.email, status: u.status, lastLoginAt: u.lastLoginAt, createdAt: u.createdAt, isDemo: u.isDemo,
  roles: u.roles.map((r) => ({ id: r._id, key: r.key, name: r.name })), employee: u.employee && { id: u.employee._id, name: u.employee.name },
});

export const userRoutes = Router();
userRoutes.use(authenticate);

userRoutes.get('/', requirePermission('users.view'), validate({
  query: pageQuery.extend({
    search: z.string().trim().max(100).optional(),
    status: z.enum(['invited', 'active', 'deactivated']).optional(),
    sort: z.enum(['name', '-name', 'email', '-email', 'lastLoginAt', '-lastLoginAt']).default('name'),
  }),
}), async (req, res) => {
  const { page, pageSize, search, status, sort } = req.valid.query;
  const filter = { organization: req.user.organization };
  if (status) filter.status = status;
  if (search) filter.$or = ['name', 'email'].map((f) => ({ [f]: { $regex: escapeRegex(search), $options: 'i' } }));
  const [rows, total] = await Promise.all([
    User.find(filter).sort(`${sort} _id`).skip((page - 1) * pageSize).limit(pageSize).populate('roles').populate('employee', 'name').lean(),
    User.countDocuments(filter),
  ]);
  ok(res, rows.map(view), pageMeta({ page, pageSize }, total));
});

/** The chosen roles, if the caller may hand out all of them. */
async function grantable(req, ids) {
  const roleIds = [...new Set(ids)];
  const roles = await Role.find({ _id: { $in: roleIds }, organization: req.user.organization, isActive: true });
  if (roles.length !== roleIds.length) throw badRequest('One of the chosen roles is no longer available.');
  if (!covers(req.permissions, mergeGrants(roles))) throw forbidden('You cannot grant more access than you have.');
  return roles;
}
async function assertFreeEmployee(req, employee, user = null) {
  if (!employee) return;
  if (!(await Employee.exists({ _id: employee, organization: req.user.organization }))) throw badRequest('Some fields need attention.', [{ field: 'employee', message: 'This employee no longer exists.' }]);
  if (await User.exists({ employee, _id: { $ne: user } })) throw badRequest('Some fields need attention.', [{ field: 'employee', message: 'This employee already has an account.' }]);
}

userRoutes.post('/', requirePermission('users.create'), validate({
  body: z.object({
    name: z.string().trim().min(2, 'Enter the person’s name.').max(80),
    email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.')),
    roleIds: z.array(objectId).min(1, 'Choose at least one role.').max(10), employee: objectId.nullish(),
  }),
}), async (req, res) => {
  const { name, email, employee } = req.valid.body;
  const roles = await grantable(req, req.valid.body.roleIds);
  await assertFreeEmployee(req, employee);
  if (await User.exists({ email })) throw conflict('A user with this email already exists.');
  const user = await User.create({ organization: req.user.organization, name, email, roles: roles.map((r) => r._id), employee: employee ?? undefined });
  await audit(req, { action: 'user.invited', module: 'users', recordId: user._id, after: { name, email, roles: roles.map((r) => r.key) } });
  // The account exists either way; the invitation can be sent again from the list.
  let mailError = null;
  try { await sendAccountLink(user, 'activate'); } catch (err) { mailError = mailProblem(err).message; }
  created(res, { id: user._id, mailError });
});

/** The target user, provided the caller is not acting on themselves or on someone with wider access. */
async function loadTarget(req, _res, next) {
  const user = await User.findOne({ _id: req.valid.params.id, organization: req.user.organization }).populate('roles');
  if (!user) throw notFound('User');
  if (user._id.equals(req.user._id)) throw badRequest('You cannot change your own account here.');
  if (!covers(req.permissions, mergeGrants(user.roles))) throw forbidden('This person has wider access than you.');
  req.target = user;
  next();
}
const onTarget = [requirePermission('users.edit'), validate({ params: z.object({ id: objectId }) }), loadTarget];

userRoutes.patch('/:id', requirePermission('users.edit'), validate({ params: z.object({ id: objectId }), body: z.object({ roleIds: z.array(objectId).min(1, 'Choose at least one role.').max(10), employee: objectId.nullable() }).partial() }), loadTarget, async (req, res) => {
  const { target } = req;
  const { roleIds, employee } = req.valid.body;
  const changes = {};
  if (roleIds) changes.roles = (await grantable(req, roleIds)).map((r) => r._id);
  if (employee !== undefined) { await assertFreeEmployee(req, employee, target._id); changes.employee = employee; }
  await User.updateOne({ _id: target._id }, changes);
  dropUser(target._id);
  await audit(req, { action: 'user.access_changed', module: 'users', recordId: target._id, before: { roles: target.roles.map((r) => r.key), employee: target.employee }, after: { roles: changes.roles, employee } });
  ok(res, { saved: true });
});

userRoutes.post('/:id/resend-invitation', ...onTarget, async (req, res) => {
  if (req.target.status !== 'invited') throw conflict('This account is already activated.');
  try { await sendAccountLink(req.target, 'activate'); } catch (err) { throw mailProblem(err); }
  await audit(req, { action: 'user.invitation_resent', module: 'users', recordId: req.target._id });
  ok(res, { sent: true });
});

userRoutes.post('/:id/deactivate', ...onTarget, async (req, res) => {
  const { target } = req;
  if (target.status === 'deactivated') throw conflict('This account is already deactivated.');
  await User.updateOne({ _id: target._id }, { status: 'deactivated' });
  await revokeSessions({ user: target._id }, 'deactivated');
  dropUser(target._id);
  await audit(req, { action: 'user.deactivated', module: 'users', recordId: target._id, before: { status: target.status }, after: { status: 'deactivated' } });
  ok(res, { status: 'deactivated' });
});

userRoutes.post('/:id/reactivate', ...onTarget, async (req, res) => {
  const { target } = req;
  if (target.status !== 'deactivated') throw conflict('This account is not deactivated.');
  // Someone deactivated before choosing a password goes back to being invited.
  const status = (await User.exists({ _id: target._id, passwordHash: { $exists: true } })) ? 'active' : 'invited';
  await User.updateOne({ _id: target._id }, { status });
  await audit(req, { action: 'user.reactivated', module: 'users', recordId: target._id, before: { status: 'deactivated' }, after: { status } });
  ok(res, { status });
});

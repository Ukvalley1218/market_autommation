import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { AuditLog } from '../src/modules/audit/audit.js';
import { RefreshToken } from '../src/modules/auth/auth.models.js';
import { User } from '../src/modules/users/user.model.js';
import { testOutbox } from '../src/services/mailer.js';
import { address, app, appHeader, PASSWORD, signIn, useSeededDatabase } from './helpers.js';

useSeededDatabase();
const api = (path) => `/api/v1${path}`;
const refresh = (cookie) => request(app).post(api('/auth/refresh')).set(appHeader).set('cookie', cookie);
const newCookie = (res) => res.headers['set-cookie'][0].split(';')[0];
const tokenFrom = (mail) => mail.text.match(/#token=(\S+)/)[1];

describe('signing in', () => {
  it('returns an access token and a protected cookie', async () => {
    const { setCookie } = await signIn('gd1');
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/SameSite=Strict/);
  });
  it('gives the same answer for a wrong password and an unknown account', async () => {
    const attempt = (email) => request(app).post(api('/auth/login')).send({ email, password: 'wrong-password-1' });
    const [known, unknown] = [await attempt(address('gd1')), await attempt('nobody@example.com')];
    expect([known.status, unknown.status]).toEqual([401, 401]);
    expect(known.body.error.message).toBe(unknown.body.error.message);
  });
  it('rejects query operators as credentials', async () => {
    const res = await request(app).post(api('/auth/login')).send({ email: { $gt: '' }, password: { $gt: '' } });
    expect(res.status).toBe(422);
  });
  it('never returns the password hash', async () => {
    const res = await (await signIn('gd1')).get('/auth/me');
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch(/argon2|passwordHash/);
  });
  it('refuses forged and missing tokens', async () => {
    expect((await request(app).get(api('/auth/me'))).status).toBe(401);
    expect((await request(app).get(api('/auth/me')).set('authorization', 'Bearer a.b.c')).status).toBe(401);
  });
});

describe('refresh tokens', () => {
  it('rotate on use and need the application header', async () => {
    const { cookie } = await signIn('gd1');
    expect((await request(app).post(api('/auth/refresh')).set('cookie', cookie)).status).toBe(403);
    const res = await refresh(cookie);
    expect(res.status).toBe(200);
    expect(newCookie(res)).not.toBe(cookie);
  });
  it('tolerate two tabs refreshing together', async () => {
    const { cookie } = await signIn('gd1');
    const results = await Promise.all([refresh(cookie), refresh(cookie)]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
  });
  it('end the whole session when an old token is replayed', async () => {
    const { cookie, get } = await signIn('gd1');
    const rotated = newCookie(await refresh(cookie));
    await RefreshToken.updateMany({ usedAt: { $ne: null } }, { usedAt: new Date(Date.now() - 60_000) });
    expect((await refresh(cookie)).status).toBe(401);
    expect((await refresh(rotated)).status).toBe(401);
    expect((await get('/auth/me')).status).toBe(401);
  });
  it('stop working after sign-out, with the access token', async () => {
    const { cookie, get } = await signIn('gd1');
    await request(app).post(api('/auth/logout')).set(appHeader).set('cookie', cookie).expect(200);
    expect((await refresh(cookie)).status).toBe(401);
    expect((await get('/auth/me')).body.error.code).toBe('SESSION_ENDED');
  });
});

describe('passwords', () => {
  it('reset through a single-use link that signs out every device', async () => {
    const before = await signIn('sm1');
    await request(app).post(api('/auth/forgot-password')).send({ email: address('sm1') }).expect(200);
    await expect.poll(() => testOutbox.at(-1)?.to).toBe(address('sm1'));
    const body = { token: tokenFrom(testOutbox.at(-1)), password: 'Another-horse-8' };
    expect((await request(app).post(api('/auth/activate')).send(body)).status).toBe(400);
    await request(app).post(api('/auth/reset-password')).send(body).expect(200);
    expect((await request(app).post(api('/auth/reset-password')).send(body)).status).toBe(400);
    expect((await before.get('/auth/me')).status).toBe(401);
    await signIn('sm1', 'Another-horse-8');
  });
  it('do not reveal whether an email has an account', async () => {
    const sent = testOutbox.length;
    const res = await request(app).post(api('/auth/forgot-password')).send({ email: 'nobody@example.com' });
    expect(res.body).toEqual({ data: { sent: true } });
    expect(testOutbox).toHaveLength(sent);
  });
  it('need the current password to change, and end other sessions only', async () => {
    const [one, two] = [await signIn('sm2'), await signIn('sm2')];
    expect((await one.post('/auth/change-password').send({ currentPassword: 'nope', newPassword: 'Changed-horse-7' })).status).toBe(422);
    await one.post('/auth/change-password').send({ currentPassword: PASSWORD, newPassword: 'Changed-horse-7' }).expect(200);
    expect((await one.get('/auth/me')).status).toBe(200);
    expect((await two.get('/auth/me')).status).toBe(401);
  });
});

describe('sessions', () => {
  it('can be revoked by their owner only', async () => {
    const [mine, other] = [await signIn('se1'), await signIn('se2')];
    const { id } = (await mine.get('/auth/sessions')).body.data.find((s) => s.isCurrent);
    expect((await other.delete(`/auth/sessions/${id}`)).status).toBe(404);
    await mine.delete(`/auth/sessions/${id}`).expect(200);
    expect((await mine.get('/auth/me')).status).toBe(401);
  });
});

describe('user administration', () => {
  const admin = async (context) => {
    const { Role } = await import('../src/modules/roles/role.model.js');
    const superAdmin = await Role.findOne({ key: 'super_admin' });
    const source = await User.findOne({ email: address('gd1') }).select('+passwordHash');
    await User.updateOne({ email: 'root@example.com' }, { $setOnInsert: { name: 'Root', organization: source.organization, passwordHash: source.passwordHash, status: 'active', roles: [superAdmin._id] } }, { upsert: true });
    context.superAdmin = superAdmin;
    return signIn('root@example.com');
  };
  it('invites, activates, deactivates and reactivates', async () => {
    const root = await admin({});
    const roleId = (await root.get('/roles/assignable')).body.data.find((r) => r.key === 'viewer').id;
    const { body } = await root.post('/users').send({ name: 'New Person', email: 'new@example.com', roleIds: [roleId] }).expect(201);
    expect((await root.post('/users').send({ name: 'New Person', email: 'new@example.com', roleIds: [roleId] })).status).toBe(409);
    await expect(signIn('new@example.com')).rejects.toThrow('INVALID_CREDENTIALS');
    await request(app).post(api('/auth/activate')).send({ token: tokenFrom(testOutbox.at(-1)), password: PASSWORD }).expect(200);
    const person = await signIn('new@example.com');
    await root.post(`/users/${body.data.id}/deactivate`).expect(200);
    expect((await person.get('/auth/me')).status).toBe(401);
    await expect(signIn('new@example.com')).rejects.toThrow('ACCOUNT_DEACTIVATED');
    expect((await root.post(`/users/${body.data.id}/reactivate`)).body.data.status).toBe('active');
    expect(await AuditLog.countDocuments({ recordId: body.data.id, module: 'users' })).toBe(3);
  });
  it('is closed to people without the permission', async () => {
    const employee = await signIn('gd1');
    expect((await employee.get('/users')).status).toBe(403);
    expect((await (await signIn('fnd1')).post('/users').send({})).status).toBe(403);
  });
  it('refuses to grant or change access wider than your own', async () => {
    const context = {};
    const root = await admin(context);
    const { Role } = await import('../src/modules/roles/role.model.js');
    const limited = await Role.create({ organization: context.superAdmin.organization, key: 'limited', name: 'Limited', grants: ['users.view', 'users.create', 'users.edit'].map((permission) => ({ permission, scope: 'organization' })) });
    await User.updateOne({ email: address('hr1') }, { roles: [limited._id] });
    const hr = await signIn('hr1');
    expect((await hr.post('/users').send({ name: 'Sneaky', email: 'sneaky@example.com', roleIds: [String(context.superAdmin._id)] })).status).toBe(403);
    const rootId = (await root.get('/auth/me')).body.data.id;
    expect((await hr.post(`/users/${rootId}/deactivate`)).status).toBe(403);
    expect((await root.post(`/users/${rootId}/deactivate`)).status).toBe(400);
  });
  it('keeps audit records unchangeable', async () => {
    await expect(AuditLog.updateOne({}, { action: 'x' })).rejects.toThrow('cannot be changed');
    await expect(AuditLog.deleteMany({})).rejects.toThrow('cannot be changed');
  });
});

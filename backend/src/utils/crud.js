import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { audit } from '../modules/audit/audit.js';
import { badRequest, conflict, notFound } from './errors.js';
import { created, escapeRegex, objectId, ok, pageMeta, pageQuery } from './http.js';
import { present } from './present.js';

export const idParam = { params: z.object({ id: objectId }) };
const redact = (values) => ('secret' in values ? { ...values, secret: '(hidden)' } : values);
export const inOrganization = (req) => ({ organization: req.user.organization });

/** Every reference in a body must point at a record of the same organisation. */
export async function assertReferences(organization, values, references) {
  for (const [field, Model] of Object.entries(references)) {
    const ids = [values[field] ?? []].flat();
    if (ids.length && (await Model.countDocuments({ _id: { $in: ids }, organization })) !== new Set(ids.map(String)).size) {
      throw badRequest('Some fields need attention.', [{ field, message: 'This record no longer exists.' }]);
    }
  }
}

/** Saves only if nobody else changed the record since it was read. */
export function assertVersion(doc, version) {
  if (version !== undefined && version !== doc.__v) throw conflict('Someone else changed this while you were editing. Reload to see their changes.');
}

export async function listPage(Model, filter, { page, pageSize, sort }, populate = [], select) {
  const [rows, total] = await Promise.all([
    Model.find(filter).select(select).sort(`${sort} _id`).skip((page - 1) * pageSize).limit(pageSize).populate(populate).lean(),
    Model.countDocuments(filter),
  ]);
  return [present(rows), pageMeta({ page, pageSize }, total)];
}

export const searchFilter = (text, fields) => (text ? { $or: fields.map((f) => ({ [f]: { $regex: escapeRegex(text), $options: 'i' } })) } : {});

/**
 * A REST resource with list, read, create, update and optional delete.
 * `access(req)` returns the filter for records the caller may touch, per the scope of the permission being used.
 */
export function crud({
  Model, module, body, search = ['name'], sort = 'name', sorts = [], filters = {}, references = {}, populate = [], select, access = inOrganization,
  permissions = {}, prepare = (v) => v, afterChange = () => {}, remove = false, extend = () => {},
}) {
  const router = Router();
  const can = { view: `${module}.view`, create: `${module}.create`, edit: `${module}.edit`, remove: `${module}.delete`, ...permissions };
  const sortable = [...new Set([sort.replace('-', ''), ...sorts])].flatMap((s) => [s, `-${s}`]);
  router.use(authenticate);
  extend(router);

  const query = pageQuery.extend({ search: z.string().trim().max(100).optional(), sort: z.enum(sortable).default(sort), ...Object.fromEntries(Object.entries(filters).map(([k, s]) => [k, s.optional()])) });
  router.get('/', requirePermission(can.view), validate({ query }), async (req, res) => {
    const { search: text, page, pageSize, sort: by, ...rest } = req.valid.query;
    const equal = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
    const [rows, meta] = await listPage(Model, { $and: [await access(req), equal, searchFilter(text, search)] }, { page, pageSize, sort: by }, populate, select);
    ok(res, rows, meta);
  });

  const load = async (req) => {
    const doc = await Model.findOne({ $and: [await access(req), { _id: req.valid.params.id }] });
    if (!doc) throw notFound();
    return doc;
  };

  router.get('/:id', requirePermission(can.view), validate(idParam), async (req, res) => {
    const doc = await load(req);
    ok(res, present(await doc.populate(populate)));
  });

  if (body) {
    router.post('/', requirePermission(can.create), validate({ body }), async (req, res) => {
      await assertReferences(req.user.organization, req.valid.body, references);
      const doc = await Model.create({ ...(await prepare(req.valid.body, req)), organization: req.user.organization });
      await audit(req, { action: `${module}.created`, module, recordId: doc._id, after: redact(req.valid.body) });
      await afterChange(doc, req, 'created');
      created(res, present(doc));
    });
    router.patch('/:id', requirePermission(can.edit), validate({ ...idParam, body: body.partial().extend({ version: z.number().int().optional() }) }), async (req, res) => {
      const { version, ...received } = req.valid.body;
      // A partial schema still fills in defaults, so keep only what was sent.
      const values = Object.fromEntries(Object.entries(received).filter(([k]) => k in req.body));
      const doc = await load(req);
      assertVersion(doc, version);
      await assertReferences(req.user.organization, values, references);
      const before = Object.fromEntries(Object.keys(values).map((k) => [k, doc.get(k)]));
      doc.set(await prepare(values, req, doc));
      doc.increment();
      await doc.save();
      await audit(req, { action: `${module}.updated`, module, recordId: doc._id, before: redact(before), after: redact(values) });
      await afterChange(doc, req, 'updated');
      ok(res, present(doc));
    });
  }
  if (remove) {
    router.delete('/:id', requirePermission(can.remove), validate(idParam), async (req, res) => {
      const doc = await load(req);
      await doc.deleteOne();
      await audit(req, { action: `${module}.deleted`, module, recordId: doc._id, before: present(doc) });
      ok(res, { deleted: true });
    });
  }
  return router;
}

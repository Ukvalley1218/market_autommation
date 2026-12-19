import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { accessFor, accessWith } from '../../services/access.js';
import { readFileLink, storage } from '../../services/storage.js';
import { idParam, listPage, searchFilter } from '../../utils/crud.js';
import { AppError, badRequest, conflict, forbidden, notFound } from '../../utils/errors.js';
import { created, objectId, ok, pageQuery } from '../../utils/http.js';
import { present } from '../../utils/present.js';
import { audit } from '../audit/audit.js';
import { Client } from '../clients/client.model.js';
import { Organization } from '../organization/organization.models.js';
import { Project } from '../projects/project.model.js';
import { Task, TaskEvent } from '../tasks/task.model.js';
import { Attachment } from './attachment.model.js';
import { allowedType, canShowInline, contentMatches, isSvg } from './fileTypes.js';

/** Files follow the project, task or client they belong to. */
async function fileAccess(req) {
  const access = await accessFor(req);
  if (req.scope === 'organization') return { organization: req.user.organization };
  const [projects, clients] = await Promise.all([Project.distinct('_id', access.project), Client.distinct('_id', access.client)]);
  const tasks = ['projects', 'pod'].includes(req.scope) ? [] : await Task.distinct('_id', access.anyTask);
  return { organization: req.user.organization, $or: [{ uploadedBy: req.user._id }, { project: { $in: projects }, ...(tasks.length || !['projects', 'pod'].includes(req.scope) ? { $or: [{ task: { $in: tasks } }, { task: null }] } : {}) }, { client: { $in: clients } }] };
}

export const attachmentRoutes = Router();
attachmentRoutes.use(authenticate);
const CATEGORIES = Attachment.schema.path('category').enumValues;

attachmentRoutes.get('/', requirePermission('documents.view'), validate({ query: pageQuery.extend({ search: z.string().trim().max(100).optional(), project: objectId.optional(), client: objectId.optional(), task: objectId.optional(), uploadedBy: objectId.optional(), category: z.enum(CATEGORIES).optional(), sort: z.enum(['name', '-name', '-createdAt', 'createdAt', '-size', 'size']).default('-createdAt') }) }), async (req, res) => {
  const { page, pageSize, sort, search, ...equal } = req.valid.query;
  const [rows, meta] = await listPage(Attachment, { $and: [await fileAccess(req), { status: 'stored', isLatest: true }, Object.fromEntries(Object.entries(equal).filter(([, v]) => v)), searchFilter(search, ['name', 'folder'])] }, { page, pageSize, sort }, [{ path: 'uploadedBy', select: 'name' }, { path: 'project', select: 'name' }, { path: 'task', select: 'title code' }, { path: 'client', select: 'companyName' }]);
  ok(res, rows, meta);
});

const uploadBody = z.object({
  name: z.string().trim().min(1).max(200).refine((n) => !/[\\/\p{Cc}]/u.test(n), 'This file name has characters that are not allowed.'), size: z.number().int().min(1),
  folder: z.string().trim().max(400).optional(), category: z.enum(CATEGORIES).default('general'), project: objectId.optional(), task: objectId.optional(), client: objectId.optional(), replaces: objectId.optional(),
});
/** Step 1 of 2: checks name, size, count and access, then returns a signed address to send the bytes to. */
attachmentRoutes.post('/upload-url', requirePermission('documents.create'), validate({ body: uploadBody }), async (req, res) => {
  const { replaces, ...input } = req.valid.body;
  const organization = req.user.organization;
  const { uploads } = await Organization.findById(organization).lean();
  const mime = allowedType(input.name, uploads.allowOffice);
  if (!mime) throw badRequest(`${input.name}: this type of file is not allowed.`);
  const limit = isSvg(input.name) ? uploads.maxSvgMiB : uploads.maxFileMiB;
  if (input.size > limit * 1024 * 1024) throw badRequest(`${input.name} is larger than ${limit} MB.`);

  const access = await accessWith(req, 'documents.create');
  let previous = null;
  if (replaces) {
    previous = await Attachment.findOne({ $and: [await fileAccess(req), { _id: replaces, status: 'stored', isLatest: true }] }).lean();
    if (!previous) throw notFound('File');
    Object.assign(input, { project: previous.project, task: previous.task, client: previous.client, category: previous.category });
  }
  if (input.task) {
    const task = await Task.findOne({ $and: [access.anyTask, { _id: input.task, isCard: true }] }).select('project').lean();
    if (!task) throw notFound('Task');
    input.project = task.project;
    if (!previous && (await Attachment.countDocuments({ task: input.task, status: 'stored', isLatest: true })) >= uploads.maxFilesPerTask) throw conflict(`A task can hold ${uploads.maxFilesPerTask} files.`);
  } else if (input.project && !(await Project.exists({ $and: [access.project, { _id: input.project }] }))) throw notFound('Project');
  if (input.client && !(await Client.exists({ $and: [access.client, { _id: input.client }] }))) throw notFound('Client');

  const _id = new mongoose.Types.ObjectId();
  const file = await Attachment.create({ _id, ...input, organization, mime, storageKey: `${organization}/${randomUUID()}`, uploadedBy: req.user._id, family: previous?.family ?? _id, number: (previous?.number ?? 0) + 1 });
  created(res, { id: file._id, url: await storage.uploadUrl(file), method: 'PUT' });
});

/** Step 2 of 2: confirms the bytes arrived and are what the name says, then makes the file visible. */
attachmentRoutes.post('/:id/complete', requirePermission('documents.create'), validate(idParam), async (req, res) => {
  const file = await Attachment.findOne({ _id: req.valid.params.id, uploadedBy: req.user._id, status: 'pending' });
  if (!file) throw notFound('Upload');
  const size = await storage.size(file.storageKey);
  if (size === null) throw conflict('The file has not arrived yet.');
  if (size !== file.size || !(await contentMatches(file.name, await storage.head(file.storageKey, 4100)))) {
    await Promise.all([storage.remove(file.storageKey), file.deleteOne()]);
    throw badRequest(`${file.name}: the content does not match the file type, so it was removed.`);
  }
  await Attachment.updateMany({ family: file.family, isLatest: true }, { isLatest: false });
  file.set({ status: 'stored', isLatest: true });
  await file.save();
  if (file.task) await TaskEvent.create({ organization: file.organization, project: file.project, task: file.task, actor: req.user._id, type: 'file_added', details: { name: file.name, version: file.number } });
  await audit(req, { action: 'file.uploaded', module: 'documents', recordId: file._id, after: { name: file.name, number: file.number } });
  ok(res, present(file));
});

const load = async (req) => {
  const file = await Attachment.findOne({ $and: [await fileAccess(req), { _id: req.valid.params.id, status: 'stored' }] });
  if (!file) throw notFound('File');
  return file;
};
attachmentRoutes.get('/:id/link', requirePermission('documents.view'), validate({ ...idParam, query: z.object({ preview: z.enum(['true', 'false']).default('false') }) }), async (req, res) => {
  const file = await load(req);
  const preview = req.valid.query.preview === 'true';
  if (!preview) await Promise.all([Attachment.updateOne({ _id: file._id }, { $inc: { downloads: 1 } }), audit(req, { action: 'file.downloaded', module: 'documents', recordId: file._id, after: { name: file.name } })]);
  ok(res, { url: await storage.downloadUrl(file, preview && canShowInline(file.mime)), mime: file.mime, name: file.name, canPreview: canShowInline(file.mime) || isSvg(file.name) });
});
attachmentRoutes.get('/:id/versions', requirePermission('documents.view'), validate(idParam), async (req, res) => {
  const file = await load(req);
  ok(res, present(await Attachment.find({ family: file.family, status: 'stored' }).sort('-number').populate('uploadedBy', 'name').lean()));
});
attachmentRoutes.delete('/:id', requirePermission('documents.view'), validate(idParam), async (req, res) => {
  const file = await load(req);
  if (!req.permissions['documents.delete'] && !file.uploadedBy.equals(req.user._id)) throw forbidden('You can only delete files you uploaded.');
  const task = file.task && (await Task.findById(file.task).lean());
  if (task && ['submitted', 'checker_approved', 'completed'].includes(task.status)) throw conflict('This file is part of submitted work, so it must be kept.');
  // The bytes stay until the retention job removes them; nobody can open them any more.
  await Attachment.updateMany({ family: file.family }, { status: 'deleted', isLatest: false });
  await audit(req, { action: 'file.deleted', module: 'documents', recordId: file._id, before: { name: file.name } });
  ok(res, { deleted: true });
});

/** Local storage only: the signed token is the authorisation. */
export const fileRoutes = Router();
if (env.STORAGE === 'local') {
  fileRoutes.put('/upload/:token', async (req, res) => {
    const claims = await readFileLink(req.params.token, 'put');
    if (!(await Attachment.exists({ storageKey: claims.key, status: 'pending' }))) throw new AppError(409, 'CONFLICT', 'This upload is already finished.');
    await storage.save(req, claims);
    ok(res, { received: true });
  });
  fileRoutes.get('/download/:token', async (req, res) => {
    const claims = await readFileLink(req.params.token, 'get');
    const size = await storage.size(claims.key);
    if (size === null) throw notFound('File');
    res.set({ 'content-type': claims.mime, 'content-length': size, 'content-disposition': `${claims.inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(claims.name)}`, 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; media-src 'self'; frame-ancestors 'self'; sandbox", 'cache-control': 'private, max-age=300' });
    if (claims.mime === 'application/pdf') res.set('content-security-policy', "frame-ancestors 'self'");
    storage.read(claims.key).on('error', () => res.destroy()).pipe(res);
  });
}

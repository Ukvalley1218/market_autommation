import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { crud, idParam, inOrganization } from '../../utils/crud.js';
import { AppError, conflict, notFound } from '../../utils/errors.js';
import { created, objectId, ok } from '../../utils/http.js';
import { present } from '../../utils/present.js';
import { audit } from '../audit/audit.js';
import { Designation } from '../organization/organization.models.js';
import { Project } from '../projects/project.model.js';
import { checkDefinition, definitionBody, readImport, summarise, toExport } from './definition.js';
import { LibraryTask, WorkflowTemplate, WorkflowVersion } from './workflow.models.js';

export const rolesOf = async (organization) => new Map((await Designation.find({ organization, isActive: true }).lean()).map((d) => [d.key, d]));
const name = z.string().trim().min(2, 'Enter a name.').max(150);
const find = async (req, filter) => {
  const version = await WorkflowVersion.findOne({ ...filter, ...inOrganization(req) });
  if (!version) throw notFound('Workflow version');
  return version;
};

export const workflowTemplateRoutes = Router();
workflowTemplateRoutes.use(authenticate);
workflowTemplateRoutes.get('/', requirePermission('workflows.view'), async (req, res) => {
  const [templates, versions, use] = await Promise.all([WorkflowTemplate.find(inOrganization(req)).sort('status name').lean(), WorkflowVersion.find(inOrganization(req)).sort('-number').lean(), Project.aggregate([{ $match: inOrganization(req) }, { $group: { _id: '$template', n: { $sum: 1 } } }])]);
  ok(res, templates.map((t) => {
    const mine = versions.filter((v) => v.template.equals(t._id));
    return { ...present(t), projects: use.find((u) => u._id?.equals(t._id))?.n ?? 0, versions: mine.map((v) => ({ id: v._id, number: v.number, status: v.status, publishedAt: v.publishedAt, updatedAt: v.updatedAt })), summary: mine[0] && { ...summarise(mine[0]), perStage: undefined } };
  }));
});
workflowTemplateRoutes.post('/', requirePermission('workflows.create'), validate({ body: z.object({ name, description: z.string().trim().max(2000).optional(), copyFrom: objectId.optional() }) }), async (req, res) => {
  const { copyFrom, ...values } = req.valid.body;
  const source = copyFrom ? await find(req, { _id: copyFrom }) : null;
  const template = await WorkflowTemplate.create({ ...values, ...inOrganization(req) });
  const version = await WorkflowVersion.create({ ...inOrganization(req), template: template._id, number: 1, stages: source?.stages ?? [], nodes: source?.nodes ?? [] });
  await audit(req, { action: 'workflow.created', module: 'workflows', recordId: template._id, after: values });
  created(res, { id: template._id, versionId: version._id });
});
workflowTemplateRoutes.patch('/:id', requirePermission('workflows.edit'), validate({ ...idParam, body: z.object({ name, description: z.string().trim().max(2000), status: z.enum(['active', 'archived']) }).partial() }), async (req, res) => {
  const template = await WorkflowTemplate.findOneAndUpdate({ _id: req.valid.params.id, ...inOrganization(req) }, req.valid.body, { returnDocument: 'after' });
  if (!template) throw notFound('Workflow');
  await audit(req, { action: 'workflow.updated', module: 'workflows', recordId: template._id, after: req.valid.body });
  ok(res, present(template));
});
/** Opens a new draft copied from the latest version. Running projects stay on theirs. */
workflowTemplateRoutes.post('/:id/draft', requirePermission('workflows.edit'), validate(idParam), async (req, res) => {
  const latest = await WorkflowVersion.findOne({ template: req.valid.params.id, ...inOrganization(req) }).sort('-number');
  if (!latest) throw notFound('Workflow');
  if (latest.status === 'draft') return ok(res, { versionId: latest._id });
  const draft = await WorkflowVersion.create({ ...inOrganization(req), template: latest.template, number: latest.number + 1, stages: latest.stages, nodes: latest.nodes });
  return created(res, { versionId: draft._id });
});

const expected = z.object({ stages: z.number().int(), workstreams: z.number().int(), activities: z.number().int() }).partial().default({});
/** Reads and checks a file, reports every problem, and saves only when asked to and nothing is wrong. */
workflowTemplateRoutes.post('/import', requirePermission('workflows.import'), validate({ body: z.object({ file: z.unknown(), name: name.optional(), expected, commit: z.boolean().default(false) }) }), async (req, res) => {
  const { file, commit, expected: counts } = req.valid.body;
  const { problems: unreadable, ...definition } = readImport(file);
  if (unreadable.length) return ok(res, { isValid: false, problems: unreadable, summary: null });
  const report = checkDefinition(definition, await rolesOf(req.user.organization), counts);
  if (!commit) return ok(res, report);
  if (!report.isValid) throw conflict('Fix the errors in the file first.');
  if (!req.valid.body.name) throw new AppError(422, 'VALIDATION_FAILED', 'Some fields need attention.', [{ field: 'name', message: 'Enter a name.' }]);
  const template = await WorkflowTemplate.create({ name: req.valid.body.name, ...inOrganization(req) });
  const version = await WorkflowVersion.create({ ...inOrganization(req), template: template._id, number: 1, ...definition });
  await audit(req, { action: 'workflow.imported', module: 'workflows', recordId: template._id, after: { name: template.name, ...report.summary, perStage: undefined } });
  return created(res, { ...report, id: template._id, versionId: version._id });
});

export const workflowVersionRoutes = Router();
workflowVersionRoutes.use(authenticate);
workflowVersionRoutes.get('/:id', requirePermission('workflows.view'), validate(idParam), async (req, res) => {
  const version = await find(req, { _id: req.valid.params.id });
  await version.populate('template', 'name');
  const { perStage, ...summary } = summarise(version);
  ok(res, { ...present(version), summary, perStage });
});
workflowVersionRoutes.get('/:id/check', requirePermission('workflows.view'), validate(idParam), async (req, res) => ok(res, checkDefinition((await find(req, { _id: req.valid.params.id })).toObject(), await rolesOf(req.user.organization))));
workflowVersionRoutes.get('/:id/export', requirePermission('workflows.export'), validate(idParam), async (req, res) => {
  const version = await find(req, { _id: req.valid.params.id });
  res.attachment(`workflow-v${version.number}.json`).json(toExport(JSON.parse(JSON.stringify({ stages: version.stages, nodes: version.nodes }))));
});
workflowVersionRoutes.put('/:id', requirePermission('workflows.edit'), validate({ ...idParam, body: definitionBody.extend({ version: z.number().int() }) }), async (req, res) => {
  const doc = await find(req, { _id: req.valid.params.id });
  if (doc.status === 'published') throw conflict('Published versions cannot change. Start a new draft.');
  const { version, ...definition } = req.valid.body;
  if (doc.__v !== version) throw conflict('Someone else saved this workflow while you were editing. Reload to see their changes.');
  doc.set(definition);
  doc.increment();
  await doc.save();
  await audit(req, { action: 'workflow.saved', module: 'workflows', recordId: doc.template, after: { number: doc.number, tasks: doc.nodes.length } });
  ok(res, { version: doc.__v, ...checkDefinition(doc.toObject(), await rolesOf(req.user.organization)) });
});
workflowVersionRoutes.post('/:id/publish', requirePermission('workflows.approve'), validate(idParam), async (req, res) => {
  const doc = await find(req, { _id: req.valid.params.id });
  if (doc.status === 'published') throw conflict('This version is already published.');
  const report = checkDefinition(doc.toObject(), await rolesOf(req.user.organization));
  if (!report.isValid) throw new AppError(409, 'CONFLICT', 'Fix the errors before publishing.', report.problems.filter((p) => p.level === 'error').slice(0, 50).map((p) => ({ field: p.at, message: p.message })));
  doc.set({ status: 'published', publishedAt: new Date(), publishedBy: req.user._id });
  await doc.save();
  await audit(req, { action: 'workflow.published', module: 'workflows', recordId: doc.template, after: { number: doc.number } });
  ok(res, { status: 'published' });
});

const long = (max) => z.string().trim().max(max).optional();
export const libraryRoutes = crud({
  Model: LibraryTask, module: 'library', search: ['title', 'category', 'tags'], sort: 'title', sorts: ['category', 'updatedAt'], filters: { category: z.string().max(100), isArchived: z.enum(['true', 'false']).transform((v) => v === 'true') },
  body: z.object({
    title: z.string().trim().min(2, 'Enter a title.').max(300), description: long(5000), category: long(100), executionRole: z.string().trim().toUpperCase().max(20).optional(), checkerRole: z.string().trim().toUpperCase().max(20).optional(), estimatedMinutes: z.number().int().min(0).max(100_000).optional(), priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
    requiredReport: long(1000), evidenceRequired: z.boolean().default(false), acceptanceCriteria: z.array(z.string().trim().min(1).max(1000)).max(50).default([]), tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]), subtasks: z.array(z.string().trim().min(1).max(300)).max(100).default([]), isArchived: z.boolean().default(false),
  }),
  extend: (router) => router.get('/options/categories', requirePermission('library.view'), async (req, res) => ok(res, (await LibraryTask.distinct('category', inOrganization(req))).filter(Boolean).sort())),
});

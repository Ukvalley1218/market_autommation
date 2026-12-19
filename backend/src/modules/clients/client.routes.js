import mongoose from 'mongoose';
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { accessFor, accessWith } from '../../services/access.js';
import { publish } from '../../services/events.js';
import { assertReferences, crud, idParam } from '../../utils/crud.js';
import { badRequest, conflict, notFound } from '../../utils/errors.js';
import { created, objectId, ok } from '../../utils/http.js';
import { present } from '../../utils/present.js';
import { audit, AuditLog } from '../audit/audit.js';
import { Employee, Pod, Position } from '../organization/organization.models.js';
import { nextClientCode } from '../projects/project.service.js';
import { Client } from './client.model.js';

const text = (max) => z.string().trim().max(max).optional();
export const clientRoutes = crud({
  Model: Client, module: 'clients', search: ['companyName', 'code', 'contactPerson', 'industry'], sort: 'companyName', sorts: ['createdAt', 'code'], references: { projectManager: Employee, pod: Pod }, populate: [{ path: 'projectManager', select: 'name' }, { path: 'pod', select: 'name' }],
  filters: { status: z.enum(['onboarding', 'active', 'on_hold', 'archived']), industry: z.string().max(100), projectManager: objectId }, access: async (req) => (await accessFor(req)).client,
  body: z.object({
    companyName: z.string().trim().min(2, 'Enter the company name.').max(150), industry: text(100), contactPerson: text(120), email: z.email('Enter a valid email address.').or(z.literal('')).optional(), phone: text(30), website: z.url({ protocol: /^https?$/, error: 'Enter a full address, such as https://example.com' }).or(z.literal('')).optional(), address: text(500), notes: text(3000),
    services: z.array(z.string().trim().min(1).max(100)).max(50).default([]), onboardingDate: z.iso.date().or(z.literal('')).optional(), projectManager: objectId.nullish(), pod: objectId.nullish(), status: z.enum(['onboarding', 'active', 'on_hold', 'archived']).default('onboarding'), weeklyReport: z.boolean().default(false),
  }),
  prepare: async (values, req, doc) => (doc ? values : { ...values, code: await nextClientCode(req.user.organization) }),
  extend: (router) => {
    router.get('/options/industries', requirePermission('clients.view'), async (req, res) => ok(res, (await Client.distinct('industry', (await accessFor(req)).client)).filter(Boolean).sort()));
    router.get('/:id/history', requirePermission('clients.view'), validate(idParam), async (req, res) => {
      if (!(await Client.exists({ $and: [(await accessFor(req)).client, { _id: req.valid.params.id }] }))) throw notFound('Client');
      ok(res, present(await AuditLog.find({ recordId: req.valid.params.id, organization: req.user.organization }).sort('-createdAt').limit(50).populate('actor', 'name').lean()));
    });
  },
});

const { ObjectId } = mongoose;
export const Handover = mongoose.model('Handover', new mongoose.Schema({
  organization: { type: ObjectId, ref: 'Organization', required: true }, client: { type: ObjectId, ref: 'Client', required: true }, operationsDirector: { type: ObjectId, ref: 'User', required: true }, projectManager: { type: ObjectId, ref: 'Employee', required: true }, pod: { type: ObjectId, ref: 'Pod', required: true },
  services: [String], notes: String, requiredDocuments: [{ _id: false, name: String, received: Boolean }], pendingActivities: [String], handedOverAt: { type: Date, required: true }, status: { type: String, enum: ['handed_over', 'acknowledged'], default: 'handed_over' }, acknowledgedAt: Date, acknowledgedBy: { type: ObjectId, ref: 'User' },
}, { timestamps: true, collection: 'clientHandovers' }).index({ client: 1, createdAt: -1 }));

export const handoverRoutes = Router();
handoverRoutes.use(authenticate);
const populate = [{ path: 'client', select: 'companyName' }, { path: 'operationsDirector', select: 'name' }, { path: 'projectManager', select: 'name' }, { path: 'pod', select: 'name' }, { path: 'acknowledgedBy', select: 'name' }];
handoverRoutes.get('/', requirePermission('handovers.view'), validate({ query: z.object({ client: objectId.optional() }) }), async (req, res) => {
  const scope = req.scope === 'organization' ? {} : { projectManager: req.user.employee?._id ?? null };
  ok(res, present(await Handover.find({ organization: req.user.organization, ...scope, ...(req.valid.query.client && { client: req.valid.query.client }) }).sort('-handedOverAt').limit(100).populate(populate).lean()));
});
handoverRoutes.post('/', requirePermission('handovers.create'), validate({ body: z.object({ client: objectId, projectManager: objectId, pod: objectId, services: z.array(z.string().trim().min(1).max(100)).max(50).default([]), notes: text(5000), requiredDocuments: z.array(z.object({ name: z.string().trim().min(1).max(150), received: z.boolean().default(false) })).max(50).default([]), pendingActivities: z.array(z.string().trim().min(1).max(300)).max(50).default([]), handedOverAt: z.iso.datetime().optional() }) }), async (req, res) => {
  const input = req.valid.body;
  await assertReferences(req.user.organization, input, { client: Client, projectManager: Employee, pod: Pod });
  const seat = await Position.findOne({ holder: input.projectManager }).populate('designation', 'key').lean();
  if (seat?.designation?.key !== 'PM') throw badRequest('Some fields need attention.', [{ field: 'projectManager', message: 'Choose someone who holds a Project Manager position.' }]);
  if (await Handover.exists({ client: input.client, status: 'handed_over' })) throw conflict('This client is already waiting for a project manager to acknowledge.');
  const handover = await Handover.create({ ...input, handedOverAt: input.handedOverAt ?? new Date(), organization: req.user.organization, operationsDirector: req.user._id });
  const client = await Client.findByIdAndUpdate(input.client, { projectManager: input.projectManager, pod: input.pod, services: input.services });
  await audit(req, { action: 'client.handed_over', module: 'handovers', recordId: client._id, after: { projectManager: input.projectManager, pod: input.pod } });
  publish({ id: `handover:${handover._id}`, type: 'client.handed_over', organization: req.user.organization, actor: req.user._id, projectManager: input.projectManager, client: { id: client._id, name: client.companyName } });
  created(res, present(handover));
});
handoverRoutes.post('/:id/acknowledge', requirePermission('handovers.approve'), validate(idParam), async (req, res) => {
  const handover = await Handover.findOne({ _id: req.valid.params.id, organization: req.user.organization });
  const { client } = await accessWith(req, 'clients.view');
  if (!handover || !(await Client.exists({ $and: [client, { _id: handover.client }] }))) throw notFound('Handover');
  if (!handover.projectManager.equals(req.user.employee?._id)) throw conflict('Only the project manager who receives the client can acknowledge it.');
  if (handover.status === 'acknowledged') throw conflict('This handover is already acknowledged.');
  handover.set({ status: 'acknowledged', acknowledgedAt: new Date(), acknowledgedBy: req.user._id });
  await handover.save();
  await Client.updateOne({ _id: handover.client, status: 'onboarding' }, { status: 'active' });
  await audit(req, { action: 'handover.acknowledged', module: 'handovers', recordId: handover.client });
  ok(res, { status: 'acknowledged' });
});

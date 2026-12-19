import mongoose from 'mongoose';
import { z } from 'zod';
import { requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { accessFor, accessWith } from '../../services/access.js';
import { publish } from '../../services/events.js';
import { crud, idParam } from '../../utils/crud.js';
import { badRequest, conflict, notFound } from '../../utils/errors.js';
import { objectId, ok } from '../../utils/http.js';
import { present } from '../../utils/present.js';
import { audit } from '../audit/audit.js';
import { Project } from '../projects/project.model.js';
import { Task } from '../tasks/task.model.js';

const { ObjectId } = mongoose;
export const APPROVAL_KINDS = ['strategy', 'brand', 'creative', 'content_plan', 'website', 'campaign', 'go_live', 'other'];
export const ClientApproval = mongoose.model('ClientApproval', new mongoose.Schema({
  organization: { type: ObjectId, ref: 'Organization', required: true }, title: { type: String, required: true }, kind: { type: String, enum: APPROVAL_KINDS, default: 'other' }, project: { type: ObjectId, ref: 'Project', required: true }, task: { type: ObjectId, ref: 'Task' }, description: String,
  requestedBy: { type: ObjectId, ref: 'User' }, requestedAt: Date, dueDate: String, approver: String, status: { type: String, enum: ['draft', 'pending', 'approved', 'changes_requested', 'rejected', 'cancelled'], default: 'draft' },
  history: [{ _id: false, status: String, by: { type: ObjectId, ref: 'User' }, comment: String, at: { type: Date, default: Date.now } }],
}, { timestamps: true, collection: 'clientApprovals' }).index({ organization: 1, status: 1, dueDate: 1 }).index({ project: 1 }));

/** Which status can follow which, and the permission it takes. */
const MOVES = { pending: { from: ['draft', 'changes_requested'], permission: 'approvals.create' }, approved: { from: ['pending'], permission: 'approvals.approve' }, changes_requested: { from: ['pending'], permission: 'approvals.reject' }, rejected: { from: ['pending'], permission: 'approvals.reject' }, cancelled: { from: ['draft', 'pending', 'changes_requested'], permission: 'approvals.create' } };
const projectsOf = async (req, permission) => Project.distinct('_id', (permission ? await accessWith(req, permission) : await accessFor(req)).project);

export const approvalRoutes = crud({
  Model: ClientApproval, module: 'approvals', search: ['title', 'approver'], sort: '-createdAt', sorts: ['dueDate', 'title'], filters: { status: z.enum(['draft', 'pending', 'approved', 'changes_requested', 'rejected', 'cancelled']), project: objectId }, permissions: { edit: 'approvals.create' },
  populate: [{ path: 'project', select: 'name' }, { path: 'task', select: 'title code' }, { path: 'requestedBy', select: 'name' }, { path: 'history.by', select: 'name' }], references: { project: Project, task: Task },
  body: z.object({ title: z.string().trim().min(2, 'Enter a title.').max(200), kind: z.enum(APPROVAL_KINDS).default('other'), project: objectId, task: objectId.nullish(), description: z.string().trim().max(3000).optional(), dueDate: z.iso.date().or(z.literal('')).optional(), approver: z.string().trim().min(2, 'Enter who at the client decides.').max(120) }),
  access: async (req) => ({ organization: req.user.organization, project: { $in: await projectsOf(req) } }),
  prepare: async (values, req, doc) => {
    const project = values.project ?? doc.project;
    if (!(await projectsOf(req, 'approvals.create')).some((p) => p.equals(project))) throw notFound('Project');
    if (doc && !['draft', 'changes_requested'].includes(doc.status)) throw conflict('Only drafts and returned requests can be edited.');
    if (values.task && !(await Task.exists({ _id: values.task, project }))) throw badRequest('Some fields need attention.', [{ field: 'task', message: 'Choose a task of this project.' }]);
    return doc ? values : { ...values, requestedBy: req.user._id };
  },
  extend: (router) => router.post('/:id/status', requirePermission('approvals.view'), validate({ ...idParam, body: z.object({ status: z.enum(Object.keys(MOVES)), comment: z.string().trim().max(2000).optional() }) }), async (req, res) => {
    const { status, comment } = req.valid.body;
    const move = MOVES[status];
    const projects = await projectsOf(req, move.permission);
    if (['changes_requested', 'rejected'].includes(status) && !comment) throw badRequest('Some fields need attention.', [{ field: 'comment', message: 'Record what the client said.' }]);
    const doc = await ClientApproval.findOneAndUpdate({ _id: req.valid.params.id, project: { $in: projects }, status: { $in: move.from } }, { $set: { status, ...(status === 'pending' && { requestedAt: new Date() }) }, $push: { history: { status, by: req.user._id, comment } }, $inc: { __v: 1 } }, { returnDocument: 'after' });
    if (!doc) throw conflict('This request has moved on, or you cannot make this decision.');
    await audit(req, { action: `approval.${status}`, module: 'approvals', recordId: doc._id, reason: comment });
    const label = { pending: 'Client approval requested', approved: 'Client approved', changes_requested: 'Client asked for changes', rejected: 'Client rejected', cancelled: 'Approval cancelled' }[status];
    publish({ id: `approval:${doc._id}:${doc.history.length}`, type: status === 'pending' ? 'approval.requested' : 'approval.decided', organization: doc.organization, project: doc.project, actor: req.user._id, users: [doc.requestedBy], title: `${label}: ${doc.title}` });
    ok(res, present(doc));
  }),
});

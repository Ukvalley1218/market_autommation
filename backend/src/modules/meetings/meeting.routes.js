import { z } from 'zod';
import { requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { accessFor } from '../../services/access.js';
import { publish } from '../../services/events.js';
import { crud } from '../../utils/crud.js';
import { badRequest, conflict, notFound } from '../../utils/errors.js';
import { created, objectId } from '../../utils/http.js';
import { Client } from '../clients/client.model.js';
import { Employee } from '../organization/organization.models.js';
import { Project } from '../projects/project.model.js';
import { createAdhoc } from '../tasks/task.routes.js';
import { assertManages } from '../tasks/task.service.js';
import { Meeting } from './meeting.model.js';

const text = (max) => z.string().trim().max(max).optional();
const label = (d) => new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(d);
export const meetingRoutes = crud({
  Model: Meeting, module: 'meetings', search: ['title', 'agenda'], sort: 'startsAt', sorts: ['title'], references: { project: Project, client: Client, participants: Employee, organizer: Employee }, remove: true,
  filters: { status: z.enum(['scheduled', 'held', 'cancelled']), type: z.enum(['internal', 'client', 'project', 'strategy', 'review', 'operations']), project: objectId, client: objectId },
  populate: [{ path: 'project', select: 'name' }, { path: 'client', select: 'companyName' }, { path: 'organizer', select: 'name' }, { path: 'participants', select: 'name' }, { path: 'actionItems.owner', select: 'name' }, { path: 'actionItems.task', select: 'code status' }],
  access: async (req) => (await accessFor(req)).meeting,
  body: z.object({
    title: z.string().trim().min(2, 'Enter a title.').max(200), type: z.enum(['internal', 'client', 'project', 'strategy', 'review', 'operations']).default('internal'), project: objectId.nullish(), client: objectId.nullish(), startsAt: z.iso.datetime('Choose a date and time.'), durationMinutes: z.number().int().min(5).max(1440).default(60), participants: z.array(objectId).max(100).default([]),
    agenda: text(5000), link: z.url({ protocol: /^https$/, error: 'Enter an address that starts with https://' }).or(z.literal('')).optional(), minutes: text(20_000), decisions: text(10_000), followUpDate: z.iso.date().or(z.literal('')).optional(), status: z.enum(['scheduled', 'held', 'cancelled']).default('scheduled'),
    actionItems: z.array(z.object({ id: objectId.optional(), title: z.string().trim().min(2, 'Enter the action.').max(300), owner: objectId.nullish(), dueDate: z.iso.date().or(z.literal('')).optional() })).max(50).default([]),
  }),
  prepare: async (values, req, doc) => {
    if (req.scope !== 'organization' && values.project && !(await Project.exists({ $and: [(await accessFor(req)).project, { _id: values.project }] }))) throw notFound('Project');
    const next = { ...values };
    if (!doc) next.organizer = req.user.employee?._id;
    // Keep the link between an action and the task already made from it.
    if (values.actionItems) next.actionItems = values.actionItems.map(({ id, ...item }) => ({ ...item, ...(id && { _id: id }), task: doc?.actionItems.id(id)?.task }));
    return next;
  },
  afterChange: (doc, req, change) => { if (doc.status === 'scheduled') publish({ id: `meeting:${change}:${doc._id}:${+doc.startsAt}`, type: 'meeting.scheduled', organization: doc.organization, project: doc.project, actor: req.user._id, participants: doc.participants, title: `Meeting: ${doc.title}`, body: `${label(doc.startsAt)} UTC` }); },
  extend: (router) => router.post('/:id/actions/:item/task', requirePermission('meetings.edit'), validate({ params: z.object({ id: objectId, item: objectId }), body: z.object({ checker: objectId }) }), async (req, res) => {
    const meeting = await Meeting.findOne({ $and: [(await accessFor(req)).meeting, { _id: req.valid.params.id }] });
    const item = meeting?.actionItems.id(req.valid.params.item);
    if (!item) throw notFound('Action');
    if (item.task) throw conflict('This action already has a task.');
    if (!meeting.project) throw badRequest('Link the meeting to a project first.');
    if (!item.owner || !item.dueDate) throw badRequest('Give the action an owner and a due date first.');
    await assertManages(req, meeting.project, 'tasks.create');
    const task = await createAdhoc(req, { project: meeting.project, title: item.title, description: `From meeting: ${meeting.title}`, assignee: String(item.owner), checker: req.valid.body.checker, priority: 'medium', dueDate: item.dueDate, subtasks: [], dependsOn: [], labels: ['Meeting'] });
    item.task = task._id;
    await meeting.save();
    created(res, { id: task._id, code: task.code });
  }),
});

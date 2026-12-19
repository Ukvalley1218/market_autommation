import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { accessWith } from '../../services/access.js';
import { searchFilter } from '../../utils/crud.js';
import { ok } from '../../utils/http.js';
import { Client } from '../clients/client.model.js';
import { Attachment } from '../documents/attachment.model.js';
import { Meeting } from '../meetings/meeting.model.js';
import { Employee } from '../organization/organization.models.js';
import { Project } from '../projects/project.model.js';
import { Task } from '../tasks/task.model.js';
import { WorkflowTemplate } from '../workflows/workflow.models.js';

/** Each group uses the same access rules as its own page, so search never reveals more. */
const GROUPS = [
  { label: 'Projects', permission: 'projects.view', Model: Project, scope: 'project', fields: ['name', 'code'], view: (p) => ({ title: p.name, subtitle: p.code, link: `/projects/${p._id}` }) },
  { label: 'Tasks', permission: 'tasks.view', Model: Task, scope: 'anyTask', extra: { isCard: true }, fields: ['title', 'code', 'workstream'], populate: { path: 'project', select: 'name' }, view: (t) => ({ title: t.title, subtitle: `${t.code} · ${t.project?.name}`, link: `/tasks/${t._id}` }) },
  { label: 'Clients', permission: 'clients.view', Model: Client, scope: 'client', fields: ['companyName', 'code', 'contactPerson'], view: (c) => ({ title: c.companyName, subtitle: c.industry, link: `/clients/${c._id}` }) },
  { label: 'Employees', permission: 'employees.view', Model: Employee, scope: 'employee', fields: ['name', 'code', 'designation', 'skills'], view: (e) => ({ title: e.name, subtitle: e.designation, link: `/employees/${e._id}` }) },
  { label: 'Meetings', permission: 'meetings.view', Model: Meeting, scope: 'meeting', fields: ['title'], view: (m) => ({ title: m.title, subtitle: m.startsAt.toISOString().slice(0, 10), link: `/meetings?open=${m._id}` }) },
  { label: 'Workflows', permission: 'workflows.view', Model: WorkflowTemplate, fields: ['name'], view: (w) => ({ title: w.name, subtitle: 'Workflow template', link: '/workflows' }) },
];
export const searchRoutes = Router();
searchRoutes.get('/', authenticate, validate({ query: z.object({ q: z.string().trim().min(2).max(100) }) }), async (req, res) => {
  const { q } = req.valid.query;
  const results = await Promise.all(GROUPS.filter((g) => req.permissions[g.permission]).map(async ({ label, permission, Model, scope, extra = {}, fields, populate = [], view }) => {
    const access = scope ? (await accessWith(req, permission))[scope] : { organization: req.user.organization };
    return { label, items: (await Model.find({ $and: [access, extra, searchFilter(q, fields)] }).limit(6).populate(populate).lean()).map((d) => ({ id: d._id, ...view(d) })) };
  }));
  if (req.permissions['documents.view'] === 'organization') results.push({ label: 'Documents', items: (await Attachment.find({ organization: req.user.organization, status: 'stored', isLatest: true, ...searchFilter(q, ['name']) }).limit(6).lean()).map((f) => ({ id: f._id, title: f.name, subtitle: 'Document', link: `/documents?search=${encodeURIComponent(f.name)}` })) });
  ok(res, results.filter((g) => g.items.length));
});

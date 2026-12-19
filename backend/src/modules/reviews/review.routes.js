import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { orgClock } from '../../services/access.js';
import { ok, pageMeta, pageQuery } from '../../utils/http.js';
import { present } from '../../utils/present.js';
import { Submission, Task } from '../tasks/task.model.js';
import { cardPopulate } from '../tasks/task.routes.js';

/** My Reviews: work waiting for me, and the decisions I have made. */
export const reviewRoutes = Router();
reviewRoutes.use(authenticate);
const me = (req) => req.user.employee?._id ?? null;
reviewRoutes.get('/summary', requirePermission('reviews.view'), async (req, res) => {
  const { org, now } = await orgClock(req.user.organization);
  const late = new Date(now - org.escalation.reviewHours * 3_600_000);
  const waiting = { checker: me(req), isCard: true, status: 'submitted' };
  const [pending, urgent, approved, returned] = await Promise.all([Task.countDocuments(waiting), Task.countDocuments({ ...waiting, $or: [{ priority: 'urgent' }, { dueDate: { $lt: now } }, { submittedAt: { $lt: late } }] }), Submission.countDocuments({ decidedBy: me(req), decision: 'approved' }), Submission.countDocuments({ decidedBy: me(req), decision: 'changes_requested' })]);
  ok(res, { pending, urgent, approved, returned });
});
reviewRoutes.get('/', requirePermission('reviews.view'), validate({ query: pageQuery.extend({ view: z.enum(['pending', 'urgent', 'approved', 'returned']).default('pending') }) }), async (req, res) => {
  const { page, pageSize, view } = req.valid.query;
  const slice = (q) => q.skip((page - 1) * pageSize).limit(pageSize);
  if (view === 'approved' || view === 'returned') {
    const filter = { decidedBy: me(req), decision: view === 'approved' ? 'approved' : 'changes_requested' };
    const [rows, total] = await Promise.all([slice(Submission.find(filter).sort('-decidedAt')).populate({ path: 'task', select: 'title code project status', populate: { path: 'project', select: 'name' } }).populate('submittedBy', 'name').lean(), Submission.countDocuments(filter)]);
    return ok(res, present(rows), pageMeta({ page, pageSize }, total));
  }
  const { org, now } = await orgClock(req.user.organization);
  const filter = { checker: me(req), isCard: true, status: 'submitted', ...(view === 'urgent' && { $or: [{ priority: 'urgent' }, { dueDate: { $lt: now } }, { submittedAt: { $lt: new Date(now - org.escalation.reviewHours * 3_600_000) } }] }) };
  const [rows, total] = await Promise.all([slice(Task.find(filter).sort('submittedAt')).populate(cardPopulate).lean(), Task.countDocuments(filter)]);
  return ok(res, present(rows), pageMeta({ page, pageSize }, total));
});

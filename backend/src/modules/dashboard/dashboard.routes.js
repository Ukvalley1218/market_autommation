import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { ok, pageMeta, pageQuery } from '../../utils/http.js';
import { getDashboard, listRecords, METRIC_KEYS } from './dashboard.service.js';

export const dashboardRoutes = Router();
dashboardRoutes.use(authenticate, requirePermission('dashboard.view'));

dashboardRoutes.get('/', async (req, res) => ok(res, await getDashboard(req)));

dashboardRoutes.get('/records/:metric', validate({ params: z.object({ metric: z.enum(METRIC_KEYS) }), query: pageQuery }), async (req, res) => {
  const { rows, total } = await listRecords(req, req.valid.params.metric, req.valid.query);
  ok(res, rows, pageMeta(req.valid.query, total));
});

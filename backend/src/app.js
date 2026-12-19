import { randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { databaseReady } from './config/db.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { openapi } from './docs/openapi.js';
import { completeSpec } from './docs/routes.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { dashboardRoutes } from './modules/dashboard/dashboard.routes.js';
import { calendarRoutes } from './modules/activity/calendar.routes.js';
import { approvalRoutes } from './modules/approvals/approval.js';
import { automationRoutes } from './modules/automation/automation.js';
import { clientRoutes, handoverRoutes } from './modules/clients/client.routes.js';
import { attachmentRoutes, fileRoutes } from './modules/documents/attachment.routes.js';
import { integrationRoutes } from './modules/integrations/integration.js';
import { meetingRoutes } from './modules/meetings/meeting.routes.js';
import { communicationRoutes, notificationRoutes, notificationTemplateRoutes } from './modules/notifications/notification.routes.js';
import { availabilityRoutes, delegationRoutes, departmentRoutes, designationRoutes, employeeRoutes, holidayRoutes, podRoutes, positionRoutes, treeRoutes } from './modules/organization/organization.routes.js';
import { projectRoutes } from './modules/projects/project.routes.js';
import { recurringRoutes } from './modules/recurring/recurring.js';
import { reportRoutes } from './modules/reports/report.routes.js';
import { reviewRoutes } from './modules/reviews/review.routes.js';
import { searchRoutes } from './modules/search/search.routes.js';
import { auditRoutes, settingsRoutes } from './modules/settings/settings.routes.js';
import { peopleRoutes, taskRoutes } from './modules/tasks/task.routes.js';
import { libraryRoutes, workflowTemplateRoutes, workflowVersionRoutes } from './modules/workflows/workflow.routes.js';
import { workloadRoutes } from './modules/workload/workload.routes.js';
import { roleRoutes } from './modules/roles/role.routes.js';
import { userRoutes } from './modules/users/user.routes.js';

/** Address under /api/v1 -> router. scripts/docs.js reads this list too. */
export const ROUTES = {
  auth: authRoutes, users: userRoutes, roles: roleRoutes, dashboard: dashboardRoutes, employees: employeeRoutes, departments: departmentRoutes, designations: designationRoutes, pods: podRoutes, positions: positionRoutes, 'organization-tree': treeRoutes, holidays: holidayRoutes,
  availability: availabilityRoutes, delegations: delegationRoutes, clients: clientRoutes, handovers: handoverRoutes, projects: projectRoutes, 'workflow-templates': workflowTemplateRoutes, 'workflow-versions': workflowVersionRoutes, 'task-library': libraryRoutes, tasks: taskRoutes, people: peopleRoutes, reviews: reviewRoutes,
  approvals: approvalRoutes, attachments: attachmentRoutes, files: fileRoutes, meetings: meetingRoutes, calendar: calendarRoutes, workload: workloadRoutes, 'recurring-tasks': recurringRoutes, automation: automationRoutes, notifications: notificationRoutes, 'notification-templates': notificationTemplateRoutes, communications: communicationRoutes,
  reports: reportRoutes, search: searchRoutes, 'audit-logs': auditRoutes, integrations: integrationRoutes, settings: settingsRoutes,
};

export function createApp() {
  const app = express();
  app.set('trust proxy', env.TRUST_PROXY);
  app.use(pinoHttp({
    logger,
    genReqId: (_req, res) => { const id = randomUUID(); res.setHeader('x-request-id', id); return id; },
    autoLogging: { ignore: (req) => req.url.startsWith('/health') },
    serializers: { req: ({ id, method, url }) => ({ id, method, url }), res: ({ statusCode }) => ({ statusCode }) },
  }));

  app.get('/health/live', (_req, res) => res.json({ status: 'ok' }));
  app.get('/health/ready', (_req, res) => res.status(databaseReady() ? 200 : 503).json({ database: databaseReady() ? 'up' : 'down' }));

  app.use(helmet());
  app.use(cors({ origin: env.WEB_ORIGIN, credentials: true }));
  // Whole workflows are sent in one request, so those routes accept more.
  app.use(['/api/v1/workflow-templates/import', '/api/v1/workflow-versions'], express.json({ limit: '15mb' }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  if (!env.isProduction) app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(completeSpec(openapi, ROUTES)));
  app.use('/api/v1', (_req, res, next) => { res.setHeader('cache-control', 'no-store'); next(); });
  for (const [path, router] of Object.entries(ROUTES)) app.use(`/api/v1/${path}`, router);

  if (env.STATIC_DIR) serveWebApp(app, resolve(env.STATIC_DIR));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

/** One domain: the built web app is served here, and any other page address gets index.html so the app's own routes work on reload. */
function serveWebApp(app, dir) {
  app.use(express.static(dir, { index: false }));
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (/^\/(api|health)(\/|$)/.test(req.path)) return next();
    res.sendFile(join(dir, 'index.html'), (err) => (err ? next(err) : undefined));
  });
}

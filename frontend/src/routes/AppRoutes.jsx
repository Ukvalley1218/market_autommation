import { lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { ActivatePage, ForgotPasswordPage, LoginPage, NotFoundPage, ResetPasswordPage, SessionExpiredPage } from '@/features/auth/pages';
import { PermissionGuard, RequireSession, SessionGate } from './guards';

/** Loads one named page from a feature file when it is first opened. */
const from = (load, name = 'default') => lazy(() => load().then((m) => ({ default: m[name] })));
const work = () => import('@/features/work/WorkPages');
const clients = () => import('@/features/clients/ClientPages');
const projects = () => import('@/features/projects/ProjectPages');
const people = () => import('@/features/people/PeoplePages');
const pods = () => import('@/features/people/PodPages');
const planning = () => import('@/features/people/PlanningPages');
const communication = () => import('@/features/communication/CommunicationPages');
const reports = () => import('@/features/insights/ReportPages');

/** path, page, permission. The API checks the same permission on every request. */
const PAGES = [
  ['/', from(() => import('@/features/dashboard/DashboardPage')), 'dashboard.view'],
  ['/my-tasks', from(work, 'MyTasksPage'), 'tasks.view'], ['/reviews', from(work, 'ReviewsPage'), 'reviews.view'], ['/tasks', from(work, 'TasksPage'), 'tasks.view'], ['/calendar', from(work, 'CalendarPage'), 'tasks.view'], ['/tasks/:id', from(() => import('@/features/work/TaskPanel')), 'tasks.view'],
  ['/clients', from(clients, 'ClientsPage'), 'clients.view'], ['/clients/:id', from(clients, 'ClientPage'), 'clients.view'],
  ['/projects', from(() => import('@/features/projects/ProjectGrid')), 'projects.view'], ['/projects/new', from(() => import('@/features/projects/ProjectWizard')), 'projects.create'], ['/projects/:id', from(projects, 'ProjectPage'), 'projects.view'], ['/board', from(projects, 'BoardPage'), 'projects.view'], ['/roadmap', from(projects, 'RoadmapPage'), 'projects.view'],
  ['/meetings', from(() => import('@/features/meetings/MeetingsPage')), 'meetings.view'], ['/approvals', from(() => import('@/features/meetings/ApprovalsPage')), 'approvals.view'],
  ['/workflows', from(() => import('@/features/workflows/TemplatesPage')), 'workflows.view'], ['/builder', from(() => import('@/features/workflows/BuilderPage')), 'workflows.view'], ['/library', from(() => import('@/features/workflows/LibraryPage')), 'library.view'], ['/automation', from(() => import('@/features/workflows/AutomationPage')), 'automation.view'], ['/recurring', from(() => import('@/features/workflows/RecurringPage')), 'recurring.view'],
  ['/employees', from(people, 'EmployeesPage'), 'employees.view'], ['/employees/:id', from(people, 'EmployeePage'), 'employees.view'], ['/departments', from(people, 'DepartmentsPage'), 'departments.view'], ['/designations', from(people, 'DesignationsPage'), 'designations.view'], /* PODS OFF: ['/pods', from(pods, 'PodsPage'), 'pods.view'], */ ['/organization', from(pods, 'OrganizationPage'), 'pods.view'],
  ['/workload', from(planning, 'WorkloadPage'), 'workload.view'], ['/availability', from(planning, 'AvailabilityPage'), 'availability.view'], ['/roles', from(() => import('@/features/admin/RolesPage')), 'roles.view'],
  ['/documents', from(communication, 'DocumentsPage'), 'documents.view'], ['/inbox', from(communication, 'InboxPage')], ['/notifications', from(communication, 'NotificationsPage')], ['/communications', from(communication, 'CommunicationsPage'), 'communication.view'],
  ['/reports', from(reports, 'ReportsPage'), 'reports.view'], ['/reports/:key', from(reports, 'ReportPage'), 'reports.view'], ['/quality', from(reports, 'QualityPage'), 'reports.view'], ['/activity', from(reports, 'ActivityPage'), 'reports.view'], ['/simulator', from(() => import('@/features/insights/SimulatorPage')), 'workload.configure'],
  ['/users', from(() => import('@/features/users/UsersPage')), 'users.view'], ['/integrations', from(() => import('@/features/admin/IntegrationsPage')), 'integrations.view'], ['/audit', from(() => import('@/features/admin/AuditPage')), 'audit.view'], ['/settings', from(() => import('@/features/admin/SettingsPage')), 'settings.view'],
  ['/profile', from(() => import('@/features/profile/ProfilePage'))],
];
export const PATHS = PAGES.map(([path]) => path);

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<SessionGate />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/activate" element={<ActivatePage />} />
        <Route path="/session-expired" element={<SessionExpiredPage />} />
        <Route element={<RequireSession />}>
          <Route element={<AppShell />}>
            {PAGES.map(([path, Page, permission]) => <Route key={path} path={path} element={<PermissionGuard permission={permission}><Page /></PermissionGuard>} />)}
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>
      </Route>
    </Routes>
  );
}

import {
  Activity, BarChart3, Bell, BookOpen, Building2, CalendarDays, CheckCheck, ClipboardCheck, ClipboardList, FileText, FolderKanban, Gauge, GitBranch, History, Inbox, KanbanSquare,
  LayoutDashboard, Library, Map, MessagesSquare, Network, Plug, Repeat, ScrollText, Settings, ShieldCheck, SlidersHorizontal, SquareCheckBig, UserCheck, UserCog, Users, /* PODS OFF: UsersRound, */ Video, Workflow, Zap,
} from 'lucide-react';

const page = (label, icon, to, permission) => ({ label, icon, to, permission });

/** The whole product map. An entry without a permission is open to everyone who is signed in. */
export const NAVIGATION = [
  { title: 'Workspace', items: [page('Overview', LayoutDashboard, '/', 'dashboard.view'), page('My Tasks', SquareCheckBig, '/my-tasks', 'tasks.submit'), page('My Reviews', ClipboardCheck, '/reviews', 'reviews.review'), page('Inbox', Inbox, '/inbox'), page('Calendar', CalendarDays, '/calendar', 'tasks.view')] },
  { title: 'Client & Project Operations', items: [page('Clients', Building2, '/clients', 'clients.view'), page('Projects', FolderKanban, '/projects', 'projects.view'), page('PM Board', KanbanSquare, '/board', 'projects.view'), page('Task Management', ClipboardList, '/tasks', 'tasks.view'), page('Project Roadmap', Map, '/roadmap', 'projects.view'), page('Meetings', Video, '/meetings', 'meetings.view'), page('Client Approvals', CheckCheck, '/approvals', 'approvals.view')] },
  { title: 'Workflow Management', items: [page('Workflow Templates', Workflow, '/workflows', 'workflows.view'), page('Workflow Builder', GitBranch, '/builder', 'workflows.view'), page('Task Library', Library, '/library', 'library.view'), page('Automation Rules', Zap, '/automation', 'automation.view'), page('Recurring Tasks', Repeat, '/recurring', 'recurring.view')] },
  { title: 'People & Organization', items: [page('Employees', Users, '/employees', 'employees.view'), page('Departments', Building2, '/departments', 'departments.view'), page('Designations', BookOpen, '/designations', 'designations.view'), /* PODS OFF: page('Team Pods', UsersRound, '/pods', 'pods.view'), */ page('Organization Tree', Network, '/organization', 'pods.view'), page('Resource Planning', Gauge, '/workload', 'workload.view'), page('Availability', UserCheck, '/availability', 'availability.view'), page('Roles & Permissions', ShieldCheck, '/roles', 'roles.view')] },
  { title: 'Documents & Communication', items: [page('Documents', FileText, '/documents', 'documents.view'), page('Notifications', Bell, '/notifications'), page('Communication History', MessagesSquare, '/communications', 'communication.view')] },
  { title: 'Insights', items: [page('Reports & Analytics', BarChart3, '/reports', 'reports.view'), page('Workload Simulator', SlidersHorizontal, '/simulator', 'workload.configure'), page('Quality Reports', ClipboardCheck, '/quality', 'reports.view'), page('Activity Logs', Activity, '/activity', 'reports.view')] },
  { title: 'Administration', items: [page('User Management', UserCog, '/users', 'users.view'), page('Integrations', Plug, '/integrations', 'integrations.view'), page('Audit Logs', ScrollText, '/audit', 'audit.view'), page('System Settings', Settings, '/settings', 'settings.view')] },
];

export const visibleNavigation = (can) => NAVIGATION.map((group) => ({ ...group, items: group.items.filter((i) => can(i.permission)) })).filter((group) => group.items.length);

/** Pages a person can open, for the command palette. Profile is reached from the account menu. */
export const openablePages = (can) => [...visibleNavigation(can).flatMap((g) => g.items), { label: 'Profile & security', icon: History, to: '/profile' }];

/** Where a page sits: [{ label, to? }]. Pages below a menu entry, such as one project, link back to it. */
export function crumbsFor(pathname) {
  if (pathname === '/profile') return [{ label: 'Account' }, { label: 'Profile & security' }];
  for (const { title, items } of NAVIGATION) {
    const item = items.find((i) => i.to === pathname || (i.to !== '/' && pathname.startsWith(`${i.to}/`)));
    if (item) return [{ label: title }, ...(item.to === pathname ? [{ label: item.label }] : [{ label: item.label, to: item.to }, { label: pathname.endsWith('/new') ? 'New' : 'Details' }])];
  }
  return [{ label: 'Page not found' }];
}

import { Building2, CalendarClock, CircleCheckBig, CirclePause, ClipboardCheck, FolderCheck, FolderKanban, Gauge, ListTodo, Target, UserCheck, Users } from 'lucide-react';
import { number } from '@/utils/format';

const share = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);

export const KPI = {
  totalClients: { label: 'Clients', icon: Building2, tone: 'indigo', note: () => 'Not archived' },
  activeProjects: { label: 'Active projects', icon: FolderKanban, tone: 'teal', note: (d) => `${d.projects.filter((p) => p.health === 'off_track').length} off track` },
  completedProjects: { label: 'Completed projects', icon: FolderCheck, tone: 'green', note: () => 'All time' },
  totalEmployees: { label: 'Employees', icon: Users, tone: 'blue', note: () => 'Currently employed' },
  availableEmployees: { label: 'Available now', icon: UserCheck, tone: 'green', note: (d) => `Of ${number(d.kpis.totalEmployees)} people` },
  utilization: { label: 'Utilization', icon: Gauge, tone: 'violet', value: (d) => (d.kpis.utilization === null ? '–' : `${d.kpis.utilization}%`), note: (d) => `Next ${d.workload.days.length} working days` },
  pendingTasks: { label: 'Pending tasks', icon: ListTodo, tone: 'blue', note: () => 'Not yet finished' },
  completedTasks: { label: 'Completed tasks', icon: CircleCheckBig, tone: 'teal', note: (d) => `${number(d.trend.completedThisWeek)} in the last 7 days`, trend: true },
  overdueTasks: { label: 'Overdue tasks', icon: CalendarClock, tone: 'red', note: (d) => `${share(d.kpis.overdueTasks, d.kpis.pendingTasks)}% of pending` },
  blockedTasks: { label: 'Blocked tasks', icon: CirclePause, tone: 'amber', note: () => 'Past planned start' },
  pendingReviews: { label: 'Pending reviews', icon: ClipboardCheck, tone: 'violet', note: () => 'Waiting for a checker' },
  completion: { label: 'Completion', icon: Target, tone: 'slate', value: (d) => `${d.kpis.completion}%`, note: (d) => `${d.kpis.clearance}% with skipped` },
};

const person = { kpis: ['pendingTasks', 'overdueTasks', 'blockedTasks', 'pendingReviews', 'completedTasks', 'utilization'] };

// PODS OFF: add 'pods' back after 'performance' (founder, operations) and after 'vacancies' (hr).
/** What each role sees, in order. The API has already limited the records to the person's scope. */
export const LAYOUTS = {
  founder: {
    kpis: ['totalClients', 'activeProjects', 'completedProjects', 'totalEmployees', 'availableEmployees', 'utilization', 'pendingTasks', 'completedTasks', 'overdueTasks', 'blockedTasks', 'pendingReviews', 'completion'],
    widgets: ['trend', 'status', 'performance', 'projects', 'workload', 'bottlenecks', 'deadlines', 'reviews', 'calendar', 'blocked', 'activity', 'meetings', 'vacancies'],
  },
  operations: {
    kpis: ['activeProjects', 'overdueTasks', 'blockedTasks', 'pendingReviews', 'availableEmployees', 'utilization'],
    widgets: ['performance', 'workload', 'bottlenecks', 'projects', 'deadlines', 'blocked', 'vacancies', 'trend', 'status', 'meetings', 'reviews', 'activity'],
  },
  manager: {
    kpis: ['activeProjects', 'pendingTasks', 'overdueTasks', 'blockedTasks', 'pendingReviews', 'completedTasks'],
    widgets: ['projects', 'deadlines', 'reviews', 'blocked', 'trend', 'status', 'workload', 'bottlenecks', 'meetings', 'calendar', 'activity'],
  },
  employee: { ...person, widgets: ['deadlines', 'reviews', 'calendar', 'workload', 'status', 'blocked', 'meetings', 'activity'] },
  checker: { kpis: ['pendingReviews', 'activeProjects'], widgets: ['reviews', 'deadlines', 'activity'] },
  hr: {
    kpis: ['totalEmployees', 'availableEmployees', 'utilization', 'activeProjects', 'pendingTasks', 'overdueTasks'],
    widgets: ['workload', 'bottlenecks', 'vacancies', 'meetings'],
  },
};

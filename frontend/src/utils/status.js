/** One place for status names and colours. Every status is shown with its name, never colour alone. */
const entry = (label, color) => ({ label, color });

export const STATUS = {
  waiting: entry('Waiting', '#94a3b8'), ready: entry('Ready', '#14b8a6'), assigned: entry('Assigned', '#2563eb'), in_progress: entry('In progress', '#6366f1'),
  submitted: entry('In review', '#a855f7'), changes_required: entry('Changes required', '#f97316'), checker_approved: entry('Checker approved', '#06b6d4'),
  completed: entry('Completed', '#16a34a'), deferred: entry('Deferred', '#f59e0b'), skipped: entry('Skipped', '#9ca3af'),
  draft: entry('Draft', '#94a3b8'), onboarding: entry('Onboarding', '#06b6d4'), active: entry('Active', '#16a34a'), on_hold: entry('On hold', '#f59e0b'), under_review: entry('Under review', '#a855f7'),
  go_live: entry('Go-live', '#14b8a6'), ongoing: entry('Ongoing', '#2563eb'), cancelled: entry('Cancelled', '#ef4444'), archived: entry('Archived', '#9ca3af'),
  available: entry('Available', '#16a34a'), on_leave: entry('On leave', '#f59e0b'), unavailable: entry('Unavailable', '#ef4444'),
  invited: entry('Invited', '#f59e0b'), deactivated: entry('Deactivated', '#9ca3af'),
  on_track: entry('On track', '#16a34a'), at_risk: entry('At risk', '#f59e0b'), off_track: entry('Off track', '#ef4444'), paused: entry('Paused', '#9ca3af'),
  pending: entry('Pending', '#f59e0b'), approved: entry('Approved', '#16a34a'), rejected: entry('Rejected', '#ef4444'), changes_requested: entry('Changes requested', '#f97316'),
  scheduled: entry('Scheduled', '#2563eb'), held: entry('Held', '#16a34a'), inactive: entry('Inactive', '#9ca3af'), vacant: entry('Vacant', '#f59e0b'),
  cleared: entry('Cleared', '#16a34a'), open: entry('Open', '#2563eb'), locked: entry('Locked', '#94a3b8'), sign_off: entry('Needs sign-off', '#f59e0b'),
  queued: entry('Queued', '#94a3b8'), sending: entry('Sending', '#2563eb'), sent: entry('Sent', '#16a34a'), failed: entry('Failed', '#ef4444'), running: entry('Running', '#2563eb'), succeeded: entry('Succeeded', '#16a34a'),
  handed_over: entry('Waiting for manager', '#f59e0b'), acknowledged: entry('Acknowledged', '#16a34a'), published: entry('Published', '#16a34a'),
  low: entry('Low', '#94a3b8'), medium: entry('Medium', '#2563eb'), high: entry('High', '#f97316'), urgent: entry('Urgent', '#ef4444'),
};
export const optionsOf = (...keys) => keys.map((value) => ({ value, label: STATUS[value].label }));
export const PRIORITIES = optionsOf('low', 'medium', 'high', 'urgent');
export const TASK_STATUSES = ['waiting', 'ready', 'assigned', 'in_progress', 'submitted', 'changes_required', 'checker_approved', 'completed', 'deferred', 'skipped'];
export const statusOf = (key) => STATUS[key] ?? entry(key, '#94a3b8');

/** Ten task statuses grouped into the six the dashboard chart can show clearly. */
export const STATUS_GROUPS = [
  { key: 'done', label: 'Completed', color: 'var(--chart-done)', statuses: ['completed'] },
  { key: 'review', label: 'In review', color: 'var(--chart-review)', statuses: ['submitted', 'checker_approved'] },
  { key: 'progress', label: 'In progress', color: 'var(--chart-progress)', statuses: ['in_progress', 'changes_required'] },
  { key: 'ready', label: 'Ready or assigned', color: 'var(--chart-ready)', statuses: ['ready', 'assigned'] },
  { key: 'waiting', label: 'Waiting', color: 'var(--chart-waiting)', statuses: ['waiting'] },
  { key: 'parked', label: 'Skipped or deferred', color: 'var(--chart-parked)', statuses: ['skipped', 'deferred'] },
];

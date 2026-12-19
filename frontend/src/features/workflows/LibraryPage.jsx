import { col, ResourcePage } from '@/components/tables/ResourcePage';
import { Pill, StatusBadge } from '@/components/ui/Display';
import { useGet } from '@/hooks/useData';
import { useCan } from '@/stores/auth';
import { hours } from '@/utils/format';
import { PRIORITIES } from '@/utils/status';

export default function LibraryPage() {
  const can = useCan();
  const categories = (useGet('/task-library/options/categories').data ?? []).map((c) => ({ value: c, label: c }));
  const { data: roles = [] } = useGet(can('designations.view') && '/designations', { pageSize: 100, isActive: true });
  const options = (ability) => roles.filter((r) => r[ability]).map((r) => ({ value: r.key, label: `${r.key} · ${r.name}` }));
  return (
    <ResourcePage title="Task library" noun="library task" description="Reusable tasks to add to workflows. Changes here do not affect workflows that already use them." path="/task-library" wide defaultSort="title" can={{ create: 'library.create', edit: 'library.edit' }}
      filters={[{ name: 'category', label: 'Categories', options: categories }, { name: 'isArchived', label: 'Statuses', all: 'In use and archived', options: [{ value: 'false', label: 'In use' }, { value: 'true', label: 'Archived' }] }]}
      toForm={(t) => ({ priority: 'medium', ...t })}
      fields={[{ name: 'title', label: 'Title', required: true, wide: true }, { name: 'description', label: 'Description', type: 'textarea', rows: 3 }, { name: 'category', label: 'Category' }, { name: 'priority', label: 'Priority', type: 'select', options: PRIORITIES, required: true }, { name: 'executionRole', label: 'Who does it', type: 'select', options: options('canExecute') }, { name: 'checkerRole', label: 'Who checks it', type: 'select', options: options('canCheck') }, { name: 'estimatedMinutes', label: 'Estimated minutes', type: 'number', min: 0 }, { name: 'tags', label: 'Tags', type: 'tags' }, { name: 'subtasks', label: 'Subtasks', type: 'lines', rows: 4 }, { name: 'acceptanceCriteria', label: 'Accepted when', type: 'lines', rows: 3 }, { name: 'requiredReport', label: 'Report needed', type: 'textarea', rows: 2 }, { name: 'evidenceRequired', label: 'A file is required as evidence', type: 'checkbox' }, { name: 'isArchived', label: 'Archived', type: 'checkbox' }]}
      columns={[col('title', 'Task', (t) => <div><p className="font-medium">{t.title}</p>{t.description && <p className="line-clamp-1 text-[13px] text-subtle">{t.description}</p>}</div>, true), col('category', 'Category', (t) => t.category ?? '', true), col('roles', 'Does / checks', (t) => `${t.executionRole ?? '–'} / ${t.checkerRole ?? '–'}`), col('time', 'Estimate', (t) => (t.estimatedMinutes ? hours(t.estimatedMinutes) : '')), col('tags', 'Tags', (t) => <span className="flex flex-wrap gap-1">{t.tags?.map((x) => <Pill key={x}>{x}</Pill>)}</span>), col('state', 'Status', (t) => <StatusBadge status={t.isArchived ? 'archived' : 'active'} />)]} />
  );
}

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Tooltip } from 'radix-ui';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MetricCard } from '@/components/cards/MetricCard';
import { crumbsFor, NAVIGATION, openablePages } from '@/components/layout/navigation';
import { SidebarNav } from '@/components/layout/Sidebar';
import { LoginPage } from '@/features/auth/pages';
import { KPI, LAYOUTS } from '@/features/dashboard/layouts';
import { WIDGETS } from '@/features/dashboard/widgets';
import { addNode, childrenOf, duplicateNode, move, patchNode, removeNode } from '@/features/workflows/definition';
import { SearchInput } from '@/components/ui/Controls';
import { keepSameList, useSend } from '@/hooks/useData';
import { PATHS } from '@/routes/AppRoutes';
import { request, signIn } from '@/services/api';
import { useAuth } from '@/stores/auth';
import { STATUS, STATUS_GROUPS } from '@/utils/status';
import { Users } from 'lucide-react';

const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });
const failure = (status, code, details) => reply(status, { error: { code, message: code, details } });
beforeEach(() => useAuth.setState({ status: 'anonymous', user: null }));

describe('API client', () => {
  it('refreshes once for several expired requests, then repeats them', async () => {
    let fresh = false;
    const fetch = vi.fn(async (url) => {
      if (url.endsWith('/auth/refresh')) { fresh = true; return reply(200, { data: { accessToken: 'new' } }); }
      return fresh ? reply(200, { data: url }) : failure(401, 'TOKEN_EXPIRED');
    });
    vi.stubGlobal('fetch', fetch);
    const results = await Promise.all([request('/a'), request('/b')]);
    expect(results.map((r) => r.data)).toEqual(['/api/v1/a', '/api/v1/b']);
    expect(fetch.mock.calls.filter(([u]) => u.endsWith('/auth/refresh'))).toHaveLength(1);
  });
  it('sends no body with a GET, which browsers refuse', async () => {
    const fetch = vi.fn(async (url, options) => { new Request(`http://test${url}`, { method: options.method, body: options.body }); return reply(200, { data: { problems: [] } }); });
    vi.stubGlobal('fetch', fetch);
    const wrapper = ({ children }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useSend(), { wrapper });
    await expect(result.current.run('/check', undefined, 'GET')).resolves.toEqual({ problems: [] });
    await result.current.run('/publish');
    expect(fetch.mock.calls.map(([, o]) => o.body)).toEqual([undefined, '{}']);
  });
  it('marks the session expired when it cannot be refreshed', async () => {
    useAuth.setState({ status: 'authenticated', user: {} });
    vi.stubGlobal('fetch', async () => failure(401, 'SESSION_ENDED'));
    await expect(request('/a')).rejects.toMatchObject({ code: 'SESSION_ENDED' });
    expect(useAuth.getState().status).toBe('expired');
  });
  it('keeps the session when only the connection is lost', async () => {
    useAuth.setState({ status: 'authenticated', user: {} });
    vi.stubGlobal('fetch', async () => { throw new TypeError('offline'); });
    await expect(request('/a')).rejects.toMatchObject({ code: 'OFFLINE' });
    expect(useAuth.getState().status).toBe('authenticated');
  });
  it('does not try to refresh after a wrong password', async () => {
    const fetch = vi.fn(async () => failure(401, 'INVALID_CREDENTIALS'));
    vi.stubGlobal('fetch', fetch);
    await expect(signIn({})).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('search box', () => {
  it('searches once when left, and not again afterwards', async () => {
    const found = vi.fn();
    render(<SearchInput label="Find" onChange={found} />);
    fireEvent.change(screen.getByLabelText('Find'), { target: { value: 'lumen' } });
    fireEvent.blur(screen.getByLabelText('Find'));
    expect(found).toHaveBeenCalledExactlyOnceWith('lumen');
    await new Promise((r) => setTimeout(r, 400));
    expect(found).toHaveBeenCalledTimes(1);
  });
});

describe('reading lists', () => {
  it('keeps old rows while a filter changes, but never shows one list as another', () => {
    const shown = { queryKey: ['/availability/leave?page=1'] };
    expect(keepSameList('/availability/leave')('rows', shown)).toBe('rows');
    expect(keepSameList('/delegations')('rows', shown)).toBeUndefined();
  });
});

describe('sign-in page', () => {
  it('explains missing fields, then shows the server’s reason', async () => {
    vi.stubGlobal('fetch', async () => failure(401, 'INVALID_CREDENTIALS'));
    render(<MemoryRouter><LoginPage /></MemoryRouter>);
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter your email address.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    await userEvent.type(screen.getByLabelText('Email'), 'a@b.co');
    await userEvent.type(screen.getByLabelText('Password'), 'something');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('INVALID_CREDENTIALS')).toBeInTheDocument();
  });
});

describe('navigation', () => {
  it('shows only the pages a person may open', () => {
    useAuth.setState({ status: 'authenticated', user: { permissions: { 'dashboard.view': 'own', 'tasks.submit': 'assigned' } } });
    render(<MemoryRouter><Tooltip.Provider><SidebarNav /></Tooltip.Provider></MemoryRouter>);
    const names = within(screen.getByRole('navigation')).getAllByRole('link').map((l) => l.textContent);
    expect(names).toEqual(['Overview', 'My Tasks', 'Inbox', 'Notifications']);
  });
  it('gives every entry a real page', () => {
    for (const item of NAVIGATION.flatMap((g) => g.items)) expect(PATHS).toContain(item.to);
    expect(openablePages(() => true)).toHaveLength(NAVIGATION.flatMap((g) => g.items).length + 1);
  });
  it('places detail pages below their list', () => {
    expect(crumbsFor('/projects/123').map((c) => c.label)).toEqual(['Client & Project Operations', 'Projects', 'Details']);
    expect(crumbsFor('/nowhere')).toEqual([{ label: 'Page not found' }]);
  });
});

describe('workflow editing', () => {
  const start = { stages: [{ key: 'S1', title: 'One', workstreams: [{ key: 'W1', title: 'A' }, { key: 'W2', title: 'B' }] }, { key: 'S2', title: 'Two', workstreams: [{ key: 'W3', title: 'C' }] }], nodes: [] };
  const build = () => { let d = start; const keys = []; for (const w of ['W1', 'W1', 'W3']) { const [next, key] = addNode(d, { stageKey: w === 'W3' ? 'S2' : 'S1', workstreamKey: w, title: `T${keys.length + 1}` }); d = next; keys.push(key); } const [withSub, sub] = addNode(d, { stageKey: 'S1', workstreamKey: 'W1', parentKey: keys[0], title: 'Sub' }); return [patchNode(withSub, keys[1], { dependsOn: [keys[0]] }), ...keys, sub]; };
  it('reorders tasks, and takes subtasks along to another workstream', () => {
    const [d, a, b, c, sub] = build();
    const swapped = move(d, { type: 'node', key: b }, { type: 'node', key: a });
    expect(childrenOf(swapped.nodes, null, 'W1').map((n) => n.key)).toEqual([b, a]);
    const moved = move(d, { type: 'node', key: a }, { type: 'node', key: c });
    expect(childrenOf(moved.nodes, null, 'W3').map((n) => n.key)).toEqual([a, c]);
    expect(moved.nodes.find((n) => n.key === sub)).toMatchObject({ workstreamKey: 'W3', stageKey: 'S2' });
    expect(move(d, { type: 'node', key: sub }, { type: 'stream', key: 'W2' })).toBe(d);
  });
  it('moves a workstream to another stage with its tasks', () => {
    const [d, a] = build();
    const moved = move(d, { type: 'stream', key: 'W1' }, { type: 'stage', key: 'S2' });
    expect(moved.stages[1].workstreams.map((w) => w.key)).toEqual(['W3', 'W1']);
    expect(moved.nodes.find((n) => n.key === a).stageKey).toBe('S2');
  });
  it('removes a task with its subtasks and links, and copies a whole branch', () => {
    const [d, a, b, , sub] = build();
    const left = removeNode(d, a);
    expect(left.nodes.some((n) => [a, sub].includes(n.key))).toBe(false);
    expect(left.nodes.find((n) => n.key === b).dependsOn).toEqual([]);
    const [copied, key] = duplicateNode(d, a);
    expect(childrenOf(copied.nodes, null, 'W1').map((n) => n.title)).toEqual(['T1', 'T1 (copy)', 'T2']);
    expect(childrenOf(copied.nodes, key)).toHaveLength(1);
  });
});

describe('dashboard configuration', () => {
  it('only uses figures and widgets that exist', () => {
    for (const layout of Object.values(LAYOUTS)) {
      for (const k of layout.kpis) expect(KPI).toHaveProperty(k);
      for (const w of layout.widgets) expect(WIDGETS).toHaveProperty(w);
    }
  });
  it('puts every task status in exactly one chart group', () => {
    const grouped = STATUS_GROUPS.flatMap((g) => g.statuses);
    expect(new Set(grouped).size).toBe(10);
    expect(grouped).toHaveLength(10);
    for (const s of grouped) expect(STATUS).toHaveProperty(s);
  });
  it('shows a trend only when there is one', () => {
    const { rerender } = render(<MetricCard icon={Users} label="Done" value="4" note="All time" />);
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
    rerender(<MetricCard icon={Users} label="Done" value="4" change={-12} changeLabel="vs earlier" />);
    expect(screen.getByText('vs earlier')).toBeInTheDocument();
    expect(screen.getByText('down')).toBeInTheDocument();
  });
});

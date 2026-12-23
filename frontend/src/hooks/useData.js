import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { request } from '@/services/api';

export const toQuery = (params) => {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString();
  return q && `?${q}`;
};

/** While a filter or page changes, the old rows stay. Rows of another list or record never do: they have other fields. */
export const keepSameList = (path) => (old, query) => (query?.queryKey[0].split('?')[0] === path ? old : undefined);

/** Reads from the API. Returns the query with `data` and `meta` unpacked. Pass a falsy path to wait. */
export function useGet(path, params = {}, options = {}) {
  const url = path && path + toQuery(params);
  const query = useQuery({ queryKey: [url], queryFn: () => request(url), enabled: Boolean(path), placeholderData: keepSameList(path), ...options });
  return { ...query, data: query.data?.data, meta: query.data?.meta };
}

/**
 * Changes something through the API, then refreshes what is on screen.
 * `run({ path, method, body })` rejects on failure so forms can show field errors; `act(...)` shows a message instead.
 */
export function useSend() {
  const client = useQueryClient();
  const { mutateAsync, isPending, variables } = useMutation({ mutationFn: async ({ path, method = 'POST', body = method === 'GET' ? undefined : {}, success }) => { // Browsers refuse a GET that has a body.
    const result = await request(path, { method, body });
    // Said at once; the button stays busy until the page shows the change.
    if (success) toast.success(typeof success === 'function' ? success(result.data) : success);
    return result;
  }, onSettled: () => client.invalidateQueries() });
  const run = useCallback(async (path, body, method, success) => (await mutateAsync({ path, body, method, success })).data, [mutateAsync]);
  const act = useCallback(async (path, body, { method, success } = {}) => {
    try {
      return await run(path, body, method, success);
    } catch (err) { toast.error(err.details?.[0]?.message ?? err.message); return null; }
  }, [run]);
  return { run, act, busy: isPending, busyPath: isPending ? variables?.path : null };
}

/** Filters, sort and page kept in the address, so a list can be shared and Back works. */
export function useListParams(defaults = {}) {
  const [search, setSearch] = useSearchParams();
  const params = useMemo(() => ({ ...defaults, ...Object.fromEntries(search) }), [search]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = useCallback((changes) => setSearch((old) => {
    const next = new URLSearchParams(old);
    if (!('page' in changes)) next.delete('page');
    for (const [k, v] of Object.entries(changes)) if (v === '' || v == null) next.delete(k); else next.set(k, v);
    return next;
  }, { replace: true }), [setSearch]);
  return [params, set];
}

const HOUR = { staleTime: 5 * 60_000 };
export const useBasics = () => useGet('/settings/basics', {}, HOUR).data;
const toOptions = (rows, label = (r) => r.name) => (rows ?? []).map((r) => ({ value: r.id, label: label(r) }));
export const usePeople = () => { const { data } = useGet('/people/employees', {}, { staleTime: 60_000 }); return { people: data ?? [], options: toOptions(data, (p) => `${p.name} · ${p.designation ?? 'No position'}`) }; };
export const useOptions = (path, label, params = { pageSize: 100 }) => toOptions(useGet(path, params, { staleTime: 60_000 }).data, label);

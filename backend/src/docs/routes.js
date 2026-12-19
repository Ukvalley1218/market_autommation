/** Nested routers do not keep their own address in Express 5, so it is found by asking them. */
const NESTED = ['/rules', '/webhooks'];
/** Routes that work without signing in. */
const OPEN = ['/auth/login', '/auth/refresh', '/auth/logout', '/auth/forgot-password', '/auth/reset-password', '/auth/activate', '/files/upload/:token', '/files/download/:token'];

/** Every route of the API: { group, method, path, permission, isOpen }. */
export function apiRoutes(routers) {
  const found = [];
  const walk = (group, router, base, outer = null) => {
    let needed = outer;
    for (const layer of router.stack) {
      if (layer.route) {
        const path = `${base}${layer.route.path === '/' ? '' : layer.route.path}`;
        const permission = layer.route.stack.map((l) => l.handle.permission).find(Boolean) ?? needed;
        for (const method of Object.keys(layer.route.methods)) found.push({ group, method, path, permission, isOpen: OPEN.includes(path) });
      } else if (layer.handle.stack) walk(group, layer.handle, `${base}${NESTED.find((p) => !layer.slash && layer.match(p)) ?? ''}`, needed);
      else if (layer.handle.permission) needed = layer.handle.permission;
    }
  };
  for (const [name, router] of Object.entries(routers)) walk(name, router, `/${name}`);
  return found;
}

/** Adds the routes that have no description of their own, so the browsable documentation is complete. */
export function completeSpec(spec, routers) {
  const paths = structuredClone(spec.paths);
  for (const r of apiRoutes(routers)) {
    const path = r.path.replace(/:(\w+)/g, '{$1}');
    paths[path] ??= {};
    paths[path][r.method] ??= {
      tags: [r.group], summary: r.permission ? `Needs ${r.permission}` : r.isOpen ? 'Open' : 'Signed in', ...(r.isOpen && { security: [] }),
      parameters: [...path.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({ name, in: 'path', required: true, schema: { type: 'string' } })),
      ...(['post', 'put', 'patch'].includes(r.method) && { requestBody: { content: { 'application/json': { schema: { type: 'object' } } } } }),
      responses: { 200: { description: 'Success: { data, meta? }' }, default: { description: 'Failure', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } } },
    };
  }
  return { ...spec, paths };
}

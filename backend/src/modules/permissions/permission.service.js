import { PERMISSIONS, SCOPES } from './catalogue.js';

const rank = (scope) => SCOPES.indexOf(scope);

/** Merges the grants of every role into { 'module.action': scope }. */
export function mergeGrants(roles = []) {
  const merged = {};
  for (const role of roles) {
    if (!role?.isActive) continue;
    const grants = role.grantsAll ? PERMISSIONS.map((permission) => ({ permission, scope: 'organization' })) : role.grants;
    for (const { permission, scope } of grants) {
      if (!merged[permission] || rank(scope) > rank(merged[permission])) merged[permission] = scope;
    }
  }
  return merged;
}

/** True when `held` covers everything in `wanted`. Stops anyone handing out access they lack. */
export const covers = (held, wanted) =>
  Object.entries(wanted).every(([permission, scope]) => held[permission] && rank(held[permission]) >= rank(scope));

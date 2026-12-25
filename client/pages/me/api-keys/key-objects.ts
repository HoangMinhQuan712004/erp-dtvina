import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import type { PermissionWorkspaceSelection } from '@nocobase/app-plugin-authorization/client/settings';
import type { PermissionPageCatalog } from '@nocobase/app-plugin-authorization/client/settings';

import type { AccessModule } from './create-model.js';
import type { PermissionGrant } from './shared.js';

/**
 * The business objects of the permission table of an API key. The application passes `keyWorkspace` as the authorization
 * plugin's `workspace` option (`client/plugins.ts`); the plugin reads `business` each time the table is drawn, so a key
 * page fills it first from `GET /api/me/access`, which already leaves out the parts that are switched off or hidden.
 */
const business: PermissionWorkspaceSelection['business'][number][] = [];
export const keyWorkspace: PermissionWorkspaceSelection = { business };

/** One object a document type, under the heading of its part; `extra` adds what a key holds and its owner no longer does. */
export function declareKeyObjects(
  modules: readonly AccessModule[],
  partTitle: (subsystem: string) => string,
  extra: readonly PermissionGrant[] = [],
): void {
  business.length = 0;
  for (const module of modules)
    for (const type of module.types) {
      const id = `doc.${type.type}`;
      const held = extra.find((grant) => grant.resource.id === id);
      business.push({
        type: 'composite',
        id,
        group: partTitle(module.subsystem),
        actions: [
          ...new Set([
            ...type.actions,
            ...(held?.actions.map((entry) => entry.action) ?? []),
          ]),
        ],
      });
    }
}

const key = (type: string, id: string): string => `${type}:${id}`;

/**
 * What the table shows, as `type:id`: the declared business objects and what the System settings pages use. "Select
 * everything" is cut to this, so nothing is given that the person cannot see and untick.
 */
export function shownResources(
  modules: readonly AccessModule[],
  catalog: PermissionPageCatalog,
): ReadonlySet<string> {
  const shown = new Set(
    modules.flatMap((module) =>
      module.types.map((type) => key('composite', `doc.${type.type}`)),
    ),
  );
  const visit = (route: AppClientRegisteredRoute): void => {
    if (route.componentLoader && typeof route.authz === 'object')
      shown.add(key(route.authz.resource.type, route.authz.resource.id));
    for (const id of route.navigation?.relatedSettings ?? [])
      shown.add(key('settings', id));
    for (const child of route.children ?? []) visit(child);
  };
  for (const category of catalog.settings)
    for (const module of category.modules) visit(module.route);
  return shown;
}

export const onlyShown = <T extends { resource: { type: string; id: string } }>(
  grants: readonly T[],
  shown: ReadonlySet<string> | undefined,
): T[] =>
  grants.filter(
    (grant) => !shown || shown.has(key(grant.resource.type, grant.resource.id)),
  );

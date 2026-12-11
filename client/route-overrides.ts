import { AUTHENTICATION_SETTINGS_ROUTE_ID } from '@nocobase/app-plugin-authentication/client';
import {
  defineClientRouteComponentOverrides,
  type AppClientRouteComponentOverrideDefinition,
} from '@nocobase/app-client/plugins';

/**
 * The technical screens of System settings (docs/design/lam-lai-ky-thuat.md): each replaces the page a plugin registers,
 * at the same route, path and permission, and reads that plugin's own HTTP routes. After raising the version of one of
 * these plugins, run the checklist in `.agents/rules/technical-screens.md` first.
 *
 * Not replaced on purpose: the API key detail page (the permission editor lives there and is not exported), its create
 * page, rules and members' keys, and the sign-in method guides.
 */
export const routeComponentOverrides: readonly AppClientRouteComponentOverrideDefinition[] =
  defineClientRouteComponentOverrides([
    {
      routeId: AUTHENTICATION_SETTINGS_ROUTE_ID,
      componentEntry: './client/pages/settings/technical/authentication',
      componentLoader: () =>
        import('./pages/settings/technical/authentication.js'),
    },
    {
      routeId: '@nocobase/app-plugin-api-keys:apiKeysSystem',
      componentEntry: './client/pages/settings/technical/api-keys',
      componentLoader: () => import('./pages/settings/technical/api-keys.js'),
    },
    {
      routeId: '@nocobase/app-plugin-scheduler:schedules',
      componentEntry: './client/pages/settings/technical/schedules',
      componentLoader: () => import('./pages/settings/technical/schedules.js'),
    },
    {
      routeId: '@nocobase/app-plugin-file:fileStorage',
      componentEntry: './client/pages/settings/technical/file-storage',
      componentLoader: () =>
        import('./pages/settings/technical/file-storage.js'),
    },
  ]);

export default routeComponentOverrides;

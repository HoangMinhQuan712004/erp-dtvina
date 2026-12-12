import {
  ACCOUNT_SECURITY_ROUTE_ID,
  AUTHENTICATION_SETTINGS_ROUTE_ID,
} from '@nocobase/app-plugin-authentication/client';
import {
  defineClientRouteComponentOverrides,
  type AppClientRouteComponentOverrideDefinition,
} from '@nocobase/app-client/plugins';

/**
 * The technical screens of System settings (docs/design/lam-lai-ky-thuat.md): each replaces the page a plugin registers,
 * at the same route, path and permission, and reads that plugin's own HTTP routes. After raising the version of one of
 * these plugins, run the checklist in `.agents/rules/technical-screens.md` first.
 *
 * Not replaced on purpose: the system API key detail and create pages, rules and members' keys, and the sign-in method
 * guides. The personal key pages are replaced below; they use the authorization plugin's exported permission table.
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
      // Personal settings › Tài khoản và bảo mật (docs/design/vong-2-ca-nhan.md): same Better Auth requests, own page.
      routeId: ACCOUNT_SECURITY_ROUTE_ID,
      componentEntry: './client/pages/me/security',
      componentLoader: () => import('./pages/me/security.js'),
    },
    {
      // Personal settings: API key list, create and detail (docs/design/vong-2-ca-nhan.md). The permission table is the
      // authorization plugin's own `KeyPermissionEditor`, not copied.
      routeId: '@nocobase/app-plugin-api-keys:apiKeysPersonal',
      componentEntry: './client/pages/me/api-keys/list',
      componentLoader: () => import('./pages/me/api-keys/list.js'),
    },
    {
      routeId: '@nocobase/app-plugin-api-keys:apiKeysPersonalCreate',
      componentEntry: './client/pages/me/api-keys/create',
      componentLoader: () => import('./pages/me/api-keys/create.js'),
    },
    {
      routeId: '@nocobase/app-plugin-api-keys:apiKeysPersonalDetail',
      componentEntry: './client/pages/me/api-keys/detail',
      componentLoader: () => import('./pages/me/api-keys/detail.js'),
    },
    {
      // Personal settings › Thông báo: the plugin's table without its browser push block, which lives on Thông báo
      // trình duyệt only (docs/design/vong-2-ca-nhan.md).
      routeId: '@nocobase/app-plugin-notification:notificationPreferences',
      componentEntry: './client/pages/me/notifications',
      componentLoader: () => import('./pages/me/notifications.js'),
    },
    {
      // Personal settings › Agent: the plugin's default-agent picker kept, the rest redrawn.
      routeId: '@nocobase/app-plugin-agents:agentPreferences',
      componentEntry: './client/pages/me/agent',
      componentLoader: () => import('./pages/me/agent.js'),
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
      routeId: '@nocobase/app-plugin-agents:agents',
      componentEntry: './client/pages/settings/ai/overview',
      componentLoader: () => import('./pages/settings/ai/overview.js'),
    },
    {
      routeId: '@nocobase/app-plugin-agents:runtimes',
      componentEntry: './client/pages/settings/ai/places',
      componentLoader: () => import('./pages/settings/ai/places.js'),
    },
    {
      routeId: '@nocobase/app-plugin-agents:models',
      componentEntry: './client/pages/settings/ai/models-redirect',
      componentLoader: () => import('./pages/settings/ai/models-redirect.js'),
    },
    {
      routeId: '@nocobase/app-plugin-agents:skills',
      componentEntry: './client/pages/settings/ai/skills',
      componentLoader: () => import('./pages/settings/ai/skills.js'),
    },
    {
      routeId: '@nocobase/app-plugin-agents:usage',
      componentEntry: './client/pages/settings/ai/usage',
      componentLoader: () => import('./pages/settings/ai/usage.js'),
    },
    {
      // The Foundation plugin's page, wrapped, not copied (client/pages/settings/technical/plugins.tsx).
      routeId: '@nocobase/app-plugin-foundation:plugins',
      componentEntry: './client/pages/settings/technical/plugins',
      componentLoader: () => import('./pages/settings/technical/plugins.js'),
    },
    {
      routeId: '@nocobase/app-plugin-file:fileStorage',
      componentEntry: './client/pages/settings/technical/file-storage',
      componentLoader: () =>
        import('./pages/settings/technical/file-storage.js'),
    },
  ]);

export default routeComponentOverrides;

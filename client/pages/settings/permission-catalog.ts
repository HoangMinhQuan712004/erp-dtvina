import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import type { PermissionPageCatalog } from '@nocobase/app-plugin-authorization/client/settings';

import { SETTINGS_GROUP, SETTINGS_HOME } from '#lib/navigation-transform';
import {
  buildPageNavigation,
  buildSettingsCatalog,
} from '../../routing/route-navigation.js';
import { withSettingsShell } from '../../routing/settings-shell.js';

/**
 * The Plugins page of `@nocobase/app-plugin-foundation` also registers three routes that only redirect its earlier
 * addresses (`/foundation`, `/capabilities`, `/capabilities/:entryId`) to the plugins page. They hold the same grant as
 * Plugins, have no title and no screen, so the editors would list them by their route names. Left out of the settings
 * catalog here, since the plugin cannot be edited; the grant itself is Plugins' and is unchanged.
 */
const REDIRECT_ONLY_ROUTES: ReadonlySet<string> = new Set([
  'legacyFoundation',
  'legacyCapabilities',
  'legacyCapabilityDetail',
]);

/**
 * The pages the role editor lists, as this application's menu and System settings arrange them. The authorization
 * plugin reads it through its `pageCatalog` option in `client/plugins.ts`.
 */
export function permissionPageCatalog(
  registered: readonly AppClientRegisteredRoute[],
): PermissionPageCatalog {
  const routes = withSettingsShell(registered);
  return {
    routes,
    navigation: buildPageNavigation(routes, new Set()).filter(
      (item) => ![SETTINGS_GROUP, SETTINGS_HOME].includes(item.route.name),
    ),
    settings: buildSettingsCatalog(routes, new Set())
      .map((category) => ({
        ...category,
        modules: category.modules.filter(
          (module) =>
            !REDIRECT_ONLY_ROUTES.has(module.route.name) &&
            !REDIRECT_ONLY_ROUTES.has(module.target.name),
        ),
      }))
      .filter((category) => category.modules.length > 0),
  };
}

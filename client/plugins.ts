import foundation from '@nocobase/app-plugin-foundation/client';
import restrictionRules from '@nocobase/app-plugin-authz-restriction-rules/client';
import {
  defineClientPlugin,
  defineClientPlugins,
  SYSTEM_SETTINGS_CATEGORIES,
  type AppClientPlugins,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';
import auditLocales from '@nocobase/audit/locales';
import apiKeys from '@nocobase/app-plugin-api-keys/client';
import authentication from '@nocobase/app-plugin-authentication/client';
import authorization from '@nocobase/app-plugin-authorization/client';
import databaseExplorer from '@nocobase/app-plugin-database-explorer/client';
import users from '@nocobase/app-plugin-users/client';
import notificationInApp from '@nocobase/app-plugin-notification-in-app/client';
import i18n from '@nocobase/app-plugin-i18n/client';
import notification from '@nocobase/app-plugin-notification/client';
import scheduler from '@nocobase/app-plugin-scheduler/client';
import file from '@nocobase/app-plugin-file/client';
import notificationWebPush from '@nocobase/app-plugin-notification-web-push/client';
import agents from '@nocobase/app-plugin-agents/client';

const auditLabels = defineClientPlugin({
  packageName: '@nocobase/audit',
  locales: auditLocales,
});

/**
 * Application change (template 2.0.0-beta.11): the Users plugin registers its User management pages under
 * `/settings/users` and has no option to leave them out. The application keeps its own Người dùng pages at the same path
 * (`pages/settings/routes.ts`, whose page ids stored grants refer to), so the plugin keeps its invitation page,
 * providers and locales but not its System settings routes. See `.agents/rules/users-permissions.md`.
 */
function usersWithoutManagementPages(): ReturnType<typeof users> {
  const registration = users();
  return {
    ...registration,
    routes: registration.routes.filter(
      (contribution) => contribution.parent !== 'systemSettings',
    ),
  };
}

/**
 * Application change (docs/design/quy-hoach-erp.md, L6): these plugins file their System settings pages in the built-in
 * categories `account`, `ai` and `system`, and have no option to choose another. The application keeps every technical
 * page together in one group, Kỹ thuật (the built-in `other`), so it renames only their `parent`: route ids, paths and
 * `authz` stay the plugin's. `tests/client/settings-navigation.test.ts` fails when a plugin adds a page elsewhere.
 */
function underTechnicalSettings<
  Registration extends { routes: readonly AppClientRouteContribution[] },
>(registration: Registration): Registration {
  return {
    ...registration,
    routes: registration.routes.map((contribution) =>
      contribution.parent !== 'systemSettings'
        ? contribution
        : {
            ...contribution,
            routes: contribution.routes.map((route) =>
              'parent' in route && route.parent !== undefined
                ? { ...route, parent: SYSTEM_SETTINGS_CATEGORIES.other }
                : route,
            ),
          },
    ),
  };
}

// Array order is contribution order. A plugin is enabled by appearing in this
// list; removing its entry and its import disables it.
const clientPlugins: AppClientPlugins = defineClientPlugins([
  underTechnicalSettings(authentication()),
  // Application change: the application's own Vai trò page (matrix of document types per role) replaces the plugin's
  // Roles and permissions pages, at the same path and page ids as before (`pages/settings/routes.ts`).
  authorization({ routes: false }),
  restrictionRules(),
  databaseExplorer(),
  usersWithoutManagementPages(),
  underTechnicalSettings(apiKeys()),
  i18n(),
  auditLabels(),
  // Application change: the application's own Hộp thư page (`/inbox`, the 5-second approval window, bulk approve) and
  // header bell (`client/header-actions.ts`) replace the plugin's. See `.agents/rules/inbox.md`.
  notificationInApp({ inboxRoute: false, headerButton: false }),
  // Application change: the application's own Thông báo module (System settings, `pages/settings/notifications`)
  // replaces the plugin's settings page; the person's preferences page stays the plugin's.
  notification({ settingsPage: false }),
  underTechnicalSettings(file()),
  scheduler(),
  underTechnicalSettings(foundation()),
  notificationWebPush(),
  // AI assistant (.agents/rules/agents.md). Registering it files Agent, Models, Runtimes, Skills and Usage under System
  // settings by itself (`settingsRoutes` in settings-navigation.md is not an option of beta.26). The ✦ button is
  // gated by the application's own header action override (`client/header-actions.ts`).
  underTechnicalSettings(agents()),
]);

export default clientPlugins;

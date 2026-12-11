import {
  defineSystemSettingsRoutes,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';

/**
 * The System settings home. Every page declared with `defineSystemSettingsRoutes()`, by the application or a plugin,
 * is mounted under `/settings` and joins one of the categories `@nocobase/app-client` builds in with `parent`, such as
 * `parent: SYSTEM_SETTINGS_CATEGORIES.account`, which also titles them; rename, reorder or hide one with
 * `defineSettingsCategories()` rather than declaring it again. A module with several views is a `kind: 'module'` group
 * whose pages become its tabs (`SettingsModulePage`). A category the viewer can open nothing in is not shown.
 *
 * Application change (docs/design/quy-hoach-erp.md, L6; .agents/rules/users-permissions.md "Four settings groups"):
 * the catalog Ctrl K and the role editor read files every page in four categories. Three are built-in ones reworded in
 * the locale files (`overrides['@nocobase/app-client']`): `account` is Công ty và người dùng, `automation` is Dùng
 * chung, `other` is Kỹ thuật. The fourth, Thiết lập theo phân hệ, has no built-in category, so `settingsBusiness` is
 * the application's own (`category: true`, `settings.categories.business`). The categories `messages`, `ai`, `data`
 * and `system` get no page, so they are not shown; a plugin that files pages there is moved to `other` in
 * `client/plugins.ts`. System settings itself shows its own five groups over this catalog (`settingsGroups`,
 * `#lib/settings-arrangement`).
 */
const settingsShellRoutes: AppClientRouteContribution =
  defineSystemSettingsRoutes([
    {
      // Opens the first page the viewer may open, so it needs no grant of its own.
      name: 'settingsHome',
      path: '/',
      auth: 'required',
      authz: 'skip',
      componentLoader: () => import('./settings-home.js'),
    },
    {
      name: 'settingsBusiness',
      category: true,
      navigation: { title: 'settings.categories.business', order: 250 },
      children: [],
    },
  ]);

export default settingsShellRoutes;

export {
  SETTINGS_SHELL_GROUP,
  withSettingsShell,
} from '../../routing/settings-shell.js';

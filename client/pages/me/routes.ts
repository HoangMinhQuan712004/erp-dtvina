import {
  definePersonalSettingsRoutes,
  PERSONAL_SETTINGS_CATEGORIES,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';
import { Palette, ShieldCheck, UserRound } from 'lucide-react';

/**
 * The personal settings home and built-in pages. Every page declared with `definePersonalSettingsRoutes()`, by the
 * application or a plugin, is mounted under `/me`, opens from the account menu and joins one of the categories
 * `@nocobase/app-client` builds in with `parent`, such as `parent: PERSONAL_SETTINGS_CATEGORIES.account`, which also
 * titles them. Personal settings belong to whoever is signed in: a page declares no `authz`, stays out of page
 * permissions, and reads only the current person's data. A category the viewer can open nothing in is not shown.
 */
const personalSettingsRoutes: AppClientRouteContribution =
  definePersonalSettingsRoutes([
    {
      // Opens the first personal settings page, so `/me` itself is a stable link.
      name: 'personalSettingsHome',
      path: '/',
      componentLoader: () => import('./personal-settings-home.js'),
    },
    {
      parent: PERSONAL_SETTINGS_CATEGORIES.account,
      name: 'personalProfile',
      path: '/profile',
      navigation: {
        title: 'personal.me.profile.title',
        icon: UserRound,
        order: 100,
      },
      breadcrumb: { title: 'personal.me.profile.title' },
      componentLoader: () => import('./profile.js'),
    },
    {
      parent: PERSONAL_SETTINGS_CATEGORIES.account,
      name: 'personalAppearance',
      path: '/preferences',
      navigation: {
        title: 'personal.me.appearance.title',
        icon: Palette,
        order: 200,
      },
      breadcrumb: { title: 'personal.me.appearance.title' },
      componentLoader: () => import('./appearance.js'),
    },
    {
      // Bảo mật replaces the plugin's "Account and security" page at its own address (client/plugins.ts drops that
      // route). The menu is one group: every page sits in the account category, ordered here and in client/plugins.ts.
      parent: PERSONAL_SETTINGS_CATEGORIES.account,
      name: 'personalSecurity',
      path: '/security',
      navigation: {
        title: 'personal.me.check.title',
        icon: ShieldCheck,
        order: 400,
      },
      breadcrumb: { title: 'personal.me.check.title' },
      componentLoader: () => import('./security.js'),
    },
    {
      // No menu entry: Thiết bị đăng nhập is part of Bảo mật, and the address forwards there.
      name: 'personalDevices',
      path: '/devices',
      breadcrumb: { title: 'personal.me.check.title' },
      componentLoader: () => import('./devices.js'),
    },
    {
      parent: PERSONAL_SETTINGS_CATEGORIES.account,
      name: 'personalPushDevices',
      path: '/push-devices',
      // No menu entry: the page forwards to Thông báo, where the browsers are the "Nơi nhận" block (ca-nhan-v4).
      breadcrumb: { title: 'pushDevices.title' },
      componentLoader: () => import('./push-devices.js'),
    },
  ]);

export default personalSettingsRoutes;

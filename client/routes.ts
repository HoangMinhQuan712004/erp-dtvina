import auditRoutes from './pages/settings/audit/routes.js';
import databaseExplorerRoutes from './pages/settings/database-explorer/routes.js';
import numberingRoutes from './pages/settings/numbering/routes.js';
import organizationRoutes from './pages/settings/organization/routes.js';
import processRoutes from './pages/settings/process/routes.js';
import excelRoutes from './pages/excel/routes.js';
import backgroundJobsRoutes from './pages/settings/background-jobs/routes.js';
import { createAppClientConfig } from '@nocobase/app-client';
import { readAppClientRuntimeConfig } from '@nocobase/app-client/runtime';
import { includeNotificationTemplateRoutes } from './pages/settings/notification-routes.js';
import { Home } from 'lucide-react';
import settingsShellRoutes from './pages/settings/shell-routes.js';
import { withTone } from '#lib/module-tone';
import systemSettingsRoutes from './pages/settings/routes.js';
import {
  defineAppRoutes,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';

const appRoutes: AppClientRouteContribution = defineAppRoutes([
  {
    // Every signed-in user reaches the landing page. `authz: 'skip'` takes it out of page authorization entirely, so
    // no permission change can leave a user signed in with nowhere to land.
    authz: 'skip',
    auth: 'required',
    componentLoader: () => import('./pages/home/index.js'),
    name: 'home',
    navigation: withTone({
      title: 'navigation.home',
      icon: Home,
      tone: 'green',
    }),
    path: '/',
  },
  {
    // Declares no navigation, so the application decides where its entry goes (for example a sidebar item with an
    // unread badge). The plugin's API answers each person's own messages only, so the page needs no authorization of
    // its own.
    authz: 'skip',
    auth: 'required',
    // The header's trail names it, as it does every other page (it showed an empty header without one).
    breadcrumb: { title: 'navigation.inbox' },
    componentLoader: () => import('./pages/inbox.js'),
    name: 'inbox',
    path: '/inbox',
  },
  {
    // A personal page reached from the account menu; the Web Push API answers only the caller's own devices.
    authz: 'skip',
    auth: 'required',
    breadcrumb: { title: 'pushDevices.title' },
    componentLoader: () => import('./pages/account/push-devices.js'),
    name: 'pushDevices',
    path: '/account/push-devices',
  },
  {
    // Phase 6l (docs/design/sidebar.md, "Trang kết quả tìm kiếm"): the results of global search, opened from the
    // command palette's "Xem tất cả kết quả". Every signed-in user may search; `GET /api/search` and each type's list
    // answer only what the caller may view, so the page needs no grant of its own. No navigation: the palette opens it.
    authz: 'skip',
    auth: 'required',
    breadcrumb: { title: 'search.page.title' },
    componentLoader: () => import('./pages/search/index.js'),
    name: 'search',
    path: '/search',
  },
  {
    // Phase 11 (.agents/rules/record-page.md): the stable address of a record that notices carry (a comment's
    // @mention), since the server does not know the type's own record route. It forwards to that route when the viewer
    // may open it, keeping the query (`?comment=`), and to the type's search results otherwise. The record page and
    // `GET …/page` decide what the viewer sees, so the forwarder needs no grant of its own.
    authz: 'skip',
    auth: 'required',
    componentLoader: () => import('./pages/records/forward.js'),
    name: 'recordForward',
    path: '/records/:type/:id',
  },
  {
    auth: 'guest',
    authz: 'skip',
    componentLoader: () => import('./pages/auth/login.js'),
    name: 'login',
    path: '/login',
  },
  {
    auth: 'guest',
    authz: 'skip',
    componentLoader: () => import('./pages/auth/forgot-password.js'),
    name: 'forgot-password',
    path: '/forgot-password',
  },
  {
    auth: 'guest',
    authz: 'skip',
    componentLoader: () => import('./pages/auth/reset-password.js'),
    name: 'reset-password',
    path: '/reset-password',
  },
  {
    // Where a command line's sign-in sends the person to approve it (`pages/auth/device.tsx`). Optional rather than
    // required so it renders outside the shell, like the sign-in pages; the page sends a guest to sign in and back.
    auth: 'optional',
    authz: 'skip',
    componentLoader: () => import('./pages/auth/device.js'),
    name: 'device',
    path: '/device',
  },
]);

// The System settings shell stays registered: it shows only the modules a viewer may open, and none until the
// application or its plugins contribute one. Business administration such as `./pages/settings/routes.js` joins it.
export function createApplicationRoutes(
  rawConfig: unknown = readAppClientRuntimeConfig(),
): readonly AppClientRouteContribution[] {
  const config = createAppClientConfig({ rawConfig });
  return includeNotificationTemplateRoutes(
    // Application change: Users and Permission management are registered now that the application builds business
    // capabilities (AGENTS.md, "System settings are part of feature delivery"). Self-registration is off
    // (docs/design/platform.md), so the template's /register page is not declared.
    [
      appRoutes,
      settingsShellRoutes,
      systemSettingsRoutes,
      // Application change: System settings → Audit (docs/design/audit.md).
      auditRoutes,
      // Application change: System settings → Organisation (docs/design/organization.md).
      organizationRoutes,
      databaseExplorerRoutes,
      // Application change: System settings → Document numbering (docs/design/numbering.md, phase 7).
      numberingRoutes,
      // Application change: System settings → Quy trình (docs/design/process.md, approval.md; phase 9 UI).
      processRoutes,
      // Application change: Excel import and export, the personal page and System settings → Nhập và xuất Excel
      // (.agents/rules/import-export.md, phase 12).
      excelRoutes,
      // Application change: System settings → Việc nền, the Redis jobs backend (docs/design/redis-plugins.md).
      backgroundJobsRoutes,
    ],
    // Application change (approval.md, "Thông báo"): approval notices are notification business too, so the
    // template directory appears when either sender has a configured channel (server/providers/approval.ts).
    config.get<boolean>('notificationTemplates.invitationConfigured') ===
      true ||
      config.get<boolean>('notificationTemplates.approvalConfigured') === true,
  );
}

const routes: readonly AppClientRouteContribution[] = createApplicationRoutes();

export default routes;

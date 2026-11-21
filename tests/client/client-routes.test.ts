import {
  resolveAppClientContributions,
  type AppClientRegisteredRoute,
  type AppClientRouteComponentLoader,
} from '@nocobase/app-client/plugins';
import { describe, expect, it } from 'vitest';

import applicationRoutes, {
  createApplicationRoutes,
} from '../../client/routes.ts';
import { includeNotificationTemplateRoutes } from '../../client/pages/settings/notification-routes.js';
import { defineAppRoutes } from '@nocobase/app-client/plugins';

describe('app client routes', () => {
  it('joins the settings system category across contributions without moving the log URL', () => {
    const shell = defineAppRoutes([
      {
        name: 'settings',
        path: '/settings',
        navigation: { title: 'Settings' },
        children: [
          {
            name: 'settingsSystem',
            navigation: { title: 'System' },
            children: [],
          },
        ],
      },
    ]);
    const logs = defineAppRoutes([
      {
        name: 'notificationManagement',
        parent: 'settingsSystem',
        navigation: { title: 'Notifications' },
        children: [
          {
            name: 'notificationLogs',
            path: '/notifications/logs',
            auth: 'required',
            authz: {
              resource: { type: 'page', id: 'notification.logs' },
              action: 'access',
            },
            componentLoader: () =>
              import('../../client/pages/settings/notification-templates.js'),
          },
        ],
      },
    ]);
    const routes = includeNotificationTemplateRoutes([shell, logs], true);
    const built = resolveAppClientContributions([
      {
        packageName: '@nocobase/app-template-default',
        source: 'application',
        routes,
      },
    ]);
    expect(pagePaths(built.routes)).toEqual([
      '/settings/notifications/logs',
      '/settings/notifications/templates',
      '/settings/notifications/templates/:templateId',
    ]);
    expect(built.routes[0].children[0].children).toHaveLength(1);
    const created = includeNotificationTemplateRoutes([shell], true);
    expect(
      created
        .flatMap((part) => part.routes)
        .find((route) => route.name === 'notificationManagement')?.parent,
    ).toBe('settingsSystem');
  });

  it('exposes configured invitation templates through the real application route factory', async () => {
    const built = resolveAppClientContributions([
      {
        packageName: '@nocobase/app-template-default',
        source: 'application',
        routes: createApplicationRoutes({
          notificationTemplates: { invitationConfigured: true },
        }),
      },
    ]);
    expect(pagePaths(built.routes)).toContain(
      '/settings/notifications/templates',
    );
    expect(pageAuthorizations(built.routes)).toContainEqual({
      name: 'notificationTemplates',
      authorizedAs: 'notification.templates',
    });
    for (const loader of componentLoadersIn(built.routes))
      await expect(loader()).resolves.toMatchObject({
        default: expect.any(Function),
      });
  });

  it('reuses the notification module and preserves its logs and existing grants', () => {
    const existing = defineAppRoutes([
      {
        name: 'settings',
        path: '/settings',
        navigation: { title: 'Settings' },
        children: [
          {
            name: 'notificationManagement',
            navigation: { title: 'Notifications' },
            children: [
              {
                name: 'notificationLogs',
                path: '/notification-logs',
                auth: 'required',
                authz: {
                  resource: { type: 'page', id: 'existing.notification.logs' },
                  action: 'access',
                },
                componentLoader: () =>
                  import('../../client/pages/settings/notification-templates.js'),
              },
            ],
          },
        ],
      },
    ]);
    const once = includeNotificationTemplateRoutes([existing], false);
    expect(includeNotificationTemplateRoutes(once, true)).toBe(once);
    const built = resolveAppClientContributions([
      {
        packageName: '@nocobase/app-template-default',
        source: 'application',
        routes: once,
      },
    ]);
    expect(pagePaths(built.routes)).toEqual([
      '/settings/notification-logs',
      '/settings/notifications/templates',
      '/settings/notifications/templates/:templateId',
    ]);
    expect(pageAuthorizations(built.routes)).toEqual([
      { name: 'notificationLogs', authorizedAs: 'existing.notification.logs' },
      { name: 'notificationTemplates', authorizedAs: 'notification.templates' },
      // A template's own address keeps the list page's grant.
      { name: 'notificationTemplate', authorizedAs: 'notification.templates' },
    ]);
    expect(built.routes[0].children).toHaveLength(1);
  });

  it('keeps the landing page and the authentication pages', () => {
    // The authentication plugin and this application have to agree on these paths: it sends an unknown visitor to
    // /login, sends a signed-in user who opens a guest page back to /, and mails a reset link to /reset-password,
    // while the sign-in form links to /forgot-password. Only their presence is asserted, so a page the
    // application adds is not a defect. Whether these four are guest pages is not checked here either: app-client
    // refuses any route that claims one of those paths without `auth: 'guest'`.
    expect(pagePaths(resolveRoutes().routes)).toEqual(
      expect.arrayContaining([
        '/',
        '/login',
        '/forgot-password',
        '/reset-password',
        // The page `deviceAuthorization()`'s verificationUri names, where a CLI's sign-in is approved.
        '/device',
      ]),
    );
  });

  it('loads every page component', async () => {
    const resolved = resolveRoutes();
    const loaders = componentLoadersIn(resolved.routes);
    // The tree above is filtered by loader, so an empty list would make the loop below pass without loading
    // anything at all.
    expect(loaders).not.toHaveLength(0);

    for (const componentLoader of loaders) {
      // The registered loader is already the wrapped one, so awaiting it holds every page to the contract that its
      // module default-exports a component. A page that moved or lost its default export fails here.
      await expect(componentLoader()).resolves.toMatchObject({
        default: expect.any(Function),
      });
    }
  });

  it('pins the page authorization of every signed-in page', () => {
    // A stored page grant records the page's `authz` resource id (`authorizedAs`), not its route `name`: changing an
    // id is a data change that has to migrate the grants that reference it, not a refactor — so changing this list
    // deliberately is the point. A new page that requires sign-in adds an entry here, because a page that checks
    // access is a new grant somebody has to be given.
    const resolved = resolveRoutes();

    // The landing page and the inbox opted out of page authorization, so they are reachable by every signed-in user.
    expect(pageAuthorizations(resolved.routes)).toEqual([
      { name: 'home', authorizedAs: null },
      { name: 'inbox', authorizedAs: null },
      { name: 'pushDevices', authorizedAs: null },
      { name: 'search', authorizedAs: null },
      // Phase 11: the record address notices carry; it forwards to the type's record page.
      { name: 'recordForward', authorizedAs: null },
      // Phase 12: the person's own Excel history, its task drawer and the import page; the server answers only the
      // caller's own tasks and checks the type's import action (.agents/rules/import-export.md).
      { name: 'excel', authorizedAs: null },
      { name: 'excelTask', authorizedAs: null },
      { name: 'excelImport', authorizedAs: null },
      { name: 'settingsHome', authorizedAs: null },
      ...USERS_AND_ROLES,
      // Application change: System settings → Organisation (docs/design/organization.md).
      { name: 'settingsOrganization', authorizedAs: 'settings:org.units' },
      // Its add and edit dialogs are child routes that need update on the same settings item.
      {
        name: 'settingsOrganizationUnitNew',
        authorizedAs: 'settings:org.units',
      },
      {
        name: 'settingsOrganizationUnitEdit',
        authorizedAs: 'settings:org.units',
      },
      // Application change: System settings → Audit, one settings item per tab (docs/design/audit.md).
      { name: 'auditEvents', authorizedAs: 'settings:audit.events' },
      { name: 'auditEvent', authorizedAs: 'settings:audit.events' },
      { name: 'auditRetention', authorizedAs: 'settings:audit.retention' },
      // Application change: System settings → Document numbering, its dialogs need update (docs/design/numbering.md).
      { name: 'numberingSettings', authorizedAs: 'settings:numbering.series' },
      { name: 'numberingSeriesNew', authorizedAs: 'settings:numbering.series' },
      {
        name: 'numberingSeriesEdit',
        authorizedAs: 'settings:numbering.series',
      },
      {
        name: 'numberingSeriesNext',
        authorizedAs: 'settings:numbering.series',
      },
      // Application change: System settings → Quy trình, one action of settings:process per tab (approval.md).
      { name: 'processDefinitions', authorizedAs: 'settings:process' },
      { name: 'processDefinition', authorizedAs: 'settings:process' },
      { name: 'processParameters', authorizedAs: 'settings:process' },
      { name: 'processFlows', authorizedAs: 'settings:process' },
      { name: 'processFlowNew', authorizedAs: 'settings:process' },
      { name: 'processFlow', authorizedAs: 'settings:process' },
      { name: 'processDelegations', authorizedAs: 'settings:process' },
      { name: 'processRuns', authorizedAs: 'settings:process' },
      { name: 'processRun', authorizedAs: 'settings:process' },
      // Phase 12: System settings → Nhập và xuất Excel, everyone's history and the row limit.
      { name: 'excelAdminHistory', authorizedAs: 'settings:erp.excel' },
      { name: 'excelAdminTask', authorizedAs: 'settings:erp.excel' },
      { name: 'excelAdminSettings', authorizedAs: 'settings:erp.excel' },
      // System settings → Việc nền, the Redis jobs backend (docs/design/redis-plugins.md).
      { name: 'backgroundJobs', authorizedAs: 'settings:jobs.backend' },
      { name: 'backgroundJobsFailed', authorizedAs: 'settings:jobs.backend' },
      { name: 'databaseExplorer', authorizedAs: 'database-explorer' },
    ]);
  });

  it('does not declare the sign-up page while self-registration is off', () => {
    // docs/design/platform.md: administrators create accounts.
    expect(pagePaths(resolveRoutes().routes)).not.toContain('/register');
  });

  it('includes database browsing and supports business settings registration', async () => {
    // The built-in database browser joins the settings home without enabling business administration.
    expect(
      pagePaths(resolveRoutes().routes).filter((path) =>
        path.startsWith('/settings'),
      ),
    ).toEqual([
      '/settings',
      '/settings/users',
      '/settings/users/create',
      '/settings/users/invitations',
      '/settings/users/:userId',
      '/settings/users/:userId/edit',
      '/settings/permissions',
      '/settings/permissions/roles/new',
      '/settings/permissions/users/:userId',
      '/settings/organization',
      '/settings/organization/units/new',
      '/settings/organization/units/:unitId/edit',
      '/settings/audit/events',
      '/settings/audit/events/:eventId',
      '/settings/audit/retention',
      '/settings/numbering',
      '/settings/numbering/new',
      '/settings/numbering/:seriesId/edit',
      '/settings/numbering/:seriesId/next',
      '/settings/process/definitions',
      '/settings/process/definitions/:type',
      '/settings/process/definitions/:type/parameters',
      '/settings/process/flows',
      '/settings/process/flows/new',
      '/settings/process/flows/:flowId',
      '/settings/process/delegations',
      '/settings/process/runs',
      '/settings/process/runs/:type/:recordId',
      '/settings/excel',
      '/settings/excel/tasks/:taskId',
      '/settings/excel/settings',
      '/settings/background-jobs',
      '/settings/background-jobs/failed',
      '/settings/database-explorer',
    ]);
    const built = resolveAppClientContributions([
      {
        packageName: '@nocobase/app-template-default',
        routes: applicationRoutes,
        source: 'application',
      },
    ]);
    expect(pageAuthorizations(built.routes)).toEqual([
      { name: 'home', authorizedAs: null },
      { name: 'inbox', authorizedAs: null },
      { name: 'pushDevices', authorizedAs: null },
      { name: 'search', authorizedAs: null },
      // Phase 11: the record address notices carry; it forwards to the type's record page.
      { name: 'recordForward', authorizedAs: null },
      // Phase 12: the person's own Excel history, its task drawer and the import page; the server answers only the
      // caller's own tasks and checks the type's import action (.agents/rules/import-export.md).
      { name: 'excel', authorizedAs: null },
      { name: 'excelTask', authorizedAs: null },
      { name: 'excelImport', authorizedAs: null },
      { name: 'settingsHome', authorizedAs: null },
      ...USERS_AND_ROLES,
      // Application change: System settings → Organisation (docs/design/organization.md).
      { name: 'settingsOrganization', authorizedAs: 'settings:org.units' },
      // Its add and edit dialogs are child routes that need update on the same settings item.
      {
        name: 'settingsOrganizationUnitNew',
        authorizedAs: 'settings:org.units',
      },
      {
        name: 'settingsOrganizationUnitEdit',
        authorizedAs: 'settings:org.units',
      },
      // Application change: System settings → Audit, one settings item per tab (docs/design/audit.md).
      { name: 'auditEvents', authorizedAs: 'settings:audit.events' },
      { name: 'auditEvent', authorizedAs: 'settings:audit.events' },
      { name: 'auditRetention', authorizedAs: 'settings:audit.retention' },
      // Application change: System settings → Document numbering, its dialogs need update (docs/design/numbering.md).
      { name: 'numberingSettings', authorizedAs: 'settings:numbering.series' },
      { name: 'numberingSeriesNew', authorizedAs: 'settings:numbering.series' },
      {
        name: 'numberingSeriesEdit',
        authorizedAs: 'settings:numbering.series',
      },
      {
        name: 'numberingSeriesNext',
        authorizedAs: 'settings:numbering.series',
      },
      // Application change: System settings → Quy trình, one action of settings:process per tab (approval.md).
      { name: 'processDefinitions', authorizedAs: 'settings:process' },
      { name: 'processDefinition', authorizedAs: 'settings:process' },
      { name: 'processParameters', authorizedAs: 'settings:process' },
      { name: 'processFlows', authorizedAs: 'settings:process' },
      { name: 'processFlowNew', authorizedAs: 'settings:process' },
      { name: 'processFlow', authorizedAs: 'settings:process' },
      { name: 'processDelegations', authorizedAs: 'settings:process' },
      { name: 'processRuns', authorizedAs: 'settings:process' },
      { name: 'processRun', authorizedAs: 'settings:process' },
      // Phase 12: System settings → Nhập và xuất Excel, everyone's history and the row limit.
      { name: 'excelAdminHistory', authorizedAs: 'settings:erp.excel' },
      { name: 'excelAdminTask', authorizedAs: 'settings:erp.excel' },
      { name: 'excelAdminSettings', authorizedAs: 'settings:erp.excel' },
      // System settings → Việc nền, the Redis jobs backend (docs/design/redis-plugins.md).
      { name: 'backgroundJobs', authorizedAs: 'settings:jobs.backend' },
      { name: 'backgroundJobsFailed', authorizedAs: 'settings:jobs.backend' },
      { name: 'databaseExplorer', authorizedAs: 'database-explorer' },
    ]);
    for (const loader of componentLoadersIn(built.routes))
      await expect(loader()).resolves.toMatchObject({
        default: expect.any(Function),
      });
  });

  it('keeps the inbox out of the application navigation', () => {
    // The inbox is reached from the header's inbox button, so it deliberately declares no menu entry.
    expect(
      applicationRoutes[0].routes.find((route) => route.name === 'inbox'),
    ).not.toHaveProperty('navigation');
  });
});

/** Users and Permission management, registered by this application (client/routes.ts). */
const USERS_AND_ROLES = [
  { name: 'settingsUsers', authorizedAs: 'user:*' },
  { name: 'settingsUserCreate', authorizedAs: 'user:*' },
  { name: 'settingsUserInvitations', authorizedAs: 'user:*' },
  { name: 'settingsUser', authorizedAs: 'user:*' },
  { name: 'settingsUserEdit', authorizedAs: 'user:*' },
  {
    name: 'settingsPermissions',
    authorizedAs: 'settings:authorization.permission-sets',
  },
  {
    name: 'settingsRoleNew',
    authorizedAs: 'settings:authorization.permission-sets',
  },
  { name: 'settingsPermissionUser', authorizedAs: 'user:*' },
];

/** This application's own contribution, registered the way the client runtime registers it. */
function resolveRoutes() {
  return resolveAppClientContributions([
    {
      packageName: '@nocobase/app-template-default',
      routes: applicationRoutes,
      source: 'application',
    },
  ]);
}

/**
 * The paths of the pages a route tree registers. A menu group names no component, so it carries no path of its own
 * and inherits its parent's — filtering on `componentLoader` is what keeps that inherited path out of the list.
 */
function pagePaths(routes: readonly AppClientRegisteredRoute[]): string[] {
  return routes.flatMap((route) => [
    ...(route.componentLoader ? [route.path] : []),
    ...pagePaths(route.children ?? []),
  ]);
}

/** Every page loader in a tree, at any depth. */
function componentLoadersIn(
  routes: readonly AppClientRegisteredRoute[],
): AppClientRouteComponentLoader[] {
  return routes.flatMap((route) => [
    ...(route.componentLoader ? [route.componentLoader] : []),
    ...componentLoadersIn(route.children ?? []),
  ]);
}

/** Page authorization comes directly from the registered tree. */
function pageAuthorizations(
  routes: readonly AppClientRegisteredRoute[],
): { name: string; authorizedAs: string | null }[] {
  return routes.flatMap((route) => [
    ...(route.componentLoader && route.auth === 'required'
      ? [
          {
            name: route.name,
            authorizedAs:
              route.authz === 'skip'
                ? null
                : route.authz === 'unrestricted'
                  ? 'unrestricted'
                  : route.authz.resource.type === 'page'
                    ? route.authz.resource.id
                    : `${route.authz.resource.type}:${route.authz.resource.id}`,
          },
        ]
      : []),
    ...pageAuthorizations(route.children ?? []),
  ]);
}

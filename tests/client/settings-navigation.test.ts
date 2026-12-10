import {
  defineSystemSettingsRoutes,
  resolveAppClientContributions,
  SYSTEM_SETTINGS_CATEGORIES,
  type AppClientRegisteredRoute,
} from '@nocobase/app-client/plugins';
import { describe, expect, it } from 'vitest';
import foundation from '@nocobase/app-plugin-foundation/client/routes';
import settings from '../../client/pages/settings/routes.js';
import shell from '../../client/pages/settings/shell-routes.js';
import { createApplicationRoutes } from '../../client/routes.js';
import {
  buildRouteNavigation,
  buildSettingsCatalog,
  filterRouteTree,
  selectedNavigationId,
  routeKey,
} from '../../client/routing/route-navigation.js';

const componentLoader = async () => ({ default: () => null });
const app = '@nocobase/app-template-default';

function resolve(...extra: ReturnType<typeof defineSystemSettingsRoutes>[]) {
  return resolveAppClientContributions([
    {
      packageName: app,
      source: 'application',
      routes: [shell, settings, ...extra],
    },
  ]).routes;
}

function find(
  routes: readonly AppClientRegisteredRoute[],
  name: string,
): AppClientRegisteredRoute {
  for (const route of routes) {
    if (route.name === name) return route;
    const nested = route.children && find(route.children, name);
    if (nested) return nested;
  }
  return undefined as unknown as AppClientRegisteredRoute;
}

const catalog = (
  routes: readonly AppClientRegisteredRoute[],
  denied = new Set<string>(),
) =>
  buildSettingsCatalog(routes, denied).map((category) => [
    category.route.name,
    category.modules.map((module) => [module.route.name, module.target.path]),
  ]);

describe('System settings navigation', () => {
  it('keeps the existing URLs and authorization of the settings pages', () => {
    const routes = resolve();
    expect(
      ['settingsHome', 'settingsUsers', 'settingsPermissions'].map((name) => {
        const route = find(routes, name);
        return [name, route.path, route.authz];
      }),
    ).toEqual([
      ['settingsHome', '/settings', 'skip'],
      [
        'settingsUsers',
        '/settings/users',
        { resource: { type: 'user', id: '*' }, action: 'read' },
      ],
      [
        'settingsPermissions',
        '/settings/permissions',
        {
          resource: { type: 'settings', id: 'authorization.permission-sets' },
          action: 'read',
        },
      ],
    ]);
    // Removed with its plugin (docs/design/platform.md, "Plugin gỡ ra").
    expect(find(routes, 'settingsDefaultAccess')).toBeUndefined();
    expect(find(routes, 'settingsUsers').id).toBe(`${app}:settingsUsers`);
  });

  it('shows one sidebar entry that opens the home and stays selected on every settings page', () => {
    const routes = resolve();
    const menu = buildRouteNavigation(routes, new Set());
    expect(menu.map(({ route }) => [route.name, route.path])).toEqual([
      ['settingsHome', '/settings'],
    ]);
    expect(menu[0].children).toEqual([]);
    expect(menu[0].route.navigation?.title).toBe('settings.title');
    const entry = routeKey(menu[0].route);
    for (const path of [
      '/settings',
      '/settings/users',
      '/settings/users/create',
      '/settings/permissions/roles/new',
    ])
      expect(selectedNavigationId(routes, path)).toBe(entry);
  });

  it('groups modules into categories, opens a tabbed module on its first readable tab and hides empty categories', () => {
    const routes = resolve();
    expect(catalog(routes)).toEqual([
      [
        'systemSettings.account',
        [
          ['settingsUsers', '/settings/users'],
          ['settingsPermissions', '/settings/permissions'],
        ],
      ],
    ]);
    const roles = find(routes, 'settingsPermissions');
    // Permission management has one tab, so without Roles the module is hidden.
    expect(catalog(routes, new Set([routeKey(roles)]))).toEqual([
      ['systemSettings.account', [['settingsUsers', '/settings/users']]],
    ]);
    const denied = new Set(
      ['settingsUsers', 'settingsPermissions'].map((name) =>
        routeKey(find(routes, name)),
      ),
    );
    expect(catalog(routes, denied)).toEqual([]);
    // Without a module to open, the sidebar entry disappears too.
    expect(buildRouteNavigation(routes, denied)).toEqual([]);
  });

  it('adds a later module with several views to its category without another sidebar entry', () => {
    const routes = resolve(
      defineSystemSettingsRoutes([
        {
          parent: SYSTEM_SETTINGS_CATEGORIES.system,
          kind: 'module',
          name: 'notificationManagement',
          navigation: {
            title: 'Notifications',
            description: 'Channels and delivery records.',
          },
          breadcrumb: { title: 'Notifications' },
          children: [
            {
              name: 'notificationLogs',
              path: '/notifications/logs',
              authz: {
                resource: { type: 'page', id: 'notification.logs' },
                action: 'access',
              },
              navigation: { title: 'Delivery logs' },
              componentLoader,
            },
          ],
        },
      ]),
    );
    expect(find(routes, 'notificationLogs').path).toBe(
      '/settings/notifications/logs',
    );
    expect(catalog(routes).at(-1)).toEqual([
      'systemSettings.system',
      [['notificationManagement', '/settings/notifications/logs']],
    ]);
    expect(buildRouteNavigation(routes, new Set())).toHaveLength(1);
    expect(selectedNavigationId(routes, '/settings/notifications/logs')).toBe(
      routeKey(buildRouteNavigation(routes, new Set())[0].route),
    );
  });

  it('places a plugin module registered outside the categories under System', () => {
    const routes = resolveAppClientContributions([
      { packageName: app, source: 'application', routes: [shell] },
      {
        packageName: '@nocobase/app-plugin-foundation',
        source: 'plugin',
        routes: foundation,
      },
    ]).routes;
    // The bare shell: only Plugins (the foundation plugin's page), which only an unrestricted administrator may open.
    const menu = buildRouteNavigation(routes, new Set());
    expect(menu.map(({ route }) => route.name)).toEqual(['settingsHome']);
    expect(catalog(routes)).toEqual([
      ['systemSettings.system', [['plugins', '/settings/plugins']]],
    ]);
    // The signed-in shell receives the tree filtered to its pages; empty categories keep their titles there.
    const signedIn = filterRouteTree(
      routes,
      (route) => route.auth === 'required',
    );
    expect(catalog(signedIn)).toEqual([
      ['systemSettings.system', [['plugins', '/settings/plugins']]],
    ]);
    const page = find(routes, 'plugins');
    expect(page.navigation?.description).toBeTruthy();
    expect(buildRouteNavigation(routes, new Set([routeKey(page)]))).toEqual([]);
  });

  it('shows the Notifications module as a System card whether or not a mailer is configured', () => {
    const routes = resolveAppClientContributions([
      {
        packageName: app,
        source: 'application',
        routes: createApplicationRoutes({
          notificationTemplates: { invitationConfigured: true },
        }),
      },
    ]).routes;
    expect(catalog(routes)).toEqual([
      [
        'systemSettings.account',
        [
          ['settingsUsers', '/settings/users'],
          ['settingsPermissions', '/settings/permissions'],
          ['settingsOrganization', '/settings/organization'],
        ],
      ],
      [
        'systemSettings.settingsBusiness',
        [
          ['accountingSettings', '/settings/accounting/company'],
          // danhmuc: System, Selling, Buying and Stock Settings.
          ['generalSettings', '/settings/general/system'],
        ],
      ],
      // Template 2.0.0-beta.11 categories: what runs by itself, messages, data and the system's own configuration.
      [
        'systemSettings.automation',
        // Application change: Quy trình (docs/design/process.md).
        [['processManagement', '/settings/process/definitions']],
      ],
      [
        'systemSettings.messages',
        // Application change: Thông báo opens on its first tab (docs/design/notification-settings.md).
        [['notificationManagement', '/settings/notifications/types']],
      ],
      [
        'systemSettings.data',
        [['databaseExplorer', '/settings/database-explorer']],
      ],
      [
        'systemSettings.system',
        [
          ['auditManagement', '/settings/audit/events'],
          // Application change: Document numbering (docs/design/numbering.md).
          ['numberingSettings', '/settings/numbering'],
          // Application change: Excel (.agents/rules/import-export.md).
          ['excelAdmin', '/settings/excel'],
          ['printAdmin', '/settings/print/templates'],
          ['backgroundJobs', '/settings/background-jobs'],
        ],
      ],
    ]);
    expect(
      buildRouteNavigation(routes, new Set()).map(({ route }) => route.name),
      // With nothing denied the business modules stand between them; the shell drops a module with no catalog the
      // viewer may open (`organizeNavigation`).
    ).toEqual([
      'home',
      'fundsHome',
      'purchasing',
      'sales',
      'stock',
      'fixedAssetsHome',
      'taxHome',
      'accounting',
      'budgetingHome',
      'reportsHome',
      'catalogsHome',
      'settingsHome',
    ]);
  });
});

it('places database browsing in System and hides its card when access is denied', () => {
  const routes = resolveAppClientContributions([
    {
      packageName: app,
      source: 'application',
      routes: createApplicationRoutes({}),
    },
  ]).routes;
  const page = find(routes, 'databaseExplorer');
  expect(page.path).toBe('/settings/database-explorer');
  expect(page.auth).toBe('required');
  expect(page.authz).toEqual({
    resource: { type: 'page', id: 'database-explorer' },
    action: 'access',
  });
  // Users and Permission management are registered by this application (client/routes.ts).
  const account = [
    'systemSettings.account',
    [
      ['settingsUsers', '/settings/users'],
      ['settingsPermissions', '/settings/permissions'],
      // Application change: Organisation joins accounts and permissions (docs/design/organization.md).
      ['settingsOrganization', '/settings/organization'],
    ],
  ];
  // Application change: the Audit module sits in System too (docs/design/audit.md).
  const audit = ['auditManagement', '/settings/audit/events'];
  // Application change: Document numbering sits in System (docs/design/numbering.md).
  const numbering = ['numberingSettings', '/settings/numbering'];
  // Application change: Quy trình (docs/design/process.md) and Excel (.agents/rules/import-export.md) sit in System.
  const processModule = ['processManagement', '/settings/process/definitions'];
  // Application change: Thông báo (docs/design/notification-settings.md), registered without any configuration.
  const notifications = [
    'notificationManagement',
    '/settings/notifications/types',
  ];
  const excel = ['excelAdmin', '/settings/excel'];
  const backgroundJobs = ['backgroundJobs', '/settings/background-jobs'];
  const accounting = [
    'systemSettings.settingsBusiness',
    [
      ['accountingSettings', '/settings/accounting/company'],
      // danhmuc: System, Selling, Buying and Stock Settings.
      ['generalSettings', '/settings/general/system'],
    ],
  ];
  // Application change: Quy trình (docs/design/process.md) sits in automation, Thông báo
  // (docs/design/notification-settings.md, registered without any configuration) in messages.
  const processCategory = ['systemSettings.automation', [processModule]];
  const messages = ['systemSettings.messages', [notifications]];
  const system = [
    'systemSettings.system',
    [
      audit,
      numbering,
      excel,
      ['printAdmin', '/settings/print/templates'],
      backgroundJobs,
    ],
  ];
  expect(catalog(routes)).toEqual([
    account,
    accounting,
    processCategory,
    messages,
    [
      'systemSettings.data',
      [['databaseExplorer', '/settings/database-explorer']],
    ],
    system,
  ]);
  expect(catalog(routes, new Set([routeKey(page)]))).toEqual([
    account,
    accounting,
    processCategory,
    messages,
    system,
  ]);
});

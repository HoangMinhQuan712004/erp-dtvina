import {
  defineSystemSettingsRoutes,
  resolveAppClientContributions,
  SYSTEM_SETTINGS_CATEGORIES,
  type AppClientRegisteredRoute,
} from '@nocobase/app-client/plugins';
import { resolveAppRuntime } from '@nocobase/app-client/runtime';
import { describe, expect, it } from 'vitest';
import foundation from '@nocobase/app-plugin-foundation/client/routes';
import settings from '../../client/pages/settings/routes.js';
import shell from '../../client/pages/settings/shell-routes.js';
import { createApplicationRoutes } from '../../client/routes.js';
import appRuntime from '../../client/runtime.js';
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

  it('shows the Notifications module among the shared settings whether or not a mailer is configured', () => {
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
          // The Công ty shortcut to the company's own page.
          ['accountingCompany', '/settings/accounting/company'],
          ['settingsOrganization', '/settings/organization'],
          ['settingsUsers', '/settings/users'],
          ['settingsPermissions', '/settings/permissions'],
          ['settingsFeatures', '/settings/features'],
        ],
      ],
      [
        'systemSettings.automation',
        [
          ['processManagement', '/settings/process/definitions'],
          ['numberingSettings', '/settings/numbering'],
          ['printAdmin', '/settings/print/templates'],
          ['notificationManagement', '/settings/notifications/types'],
          ['excelAdmin', '/settings/excel'],
          ['auditManagement', '/settings/audit/events'],
          ['generalSystemSettings', '/settings/general/system'],
        ],
      ],
      [
        'systemSettings.settingsBusiness',
        [
          ['accountingSettings', '/settings/accounting/default-accounts'],
          ['generalBuyingSettings', '/settings/general/buying'],
          ['generalSellingSettings', '/settings/general/selling'],
          ['generalStockSettings', '/settings/general/stock'],
          ['generalManufacturingSettings', '/settings/general/manufacturing'],
        ],
      ],
      [
        'systemSettings.other',
        [
          ['backgroundJobs', '/settings/background-jobs'],
          ['databaseExplorer', '/settings/database-explorer'],
          ['systemStatus', '/settings/system-status'],
        ],
      ],
    ]);
    expect(
      buildRouteNavigation(routes, new Set()).map(({ route }) => route.name),
      // With nothing denied the business modules stand between them; the shell drops a module with no catalog the
      // viewer may open (`organizeNavigation`).
    ).toEqual([
      'home',
      'accounting',
      'purchasing',
      'sales',
      'stock',
      'manufacturing',
      'fixedAssetsHome',
      'settingsHome',
    ]);
  });
});

it('places database browsing among the technical pages and hides its card when access is denied', () => {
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
  const technical = (denied?: Set<string>) =>
    catalog(routes, denied).find(([name]) => name === 'systemSettings.other');
  expect(technical()).toEqual([
    'systemSettings.other',
    [
      ['backgroundJobs', '/settings/background-jobs'],
      ['databaseExplorer', '/settings/database-explorer'],
      ['systemStatus', '/settings/system-status'],
    ],
  ]);
  expect(technical(new Set([routeKey(page)]))).toEqual([
    'systemSettings.other',
    [
      ['backgroundJobs', '/settings/background-jobs'],
      ['systemStatus', '/settings/system-status'],
    ],
  ]);
});

// docs/design/quy-hoach-erp.md, L6: the application with every registered plugin.
describe('the four groups of System settings', () => {
  it('files every page in one of four groups, in order, with no group of one', async () => {
    const runtime = await resolveAppRuntime(appRuntime);
    expect(
      buildSettingsCatalog(runtime.routes, new Set()).map((category) => [
        category.route.name,
        category.modules.map((module) => module.route.name),
      ]),
    ).toEqual([
      [
        'systemSettings.account',
        [
          'accountingCompany',
          'settingsOrganization',
          'settingsUsers',
          'settingsPermissions',
          'settingsFeatures',
        ],
      ],
      [
        'systemSettings.automation',
        [
          'processManagement',
          'schedules',
          'numberingSettings',
          'printAdmin',
          'notificationManagement',
          'excelAdmin',
          'auditManagement',
          'generalSystemSettings',
        ],
      ],
      [
        'systemSettings.settingsBusiness',
        [
          'accountingSettings',
          'generalBuyingSettings',
          'generalSellingSettings',
          'generalStockSettings',
          'generalManufacturingSettings',
        ],
      ],
      [
        'systemSettings.other',
        [
          'agents',
          'models',
          'runtimes',
          'skills',
          'usage',
          'authenticationSettings',
          'apiKeysSystem',
          'backgroundJobs',
          'fileStorage',
          'databaseExplorer',
          'plugins',
          'systemStatus',
        ],
      ],
    ]);
  });

  it('keeps the address and the permission of every page that moved', async () => {
    const { routes } = await resolveAppRuntime(appRuntime);
    for (const [group, id] of [
      ['system', 'erp.systemSettings'],
      // Bán hàng's own item since the split from Kế toán.
      ['selling', 'sales.settings'],
      // Mua hàng's own item since edc7119b.
      ['buying', 'purchasing.settings'],
      ['stock', 'stock.settings'],
    ] as const) {
      const name = `general${group[0]!.toUpperCase()}${group.slice(1)}Settings`;
      const route = find(routes, name);
      expect([route.id, route.path, route.authz]).toEqual([
        `erp2:${name}`,
        `/settings/general/${group}`,
        { resource: { type: 'settings', id }, action: 'read' },
      ]);
    }
    expect(find(routes, 'authenticationSettings').id).toBe(
      '@nocobase/app-plugin-authentication:authenticationSettings',
    );
    expect(find(routes, 'plugins').path).toBe('/settings/plugins');
  });

  it('still shows the company to a viewer of the accounting settings alone', async () => {
    const { routes } = await resolveAppRuntime(appRuntime);
    const denied = new Set(
      [
        'settingsFeatures',
        'settingsOrganization',
        'settingsUsers',
        'settingsPermissions',
      ].map((name) => routeKey(find(routes, name))),
    );
    const company = buildSettingsCatalog(routes, denied)[0]!;
    expect(company.route.name).toBe('systemSettings.account');
    expect(company.modules.map((module) => module.target.path)).toEqual([
      '/settings/accounting/company',
    ]);
  });
});

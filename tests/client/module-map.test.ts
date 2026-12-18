// docs/design/quy-hoach-erp.md: five subsystems, each page with exactly one owner, ways in elsewhere, and the subsystem
// on screen being where the page was opened from. A page added to the routes and forgotten in `#lib/module-map` fails
// here.
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import {
  defineAppRuntime,
  resolveAppRuntime,
} from '@nocobase/app-client/runtime';
import { describe, expect, it } from 'vitest';

import { palettePages } from '../../client/components/command-palette-model.js';
import {
  MODULE_MAP,
  moduleOfTrail,
  ownedPages,
  SETTINGS_REGION,
} from '../../client/lib/module-map.js';
import { BUSINESS_MODULES } from '../../client/lib/navigation-transform.js';
import {
  openState,
  resolveSubsystem,
  selectedRow,
} from '../../client/lib/subsystem.js';
import {
  settingsSidebar,
  splitShellNavigation,
} from '../../client/layouts/module-navigation.js';
import { REPORT_CATEGORIES } from '../../client/pages/subsystem-home/report-categories.js';
import { createApplicationRoutes } from '../../client/routes.js';
import appRuntime from '../../client/runtime.js';
import {
  buildPageNavigation,
  buildRouteNavigation,
  buildSettingsCatalog,
  routeKey,
  type RouteNavigationItem,
} from '../../client/routing/route-navigation.js';

const runtime = await resolveAppRuntime(
  defineAppRuntime({
    ...appRuntime,
    routes: () =>
      createApplicationRoutes({
        notificationTemplates: { invitationConfigured: true },
      }),
  }),
);

const flatten = (
  routes: readonly AppClientRegisteredRoute[],
): AppClientRegisteredRoute[] =>
  routes.flatMap((route) => [route, ...flatten(route.children ?? [])]);
const allRoutes = flatten(runtime.routes);
const byName = (name: string) =>
  allRoutes.find((route) => route.name === name)!;

/** The pages the four route groups put in a menu. */
const businessPages = runtime.routes
  .filter((route) => BUSINESS_MODULES.includes(route.name))
  .flatMap((route) => flatten(route.children ?? []))
  .filter((route) => route.navigation && route.componentLoader)
  .map((route) => route.name);
const owned = MODULE_MAP.flatMap(ownedPages);
const region = Object.values(SETTINGS_REGION).flat();

const leaves = (item: RouteNavigationItem): RouteNavigationItem[] =>
  item.children.length ? item.children.flatMap(leaves) : [item];
const navigation = buildRouteNavigation(runtime.routes, new Set());
const subsystems = navigation.filter((item) => item.subsystem);
const column = (key: string) =>
  subsystems.find((item) => item.subsystem === key)!;
const row = (key: string, title: string) =>
  leaves(column(key)).find((item) => item.route.navigation?.title === title)!;
const deny = (names: readonly string[]) =>
  new Set(
    allRoutes.filter((route) => names.includes(route.name)).map(routeKey),
  );

describe('the subsystem map', () => {
  it('offers "All reports" only to someone who may open a report (L8)', () => {
    const rowPages = (denied: ReadonlySet<string>) =>
      buildRouteNavigation(runtime.routes, denied)
        .filter((item) => item.subsystem)
        .flatMap(leaves)
        .flatMap((item) => item.pages ?? []);
    expect(rowPages(new Set())).toContain('reportsHome');
    const reports = REPORT_CATEGORIES.flatMap(([, names]) => names);
    expect(rowPages(deny(reports))).not.toContain('reportsHome');
    // One report is enough.
    expect(
      rowPages(deny(reports.filter((name) => name !== reports[0]))),
    ).toContain('reportsHome');
  });

  it('gives every page exactly one owner', () => {
    const twice = owned.filter((name, index) => owned.indexOf(name) !== index);
    expect(twice).toEqual([]);
    expect(owned.filter((name) => !byName(name))).toEqual([]);
    expect(businessPages.length).toBeGreaterThan(100);
    expect(
      businessPages.filter(
        (name) => !owned.includes(name) && !region.includes(name),
      ),
    ).toEqual([]);
  });

  it('shows every page in a column, on "All reports" or in System settings', () => {
    // The pages no menu lists are found with Ctrl+K and sit under a row (`unlisted`).
    const inColumns = new Set([
      ...subsystems.flatMap((item) =>
        leaves(item).flatMap((leaf) => leaf.pages ?? []),
      ),
      ...MODULE_MAP.flatMap((module) =>
        (module.unlisted ?? []).map((entry) => entry.page),
      ),
    ]);
    const onReports = new Set(
      REPORT_CATEGORIES.flatMap(([, names]) => [...names]),
    );
    expect(
      [...owned, ...businessPages].filter(
        (name) =>
          !inColumns.has(name) &&
          !onReports.has(name) &&
          !region.includes(name),
      ),
    ).toEqual([]);
  });

  it('shows five subsystems in order, with the planned daily rows and groups', () => {
    expect(
      subsystems.map((item) => [item.subsystem, item.children.length + 1]),
    ).toEqual([
      ['accounting', 12],
      ['purchasing', 14],
      ['sales', 10],
      ['stock', 8],
      ['fixedAssets', 8],
    ]);
  });

  it('lists each page once for Ctrl+K and the role editor', () => {
    const names = buildPageNavigation(runtime.routes, new Set())
      .flatMap(leaves)
      .map((item) => item.route.name)
      .filter((name) => owned.includes(name));
    expect(names.length).toBe(new Set(names).size);
  });

  it('lets Ctrl+K find the settings pages a column lists, by their names there', () => {
    const found = palettePages(runtime.routes, new Set(), (title) => title).map(
      (page) => page.title,
    );
    expect(found).toContain(byName('accountingClosing').navigation!.title);
    expect(found).toContain('moduleMap.entries.accountingSettings');
    expect(found).toContain(byName('generalSellingSettings').navigation!.title);
  });

  it('leaves out a subsystem with none of its own pages, and flattens a group of one', () => {
    const assets = ownedPages(
      MODULE_MAP.find((module) => module.key === 'fixedAssets')!,
    );
    expect(
      buildRouteNavigation(runtime.routes, deny(assets))
        .map((item) => item.subsystem)
        .filter(Boolean),
    ).toEqual(['accounting', 'purchasing', 'sales', 'stock']);
    const accounting = buildRouteNavigation(
      runtime.routes,
      deny(['accountingBudgets', 'accountingCostCenterAllocations']),
    ).find((item) => item.subsystem === 'accounting')!;
    const titles = accounting.children.map(
      (item) => item.route.navigation?.title,
    );
    expect(titles).not.toContain('moduleMap.groups.budget');
    expect(accounting.children.flatMap((item) => item.pages ?? [])).toContain(
      'accountingBudgetVariance',
    );
  });

  it('opens a narrowed entry with its filter in the address', () => {
    expect(row('sales', 'moduleMap.entries.salesReturns').route.path).toContain(
      '?filter=',
    );
    const collections = row('sales', 'moduleMap.entries.collections');
    expect(collections.route.path).toContain('tab=receive');
    expect(
      new URLSearchParams(collections.route.path.split('?')[1]).get('filter'),
    ).toContain('customer');
    expect(
      row('purchasing', 'moduleMap.entries.supplierLedger').route.path,
    ).toContain('partyType=supplier');
  });

  it('marks the narrowed row the address matches, else the plain one', () => {
    const returns = row('sales', 'moduleMap.entries.salesReturns');
    const search = returns.route.path.slice(returns.route.path.indexOf('?'));
    expect(selectedRow(column('sales'), 'salesInvoices', search)).toBe(returns);
    expect(selectedRow(column('sales'), 'salesInvoices', '')?.route.name).toBe(
      'salesInvoices',
    );
    expect(selectedRow(column('sales'), 'salesInvoices', '')).not.toBe(returns);
  });
});

describe('the subsystem on screen', () => {
  const at = (names: string[], state?: unknown, key = 'a', search = '') => ({
    names,
    location: { key, search, state },
  });
  const invoices = ['sales', 'salesInvoices'];

  it('is where the page was opened from, else its owner', () => {
    expect(
      resolveSubsystem(
        at(invoices, openState('accounting')),
        undefined,
        new Map(),
      ).subsystem,
    ).toBe('accounting');
    expect(resolveSubsystem(at(invoices), undefined, new Map()).subsystem).toBe(
      'sales',
    );
    // The palette says "the owner"; a state kept over a reload is not believed.
    expect(
      resolveSubsystem(at(invoices, openState(null)), undefined, new Map())
        .subsystem,
    ).toBe('sales');
    expect(
      resolveSubsystem(
        at(invoices, { opened: { from: 'accounting', boot: 'before' } }),
        undefined,
        new Map(),
      ).subsystem,
    ).toBe('sales');
  });

  it('stays through a filter or a drawer, and returns with history', () => {
    const first = resolveSubsystem(
      at(invoices, openState('accounting')),
      undefined,
      new Map(),
    );
    expect(
      resolveSubsystem(at(invoices, undefined, 'b'), first, new Map())
        .subsystem,
    ).toBe('accounting');
    expect(
      resolveSubsystem(
        at(invoices, undefined, 'a'),
        undefined,
        new Map([['a', 'accounting' as const]]),
      ).subsystem,
    ).toBe('accounting');
  });

  it('reads the subsystem of "All reports" from its address', () => {
    expect(
      resolveSubsystem(
        at(['reportsHome'], undefined, 'a', '?module=sales'),
        undefined,
        new Map(),
      ).subsystem,
    ).toBe('sales');
  });

  it('is the subsystem for its settings pages, and System settings for the ones beside it', () => {
    expect(moduleOfTrail(['settings', 'generalSellingSettings'])?.key).toBe(
      'sales',
    );
    expect(
      moduleOfTrail(['settings', 'accountingSettings', 'accountingClosing'])
        ?.key,
    ).toBe('accounting');
    // The company belongs to System settings alone.
    expect(
      moduleOfTrail(['settings', 'accountingSettings', 'accountingCompany']),
    ).toBeUndefined();
    expect(
      moduleOfTrail(['accounting', 'accountingCountries']),
    ).toBeUndefined();
    expect(moduleOfTrail(['settings', 'users'])).toBeUndefined();
  });

  it('shows the company in no subsystem, however it was opened', () => {
    const trail = ['settings', 'accountingSettings', 'accountingCompany'];
    for (const state of [openState('accounting'), openState(null), undefined])
      expect(
        resolveSubsystem(at(trail, state, 'c'), undefined, new Map()).subsystem,
      ).toBeUndefined();
  });

  it('marks the row a page with none of its own is under', () => {
    const accounting = column('accounting');
    expect(
      selectedRow(accounting, 'accountingChartLoader', '')?.route.name,
    ).toBe('accountingAccounts');
    expect(
      selectedRow(accounting, 'accountingExchangeRates', '')?.pages,
    ).toContain('accountingCurrencyExchanges');
  });

  it('lists the pages beside a settings module in the settings column', () => {
    const { foot } = splitShellNavigation(navigation, undefined);
    const home = byName(foot[0].route.name);
    const sidebar = settingsSidebar(
      home,
      buildSettingsCatalog(runtime.routes, new Set()),
      [byName('accountingCountries')],
      byName('accountingCountries').path,
      byName,
    );
    // Since docs/design/cai-dat-gon.md the column is twelve rows: a page beside a settings module lights its row, and a
    // page the owner took off the menu (Quốc gia, Ngôn ngữ in) lights the row it belongs to without being a row.
    expect(sidebar.items).toHaveLength(12);
    const selected = sidebar.items.find(
      (item) => routeKey(item.route) === sidebar.selectedKey,
    );
    expect(selected?.route.name).toBe('accountingCompany');
    const printing = settingsSidebar(
      home,
      buildSettingsCatalog(runtime.routes, new Set()),
      [byName('accountingLetterHeads')],
      byName('accountingLetterHeads').path,
      byName,
    );
    expect(
      printing.items.find(
        (item) => routeKey(item.route) === printing.selectedKey,
      )?.route.navigation?.title,
    ).toBe('settingsHome.rows.print');
  });
});

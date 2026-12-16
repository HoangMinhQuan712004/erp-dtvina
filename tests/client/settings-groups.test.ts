// docs/design/quy-hoach-erp.md, L6 (owner, 2026-12-11): the five groups of System settings, with every settings page
// of the application and its plugins reachable from them or from a subsystem's column.
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { resolveAppRuntime } from '@nocobase/app-client/runtime';
import { describe, expect, it } from 'vitest';

import { settingsSidebar } from '../../client/layouts/module-navigation.js';
import { MODULE_MAP } from '../../client/lib/module-map.js';
import {
  listedSettingsPages,
  settingsGroups,
  settingsRegionPages,
} from '../../client/lib/settings-arrangement.js';
import enUS from '../../client/locales/en-US.js';
import viVN from '../../client/locales/vi-VN.js';
import zhCN from '../../client/locales/zh-CN.js';
import appRuntime from '../../client/runtime.js';
import {
  buildRouteNavigation,
  buildSettingsCatalog,
  routeKey,
  type RouteNavigationItem,
} from '../../client/routing/route-navigation.js';
import { withSettingsShell } from '../../client/routing/settings-shell.js';

const { routes } = await resolveAppRuntime(appRuntime);

const flatten = (
  nodes: readonly AppClientRegisteredRoute[],
): AppClientRegisteredRoute[] =>
  nodes.flatMap((route) => [route, ...flatten(route.children ?? [])]);
const all = flatten(withSettingsShell(routes));
const byName = (name: string) => all.find((route) => route.name === name)!;

const leaves = (item: RouteNavigationItem): RouteNavigationItem[] =>
  item.children.length ? item.children.flatMap(leaves) : [item];

function settings(denied: ReadonlySet<string> = new Set()) {
  return settingsSidebar(
    byName('settingsHome'),
    buildSettingsCatalog(routes, denied),
    [],
    '',
    settingsRegionPages(routes, (route) => !denied.has(routeKey(route))),
  );
}

const names = (items: readonly RouteNavigationItem[]) =>
  items.map((item) => item.route.name);

describe('System settings', () => {
  it('shows twelve flat rows in three blocks, with no panel (docs/design/cai-dat-gon.md)', () => {
    const { items, groups } = settings();
    expect(items).toHaveLength(12);
    expect(
      items.every((item) => !item.panel && item.children.length === 0),
    ).toBe(true);
    // The rail's gear lists the same rows.
    expect(names(groups)).toEqual(names(items));
    // A line before the second and the third block.
    expect(items.flatMap((item, at) => (item.startGroup ? [at] : []))).toEqual([
      5, 10,
    ]);
    const blocks = settingsGroups(
      buildSettingsCatalog(routes, new Set()),
      settingsRegionPages(routes, () => true),
    );
    expect(
      blocks.map((block) => block.entries.map((entry) => entry.module.name)),
    ).toEqual([
      [
        'accountingCompany',
        'settingsFeatures',
        'settingsOrganization',
        'settingsUsers',
        'settingsPermissions',
      ],
      [
        'processManagement',
        'numberingSettings',
        'printAdmin',
        'notificationManagement',
        'auditManagement',
      ],
      ['agents', 'systemStatus'],
    ]);
  });

  it('loses no registered settings page: each is here or in a subsystem’s column', () => {
    const { items } = settings();
    const here = new Set(items.flatMap(leaves).map((item) => item.route.path));
    // A page of a row of several pages is a tab of the row's strip or a screen opened from it.
    const listed = listedSettingsPages();
    const columns = new Set([
      ...buildRouteNavigation(routes, new Set())
        .filter((item) => item.subsystem)
        .flatMap(leaves)
        .flatMap((item) => item.pages ?? []),
      // Pages no menu lists, which Ctrl+K and a notice open.
      ...MODULE_MAP.flatMap((module) =>
        (module.unlisted ?? []).map((entry) => entry.page),
      ),
    ]);
    const modules = buildSettingsCatalog(routes, new Set()).flatMap(
      (category) => category.modules,
    );
    expect(modules.length).toBeGreaterThan(20);
    const lost = modules.filter((module) => {
      if (here.has(module.target.path) || listed.has(module.route.name))
        return false;
      // Its address forwards to the company's page, whose "Cách hiện số" group it is.
      if (module.route.name === 'generalSystemSettings') return false;
      const tabs = module.route.componentLoader
        ? [module.route]
        : (module.route.children ?? []).filter(
            (tab) => tab.componentLoader && tab.navigation,
          );
      return !tabs.every((tab) => here.has(tab.path) || columns.has(tab.name));
    });
    expect(lost.map((module) => module.route.name)).toEqual([]);
    // The four settings pages of the subsystems are not listed a second time.
    for (const name of [
      'accountingAccountsSettings',
      'generalBuyingSettings',
      'generalSellingSettings',
      'generalStockSettings',
    ]) {
      expect(here.has(byName(name).path)).toBe(false);
      expect(columns.has(name)).toBe(true);
    }
  });

  it('leaves someone with the accounting settings their way in through Kế toán', () => {
    const denied = new Set(
      all
        .filter((route) => {
          const authz = route.authz as
            { resource?: { id?: string } } | string | undefined;
          return (
            route.componentLoader &&
            typeof authz === 'object' &&
            authz.resource?.id !== 'accounting.settings'
          );
        })
        .map(routeKey),
    );
    expect(
      buildRouteNavigation(routes, denied)
        .filter((item) => item.subsystem)
        .flatMap(leaves)
        .flatMap((item) => item.pages ?? []),
    ).toContain('accountingAccountsSettings');
    expect(names(settings(denied).items)).toContain('accountingCompany');
  });
});

describe('a group of System settings', () => {
  const groups = settingsGroups(
    buildSettingsCatalog(routes, new Set()),
    settingsRegionPages(routes, () => true),
  );

  it('explains every page it lists, in the three languages', () => {
    for (const group of groups)
      for (const entry of group.entries) {
        expect(entry.description).toBeTruthy();
        for (const language of [viVN, enUS, zhCN])
          expect(language.settingsHome.descriptions).toHaveProperty(entry.key);
      }
  });

  it('has one tone per row, which the title tile of its pages takes', () => {
    expect(groups.map((group) => group.key)).toEqual([
      'people',
      'work',
      'system',
    ]);
    for (const group of groups)
      for (const entry of group.entries) {
        expect(
          settingsSidebar(
            byName('settingsHome'),
            buildSettingsCatalog(routes, new Set()),
            [entry.module, ...entry.also],
            entry.route.path,
            settingsRegionPages(routes, () => true),
          ).tone,
        ).toBe(entry.tone);
      }
  });
});

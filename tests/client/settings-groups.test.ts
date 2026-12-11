// docs/design/quy-hoach-erp.md, L6 (owner, 2026-12-11): the four groups of System settings, with every settings page
// of the application and its plugins reachable from them or from a subsystem's column.
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { resolveAppRuntime } from '@nocobase/app-client/runtime';
import { describe, expect, it } from 'vitest';

import { settingsSidebar } from '../../client/layouts/module-navigation.js';
import { settingsRegionPages } from '../../client/lib/settings-arrangement.js';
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
  it('shows the company and its people flat, then three rows that open a panel', () => {
    const { items, groups } = settings();
    expect(names(items)).toEqual([
      'accountingCompany',
      'settingsOrganization',
      'settingsUsers',
      'settingsPermissions',
      'settings-documents',
      'settings-system',
      'settings-technical',
    ]);
    expect(
      groups.map((group) => [group.route.name, group.children.length]),
    ).toEqual([
      ['settings-company', 4],
      ['settings-documents', 6],
      ['settings-system', 7],
      ['settings-technical', 11],
    ]);
    const technical = groups.at(-1)!.children;
    expect(technical.flatMap((item) => item.heading ?? [])).toEqual([
      'settingsHome.technical.ai',
      'settingsHome.technical.security',
      'settingsHome.technical.infrastructure',
    ]);
  });

  it('loses no registered settings page: each is here or in a subsystem’s column', () => {
    const { items } = settings();
    const here = new Set(items.flatMap(leaves).map((item) => item.route.path));
    const columns = new Set(
      buildRouteNavigation(routes, new Set())
        .filter((item) => item.subsystem)
        .flatMap(leaves)
        .flatMap((item) => item.pages ?? []),
    );
    const modules = buildSettingsCatalog(routes, new Set()).flatMap(
      (category) => category.modules,
    );
    expect(modules.length).toBeGreaterThan(20);
    const lost = modules.filter((module) => {
      if (here.has(module.target.path)) return false;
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

// docs/design/dieu-huong-phan-he.md: every business page of the menu belongs to exactly one subsystem and group. A page
// added to the routes and forgotten in `#lib/module-map` fails here.
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import {
  defineAppRuntime,
  resolveAppRuntime,
} from '@nocobase/app-client/runtime';
import { describe, expect, it } from 'vitest';

import { MODULE_MAP, moduleOfTrail } from '../../client/lib/module-map.js';
import { BUSINESS_MODULES } from '../../client/lib/navigation-transform.js';
import { createApplicationRoutes } from '../../client/routes.js';
import appRuntime from '../../client/runtime.js';
import {
  buildRouteNavigation,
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

const menuPages = (route: AppClientRegisteredRoute): string[] =>
  (route.children ?? []).flatMap((child) => [
    ...(child.navigation && child.componentLoader ? [child.name] : []),
    ...menuPages(child),
  ]);
const businessPages = runtime.routes
  .filter((route) => BUSINESS_MODULES.includes(route.name))
  .flatMap(menuPages);
const mapped = MODULE_MAP.flatMap((module) =>
  module.groups.flatMap((group) => group.pages),
);
const names = (items: readonly RouteNavigationItem[]): string[] =>
  items.flatMap((item) => [
    ...(item.route.componentLoader ? [item.route.name] : []),
    ...names(item.children),
  ]);
const navigation = buildRouteNavigation(runtime.routes, new Set());
const subsystems = navigation.filter((item) =>
  MODULE_MAP.some((module) => module.title === item.route.navigation?.title),
);

describe('the subsystem map', () => {
  it('names every business page of the menu exactly once, and no other', () => {
    expect(businessPages.length).toBeGreaterThan(100);
    expect([...mapped].sort()).toEqual([...businessPages].sort());
  });

  it('shows the ten subsystems in order, each page once', () => {
    expect(subsystems.map((item) => item.route.navigation?.title)).toEqual(
      MODULE_MAP.map((module) => module.title),
    );
    const shown = subsystems.flatMap((item) => names(item.children));
    expect([...shown].sort()).toEqual([...businessPages].sort());
  });

  it('leaves out a subsystem and a group with nothing the viewer may open', () => {
    const budgets = new Set(['accountingBudgets', 'accountingBudgetVariance']);
    const denied = new Set<string>();
    const deny = (routes: readonly AppClientRegisteredRoute[]) => {
      for (const route of routes) {
        if (budgets.has(route.name)) denied.add(routeKey(route));
        deny(route.children ?? []);
      }
    };
    deny(runtime.routes);
    const titles = buildRouteNavigation(runtime.routes, denied).map(
      (item) => item.route.navigation?.title,
    );
    expect(titles).not.toContain('moduleMap.budget');
    expect(titles).toContain('moduleMap.funds');
  });

  it('finds the subsystem of a page whose URL sits under another', () => {
    expect(
      moduleOfTrail([
        'accounting',
        'accountingDocuments',
        'accountingPaymentEntries',
        'accountingPaymentEntriesRecord',
      ])?.key,
    ).toBe('funds');
    expect(moduleOfTrail(['accounting'])?.key).toBe('accounting');
    expect(moduleOfTrail(['settings', 'accountingBanks'])).toBeUndefined();
  });
});

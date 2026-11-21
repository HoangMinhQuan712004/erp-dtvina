import type {
  AppClientRegisteredRoute,
  AppClientRouteIcon,
} from '@nocobase/app-client/plugins';

import { matchPath } from 'react-router';

import {
  SETTINGS_HOME,
  type SettingsCategory,
} from '#lib/navigation-transform';

import {
  routeKey,
  type RouteNavigationItem,
} from '../routing/route-navigation.js';

/**
 * Application change: the two-tier shell (docs/design/sidebar.md). The permission-filtered navigation splits into a
 * rail of modules and a sidebar showing only the module that holds the current page.
 *
 * - A top-level entry with children is a module: a rail icon, and its entries in the second tier while it is open.
 * - A top-level page without children (Home) is a rail icon alone; opening it hides the second tier.
 * - The settings entry (one card home, `AGENTS.md`) is the rail's first icon, where Frappe's desk keeps Setup. It is
 *   not a module here: its second tier is built from the settings catalog by `settingsSidebar`.
 */
export interface ShellNavigation {
  /** Modules and top-level pages, in navigation order. */
  readonly rail: readonly RouteNavigationItem[];
  /** The System settings entry, the rail's first icon. */
  readonly foot: readonly RouteNavigationItem[];
  /** The module holding the current page, whose entries fill the second tier. */
  readonly activeModule: RouteNavigationItem | undefined;
}

export function splitShellNavigation(
  items: readonly RouteNavigationItem[],
  selectedKey: string | undefined,
): ShellNavigation {
  const foot = items.filter((item) => item.route.name === SETTINGS_HOME);
  const rail = items.filter((item) => !foot.includes(item));
  return {
    rail,
    foot,
    activeModule: rail.find(
      (item) => isModule(item) && containsSelection(item, selectedKey),
    ),
  };
}

export function isModule(item: RouteNavigationItem): boolean {
  return item.children.length > 0;
}

export function containsSelection(
  item: RouteNavigationItem,
  key: string | undefined,
): boolean {
  return (
    key !== undefined &&
    (routeKey(item.route) === key ||
      item.children.some((child) => containsSelection(child, key)))
  );
}

/**
 * The second tier's entries for a module. A module with a page of its own lists that page first, under `homeTitle`
 * (already translated) and a house icon, then its children; a module that is only a group lists its children.
 */
export function moduleEntries(
  module: RouteNavigationItem,
  homeTitle: string,
  homeIcon: AppClientRouteIcon,
): RouteNavigationItem[] {
  if (!module.route.componentLoader) return [...module.children];
  return [
    {
      route: {
        ...module.route,
        navigation: { title: homeTitle, icon: homeIcon },
      },
      children: [],
    },
    ...module.children,
  ];
}

/** Where a rail icon leads: the entry's own page, or the first page inside it the viewer may open. */
export function railTarget(
  item: RouteNavigationItem,
): AppClientRegisteredRoute | undefined {
  if (item.route.componentLoader) return item.route;
  for (const child of item.children) {
    const target = railTarget(child);
    if (target) return target;
  }
  return undefined;
}

/** The registered route with this name, searched through the whole tree. */
export function findRoute(
  routes: readonly AppClientRegisteredRoute[],
  name: string,
): AppClientRegisteredRoute | undefined {
  for (const route of routes) {
    if (route.name === name) return route;
    const nested = findRoute(route.children ?? [], name);
    if (nested) return nested;
  }
  return undefined;
}

/**
 * Application change, at the owner's request (2026-11-21, docs/design/sidebar.md#cài-đặt-hệ-thống): System settings
 * gets a second tier like a module. The template keeps settings to a card home without a resident sidebar
 * (settings-navigation.md); here the card home stays, as the first entry ("Overview"), and the sidebar lists the same
 * catalog the home shows: one section per category, one entry per module. A module's tabs stay inside its page.
 *
 * The rail's settings entry stays selected on every settings page (`collapseSettingsNavigation`), so the entry to mark
 * here is worked out separately: the module whose routes the current URL matches; failing that, the module whose path
 * the URL lies under (a plugin's detail page registered beside its module, such as the capability guide's entries);
 * the home on the home itself.
 */
export function settingsSidebar(
  home: AppClientRegisteredRoute,
  catalog: readonly SettingsCategory[],
  matched: readonly AppClientRegisteredRoute[],
  pathname: string,
  overview: { readonly title: string; readonly icon: AppClientRouteIcon },
): { items: RouteNavigationItem[]; selectedKey: string | undefined } {
  const items: RouteNavigationItem[] = [
    { route: { ...home, navigation: overview }, children: [] },
    ...catalog.map((category) => ({
      route: category.route,
      children: category.modules.map((module) => ({
        route: { ...module.target, navigation: module.route.navigation },
        children: [],
      })),
    })),
  ];
  const keys = new Set(matched.map(routeKey));
  const modules = catalog.flatMap((category) => category.modules);
  const current =
    modules.find((module) =>
      subtree(module.route).some((route) => keys.has(routeKey(route))),
    ) ??
    modules
      .filter(
        (module) =>
          module.route.path !== home.path &&
          matchPath({ path: module.route.path, end: false }, pathname),
      )
      .sort((a, b) => b.route.path.length - a.route.path.length)[0];
  const selectedKey = current
    ? routeKey(current.target)
    : keys.has(routeKey(home))
      ? routeKey(home)
      : undefined;
  return { items, selectedKey };
}

function subtree(route: AppClientRegisteredRoute): AppClientRegisteredRoute[] {
  return [route, ...(route.children ?? []).flatMap(subtree)];
}

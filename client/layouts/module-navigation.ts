import type {
  AppClientRegisteredRoute,
  AppClientRouteIcon,
} from '@nocobase/app-client/plugins';
import { Wrench } from 'lucide-react';

import { matchPath } from 'react-router';

import { SETTINGS_REGION } from '#lib/module-map';
import { SETTINGS_CATEGORY } from '#lib/settings-arrangement';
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
      subsystem: module.subsystem,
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
  /** A business page the viewer may open, by name: the pages shown beside a settings module (`SETTINGS_REGION`). */
  pageOf: (name: string) => AppClientRegisteredRoute | undefined = () =>
    undefined,
): { items: RouteNavigationItem[]; selectedKey: string | undefined } {
  const beside = (name: string): AppClientRegisteredRoute[] =>
    (SETTINGS_REGION[name] ?? []).flatMap((page) => pageOf(page) ?? []);
  const items: RouteNavigationItem[] = [
    { route: { ...home, navigation: overview }, children: [] },
    ...catalog.map((category): RouteNavigationItem => {
      const children = category.modules.flatMap((module) => [
        {
          route: { ...module.target, navigation: module.route.navigation },
          children: [],
        },
        ...beside(module.route.name).map((route) => ({ route, children: [] })),
      ]);
      // The long technical category is one row with a panel (owner, 2026-12-11); the others stay headed lists.
      if (
        category.route.name !== SETTINGS_CATEGORY.technical ||
        children.length < 2
      )
        return { route: category.route, children };
      return {
        route: {
          ...category.route,
          navigation: {
            ...category.route.navigation,
            title: category.route.navigation?.title ?? '',
            icon: Wrench,
          },
        },
        children,
        panel: true,
      };
    }),
  ];
  const keys = new Set(matched.map(routeKey));
  const sibling = catalog
    .flatMap((category) => category.modules)
    .flatMap((module) => beside(module.route.name))
    .find((route) => keys.has(routeKey(route)));
  if (sibling) return { items, selectedKey: routeKey(sibling) };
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

/** A module as the phone's navigation lists it: a row of tier 1, and the pages its tier 2 shows. */
export interface PhoneModule {
  /** The module's route key, which tier 1 uses to say which module tier 2 shows. */
  readonly key: string;
  /** The rail entry: its title, icon and tone. */
  readonly item: RouteNavigationItem;
  /** The entries of its tier 2, as the desktop's second tier lists them. */
  readonly entries: readonly RouteNavigationItem[];
  /** The tier-2 entry to mark as the page on screen. */
  readonly selectedKey: string | undefined;
  /** System settings, which the phone's sheet opens from the second row rather than from a subsystem tile. */
  readonly settings: boolean;
}

export interface PhoneNavigationModel {
  /** Top-level pages without children (Home): links in tier 1. */
  readonly pages: readonly RouteNavigationItem[];
  /** System settings first, then the modules in rail order: each drills into its tier 2. */
  readonly modules: readonly PhoneModule[];
  /** The module holding the page on screen, where the phone's navigation opens; `undefined` opens tier 1. */
  readonly current: string | undefined;
  /** The page on screen, to mark a top-level page in tier 1. */
  readonly selectedKey: string | undefined;
}

/**
 * Application change (phone navigation, docs/design/sidebar.md "Điện thoại: hai tầng"): the same two tiers as the
 * desktop, for a screen with no room for a rail. Tier 1 lists the top-level pages as links and every module (System
 * settings first) as a row that drills into the module's pages; tier 2 is what the desktop's module sidebar lists,
 * with the same selection. Everything comes from the shell's permission-filtered navigation and settings catalog, so
 * nothing here checks a permission.
 */
export function phoneNavigation({
  rail,
  foot,
  selectedKey,
  moduleHome,
  settings,
}: {
  readonly rail: readonly RouteNavigationItem[];
  readonly foot: readonly RouteNavigationItem[];
  readonly selectedKey: string | undefined;
  /** The title (translated) and icon of a module's own page, listed first in its tier 2. */
  readonly moduleHome: {
    readonly title: string;
    readonly icon: AppClientRouteIcon;
  };
  /** System settings' tier 2 (`settingsSidebar`), when the viewer may open it. */
  readonly settings?: {
    readonly items: readonly RouteNavigationItem[];
    readonly selectedKey: string | undefined;
  };
}): PhoneNavigationModel {
  const modules: PhoneModule[] = [];
  const settingsEntry = foot[0];
  if (settingsEntry && settings && settings.items.length > 0)
    modules.push({
      key: routeKey(settingsEntry.route),
      item: settingsEntry,
      entries: settings.items,
      selectedKey: settings.selectedKey,
      settings: true,
    });
  for (const item of rail)
    if (isModule(item))
      modules.push({
        key: routeKey(item.route),
        item,
        entries: moduleEntries(item, moduleHome.title, moduleHome.icon),
        selectedKey,
        settings: false,
      });
  const current =
    rail.find(
      (item) => isModule(item) && containsSelection(item, selectedKey),
    ) ??
    (settingsEntry && routeKey(settingsEntry.route) === selectedKey
      ? settingsEntry
      : undefined);
  return {
    selectedKey,
    pages: rail.filter((item) => !isModule(item) && railTarget(item)),
    modules,
    current:
      current &&
      modules.some((module) => module.key === routeKey(current.route))
        ? routeKey(current.route)
        : undefined,
  };
}

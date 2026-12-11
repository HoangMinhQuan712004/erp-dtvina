import type {
  AppClientRegisteredRoute,
  AppClientRouteIcon,
} from '@nocobase/app-client/plugins';
import { matchPath } from 'react-router';

import type { Tone } from '#components/tone';
import { settingsGroups } from '#lib/settings-arrangement';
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
 * gets a second tier like a module. Since 2026-12-11 (owner) it reads like a subsystem's column: the company and its
 * people as flat rows, a line, then one row per group, which opens a panel of its pages. A group the viewer may open
 * one page of shows that page. There is no "Overview" row: the column's title leads to `/settings`.
 *
 * `items` is the column (also the tablet's drawer and the phone's sheet); `groups` is the same pages under their five
 * names, for the panel of the rail's cell.
 *
 * The rail's settings entry stays selected on every settings page (`collapseSettingsNavigation`), so the entry to mark
 * here is worked out separately: the entry whose routes the current URL matches; failing that, the one whose path the
 * URL lies under (a plugin's detail page registered beside its module); the home on the home itself, which marks the
 * column's title.
 */
export function settingsSidebar(
  home: AppClientRegisteredRoute,
  catalog: readonly SettingsCategory[],
  matched: readonly AppClientRegisteredRoute[],
  pathname: string,
  /** A business page the viewer may open, by name: the pages shown in System settings (`SETTINGS_REGION`). */
  pageOf: (name: string) => AppClientRegisteredRoute | undefined = () =>
    undefined,
): {
  items: RouteNavigationItem[];
  groups: RouteNavigationItem[];
  selectedKey: string | undefined;
  /** The tone of the group the page on screen is in, for its title tile. */
  tone: Tone | undefined;
} {
  const sections = settingsGroups(catalog, pageOf);
  const groups = sections.map((section): RouteNavigationItem => ({
    route: {
      ...home,
      name: `settings-${section.key}`,
      id: `menu:settings-${section.key}`,
      path: `/-menu/settings-${section.key}`,
      authz: 'skip',
      componentLoader: undefined,
      children: [],
      navigation: { title: section.title, icon: section.icon },
    },
    children: section.entries.map((entry) => ({
      route: entry.route,
      children: [],
      settings: true,
      ...(entry.heading ? { heading: entry.heading } : {}),
    })),
  }));
  const items = sections.flatMap((section, index): RouteNavigationItem[] => {
    const group = groups[index];
    if (section.key === 'company') return [...group.children];
    if (group.children.length === 1)
      return [{ ...group.children[0], heading: undefined }];
    return [{ ...group, panel: true }];
  });
  // A line sets the groups' rows apart from the pages above them.
  const first = items.findIndex((item) => item.panel);
  if (first > 0) items[first] = { ...items[first], startGroup: true };

  const entries = sections.flatMap((section) => section.entries);
  const keys = new Set(matched.map(routeKey));
  const current =
    entries.find((entry) =>
      subtree(entry.module).some((route) => keys.has(routeKey(route))),
    ) ??
    // The company is a tab of the accounting settings: its other tabs, reached from it, stay under it.
    (matched.some((route) => route.name === 'accountingSettings')
      ? entries.find((entry) => entry.route.name === 'accountingCompany')
      : undefined) ??
    entries
      .filter(
        (entry) =>
          entry.module.path !== home.path &&
          matchPath({ path: entry.module.path, end: false }, pathname),
      )
      .sort((a, b) => b.module.path.length - a.module.path.length)[0];
  const selectedKey = current
    ? routeKey(current.route)
    : keys.has(routeKey(home))
      ? routeKey(home)
      : undefined;
  return { items, groups, selectedKey, tone: current?.tone };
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

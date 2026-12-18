import type {
  AppClientRegisteredRoute,
  AppClientRouteIcon,
} from '@nocobase/app-client/plugins';

import { TONES, toneOf, type Tone } from '#components/tone';
import { MODULE_MAP, ownedPages } from '#lib/module-map';
import { declaredTone } from '#lib/module-tone';
import { SETTINGS_HOME } from '#lib/navigation-transform';
import { foldSearchText, matchesSearch, searchWords } from '#lib/search-text';

import { PAGE_TABS } from '#lib/page-tabs';
import { settingsRowOfNames } from '#lib/settings-arrangement';

import {
  buildPageNavigation,
  buildRouteNavigation,
  buildSettingsCatalog,
  routeKey,
  type RouteNavigationItem,
} from '../routing/route-navigation.js';

/**
 * What the command palette lists without asking the server (docs/design/sidebar.md, "Tìm kiếm chung"): the pages of
 * the menu the viewer may open, built from the shell's permission-filtered navigation (`buildPageNavigation`, the
 * tree the sidebar draws) and System settings' catalog (`buildSettingsCatalog`, the tree its second tier draws), so
 * page permissions are never worked out a second time here.
 */
export interface PalettePage {
  /** The route key of the page the entry opens. */
  readonly key: string;
  /** Route keys that count as being on this page, for remembering visits (a settings module's tabs). */
  readonly matchKeys: readonly string[];
  readonly path: string;
  /** Translated. */
  readonly title: string;
  /** Where the page sits, translated: its module, or System settings and its category. */
  readonly context: readonly string[];
  readonly icon?: AppClientRouteIcon;
  /**
   * The identity tone of the module the page belongs to (visual-language.md: "trang theo tông module"): its own
   * declared tone, else the tone of the nearest module above it, else slate.
   */
  readonly tone: Tone;
}

/** The name Ctrl+K gives a tab whose own word ("Lấy tự động") says too little alone. */
const UNLISTED_TITLES: Readonly<Record<string, string>> = {
  accountingExchangeRates: 'moduleMap.entries.fxSource',
};

/** Translates a route's title in the route's own package namespace. */
export type RouteTitle = (title: string, packageName: string) => string;

// Application change (perf-load round 2, 2026-12-14): one walk of the tree per route list; `palettePages` looks up a few
// hundred names and each lookup walked the whole tree (12 ms at start-up). The first route of a name wins, as before.
const routesByName = new WeakMap<
  readonly AppClientRegisteredRoute[],
  Map<string, AppClientRegisteredRoute>
>();

function findRouteByName(
  routes: readonly AppClientRegisteredRoute[],
  name: string,
): AppClientRegisteredRoute | undefined {
  let index = routesByName.get(routes);
  if (!index) {
    const found = new Map<string, AppClientRegisteredRoute>();
    const walk = (list: readonly AppClientRegisteredRoute[]): void => {
      for (const route of list) {
        if (route.name && !found.has(route.name)) found.set(route.name, route);
        if (route.children) walk(route.children);
      }
    };
    walk(routes);
    routesByName.set(routes, (index = found));
  }
  return index.get(name);
}

function subtreeKeys(route: AppClientRegisteredRoute): string[] {
  return [
    ...(route.componentLoader ? [routeKey(route)] : []),
    ...(route.children ?? []).flatMap(subtreeKeys),
  ];
}

const leaves = (item: RouteNavigationItem): RouteNavigationItem[] =>
  item.children.length ? item.children.flatMap(leaves) : [item];

export function palettePages(
  routes: readonly AppClientRegisteredRoute[],
  denied: ReadonlySet<string>,
  title: RouteTitle,
  extra: readonly PalettePage[] = [],
): PalettePage[] {
  const pages: PalettePage[] = [];
  const seen = new Set<string>();
  const add = (page: PalettePage) => {
    if (seen.has(page.key)) return;
    seen.add(page.key);
    pages.push(page);
  };
  const named = (route: AppClientRegisteredRoute) =>
    route.navigation
      ? title(route.navigation.title, route.packageName)
      : undefined;

  const walk = (
    items: readonly RouteNavigationItem[],
    context: readonly string[],
    inherited: Tone,
  ) => {
    for (const item of items) {
      const name = named(item.route);
      const tone = declaredTone(item.route) ?? inherited;
      // The home of a subsystem switched off only redirects (`routing/feature-routes.ts`): no page to find.
      if (
        item.route.componentLoader &&
        name &&
        !('featureClosed' in item.route)
      )
        add({
          key: routeKey(item.route),
          matchKeys: [routeKey(item.route)],
          path: item.route.path,
          title: name,
          context,
          icon: item.route.navigation?.icon,
          tone,
        });
      walk(item.children, name ? [...context, name] : context, tone);
    }
  };
  walk(buildPageNavigation(routes, denied), [], 'slate');
  for (const page of extra) add(page);
  // A settings page that a subsystem's column lists is found by the name it has there ("Khoá sổ").
  for (const subsystem of buildRouteNavigation(routes, denied)) {
    if (!subsystem.subsystem) continue;
    const moduleName = named(subsystem.route);
    for (const item of subsystem.children.flatMap(leaves)) {
      const name = named(item.route);
      if (!name || !item.route.path.startsWith('/settings/')) continue;
      add({
        key: routeKey(item.route),
        matchKeys: [routeKey(item.route)],
        path: item.route.path,
        title: name,
        context: moduleName ? [moduleName] : [],
        icon: item.route.navigation?.icon,
        tone: declaredTone(subsystem.route) ?? 'slate',
      });
    }
  }

  // Pages of System settings' address that no menu row names (docs/design/cai-dat-gon.md): those no menu lists at all,
  // and those that are only a tab of a common strip ("Lấy tỷ giá tự động").
  for (const module of MODULE_MAP) {
    const listed = [
      ...(module.unlisted ?? []),
      ...PAGE_TABS.flatMap((strip) => strip.tabs),
    ];
    for (const entry of listed) {
      const route = findRouteByName(routes, entry.page);
      if (
        !route?.path.startsWith('/settings/') ||
        denied.has(routeKey(route)) ||
        !ownedPages(module).includes(entry.page)
      )
        continue;
      add({
        key: routeKey(route),
        matchKeys: [routeKey(route)],
        path: route.path,
        title: title(
          UNLISTED_TITLES[entry.page] ?? entry.title,
          route.packageName,
        ),
        context: [title(module.title, route.packageName)],
        icon: route.navigation?.icon,
        tone: module.tone,
      });
    }
  }

  // System settings is one menu entry; its modules are pages of the second tier.
  const homeRoute = findRouteByName(routes, SETTINGS_HOME);
  const settingsHome = homeRoute
    ? pages.find((page) => page.key === routeKey(homeRoute))
    : undefined;
  for (const category of buildSettingsCatalog(routes, denied)) {
    const categoryTitle = named(category.route);
    for (const module of category.modules) {
      const name = named(module.route);
      if (!name) continue;
      const row = settingsRowOfNames([module.route.name]);
      add({
        key: routeKey(module.target),
        matchKeys: subtreeKeys(module.route),
        path: module.target.path,
        title: name,
        context: [
          ...(settingsHome ? [settingsHome.title] : []),
          // A page of a System settings row is placed by that row (docs/design/cai-dat-gon.md); the catalog's
          // categories are no longer shown anywhere, so only a page no row lists keeps its category.
          ...(row?.title
            ? [title(row.title, module.route.packageName)]
            : !row && categoryTitle
              ? [categoryTitle]
              : []),
        ],
        icon: module.route.navigation?.icon,
        tone: declaredTone(module.route) ?? 'slate',
      });
    }
  }
  return pages;
}

/**
 * The pages whose title holds every word of the query, without accents: titles that start with the query first, then
 * the rest, each in menu order.
 */
export function matchPages(
  pages: readonly PalettePage[],
  query: string,
  limit = 8,
): PalettePage[] {
  if (!searchWords(query).length) return [];
  const folded = foldSearchText(query.trim());
  const matched = pages.filter((page) => matchesSearch(page.title, query));
  const starts = matched.filter((page) =>
    foldSearchText(page.title).startsWith(folded),
  );
  return [...starts, ...matched.filter((page) => !starts.includes(page))].slice(
    0,
    limit,
  );
}

/** The page the location is on: of the entries whose keys it matched, the deepest match. */
export function currentPage(
  pages: readonly PalettePage[],
  matchedKeys: readonly string[],
): PalettePage | undefined {
  for (let index = matchedKeys.length - 1; index >= 0; index -= 1) {
    const key = matchedKeys[index];
    const page =
      pages.find((candidate) => candidate.key === key) ??
      pages.find((candidate) => candidate.matchKeys.includes(key));
    if (page) return page;
  }
  return undefined;
}

/** What `GET /api/search` answers. */
export interface SearchItem {
  readonly id: string;
  readonly number: string | null;
  readonly label: string | null;
  readonly status: string | null;
  readonly createdAt: unknown;
  /** A return to a supplier: named "Trả hàng nhà cung cấp" and opened on its return page. */
  readonly supplierReturn?: boolean;
}

export interface SearchGroup {
  readonly type: string;
  readonly kind: 'document' | 'catalog';
  /** A translation key. */
  readonly title: string;
  readonly subsystem: string;
  /** The type's identity tone, resolved by the server: its own, its subsystem's, or hashed from its key. */
  readonly tone?: Tone;
  readonly state: 'ok' | 'timeout' | 'error';
  readonly items: readonly SearchItem[];
  readonly total: number;
  readonly totalCapped: boolean;
}

export interface SearchResult {
  readonly exact: readonly (SearchItem & {
    readonly type: string;
    readonly tone?: Tone;
  })[];
  readonly groups: readonly SearchGroup[];
}

/**
 * The identity tone of a document type or catalog (visual-language.md: "danh mục theo tông loại"): the tone the server
 * resolved for it (`DocumentRegistry.toneOf`: the type's declared tone, else its subsystem's, else a hash of its key),
 * as `GET /api/search` and the type description carry it. Without one, such as a recent document remembered before
 * tones were sent or a create entry, it is hashed from the key exactly as the server hashes, so the tile still matches.
 */
export function documentTypeTone(type: string, resolved?: string | null): Tone {
  return TONES.includes(resolved as Tone) ? (resolved as Tone) : toneOf(type);
}

/** The palette's results per type. */
export const SEARCH_PER_TYPE = 5;
/** "Chứng từ và danh mục" shows at most this many rows. */
export const PALETTE_DOCUMENTS = 8;

/**
 * The palette's "best" document rows: the server ranks each type's results, so the rows are taken rank by rank across
 * the types (every type's first result, then every second one…), until `limit`. Taking types in order instead would
 * let the first type fill the group.
 */
export function bestDocuments(
  groups: readonly SearchGroup[],
  limit = PALETTE_DOCUMENTS,
): { readonly group: SearchGroup; readonly item: SearchItem }[] {
  const rows: { group: SearchGroup; item: SearchItem }[] = [];
  const answered = groups.filter((group) => group.state === 'ok');
  for (let rank = 0; rows.length < limit; rank += 1) {
    const round = answered.filter((group) => rank < group.items.length);
    if (!round.length) break;
    for (const group of round) {
      if (rows.length >= limit) break;
      rows.push({ group, item: group.items[rank] });
    }
  }
  return rows;
}

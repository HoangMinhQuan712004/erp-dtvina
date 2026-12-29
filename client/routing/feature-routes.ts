import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { createElement } from 'react';
import { Navigate } from 'react-router';

import { EMPTY_ARRAY } from '#lib/constants';
import { MODULE_MAP, offersPage, ownedPages } from '#lib/module-map';

import { closedBy, type Closed } from '../../server/features/closed.js';
import {
  FEATURE_KEYS,
  type FeatureKey,
} from '../../server/features/manifest.js';
import { withEarlySlips, withSlipForwards } from '../project/dtvina/routes.js';

/**
 * Application change (.agents/rules/features.md, "Phần client"): the one place a part switched off leaves the client. Its
 * routes are taken out of the tree the router, the menus, the breadcrumbs, Ctrl+K, the diagrams and the report list all
 * read, so an address of it behaves as a wrong address does.
 */

/** Addresses kept only to send an old link to Kế toán. */
const ACCOUNTING_RETIRED = [
  'fundsHome',
  'taxHome',
  'budgetingHome',
  'catalogsHome',
];

/**
 * The page that stays with Kế toán off although the books' item guards it: that item is then refused to everyone, so the
 * route asks for the one the server asks for instead (server/features/company-access.ts).
 */
const MOVED: Readonly<Record<string, string>> = {
  accountingCompany: 'erp.systemSettings',
};

function movedTo(
  route: AppClientRegisteredRoute,
  test: Test,
): AppClientRegisteredRoute | undefined {
  const id = route.name ? MOVED[route.name] : undefined;
  const { authz } = route;
  if (!id || !test.closed.permissions.has('accounting.settings'))
    return undefined;
  if (!authz || authz === 'skip' || authz === 'unrestricted') return undefined;
  return { ...route, authz: { ...authz, resource: { type: 'settings', id } } };
}

interface Test {
  readonly closed: Closed;
  /** Route names that go with a subsystem switched off. */
  readonly names: ReadonlySet<string>;
  /** The home routes of those subsystems. */
  readonly homes: ReadonlySet<string>;
  /** A project of short forms (`fullEntry` off). */
  readonly shortEntry?: boolean;
}

function testOf(disabled: readonly FeatureKey[]): Test {
  const closed = closedBy(disabled);
  const open = MODULE_MAP.filter((module) => !closed.has(module.key));
  const names = new Set<string>();
  const homes = new Set<string>();
  for (const module of MODULE_MAP) {
    if (!closed.has(module.key)) continue;
    homes.add(module.home);
    for (const name of [module.home, ...ownedPages(module)])
      // A page another subsystem still on also lists stays (Mặt hàng without Kho).
      if (!open.some((other) => offersPage(other.key, name))) names.add(name);
  }
  if (closed.has('accounting'))
    for (const name of ACCOUNTING_RETIRED) names.add(name);
  for (const name of closed.routes) names.add(name);
  return {
    closed,
    names,
    homes,
    shortEntry: disabled.includes('fullEntry'),
  };
}

/**
 * The short item form is a dialog (chủ dự án 2026-12-22, two columns and no scrolling); the full one is a long drawer. The frame
 * is chosen before the page loads, so it is said here rather than by the page.
 */
function asDialog(
  route: AppClientRegisteredRoute,
  test: Test,
): AppClientRegisteredRoute {
  const { presentation } = route;
  return test.shortEntry &&
    (presentation?.title === 'catalogs.item.newTitle' ||
      // The short supplier and customer forms are the same frame (mau-nha-cung-cap, mau-khach-hang).
      presentation?.title === 'catalogs.supplier.newTitle' ||
      presentation?.title === 'catalogs.customer.newTitle')
    ? { ...route, presentation: { ...presentation, kind: 'dialog' } }
    : route;
}

/** A project of short forms names the asset pages as its mock does (`tq-cuoi-tai-san`). */
const SHORT_MENU: Readonly<Record<string, string>> = {
  'accounting.asset.title': 'stockShort.board.add',
  'accounting.assetMovement.title': 'stockShort.board.movements.name',
};

function shortNamed(
  route: AppClientRegisteredRoute,
  test: Test,
): AppClientRegisteredRoute {
  if (!test.shortEntry) return route;
  // The menu, the breadcrumb (the page heading) and the drawer's name say the same word.
  let shaped = route;
  for (const part of ['navigation', 'breadcrumb', 'presentation'] as const) {
    const at = shaped[part] as { readonly title?: unknown } | undefined;
    const title =
      typeof at?.title === 'string' ? SHORT_MENU[at.title] : undefined;
    if (title) shaped = { ...shaped, [part]: { ...at, title } };
  }
  return shaped;
}

function closes(route: AppClientRegisteredRoute, test: Test): boolean {
  if (route.name && test.names.has(route.name)) return true;
  const { authz } = route;
  if (!authz || authz === 'skip' || authz === 'unrestricted') return false;
  const { type, id } = authz.resource;
  if (type === 'composite' && id.startsWith('doc.'))
    return test.closed.types.has(id.slice('doc.'.length));
  return type === 'settings' && test.closed.permissions.has(id);
}

/** The home of a subsystem off whose pages another still lists: nothing to show there, as at a wrong address. */
function goneHome(): Promise<{ default: () => ReturnType<typeof Navigate> }> {
  return Promise.resolve({
    default: () => createElement(Navigate, { to: '/', replace: true }) as never,
  });
}

function prune(
  routes: readonly AppClientRegisteredRoute[],
  test: Test,
): readonly AppClientRegisteredRoute[] {
  let changed = false;
  const kept = routes.flatMap((route): AppClientRegisteredRoute[] => {
    const children = route.children
      ? prune(route.children, test)
      : (EMPTY_ARRAY as readonly AppClientRegisteredRoute[]);
    const isHome = Boolean(route.name && test.homes.has(route.name));
    const moved = movedTo(route, test);
    if (moved) {
      changed = true;
      return [{ ...moved, ...(route.children ? { children } : {}) }];
    }
    const gone = closes(route, test) || isHome;
    if (gone) {
      changed = true;
      if (!isHome || children.length === 0) return [];
      return [
        {
          ...route,
          componentLoader: goneHome,
          children,
          // `arrangeModules` leaves a subsystem marked so out of the menu.
          ...{ featureClosed: true },
        },
      ];
    }
    const shaped = shortNamed(asDialog(route, test), test);
    if (shaped !== route) changed = true;
    if (!route.children || children === route.children) return [shaped];
    changed = true;
    // A group that only held closed pages goes with them.
    if (!route.componentLoader && children.length === 0) return [];
    return [{ ...shaped, children }];
  });
  return changed ? kept : routes;
}

/** The routes without those of the parts off. The same array when nothing is off. */
export function openRoutes(
  routes: readonly AppClientRegisteredRoute[],
  disabled: readonly FeatureKey[],
): readonly AppClientRegisteredRoute[] {
  // Project edition: dtvina, the pages of the slips are there before the answer of what is off.
  if (!disabled.length) return withEarlySlips(routes);
  // Project edition: dtvina, the addresses of hidden vouchers open their slips.
  return withSlipForwards(prune(routes, testOf(disabled)), routes, disabled);
}

let anyTest: Test | undefined;

/** Whether some switch could remove this route: such a page is not shown before the answer is known. */
export function isSwitchableRoute(route: AppClientRegisteredRoute): boolean {
  return closes(route, (anyTest ??= testOf(FEATURE_KEYS)));
}

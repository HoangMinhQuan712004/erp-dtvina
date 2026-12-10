import { useMemo } from 'react';

import { MODULE_MAP, type ModuleKey } from '#lib/module-map';

import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import {
  buildRouteNavigation,
  type RouteNavigationItem,
} from '../../routing/route-navigation.js';

/** What the subsystem homes read from the menu (docs/design/dieu-huong-phan-he.md, "Trang chủ phân hệ"). */

export const moduleOf = (key: ModuleKey) =>
  MODULE_MAP.find((module) => module.key === key)!;

/**
 * The subsystems as the viewer's menu has them: the one permission-filtered tree the rail, the flyout and Ctrl+K are
 * built from, so a home never offers a page the menu hides.
 */
export function useSubsystemMenu(): (
  key: ModuleKey,
) => RouteNavigationItem | undefined {
  const routes = useRouteTree();
  const { denied } = useRouteAccess();
  const menu = useMemo(
    () => buildRouteNavigation(routes, denied),
    [routes, denied],
  );
  return (key) => menu.find((item) => item.route.name === moduleOf(key).home);
}

/** The pages of one group of a subsystem (`documents`, `reports`, `catalogs`...); Kho's menu has no groups. */
export function pagesOfGroup(
  key: ModuleKey,
  item: RouteNavigationItem | undefined,
  group: string,
): readonly RouteNavigationItem[] {
  if (!item) return [];
  const found = item.children.find(
    (child) => child.route.name === `${key}-${group}`,
  );
  if (found) return found.children;
  return group === 'catalogs'
    ? item.children.filter((child) => child.route.componentLoader)
    : [];
}

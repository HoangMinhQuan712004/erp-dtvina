import { useMemo } from 'react';

import { MODULE_MAP, type ModuleKey } from '#lib/module-map';

import { railTarget } from '../../layouts/module-navigation.js';
import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import {
  buildRouteNavigation,
  type RouteNavigationItem,
} from '../../routing/route-navigation.js';

/** What the subsystem homes read from the menu (docs/design/dieu-huong-phan-he.md, "Trang chủ phân hệ"). */

export const moduleOf = (key: ModuleKey) =>
  MODULE_MAP.find((module) => module.key === key)!;

/**
 * Where the address of a subsystem's home leads somebody who has no "Tổng quan" of it (`arrangeModules`): the first
 * page of its column. Nothing while the permissions are still being read, and for whoever has the overview.
 */
export function useHomeAway(key: ModuleKey): string | undefined {
  const { loading } = useRouteAccess();
  const item = useSubsystemMenu()(key);
  if (loading || !item || item.route.componentLoader) return undefined;
  return railTarget(item)?.path;
}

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

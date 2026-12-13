import type { NavigationBadges } from '../../layouts/components/navigation-menu.js';
import type { RouteNavigationItem } from '../../routing/route-navigation.js';
import type { WorkPage } from './use-personal-work.js';

/** The route name of the page each kind of work belongs to (the plugin's names for API key and Thông báo). */
export const WORK_ROUTE: Readonly<Record<WorkPage, string>> = {
  security: 'personalSecurity',
  devices: 'personalDevices',
  apiKeys: 'apiKeysPersonal',
  notifications: 'notificationPreferences',
};

/** A plugin's routes are named `<package>:<name>`. */
export const isWorkRoute = (routeName: string, page: WorkPage): boolean =>
  routeName === WORK_ROUTE[page] || routeName.endsWith(`:${WORK_ROUTE[page]}`);

/**
 * The warning icons of the personal settings menu (ca-nhan-v4): one `warn` flag, no number, on each page that has
 * something to do. The same answer as the `/me` home, which opens the first of them; `undefined` while it is still
 * coming gives an empty map, so the menu shows nothing and nothing moves when it arrives.
 */
export function workFlags(
  work: readonly WorkPage[] | undefined,
  items: readonly RouteNavigationItem[],
  hint: (page: WorkPage) => string,
): NavigationBadges {
  if (!work?.length) return {};
  const flags: Record<string, { flag: 'warn'; hint: string }> = {};
  const visit = (list: readonly RouteNavigationItem[]): void => {
    for (const item of list) {
      for (const page of work)
        if (isWorkRoute(item.route.name, page))
          flags[item.route.name] = { flag: 'warn', hint: hint(page) };
      visit(item.children);
    }
  };
  visit(items);
  return flags;
}

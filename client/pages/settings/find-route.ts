import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';

/** The registered route with this name, wherever it is in the tree. */
export function findRoute(
  routes: readonly AppClientRegisteredRoute[],
  name: string,
): AppClientRegisteredRoute | undefined {
  for (const route of routes) {
    if (route.name === name) return route;
    const inside = route.children && findRoute(route.children, name);
    if (inside) return inside;
  }
  return undefined;
}

import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { useMemo } from 'react';

import type { ModuleKey } from '#lib/module-map';
import {
  MODULE_PROCESSES,
  openProcess,
  processRoutes,
} from '#lib/module-process';

import { useRouteTree } from '../../routing/route-context.js';
import { useRoutePaths } from '../accounting/home/use-route-paths.js';

function findRoutes(
  routes: readonly AppClientRegisteredRoute[],
  found = new Map<string, AppClientRegisteredRoute>(),
): Map<string, AppClientRegisteredRoute> {
  for (const route of routes) {
    if (route.componentLoader) found.set(route.name, route);
    findRoutes(route.children ?? [], found);
  }
  return found;
}

/** The steps of a subsystem that the viewer may open, each with the address and the route it links to. */
export function useProcess(module: ModuleKey) {
  const lanes = MODULE_PROCESSES[module];
  const names = useMemo(() => processRoutes(lanes ?? []), [lanes]);
  const paths = useRoutePaths(names);
  const tree = useRouteTree();
  return useMemo(() => {
    const routes = findRoutes(tree);
    return openProcess(lanes ?? [], (name) => {
      const to = paths.get(name);
      const route = routes.get(name);
      return to && route ? { to, route } : undefined;
    });
  }, [lanes, paths, tree]);
}

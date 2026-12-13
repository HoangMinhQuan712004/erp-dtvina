import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';

import type { SystemCheck } from '#hooks/use-system-status';

import { routeKey } from '../../../routing/route-navigation.js';

/** Where each row is dealt with. Backups, the disk, memory and the processor are handled on the server, so they have no screen. */
function destinationOf(
  check: SystemCheck,
): { route: string; label: string } | undefined {
  switch (check.key) {
    case 'email':
      return check.code === 'someFailed' || check.code === 'allFailed'
        ? {
            route: 'notificationHistory',
            label: 'systemStatus.actions.emailLog',
          }
        : {
            route: 'notificationChannels',
            label: 'systemStatus.actions.emailSettings',
          };
    case 'jobs':
      return { route: 'backgroundJobs', label: 'systemStatus.actions.jobs' };
    case 'storage':
      return { route: 'fileStorage', label: 'systemStatus.actions.storage' };
    case 'ai':
      return { route: 'runtimes', label: 'systemStatus.actions.ai' };
    case 'database':
      return {
        route: 'databaseExplorer',
        label: 'systemStatus.actions.database',
      };
    default:
      return undefined;
  }
}

function findRoute(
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

/** The page a route opens: itself, or the first page under a module the viewer may open. */
function pageOf(
  route: AppClientRegisteredRoute,
  denied: ReadonlySet<string>,
): AppClientRegisteredRoute | undefined {
  if (denied.has(routeKey(route))) return undefined;
  if (route.componentLoader) return route;
  for (const child of route.children ?? []) {
    const page = child.navigation ? pageOf(child, denied) : undefined;
    if (page) return page;
  }
  return undefined;
}

/** The path of the page a route name opens for this viewer, or undefined when it has none or the viewer may not open it. */
export function pathOfRoute(
  name: string,
  routes: readonly AppClientRegisteredRoute[],
  denied: ReadonlySet<string>,
): string | undefined {
  const route = findRoute(routes, name);
  return route ? pageOf(route, denied)?.path : undefined;
}

/** The button of a row: none when the viewer may not open that screen. */
export function actionOf(
  check: SystemCheck,
  routes: readonly AppClientRegisteredRoute[],
  denied: ReadonlySet<string>,
): { path: string; label: string } | undefined {
  const destination = destinationOf(check);
  const route = destination && findRoute(routes, destination.route);
  const page = route && pageOf(route, denied);
  return page ? { path: page.path, label: destination.label } : undefined;
}

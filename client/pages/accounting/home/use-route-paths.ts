import { useMemo } from 'react';

import { resolveDocumentLinks } from '#lib/document-links';

import { useRouteAccess, useRouteTree } from '../../../routing/route-context.js';
import { routeKey } from '../../../routing/route-navigation.js';

/**
 * The address of each named route the viewer may open, `undefined` for a route that is not registered or that the viewer's
 * page grants close. A card of the home shows only when its name has an address, so a screen that is not in `client/routes.ts`
 * yet (or that the role may not open) leaves no card behind.
 */
export function useRoutePaths(
  names: readonly string[],
): ReadonlyMap<string, string | undefined> {
  const routes = useRouteTree();
  const { denied } = useRouteAccess();
  const wanted = names.join(',');
  return useMemo(() => {
    const list = wanted ? wanted.split(',') : [];
    const links = resolveDocumentLinks(
      routes,
      denied,
      routeKey,
      list.map((name) => ({ type: name, title: name, list: name })),
    );
    return new Map(list.map((name) => [name, links.listPath(name)] as const));
  }, [routes, denied, wanted]);
}

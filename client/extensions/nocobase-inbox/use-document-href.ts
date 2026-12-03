import { useMemo } from 'react';

import { resolveDocumentLinks } from '#lib/document-links';

import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import { routeKey } from '../../routing/route-navigation.js';

/**
 * Where a document or record opens, as the routes declare it and the viewer may open it (the same resolution the work
 * panel uses for a source number). Undefined for a type with no page of its own: the row then has no link to it.
 * Stable between renders so the memoised rows do not redraw.
 */
export function useDocumentHref(): (
  type: string,
  id: string,
) => string | undefined {
  const routes = useRouteTree();
  const { denied } = useRouteAccess();
  return useMemo(() => {
    const links = resolveDocumentLinks(routes, denied, routeKey);
    return (type: string, id: string) => links.recordPath(type, id);
  }, [routes, denied]);
}

import { useCallback, useMemo } from 'react';

import { resolveDocumentLinks } from '#lib/document-links';

import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import { routeKey } from '../../routing/route-navigation.js';

/**
 * The links of other records, through the routes the viewer may open (`#lib/document-links`). Undefined for who may not
 * open one: its number is then plain words, never a search (#305).
 */
export function useLinkTo(): (type: string, id: string) => string | undefined {
  const routes = useRouteTree();
  const { denied } = useRouteAccess();
  const links = useMemo(
    () => resolveDocumentLinks(routes, denied, routeKey),
    [routes, denied],
  );
  return useCallback((type, id) => links.recordPath(type, id), [links]);
}

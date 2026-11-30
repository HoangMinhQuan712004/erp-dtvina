import { useCallback, useMemo } from 'react';

import { resolveDocumentLinks, searchPagePath } from '#lib/document-links';

import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import { routeKey } from '../../routing/route-navigation.js';

/** The links of other records, through the routes the viewer may open (`#lib/document-links`). */
export function useLinkTo(): (
  type: string,
  id: string,
  number?: string | null,
) => string {
  const routes = useRouteTree();
  const { denied } = useRouteAccess();
  const links = useMemo(
    () => resolveDocumentLinks(routes, denied, routeKey),
    [routes, denied],
  );
  return useCallback(
    (type, id, number) =>
      links.recordPath(type, id) ?? searchPagePath(number ?? id, type),
    [links],
  );
}

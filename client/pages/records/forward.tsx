import { useMemo, type ReactElement } from 'react';
import { Navigate, useLocation, useParams } from 'react-router';

import { Loading } from '#components/loading';
import { resolveDocumentLinks, searchPagePath } from '#lib/document-links';

import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import { routeKey } from '../../routing/route-navigation.js';

/**
 * `/records/:type/:id`, the address a notice carries (a comment's @mention): forwards to the type's record page with
 * the same query, such as `?comment=<id>`, or to the type's search results while the type has no record page the
 * viewer may open. It replaces itself in history, so Back returns to where the person came from.
 */
export default function RecordForwardPage(): ReactElement {
  const { type = '', id } = useParams();
  const location = useLocation();
  const routes = useRouteTree();
  const { denied, loading } = useRouteAccess();
  const links = useMemo(
    () => resolveDocumentLinks(routes, denied, routeKey),
    [routes, denied],
  );
  if (loading) return <Loading />;
  // No id: a notice about many records leads to the type's list.
  const target =
    id === undefined ? links.listPath(type) : links.recordPath(type, id);
  return (
    <Navigate
      replace
      // The opener's origin (`#lib/return-origin`) must survive the forward.
      state={location.state as unknown}
      to={target ? `${target}${location.search}` : searchPagePath('', type)}
    />
  );
}

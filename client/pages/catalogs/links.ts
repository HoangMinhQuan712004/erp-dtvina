import { useCallback, useMemo } from 'react';

import {
  DOCUMENT_TYPE_ROUTES,
  resolveDocumentLinks,
  type DocumentLinks,
} from '#lib/document-links';

import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import { routeKey } from '../../routing/route-navigation.js';
import type { CatalogModuleKey } from './config.js';

/**
 * The catalogs' addresses as seen from one module: a type both modules show (the item) keeps the person in the module
 * they stand in, then falls back to the other (docs/design/catalogs.md, "Menu phân hệ").
 */
export function useCatalogLinks(module: CatalogModuleKey): DocumentLinks & {
  /** The page grants of routes the viewer may open, for one named route. */
  readonly opens: (routeName: string) => boolean;
} {
  const routes = useRouteTree();
  const { denied } = useRouteAccess();
  const links = useMemo(() => {
    const here = (names: string | readonly string[] | undefined) =>
      (typeof names === 'string' ? [names] : [...(names ?? [])]).sort(
        (a, b) => Number(b.startsWith(module)) - Number(a.startsWith(module)),
      );
    return resolveDocumentLinks(
      routes,
      denied,
      routeKey,
      DOCUMENT_TYPE_ROUTES.map((entry) => ({
        ...entry,
        list: here(entry.list),
        create: here(entry.create),
        record: here(entry.record),
      })),
    );
  }, [routes, denied, module]);
  const opens = useCallback(
    (routeName: string) =>
      resolveDocumentLinks(routes, denied, routeKey, [
        { type: routeName, title: routeName, list: routeName },
      ]).listPath(routeName) !== undefined,
    [routes, denied],
  );
  return useMemo(() => ({ ...links, opens }), [links, opens]);
}

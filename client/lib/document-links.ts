import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { generatePath } from 'react-router';

import { EMPTY_ARRAY } from '#lib/constants';

/**
 * Where a document type's pages live, for global search (docs/design/sidebar.md, "Tìm kiếm chung"): the palette's
 * "Mở chứng từ", "Tạo …" and result rows, and the search page's "Mở trong danh sách". This is the one place that turns
 * a type and a record id into a URL.
 *
 * Phase 6l shipped with no document type registered, so the list below is empty and every lookup answers `undefined`;
 * callers then fall back to the search page's tab of that type, which reads the type's own list. The phase that
 * registers a type's routes adds one entry here naming them, and the palette and the search page pick them up without
 * further change. Routes are named rather than given as paths so that page permission still decides: a route the
 * viewer may not open (`denied`, from the shell's single check) yields no link.
 */
export interface DocumentTypeRoutes {
  /** The registered type's key, as `GET /api/search` and `GET /api/documents/:type` name it. */
  readonly type: string;
  /** The type's title, a translation key in the application namespace, for "Tạo …". */
  readonly title: string;
  /** The name of the type's list route. It reads `q` from its URL (`DocumentListPage`). */
  readonly list?: string;
  /** The name of the type's create route. */
  readonly create?: string;
  /** The name of the type's record route; its path holds one `:id` parameter. */
  readonly record?: string;
}

/** Filled by the phase that registers document routes; empty until then. */
export const DOCUMENT_TYPE_ROUTES: readonly DocumentTypeRoutes[] = EMPTY_ARRAY;

export interface DocumentLinks {
  /** The type's list, with `q` filled in when given. */
  readonly listPath: (type: string, q?: string) => string | undefined;
  /** One record's page. */
  readonly recordPath: (type: string, id: string) => string | undefined;
  /** "Tạo …" entries for the types whose create page the viewer may open, in declaration order. */
  readonly creates: readonly {
    readonly type: string;
    readonly title: string;
    readonly path: string;
  }[];
}

function findRoute(
  routes: readonly AppClientRegisteredRoute[],
  name: string,
): AppClientRegisteredRoute | undefined {
  for (const route of routes) {
    if (route.name === name) return route;
    const nested = findRoute(route.children ?? EMPTY_ARRAY, name);
    if (nested) return nested;
  }
  return undefined;
}

/**
 * The links available to the viewer. `routeKeyOf` is the shell's route key (`routeKey`), passed in so this module stays
 * free of the routing layer; `denied` holds the keys the viewer may not open.
 */
export function resolveDocumentLinks(
  routes: readonly AppClientRegisteredRoute[],
  denied: ReadonlySet<string>,
  routeKeyOf: (route: AppClientRegisteredRoute) => string,
  catalogue: readonly DocumentTypeRoutes[] = DOCUMENT_TYPE_ROUTES,
): DocumentLinks {
  const open = (name: string | undefined) => {
    if (!name) return undefined;
    const route = findRoute(routes, name);
    return route?.componentLoader && !denied.has(routeKeyOf(route))
      ? route
      : undefined;
  };
  const byType = new Map(catalogue.map((entry) => [entry.type, entry]));
  return {
    listPath: (type, q) => {
      const route = open(byType.get(type)?.list);
      if (!route) return undefined;
      return q ? `${route.path}?${new URLSearchParams({ q })}` : route.path;
    },
    recordPath: (type, id) => {
      const route = open(byType.get(type)?.record);
      return route ? generatePath(route.path, { id }) : undefined;
    },
    creates: catalogue.flatMap((entry) => {
      const route = open(entry.create);
      return route
        ? [{ type: entry.type, title: entry.title, path: route.path }]
        : [];
    }),
  };
}

/** The search page, on one type's tab when `type` is given: the fallback while a type has no list or record route. */
export function searchPagePath(q: string, type?: string): string {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (type) params.set('type', type);
  const search = params.toString();
  return search ? `/search?${search}` : '/search';
}

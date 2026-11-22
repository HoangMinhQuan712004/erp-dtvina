import { useMemo } from 'react';
import {
  useLocation,
  useOutlet,
  useResolvedPath,
  useSearchParams,
} from 'react-router';

import { usePageRouteScope } from '../routing/page-route-scope.js';
import { useRouteSearches } from '../routing/route-context.js';
import { usePageSearchSetter } from './use-page-search.js';

/**
 * Covered lists keep their own query; returning activates a fresh read.
 *
 * Under `ClientRoute` it reads the page's route scope, which changes only when the list is covered or uncovered or its
 * own query changes, so a drawer opening over the list does not re-render it at once (docs/design/drawer.md, "Hết
 * khựng"); the switch to covered renders after the drawer's entrance. A bare page test without `ClientRoute` keeps the
 * direct reading; the branch never changes during a component's life.
 */
export function useListLocation() {
  const scope = usePageRouteScope();
  if (scope) {
    // eslint-disable-next-line react-hooks/rules-of-hooks, @eslint-react/rules-of-hooks -- fixed branch, see above
    return useScopedListLocation(scope);
  }
  // eslint-disable-next-line react-hooks/rules-of-hooks, @eslint-react/rules-of-hooks -- fixed branch, see above
  return useDirectListLocation();
}

function useScopedListLocation(
  scope: NonNullable<ReturnType<typeof usePageRouteScope>>,
) {
  const setParams = usePageSearchSetter();
  const { listSearch, covered } = scope;
  const params = useMemo(() => new URLSearchParams(listSearch), [listSearch]);
  return { params, setParams, active: !covered };
}

function useDirectListLocation() {
  const location = useLocation();
  const listPath = useResolvedPath('.').pathname;
  const child = useOutlet();
  const searches = useRouteSearches();
  const [current, setParams] = useSearchParams();
  const active =
    (listPath === '/' && child === null) ||
    location.pathname.replace(/\/$/u, '') === listPath.replace(/\/$/u, '');
  const params = active
    ? current
    : new URLSearchParams(searches.get(listPath) ?? '');
  return { params, setParams, active };
}

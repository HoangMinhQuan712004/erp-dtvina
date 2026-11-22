import {
  createContext,
  useContext,
  useDeferredValue,
  useLayoutEffect,
  useMemo,
  useRef,
  type PropsWithChildren,
  type ReactElement,
} from 'react';
import {
  useLocation,
  useNavigate,
  useResolvedPath,
  type NavigateFunction,
} from 'react-router';

import { useRouteSearches } from './route-context.js';

/* eslint-disable react-refresh/only-export-components -- provider and hooks are intentionally colocated */

/**
 * Application change (docs/design/drawer.md, "Hết khựng"): what a page needs to know about the location, published per
 * route by `ClientRoute` so the page does not subscribe to the location itself.
 *
 * Outside a data router React Router re-renders every caller of `useLocation`, `useNavigate`, `useOutlet` and
 * `useResolvedPath` on every location change. A list page reading them re-rendered all of its rows when a drawer
 * opened or closed over it (measured on Audit › Events: about 2,600 renders and a 440ms task for one open). This scope
 * is the only one that follows the location; the page reads values that change only when they mean something to it:
 *
 * - `covered`: a child route (a drawer, a dialog, a child page) is open over the page. It is deferred, so the drawer's
 *   own commit comes first and the list's switch to "covered" renders afterwards in the background, in slices that
 *   do not hold up the drawer's entrance.
 * - `listSearch`: the page's own query, which while covered stays the one recorded when the page was last visited
 *   (a child's own query parameters never reach the list, as `useListLocation` always did).
 * - `usePageNavigate`: the page route's navigate, with a stable identity, in a context of its own.
 */
export interface PageRouteScopeValue {
  readonly covered: boolean;
  readonly listSearch: string;
}

const PageRouteScopeContext = createContext<PageRouteScopeValue | null>(null);
// Its own context: a page that only navigates or reads its path must not re-render when it becomes covered.
const PageRouteContext = createContext<{
  readonly navigate: NavigateFunction;
  readonly pathname: string;
} | null>(null);

const trimSlash = (path: string) => path.replace(/\/+$/u, '') || '/';

export function PageRouteScope({ children }: PropsWithChildren): ReactElement {
  const location = useLocation();
  const pathname = useResolvedPath('.').pathname;
  const searches = useRouteSearches();
  const navigate = useNavigate();
  const latestRef = useRef(navigate);
  useLayoutEffect(() => {
    latestRef.current = navigate;
  });
  const stable = useMemo(
    () =>
      ((to: never, options?: never) =>
        latestRef.current(to, options)) as NavigateFunction,
    [],
  );
  const own = trimSlash(pathname);
  const coveredNow = trimSlash(location.pathname) !== own;
  const covered = useDeferredValue(coveredNow);
  // Not deferred: the recorded query is the one the list already shows, so opening a child changes nothing here.
  const listSearch = coveredNow ? (searches.get(own) ?? '') : location.search;
  const value = useMemo(() => ({ covered, listSearch }), [covered, listSearch]);
  const route = useMemo(
    () => ({ navigate: stable, pathname: own }),
    [stable, own],
  );
  return (
    <PageRouteContext.Provider value={route}>
      <PageRouteScopeContext.Provider value={value}>
        {children}
      </PageRouteScopeContext.Provider>
    </PageRouteContext.Provider>
  );
}

/** The enclosing route page's scope; `null` for a component rendered without `ClientRoute` (a bare page test). */
export function usePageRouteScope(): PageRouteScopeValue | null {
  return useContext(PageRouteScopeContext);
}

/**
 * `useNavigate` for a page, stable and resolving relative paths against the page's route, without re-rendering the
 * page on every location change. Falls back to `useNavigate` outside `ClientRoute`; the branch never changes during a
 * component's life.
 */
export function usePageNavigate(): NavigateFunction {
  const route = useContext(PageRouteContext);
  // eslint-disable-next-line react-hooks/rules-of-hooks, @eslint-react/rules-of-hooks -- the branch is fixed for a component's lifetime
  return route ? route.navigate : useNavigate();
}

/** The page route's own pathname (not the location's, which a child route extends); `useLocation` outside a page. */
export function usePagePathname(): string {
  const route = useContext(PageRouteContext);
  // eslint-disable-next-line react-hooks/rules-of-hooks, @eslint-react/rules-of-hooks -- the branch is fixed for a component's lifetime
  return route ? route.pathname : useLocation().pathname;
}

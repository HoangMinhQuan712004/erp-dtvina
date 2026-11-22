import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  type PropsWithChildren,
  type ReactElement,
} from 'react';
import {
  useLocation,
  useSearchParams,
  type SetURLSearchParams,
} from 'react-router';

/* eslint-disable react-refresh/only-export-components -- provider and hooks are intentionally colocated */

/**
 * The query string and a stable setter for it, published once by the shell (docs/design/drawer.md, "Hết khựng").
 *
 * React Router's `useLocation`, `useSearchParams` and (outside a data router) `useNavigate` re-render their caller on
 * every location change. A list page that read its filters through them re-rendered every row when a drawer opened
 * or closed over it, although only the pathname changed (measured 2026-11-22: about 1,240 renders on Notifications ›
 * Types for one open). A context whose value is the search string re-renders its readers only when that string
 * changes, so a page that reads its query through these hooks stays still while its child routes come and go; its
 * `<Outlet />` follows the location on its own.
 */
const PageSearchContext = createContext<string | null>(null);
const PageSearchSetterContext = createContext<SetURLSearchParams | null>(null);

export function PageSearchProvider({
  children,
}: PropsWithChildren): ReactElement {
  const { search } = useLocation();
  const [, setParams] = useSearchParams();
  const latestRef = useRef(setParams);
  useLayoutEffect(() => {
    latestRef.current = setParams;
  });
  // React Router's setter navigates to `?query` from the current location and gives an updater the current query,
  // so calling the latest one keeps its meaning while the function the pages hold never changes.
  const stable = useCallback<SetURLSearchParams>(
    (next, options) => latestRef.current(next, options),
    [],
  );
  return (
    <PageSearchSetterContext.Provider value={stable}>
      <PageSearchContext.Provider value={search}>
        {children}
      </PageSearchContext.Provider>
    </PageSearchSetterContext.Provider>
  );
}

/**
 * The current `location.search`, re-rendering only when it changes. Outside the shell's provider (a page test that
 * renders a page under bare `Routes`) it falls back to `useLocation`; whether the provider is above a component never
 * changes during its life, so the two branches never swap hooks.
 */
export function usePageSearch(): string {
  const search = useContext(PageSearchContext);
  // eslint-disable-next-line react-hooks/rules-of-hooks, @eslint-react/rules-of-hooks -- see above: the branch is fixed for a component's lifetime
  return search ?? useLocation().search;
}

/** `useSearchParams` that does not re-render on a pathname-only change, such as a drawer opening over the page. */
export function usePageSearchParams(): readonly [
  URLSearchParams,
  SetURLSearchParams,
] {
  const setter = useContext(PageSearchSetterContext);
  const search = usePageSearch();
  const params = useMemo(() => new URLSearchParams(search), [search]);
  if (setter) return [params, setter];
  // eslint-disable-next-line react-hooks/rules-of-hooks, @eslint-react/rules-of-hooks -- see `usePageSearch`
  const [, fallback] = useSearchParams();
  return [params, fallback];
}

/** Only the setter of `usePageSearchParams`, for a caller that reads its query elsewhere (`useListLocation`). */
export function usePageSearchSetter(): SetURLSearchParams {
  const setter = useContext(PageSearchSetterContext);
  // eslint-disable-next-line react-hooks/rules-of-hooks, @eslint-react/rules-of-hooks -- see `usePageSearch`
  return setter ?? useSearchParams()[1];
}

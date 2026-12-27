import {
  GuestAuthentication,
  RequiredAuthentication,
  useAuthentication,
} from '@nocobase/app-plugin-authentication/client';
import { useApiClient } from '@nocobase/app-client';
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { useEffect, useMemo, type ReactElement } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router';

import { AppLayout } from '../layouts/app-layout.js';
import { RouteTreeProvider } from './route-context.js';
import { withSettingsShell } from './settings-shell.js';
import { filterRouteTree, matchRouteTree } from './route-navigation.js';
import { useCreateWarmup } from './create-warmup.js';
import { useFrequentScreens } from './frequent-screens.js';
import { useRecordWarmup } from './record-warmup.js';
import { prefetchRouteModules, useLinkPrefetch } from './route-modules.js';
import { renderRouteTree } from './route-tree.js';
import { StandalonePageLayout } from './standalone-page-layout.js';
import { SessionPreparation } from './session-preparation.js';
import { SettingsRedirect } from './settings-redirect.js';
import { withCreateAccess } from './create-access.js';
import { openRoutes } from './feature-routes.js';
import { FeaturesProvider } from './features-provider.js';
import { useFeatures } from '#lib/features';
import { SETTINGS_REDIRECTS } from '#lib/settings-redirects';
import { forgetAnswers } from '#lib/remembered-answers';
import { loadSavedSettings } from '#lib/saved-table-settings';
import { prefetchRemembered } from '#hooks/use-list-data';
import { clearReadAhead } from '#lib/read-ahead';
import { clearDrawerSettingsCache } from '#hooks/use-drawer-settings';
import { clearTableSettingsCache } from '#hooks/use-table-settings';

export interface AppRouterProps {
  readonly clientRoutes: readonly AppClientRegisteredRoute[];
}

function hasStandaloneRoutes(
  routes: readonly AppClientRegisteredRoute[],
): boolean {
  return routes.some(
    (route) =>
      route.layout === 'none' ||
      (route.children && hasStandaloneRoutes(route.children)),
  );
}

function RequiredPageLayout({
  routes,
}: {
  readonly routes: readonly AppClientRegisteredRoute[];
}): ReactElement {
  const { pathname } = useLocation();
  // Select the layout from the same route tree that renders the pages, preserving match priority across layouts.
  const standalone = matchRouteTree(routes, pathname)?.some(
    ({ route }) => route.componentLoader && route.layout === 'none',
  );
  // Pages without the application layout still know the route tree, so a child page can find its parent (`BackButton`).
  return standalone ? (
    <RouteTreeProvider routes={routes}>
      <StandalonePageLayout />
    </RouteTreeProvider>
  ) : (
    <AppLayout routes={routes} />
  );
}

export function AppRouter({ clientRoutes }: AppRouterProps): ReactElement {
  const { session } = useAuthentication();
  return (
    <FeaturesProvider userId={session?.user.id}>
      <AppRoutes clientRoutes={clientRoutes} />
    </FeaturesProvider>
  );
}

function AppRoutes({ clientRoutes }: AppRouterProps): ReactElement {
  // Application change (.agents/rules/features.md): what is switched off has no route here.
  const { answer } = useFeatures();
  const offered = useMemo(
    () => openRoutes(clientRoutes, answer.disabled),
    [clientRoutes, answer],
  );
  const routeGroups = useMemo(() => {
    // Settings pages render in the same shell, under the application's own Settings group.
    const routes = withSettingsShell(withCreateAccess(offered));
    const required = filterRouteTree(
      routes,
      (route) => route.auth === 'required',
    );
    return {
      guest: routes.filter((route) => route.auth === 'guest'),
      optional: routes.filter((route) => route.auth === 'optional'),
      required,
      hasStandalone: hasStandaloneRoutes(required),
    };
  }, [offered]);

  const { session } = useAuthentication();
  const signedIn = session !== null;
  // Application change (.agents/rules/performance.md, "Forbidden"): the elements of the routes keep their identity, and
  // nothing here reads the location. A new element on every address change re-rendered every page, so opening a drawer
  // drew the whole list behind it again.
  const trees = useMemo(
    () => ({
      required: renderRouteTree(routeGroups.required),
      guest: renderRouteTree(routeGroups.guest),
      optional: renderRouteTree(routeGroups.optional),
    }),
    [routeGroups],
  );
  // What pages remembered belongs to the person who was signed in.
  const userId = session?.user.id;
  // Every saved column and drawer setting once, so no record or list waits for its own.
  const api = useApiClient();
  useEffect(() => {
    if (!userId) return;
    void loadSavedSettings(api);
    // The units are named on almost every record and rarely change: read once a session, kept for the first paint
    // (they were read again with every record, 2026-12-26). Warehouses, operations and workstations are the same on
    // records of goods and production; only those this person may view are asked.
    const request = new AbortController();
    void prefetchRemembered(
      api,
      'documents/uom/records?limit=200',
      request.signal,
    );
    const idle = window.setTimeout(() => {
      void api
        .request<{ data: readonly { key: string }[] }>({
          path: 'documents',
          signal: request.signal,
        })
        .then(({ data }) => {
          for (const type of ['warehouse', 'operation', 'workstation'])
            if (data.some((found) => found.key === type))
              void prefetchRemembered(
                api,
                `documents/${type}/records?limit=200`,
                request.signal,
              );
        })
        .catch(() => undefined);
    }, 1500);
    return () => {
      window.clearTimeout(idle);
      request.abort();
    };
  }, [api, userId]);
  useEffect(
    () => () => {
      forgetAnswers();
      clearReadAhead();
      clearTableSettingsCache();
      clearDrawerSettingsCache();
    },
    [userId],
  );

  return (
    <>
      <RouteWarmups
        routes={routeGroups.required}
        signedIn={signedIn}
        userId={userId}
      />
      <Routes>
        <Route
          element={
            <RequiredAuthentication>
              <SessionPreparation>
                <Outlet />
              </SessionPreparation>
            </RequiredAuthentication>
          }
        >
          <Route
            element={
              routeGroups.hasStandalone ? (
                <RequiredPageLayout routes={routeGroups.required} />
              ) : (
                <AppLayout routes={routeGroups.required} />
              )
            }
          >
            {trees.required}
          </Route>
        </Route>

        <Route
          element={
            <GuestAuthentication>
              <Outlet />
            </GuestAuthentication>
          }
        >
          <Route element={<StandalonePageLayout />}>{trees.guest}</Route>
        </Route>

        <Route element={<StandalonePageLayout />}>{trees.optional}</Route>

        {/* Settings pages moved under `/settings` keep their former URLs (`#lib/settings-redirects`). */}
        {clientRoutes.some((route) => route.surface === 'systemSettings') &&
          SETTINGS_REDIRECTS.map(([from]) => (
            // `/users/*` also matches `/users` itself.
            <Route
              key={from}
              path={`${from}/*`}
              element={<SettingsRedirect />}
            />
          ))}

        <Route path='*' element={<Navigate to='/' replace />} />
      </Routes>
    </>
  );
}

/**
 * Application change (docs/design/perf-server.md, "Đợt 4"): once the session is known, the modules of the pages the
 * address names start loading, beside the permissions, not after them and their parents are drawn. In a component of
 * its own, because it follows the location (see the route elements above).
 */
function RouteWarmups({
  routes,
  signedIn,
  userId,
}: {
  readonly routes: readonly AppClientRegisteredRoute[];
  readonly signedIn: boolean;
  readonly userId: string | undefined;
}): null {
  const { pathname } = useLocation();
  useEffect(() => {
    if (signedIn) prefetchRouteModules(routes, pathname);
  }, [signedIn, pathname, routes]);
  useLinkPrefetch(routes, signedIn);
  useCreateWarmup(routes, pathname, signedIn);
  useRecordWarmup(routes, pathname, signedIn);
  useFrequentScreens(routes, pathname, userId);
  return null;
}

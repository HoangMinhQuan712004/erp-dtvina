import {
  GuestAuthentication,
  RequiredAuthentication,
  useAuthentication,
} from '@nocobase/app-plugin-authentication/client';
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { useEffect, useMemo, type ReactElement } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router';

import { AppLayout } from '../layouts/app-layout.js';
import { RouteTreeProvider } from './route-context.js';
import { withSettingsShell } from './settings-shell.js';
import { filterRouteTree, matchRouteTree } from './route-navigation.js';
import { useCreateWarmup } from './create-warmup.js';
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

  // Application change (docs/design/perf-server.md, "Đợt 4"): once the session is known, the modules of the pages the
  // address names start loading, beside the permissions, not after them and their parents are drawn.
  const { session } = useAuthentication();
  const { pathname } = useLocation();
  const signedIn = session !== null;
  useEffect(() => {
    if (signedIn) prefetchRouteModules(routeGroups.required, pathname);
  }, [signedIn, pathname, routeGroups]);
  useLinkPrefetch(routeGroups.required, signedIn);
  useCreateWarmup(routeGroups.required, pathname, signedIn);
  // What pages remembered belongs to the person who was signed in.
  const userId = session?.user.id;
  useEffect(() => forgetAnswers, [userId]);

  return (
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
          {renderRouteTree(routeGroups.required)}
        </Route>
      </Route>

      <Route
        element={
          <GuestAuthentication>
            <Outlet />
          </GuestAuthentication>
        }
      >
        <Route element={<StandalonePageLayout />}>
          {renderRouteTree(routeGroups.guest)}
        </Route>
      </Route>

      <Route element={<StandalonePageLayout />}>
        {renderRouteTree(routeGroups.optional)}
      </Route>

      {/* Settings pages moved under `/settings` keep their former URLs (`#lib/settings-redirects`). */}
      {clientRoutes.some((route) => route.surface === 'systemSettings') &&
        SETTINGS_REDIRECTS.map(([from]) => (
          // `/users/*` also matches `/users` itself.
          <Route key={from} path={`${from}/*`} element={<SettingsRedirect />} />
        ))}

      <Route path='*' element={<Navigate to='/' replace />} />
    </Routes>
  );
}

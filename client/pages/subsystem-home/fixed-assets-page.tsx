import type { ReactElement } from 'react';
import { Navigate, useMatch, useOutlet } from 'react-router';

import { useFeatureOff } from '#lib/features';

import { useRouteAccess } from '../../routing/route-context.js';
import { AssetsBoard } from './assets-board.js';
import { SubsystemHomePage } from './home.js';
import { useHomeAway, useSubsystemMenu } from './menu.js';

/** The route of Tài sản: its overview at its own address, the page below it otherwise (like `CatalogModulePage`). */
export function FixedAssetsPage(): ReactElement {
  const atHome = useMatch('/fixed-assets') !== null;
  const child = useOutlet();
  const short = useFeatureOff('fullEntry');
  const { loading } = useRouteAccess();
  const menu = useSubsystemMenu();
  const away = useHomeAway('fixedAssets');
  if (!atHome) return <>{child}</>;
  if (away) return <Navigate to={away} replace />;
  // Someone whose roles open nothing of Tài sản gets the page that says so, not a board of noughts.
  return short && (loading || menu('fixedAssets')) ? (
    <AssetsBoard />
  ) : (
    <SubsystemHomePage />
  );
}

import type { ReactElement } from 'react';
import { Navigate, useLocation } from 'react-router';

import { findRoute } from '../../../layouts/module-navigation.js';
import {
  useRouteAccess,
  useRouteTree,
} from '../../../routing/route-context.js';
import { routeKey } from '../../../routing/route-navigation.js';
import { GeneralSettingsPage } from './page.js';

/**
 * The number settings are the "Cách hiện số" group of the company's page (docs/design/cai-dat-gon.md, "Công ty"), so
 * this address forwards there. Someone who may open these and not the company keeps this page.
 */
export default function GeneralSystemSettings(): ReactElement | null {
  const routes = useRouteTree();
  const { denied, loading } = useRouteAccess();
  const {
    search,
    hash,
    state: rawState,
  } = useLocation() as { search: string; hash: string; state: unknown };
  const state: unknown = rawState;
  const company = findRoute(routes, 'accountingCompany');
  if (loading) return null;
  if (company && !denied.has(routeKey(company)))
    return (
      <Navigate
        replace
        to={{ pathname: company.path, search, hash }}
        state={state}
      />
    );
  return <GeneralSettingsPage group='system' />;
}

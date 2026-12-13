import type { ReactElement } from 'react';
import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router';

/**
 * The address of the flow editor (`flows/new`, `flows/:flowId`). The list that used to live here is the "Ai duyệt" block
 * of a type's page (the design drawer), so the bare address goes there (docs/design/lam-lai-chung-tu.md, mục 2.1); the
 * route and its editors keep their names and their permission.
 */
export default function ProcessFlowsPage(): ReactElement {
  const location = useLocation();
  const [params] = useSearchParams();
  const bare = /\/process\/flows\/?$/u.test(location.pathname);
  if (bare) {
    const type = params.get('type');
    return (
      <Navigate
        replace
        to={`../definitions${type ? `/${encodeURIComponent(type)}` : ''}`}
        relative='path'
      />
    );
  }
  return <Outlet context={{ reload: () => undefined }} />;
}

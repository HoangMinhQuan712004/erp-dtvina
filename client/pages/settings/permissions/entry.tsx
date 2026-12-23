/** Vai trò: cards, or the table of levels ("So sánh"), one role's page with `fullEntry` off, else (and for `?full=1`) the full page. */
import type { ReactElement } from 'react';
import { Outlet, useSearchParams } from 'react-router';

import { useFeatureOff } from '#lib/features';

import PermissionsPage from './index.js';
import RoleLevelsBoard from './levels-board.js';
import RolePage from './role-page/index.js';
import RoleCards from './roles-cards.js';

export default function RolesEntry(): ReactElement {
  const short = useFeatureOff('fullEntry');
  const [params] = useSearchParams();
  if (!short || params.get('full') === '1') return <PermissionsPage />;
  const role = params.get('role');
  // Keyed by the role: a draft never follows to another one.
  if (role)
    return (
      <>
        <RolePage key={role} roleKey={role} />
        <Outlet />
      </>
    );
  return params.get('view') === 'compare' ? (
    <RoleLevelsBoard />
  ) : (
    <>
      <RoleCards />
      <Outlet />
    </>
  );
}

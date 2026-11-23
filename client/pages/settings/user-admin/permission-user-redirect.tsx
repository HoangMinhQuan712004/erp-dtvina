import type { ReactElement } from 'react';
import { Navigate, useParams } from 'react-router';

/**
 * `settings/permissions/users/:userId`, kept for old links and stored page grants (access-redesign.md): Vai trò lost its
 * Người dùng tab, so the address opens the one profile at its Quyền tab, replacing the old entry in history.
 */
export default function PermissionUserRedirect(): ReactElement {
  const { userId = '' } = useParams();
  return (
    <Navigate
      replace
      to={{
        pathname: `/settings/users/${encodeURIComponent(userId)}`,
        search: '?userTab=access',
      }}
    />
  );
}

import type { ReactElement } from 'react';
import { Navigate, useLocation } from 'react-router';

/** "Thiết bị đăng nhập" is part of Bảo mật (25/12/2026): the old address forwards, with what it carried. */
export default function DevicesForward(): ReactElement {
  const { search } = useLocation();
  return <Navigate to={{ pathname: '/me/security', search }} replace />;
}

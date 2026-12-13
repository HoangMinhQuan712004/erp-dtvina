import type { ReactElement } from 'react';
import { Navigate, useLocation } from 'react-router';

/**
 * `/me/push-devices`, the old page "Thông báo trình duyệt". The browsers that receive push notices are now the "Nơi nhận"
 * block of Thông báo (storage/ui-workflow/vong-3/ca-nhan-v4/ghi-chu.md), so a saved link or a link from System settings
 * lands there. The browser steps themselves live in `use-push-devices.ts`.
 */
export default function PushDevicesForward(): ReactElement {
  const { search, hash } = useLocation();
  return (
    <Navigate replace to={{ pathname: '/me/notifications', search, hash }} />
  );
}

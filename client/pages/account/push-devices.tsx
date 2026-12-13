import type { ReactElement } from 'react';
import { Navigate, useLocation } from 'react-router';

/**
 * Route `/account/push-devices`, the old address of the person's browser notifications: the browsers are now the "Nơi nhận" block
 * of Thông báo in Personal settings (docs/design/cai-dat-gon.md, "Menu góc phải"; ca-nhan-v4).
 */
export default function PushDevicesForward(): ReactElement {
  const {
    search,
    hash,
    state: rawState,
  } = useLocation() as { search: string; hash: string; state: unknown };
  const state: unknown = rawState;
  return (
    <Navigate
      replace
      to={{ pathname: '/me/notifications', search, hash }}
      state={state}
    />
  );
}

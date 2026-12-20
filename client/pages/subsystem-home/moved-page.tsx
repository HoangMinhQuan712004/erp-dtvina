import type { ReactElement } from 'react';
import { Navigate, useLocation } from 'react-router';

/**
 * A page of Tài sản that stood under `/accounting/…` (docs/design/tai-san-khong-ke-toan.md, 3.1): the same address under
 * `/fixed-assets`, with the query and the record kept.
 */
export function MovedPage(): ReactElement {
  const { pathname, search, hash } = useLocation();
  return (
    <Navigate
      to={`${pathname.replace(/^\/accounting\//u, '/fixed-assets/')}${search}${hash}`}
      replace
    />
  );
}

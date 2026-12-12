import type { ReactElement } from 'react';
import { Navigate, useSearchParams } from 'react-router';

/**
 * The old address of "Luồng duyệt mới" (`/process/flows/new?type=`): a new case is a drawer over its type's page now
 * (docs/design/lam-lai-5-module.md), so a saved link or a bookmark goes there.
 */
export default function CaseRedirect(): ReactElement {
  const [params] = useSearchParams();
  const type = params.get('type');
  return (
    <Navigate
      replace
      relative='path'
      to={
        type
          ? `../../definitions/${encodeURIComponent(type)}/cases/new`
          : '../../definitions'
      }
    />
  );
}

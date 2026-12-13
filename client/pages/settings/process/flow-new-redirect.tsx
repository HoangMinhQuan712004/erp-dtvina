import type { ReactElement } from 'react';
import { Navigate, useSearchParams } from 'react-router';

/** The old address of "Thêm trường hợp" (`flows/new?type=`): a new case is a lane in the type's design drawer now. */
export default function FlowNewRedirect(): ReactElement {
  const [params] = useSearchParams();
  const type = params.get('type');
  return (
    <Navigate
      replace
      relative='path'
      to={
        type
          ? `../../definitions/${encodeURIComponent(type)}`
          : '../../definitions'
      }
    />
  );
}

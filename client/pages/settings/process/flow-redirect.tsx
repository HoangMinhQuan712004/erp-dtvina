import { lazy, Suspense, type ReactElement } from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router';

import { Loading } from '#components/loading';
import { useListData } from '#hooks/use-list-data';

import type { FlowDetail } from './flow-model.js';

const FlowEditor = lazy(() => import('./flow-editor.js'));

/**
 * The old address of a flow (`/process/flows/:flowId`). A flow is edited in its type's page now (steps in the chain, name
 * and condition in "Sửa trường hợp"), so the address goes there. With `?version=` it still opens the read-only view of a
 * saved version, which "Sửa trường hợp" links to.
 */
export default function FlowRedirect(): ReactElement {
  const { flowId = '' } = useParams();
  const [params] = useSearchParams();
  const asked = params.get('type');
  const hasVersion = params.get('version') !== null;
  const flow = useListData<{ data: FlowDetail }>(
    `approvals/flows/${encodeURIComponent(flowId)}`,
    { active: !hasVersion && !asked },
  );
  if (hasVersion)
    return (
      <Suspense fallback={<Loading />}>
        <FlowEditor />
      </Suspense>
    );
  const type = asked ?? flow.data?.data.type;
  if (!type)
    return flow.error ? (
      <Navigate replace relative='path' to='../../definitions' />
    ) : (
      <Loading />
    );
  return (
    <Navigate
      replace
      relative='path'
      to={`../../definitions/${encodeURIComponent(type)}`}
    />
  );
}

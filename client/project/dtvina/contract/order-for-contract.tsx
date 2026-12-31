import { useEffect, type ReactElement, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import { CONTRACT_PARAM, leaveNewOrder } from './new-order.js';

/** Around the core's form of a new order (`../routes.ts`): remembers which contract it is made for. */
export function OrderForContract({
  children,
}: {
  readonly children?: ReactNode;
}): ReactElement {
  const contractId = useSearchParams()[0].get(CONTRACT_PARAM) ?? '';
  useEffect(
    () => () => {
      if (contractId) leaveNewOrder(contractId);
    },
    [contractId],
  );
  return <>{children}</>;
}

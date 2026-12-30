import type { ReactElement, ReactNode } from 'react';
import {
  Navigate,
  useLocation,
  useParams,
  useSearchParams,
} from 'react-router';

import { Loading } from '#components/loading';
import { useListData } from '#hooks/use-list-data';

import { owedPath, type Owed } from './model.js';
import { COLLECT_PATH, PAYMENT } from './paths.js';

/**
 * The core's form of money in or out (`children`). A debt, a board and an old link name the voucher alone, and the core then reads
 * the customer off it, which is closed here: so who owes is asked of the slip and put in the address first.
 */
export function MoneyNew({
  side,
  children,
}: {
  readonly side: Owed['side'];
  readonly children?: ReactNode;
}): ReactElement | null {
  const [params] = useSearchParams();
  const location = useLocation();
  const collects = side === 'collect';
  const name = collects ? 'customer' : 'supplier';
  const invoice = params.get('invoice') ?? '';
  // Some screens of the core say `party`, as its other form of money does.
  const said = params.get('party') ?? '';
  const ready = Boolean(params.get(name)) || !(invoice || said);
  const read = useListData<{ data: Owed }>(
    owedPath(collects ? 'salesInvoice' : 'purchaseInvoice', invoice),
    { active: !ready && !said },
  );
  if (ready || read.error) return <>{children}</>;
  const party = said || read.data?.data.party;
  if (!party) return read.data ? <>{children}</> : null;
  const next = new URLSearchParams(params);
  next.delete('party');
  next.set(name, party);
  return (
    <Navigate
      replace
      to={{ pathname: location.pathname, search: `?${next.toString()}` }}
      state={location.state as unknown}
    />
  );
}

/** The page of a payment to a supplier (`children`): search and related papers send every payment here, a receipt too. */
export function PaymentOut({
  children,
}: {
  readonly children?: ReactNode;
}): ReactElement {
  const { id = '' } = useParams();
  const { search } = useLocation();
  const read = useListData<{ data: { readonly partyType?: unknown } }>(
    `documents/${PAYMENT}/records/${encodeURIComponent(id)}`,
  );
  if (!read.data && !read.error) return <Loading />;
  return read.data?.data.partyType === 'customer' ? (
    <Navigate
      replace
      to={{ pathname: `${COLLECT_PATH}/${encodeURIComponent(id)}`, search }}
    />
  ) : (
    <>{children}</>
  );
}

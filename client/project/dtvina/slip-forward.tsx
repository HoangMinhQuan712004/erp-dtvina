import { useTranslation } from '@nocobase/i18n/client';
import { FileQuestionIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Navigate, useLocation, useParams } from 'react-router';

import { EmptyState } from '#components/empty-state';
import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';
import { useListData } from '#hooks/use-list-data';

import { SLIP_PATHS, type SlipType } from './slip-paths.js';

/** The core vouchers a slip may stand for (`server/project/dtvina/goods/hidden.ts`). */
export type HiddenVoucher = 'purchaseInvoice' | 'salesInvoice' | 'stockEntry';

interface SlipOf {
  readonly type: SlipType;
  readonly id: string;
}

/** The slip of the voucher the address names: undefined while it is asked, null when there is none to open. */
function useSlipOf(type: HiddenVoucher): SlipOf | null | undefined {
  const { id = '' } = useParams();
  const read = useListData<{ data: SlipOf | null }>(
    `dtv/goods/slipOf?${new URLSearchParams({ type, id }).toString()}`,
  );
  return read.error ? null : read.data?.data;
}

const pathOf = (slip: SlipOf): string =>
  `${SLIP_PATHS[slip.type]}/${encodeURIComponent(slip.id)}`;

/**
 * Stands at the address of a closed paper: a debt, a report or an old link that still names the voucher the server wrote opens
 * the slip a person knows. An opening debt has no slip behind it, and says so.
 */
export function SlipForward({
  type,
}: {
  readonly type: HiddenVoucher;
}): ReactElement {
  const slip = useSlipOf(type);
  if (slip === undefined) return <Loading />;
  return slip ? (
    <Navigate replace to={pathOf(slip)} />
  ) : (
    <Nothing words='forward' />
  );
}

/** Sends an address of a closed list or create page to the slips' own, with what was asked for. */
export function SlipPage({
  type,
  at,
}: {
  readonly type: SlipType;
  readonly at: '' | '/new';
}): ReactElement {
  const { search } = useLocation();
  // A filter names columns of the closed paper, which a list of slips does not have.
  return (
    <Navigate replace to={`${SLIP_PATHS[type]}${at}${at ? search : ''}`} />
  );
}

/** At an address some screen still offers and DT Vina has no page for: said in plain words, not "page not found". */
export function NoPage(): ReactElement {
  return <Nothing words='noPage' />;
}

/** At the address of the report of prices paid: the page of the item the address names. */
export function PricesOfItem(): ReactElement {
  const item = new URLSearchParams(useLocation().search).get('item');
  return item ? (
    <Navigate replace to={`/stock/items/${encodeURIComponent(item)}`} />
  ) : (
    <NoPage />
  );
}

/** In the drawer of a debt entered from before the application. */
export function OpeningDebt(): ReactElement {
  return <Nothing words='opening' />;
}

function Nothing({
  words,
}: {
  readonly words: 'forward' | 'noPage' | 'opening';
}): ReactElement {
  const { t } = useTranslation();
  return (
    <PageContainer>
      <EmptyState
        icon={FileQuestionIcon}
        tone='teal'
        title={t(`dtvGoods.${words}.title`)}
        description={t(`dtvGoods.${words}.text`)}
      />
    </PageContainer>
  );
}

/** The page of a type that stays open (`children`): the slip in its place when the record was written for one. */
export function UnlessSlip({
  type,
  children,
}: {
  readonly type: HiddenVoucher;
  readonly children?: ReactNode;
}): ReactElement {
  const slip = useSlipOf(type);
  if (slip === undefined) return <Loading />;
  return slip ? <Navigate replace to={pathOf(slip)} /> : <>{children}</>;
}

import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Navigate, useSearchParams } from 'react-router';

import { DRAWER_WIDTH } from '#components/drawer-widths';
import { Loading } from '#components/loading';
import { RouteDrawer } from '#components/route-drawer';
import { useListData } from '#hooks/use-list-data';

import {
  ENTRY_KEY,
  orderOfSource,
  type TRANSFER_KEY,
} from '../../../pages/manufacturing/paper/model.js';
import { isMultiRecord } from '../../../pages/manufacturing/work-order/multi-model.js';
import { useWorkNext, waitsFor } from '../order/use-order-next.js';
import { ShopLacks } from './shop.js';
import { usePaperDrafts } from './use-paper-drafts.js';

/**
 * A new issue of material or new finished goods of a work order, asked for before the core's form (`children`) opens: a draft left
 * by a refusal is opened again instead of a second one, and finished goods of an order nothing was issued to get the reason in the
 * place of the form. Once the form is open it stays: the draft it saves is its own.
 */
export function PaperNew({
  type,
  children,
}: {
  readonly type: typeof ENTRY_KEY | typeof TRANSFER_KEY;
  readonly children?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const [opened, setOpened] = useState('');
  const entry = type === ENTRY_KEY;
  // A return or an extra issue (`kind`) is another paper than the plain one.
  const orderId = params.get('kind') ? '' : orderOfSource(params.get('source'));
  const { drafts, pending } = usePaperDrafts(type, orderId);
  const order = useListData<{
    data: Readonly<Record<string, unknown>>;
  }>(`documents/workOrder/records/${encodeURIComponent(orderId)}`, {
    active: orderId !== '',
  });
  const record = order.data?.data;
  const next = useWorkNext(entry ? orderId : '', record?.status);
  if (!orderId || opened === orderId || order.error) return <>{children}</>;
  if (pending || !record) return <Loading />;
  // Of an order of several goods a draft is for one of them, and this may be another.
  if (drafts.length && !(entry && isMultiRecord(record)))
    return <Navigate replace to={drafts[0].path} />;
  if (entry && next === undefined && waitsFor(record.status))
    return <Loading />;
  if (next?.held && next.issued?.none)
    return (
      <RouteDrawer
        title={t('manufacturingScreens.workOrder.create.entry')}
        className={DRAWER_WIDTH.invoice}
      >
        <div className='p-4'>
          <ShopLacks next={next} orderId={orderId} />
        </div>
      </RouteDrawer>
    );
  setOpened(orderId);
  return <>{children}</>;
}

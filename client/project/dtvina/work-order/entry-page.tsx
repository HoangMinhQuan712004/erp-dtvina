import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';
import { Navigate, useSearchParams } from 'react-router';

import { DRAWER_WIDTH } from '#components/drawer-widths';
import { Loading } from '#components/loading';
import { RouteDrawer } from '#components/route-drawer';
import { useListData } from '#hooks/use-list-data';

import { orderOfSource } from '../../../pages/manufacturing/paper/model.js';
import { useWorkNext, waitsFor } from '../order/use-order-next.js';
import { ShopLacks } from './shop.js';
import { useEntryDraft } from './use-entry-draft.js';

/**
 * "Nhập thành phẩm" of a work order (`children`, the core's form), asked for before it opens: a draft left by a refusal is opened
 * again instead of a second one, and without its material in the workshop the form is not opened at all.
 */
export function EntryNew({
  children,
}: {
  readonly children?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const orderId = orderOfSource(params.get('source'));
  const draft = useEntryDraft(orderId);
  const order = useListData<{ data: { status?: unknown } }>(
    `documents/workOrder/records/${encodeURIComponent(orderId)}`,
    { active: orderId !== '' },
  );
  const status = order.data?.data.status;
  const next = useWorkNext(orderId, status);
  if (!orderId || order.error) return <>{children}</>;
  if (draft.pending || !order.data) return <Loading />;
  if (draft.path) return <Navigate replace to={draft.path} />;
  if (next === undefined && waitsFor(status)) return <Loading />;
  if (!next?.held) return <>{children}</>;
  const title = t('manufacturingScreens.workOrder.create.entry');
  return (
    <RouteDrawer title={title} className={DRAWER_WIDTH.invoice}>
      <div className='p-4'>
        <ShopLacks next={next} orderId={orderId} />
      </div>
    </RouteDrawer>
  );
}

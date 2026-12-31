import { useTranslation } from '@nocobase/i18n/client';
import { Fragment, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import type { OrderRef } from '../../../../server/project/dtvina/plan/read.js';

export const LINK =
  'font-medium text-primary underline-offset-4 hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center';

/** A paper by its number, a link where the person may open it. */
export function PaperLink({
  to,
  children,
}: {
  /** Left out for a paper the person may not open. */
  readonly to: string | undefined;
  readonly children: ReactNode;
}): ReactElement {
  return to ? (
    <Link to={to} className={LINK}>
      {children}
    </Link>
  ) : (
    <span className='text-muted-foreground'>{children}</span>
  );
}

/** The orders something is made for, each with its customer; "Làm cho kho" for none. */
export function OrdersCell({
  orders,
}: {
  readonly orders: readonly OrderRef[];
}): ReactElement {
  const { t } = useTranslation();
  if (!orders.length)
    return (
      <span className='text-muted-foreground'>{t('dtvPlan.forStock')}</span>
    );
  return (
    <span className='grid gap-0.5'>
      {orders.map((order, index) => (
        <Fragment key={order.id ?? index}>
          <span>
            <PaperLink
              to={
                order.id
                  ? `/sales/orders/${encodeURIComponent(order.id)}`
                  : undefined
              }
            >
              {order.number ?? t('dtvPlan.someOrder')}
            </PaperLink>
          </span>
          {order.customerName ? (
            <span className='text-13 break-words text-muted-foreground'>
              {order.customerName}
            </span>
          ) : null}
        </Fragment>
      ))}
    </span>
  );
}

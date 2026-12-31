import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import type { Beyond } from '../../../../server/project/dtvina/order/next.js';
import { formatAmount } from '../../../pages/catalogs/form-model.js';
import { WORK_ORDER_PATH } from '../../../pages/manufacturing/work-order/model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { LINK, PaperLink } from './refs.js';

/**
 * Why a line still short of goods has no "Lên lệnh": its work orders bring all that was ordered, and the core takes no more of them
 * for it. Says which they are, what may have happened to the goods, and the way out: an order that names no sales order.
 */
export function BeyondNote({
  beyond,
  itemId,
  uom,
}: {
  readonly beyond: Beyond;
  readonly itemId: string;
  readonly uom: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const canMake = useDocumentCan('workOrder', 'create').can;
  const said = {
    qty: formatAmount(String(beyond.qty), i18n.language),
    uom: uom.toLocaleLowerCase(),
  };
  return (
    <span
      data-slot='dtv-beyond'
      className='grid gap-0.5 text-13 font-normal text-pretty'
    >
      <b className='text-tone-amber-foreground'>
        {t('dtvPlan.beyond.why', said)}
      </b>
      <span>
        {beyond.works.map(({ id, number }, index) => (
          <span key={id ?? index}>
            {index ? ', ' : ''}
            <PaperLink
              to={
                id ? `${WORK_ORDER_PATH}/${encodeURIComponent(id)}` : undefined
              }
            >
              {number ?? t('dtvPlan.lines.someWork')}
            </PaperLink>
          </span>
        ))}
      </span>
      <span className='text-muted-foreground'>{t('dtvPlan.beyond.todo')}</span>
      {canMake ? (
        <Link
          to={`${WORK_ORDER_PATH}/new?${new URLSearchParams({ itemId, qty: String(beyond.qty) }).toString()}`}
          className={LINK}
        >
          {t('dtvPlan.beyond.make', said)}
        </Link>
      ) : null}
    </span>
  );
}

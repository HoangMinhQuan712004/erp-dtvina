import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import type { RecordPageBundle } from '#components/record-page/model';
import { StatusBadge } from '#components/status-badge';
import { useFeatureOff } from '#lib/features';

import { ORDER_PATH, RECEIPT_PATH } from './config.js';
import { relatedDocuments } from './model.js';

const PATHS: Readonly<Record<string, string>> = {
  purchaseOrder: ORDER_PATH,
  purchaseReceipt: RECEIPT_PATH,
  purchaseInvoice: '/purchasing/purchase-invoices',
  paymentEntry: '/accounting/payment-entries',
};

export function PurchaseLinksTab({
  bundle,
}: {
  readonly bundle: RecordPageBundle;
}): ReactElement {
  const { t } = useTranslation();
  const noAccounting = useFeatureOff('accounting');
  const items = relatedDocuments(bundle);
  if (!items.length)
    return (
      <p className='py-6 text-center text-13 text-muted-foreground'>
        {t('purchasingScreens.links.empty')}
      </p>
    );
  return (
    <ul className='divide-y' data-slot='purchase-links'>
      {items.map((item) => {
        const path =
          item.forbidden || (noAccounting && item.type === 'paymentEntry')
            ? undefined
            : PATHS[item.type];
        const number = item.number ?? '';
        return (
          <li
            key={`${item.type}:${item.id}`}
            className='flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-2 text-13'
          >
            <span className='text-muted-foreground'>
              {t(item.typeTitle, { defaultValue: item.typeTitle })}
            </span>
            {path && item.id ? (
              <Link
                to={`${path}/${encodeURIComponent(item.id)}`}
                className='font-medium text-primary underline-offset-4 hover:underline'
              >
                {number}
              </Link>
            ) : (
              <span className='font-medium'>{number}</span>
            )}
            {item.status ? (
              <StatusBadge size='sm' className='ml-auto'>
                {t(`docs.statuses.${item.status}`, {
                  defaultValue: item.status,
                })}
              </StatusBadge>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

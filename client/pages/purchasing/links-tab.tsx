import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import type { RecordPageBundle } from '#components/record-page/model';
import { StatusBadge } from '#components/status-badge';
import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';

import { ORDER_PATH, RECEIPT_PATH } from './config.js';
import { useLandedEntry } from './landed/entry.js';
import { LANDED_PATH, statusOfRecord } from './landed/model.js';
import { relatedDocuments } from './model.js';
import { returnPath } from './return/model.js';

const PATHS: Readonly<Record<string, string>> = {
  materialRequest: '/purchasing/material-requests',
  stockEntry: '/stock/entries',
  requestForQuotation: '/purchasing/rfqs',
  supplierQuotation: '/purchasing/quotations',
  purchaseOrder: ORDER_PATH,
  purchaseReceipt: RECEIPT_PATH,
  purchaseInvoice: '/purchasing/purchase-invoices',
  paymentEntry: '/accounting/payment-entries',
};

type Returned = {
  readonly id: string;
  readonly type: 'purchaseReceipt' | 'purchaseInvoice';
  readonly number: string | null;
  readonly status: string;
};

/**
 * The returns made from a receipt or an invoice, or of goods bought on an order. A return is not a link of the document
 * chain, so it is asked for.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function useReturnsOf(id: string): readonly Returned[] {
  const off = useFeatureOff('purchaseReturns');
  const found = useListData<{ data: { rows: readonly Returned[] } }>(
    `purchasing/returns?${new URLSearchParams({ of: id, includeCancelled: 'true', pageSize: '200' }).toString()}`,
    {
      active: !off && Boolean(id),
      scopes: ['documents/purchaseReceipt', 'documents/purchaseInvoice'],
    },
  );
  return found.data?.data.rows ?? [];
}

export function PurchaseLinksTab({
  bundle,
}: {
  readonly bundle: RecordPageBundle;
}): ReactElement {
  const { t } = useTranslation();
  const noAccounting = useFeatureOff('accounting');
  const returns = useReturnsOf(String(bundle.record.id ?? ''));
  const related = relatedDocuments(bundle);
  // The vouchers that shared a buying cost into this receipt or invoice: the voucher's own tab names them back.
  const source =
    bundle.type.key === 'purchaseReceipt' ||
    bundle.type.key === 'purchaseInvoice'
      ? bundle.type.key
      : undefined;
  const vouchers =
    useLandedEntry(
      source ?? 'purchaseReceipt',
      String(bundle.record.id ?? ''),
      source !== undefined,
    )?.vouchers ?? [];
  if (!related.length && !returns.length && !vouchers.length)
    return (
      <p className='py-6 text-center text-13 text-muted-foreground'>
        {t('purchasingScreens.links.empty')}
      </p>
    );
  return (
    <dl className='divide-y' data-slot='purchase-links'>
      {vouchers.map((item) => (
        <div
          key={`landed:${item.id}`}
          className='flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-2 text-13'
        >
          <dt className='text-muted-foreground'>
            {t('purchasingLanded.kind')}
          </dt>
          <dd>
            <Link
              to={`${LANDED_PATH}/${encodeURIComponent(item.id)}`}
              className='font-medium text-primary underline-offset-4 hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
            >
              {item.number}
            </Link>
          </dd>
          <dd className='ml-auto'>
            <StatusBadge size='sm'>
              {t(`purchasingLanded.status.${statusOfRecord(item.status)}`)}
            </StatusBadge>
          </dd>
        </div>
      ))}
      {returns.map((item) => (
        <div
          key={`return:${item.id}`}
          className='flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-2 text-13'
        >
          <dt className='text-muted-foreground'>
            {t('purchasingReturns.kind')}
          </dt>
          <dd>
            <Link
              to={returnPath(item.type, item.id)}
              className='font-medium text-primary underline-offset-4 hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
            >
              {item.number}
            </Link>
          </dd>
          <dd className='ml-auto'>
            <StatusBadge size='sm'>
              {t(`purchasingReturns.status.${item.status}`)}
            </StatusBadge>
          </dd>
        </div>
      ))}
      {related.map((item) => {
        const path =
          item.forbidden || (noAccounting && item.type === 'paymentEntry')
            ? undefined
            : PATHS[item.type];
        const number = item.number ?? '';
        return (
          <div
            key={`${item.type}:${item.id}`}
            className='flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-2 text-13'
          >
            <dt className='text-muted-foreground'>
              {t(item.typeTitle, { defaultValue: item.typeTitle })}
            </dt>
            {path && item.id ? (
              <dd>
                <Link
                  to={`${path}/${encodeURIComponent(item.id)}`}
                  className='font-medium text-primary underline-offset-4 hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
                >
                  {number}
                </Link>
              </dd>
            ) : (
              <dd className='font-medium'>{number}</dd>
            )}
            {item.status ? (
              <dd className='ml-auto'>
                <StatusBadge size='sm'>
                  {t(`docs.statuses.${item.status}`, {
                    defaultValue: item.status,
                  })}
                </StatusBadge>
              </dd>
            ) : null}
          </div>
        );
      })}
    </dl>
  );
}

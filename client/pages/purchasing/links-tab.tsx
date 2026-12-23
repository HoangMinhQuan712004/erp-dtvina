import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import type { RecordPageBundle } from '#components/record-page/model';
import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';

import {
  LinkedDocuments,
  linkedRows,
  type LinkedRow,
} from '../catalogs/linked-documents.js';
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
  const rows: LinkedRow[] = [
    ...vouchers.map((item) => ({
      id: `landed:${item.id}`,
      kind: t('purchasingLanded.kind'),
      number: item.number ?? '',
      path: `${LANDED_PATH}/${encodeURIComponent(item.id)}`,
      status: t(`purchasingLanded.status.${statusOfRecord(item.status)}`),
    })),
    ...returns.map((item) => ({
      id: `return:${item.id}`,
      kind: t('purchasingReturns.kind'),
      number: item.number ?? '',
      path: returnPath(item.type, item.id),
      status: t(`purchasingReturns.status.${item.status}`),
    })),
    // Without Kế toán a payment has no page to open.
    ...linkedRows(
      related,
      noAccounting ? { ...PATHS, paymentEntry: '' } : PATHS,
      t,
    ),
  ];
  return (
    <LinkedDocuments
      rows={rows}
      empty={t('purchasingScreens.links.empty')}
      slot='purchase-links'
    />
  );
}

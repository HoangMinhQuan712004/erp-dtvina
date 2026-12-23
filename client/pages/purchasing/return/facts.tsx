import { Link } from 'react-router';

import type { DocMetaItem } from '#components/document-form';

import { RECEIPT_PATH } from '../config.js';
import { OrderLink } from '../receipt/fields.js';
import { INVOICE_PATH, type ReturnSource } from './model.js';

const LINK_CLASS =
  'font-medium text-primary underline-offset-4 hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5';

/** The head line of a return: who, from what, for which orders, from which warehouse. */
export function returnFacts(
  t: (key: string) => string,
  {
    type,
    supplierName,
    source,
    orders,
    warehouses,
  }: {
    readonly type: ReturnSource['type'];
    readonly supplierName: string | null;
    /** Absent: the form's "Trả từ" box already names the document. */
    readonly source?: { readonly id: string; readonly number: string | null };
    readonly orders: ReturnSource['orders'];
    readonly warehouses: readonly (string | null)[];
  },
): DocMetaItem[] {
  const path = type === 'purchaseReceipt' ? RECEIPT_PATH : INVOICE_PATH;
  const names = [...new Set(warehouses.flatMap((one) => one ?? []))];
  return [
    {
      key: 'supplier',
      label: t('purchasingScreens.supplier'),
      value: supplierName ?? '',
      strong: true,
    },
    ...(source
      ? [
          {
            key: 'source',
            label: t(`purchasingReturns.from.${type}`),
            value: (
              <Link
                to={`${path}/${encodeURIComponent(source.id)}`}
                className={LINK_CLASS}
              >
                {source.number}
              </Link>
            ),
          },
        ]
      : []),
    ...(orders.length
      ? [
          {
            key: 'order',
            label: t('purchasingScreens.receipt.order'),
            value: (
              <span className='inline-flex flex-wrap gap-x-2'>
                {orders.map((order) => (
                  <OrderLink
                    key={order.id}
                    id={order.id}
                    number={order.number ?? ''}
                  />
                ))}
              </span>
            ),
          },
        ]
      : []),
    ...(names.length
      ? [
          {
            key: 'warehouse',
            label: t('purchasingReturns.warehouse'),
            value: names.join(', '),
          },
        ]
      : []),
  ];
}

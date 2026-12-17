import type { ReactElement } from 'react';

import type { RecordPageBundle } from '#components/record-page/model';

import { ORDER_KEY, RECEIPT_KEY } from '../config.js';
import { PurchaseLinksTab } from '../links-tab.js';
import type { InvoiceGoods } from './goods-model.js';

/**
 * "Chứng từ" of a purchase invoice: the orders and receipts its rows name (the invoice type keeps no source chain) and the
 * payments made against it.
 */
export function InvoiceLinksTab({
  goods,
  bundle,
}: {
  readonly goods: InvoiceGoods | undefined;
  readonly bundle: RecordPageBundle;
}): ReactElement {
  const found = new Map<string, RecordPageBundle['related']['ancestors'][0]>();
  for (const line of goods?.lines ?? [])
    for (const [type, link, title] of [
      [ORDER_KEY, line.order, 'purchasingDocs.order.title'],
      [RECEIPT_KEY, line.receipt, 'purchasingDocs.receipt.title'],
    ] as const)
      if (link)
        found.set(`${type}:${link.id}`, {
          type,
          typeTitle: title,
          id: link.id,
          number: link.number,
        } as RecordPageBundle['related']['ancestors'][0]);
  return (
    <PurchaseLinksTab
      bundle={{
        ...bundle,
        related: {
          ...bundle.related,
          ancestors: [...found.values()],
        },
      }}
    />
  );
}

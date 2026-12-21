import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { useListData } from '#hooks/use-list-data';

interface Card {
  readonly id: string;
  readonly number?: string;
  readonly name?: string;
}

/**
 * K57d: under the lines of a receipt that took fixed assets in, the draft cards it made ("Đã tạo 2 thẻ nháp"), each a link to the
 * card. The cards are read by their `purchaseReceipt` (one request, filtered on the server); nothing is drawn for a receipt that made none.
 */
export function ReceiptAssetCards({
  receiptId,
  active,
}: {
  readonly receiptId: string;
  readonly active: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const filter = JSON.stringify([
    { field: 'purchaseReceipt', op: 'eq', value: receiptId },
  ]);
  const read = useListData<{ data: { items: Card[] } }>(
    `documents/asset/records?filter=${encodeURIComponent(filter)}&limit=50`,
    { active: active && Boolean(receiptId), scopes: ['documents/asset'] },
  );
  const cards = read.data?.data.items;
  if (!cards?.length) return null;
  return (
    <p
      data-slot='receipt-asset-cards'
      className='flex flex-wrap items-baseline gap-x-3 gap-y-1 text-13 text-muted-foreground'
    >
      <span>
        {t('accounting.assetStockLines.receiptCards', { count: cards.length })}
      </span>
      {cards.map((card) => (
        <Link
          key={card.id}
          to={`/accounting/assets/${encodeURIComponent(card.id)}`}
          className='font-medium text-primary underline-offset-2 hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
        >
          {card.number || card.name || card.id}
        </Link>
      ))}
    </p>
  );
}

import { useListData } from '#hooks/use-list-data';

const text = (value: unknown): string =>
  typeof value === 'string' ? value : '';

/** What a purchase invoice needs to know of the cards made from it: which row each one came from. */
export interface InvoiceCard {
  readonly id: string;
  readonly purchaseInvoiceItem: string;
}

/**
 * The cards a purchase invoice made (asset.json `purchase_invoice`, `purchase_invoice_item`), read from the card list. Only read while the
 * invoice is approved and has a row that buys an asset (`enabled`); the answer is read again when a card is made or changed.
 */
export function useInvoiceCards(
  invoiceId: string,
  enabled: boolean,
): {
  readonly cards: readonly InvoiceCard[] | undefined;
  readonly reload: () => void;
} {
  const filter = JSON.stringify([
    { field: 'purchaseInvoice', op: 'eq', value: invoiceId },
  ]);
  const read = useListData<{
    data: { items: readonly Record<string, unknown>[] };
  }>(`documents/asset/records?limit=200&filter=${encodeURIComponent(filter)}`, {
    active: enabled && Boolean(invoiceId),
    scopes: ['documents/asset'],
  });
  return {
    cards: read.data?.data.items.map((row) => ({
      id: text(row.id),
      purchaseInvoiceItem: text(row.purchaseInvoiceItem),
    })),
    reload: read.reload,
  };
}

/**
 * The rows of an approved invoice that buy an asset and have no card yet (`auto_make_assets` leaves one when a sequence or a location was
 * missing): what the "Tạo thẻ" button is for. A row the invoice does not name (a draft's) never counts.
 */
export function rowsWithoutCard(
  rows: readonly {
    readonly key: string;
    readonly values: Readonly<Record<string, string>>;
  }[],
  cards: readonly InvoiceCard[],
): readonly string[] {
  const made = new Set(cards.map((card) => card.purchaseInvoiceItem));
  return rows
    .filter((row) => row.values.isFixedAsset === 'true' && !made.has(row.key))
    .map((row) => row.key);
}

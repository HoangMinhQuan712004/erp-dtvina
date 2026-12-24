import type { DatabaseConnection } from '@nocobase/db';

import { readCompany } from '../accounting/company.js';
import type { AuditService } from '../audit/service.js';
import { getExchangeRate } from '../accounting/fx.js';
import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import type { DocumentCaller } from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import type { FeatureKey } from '../features/manifest.js';
import type { NumberingService } from '../numbering/service.js';
import type { PurchasingErrorReason } from './errors.js';

export type Row = Record<string, unknown>;

export interface PurchasingDeps {
  /** The root connection, for what is read before a write transaction opens. */
  readonly connection: () => DatabaseConnection;
  /** The parts of the software that are switched off, read through `tx`. */
  readonly closed: (
    tx: DatabaseConnection,
  ) => Promise<{ has(key: FeatureKey): boolean }>;
  /** Whether the person holds the role of this key. */
  readonly holdsRole: (userId: string, role: string) => Promise<boolean>;
  /** Whether the person's roles let them confirm documents of this type, whatever the record scope. */
  readonly canConfirm: (
    caller: DocumentCaller,
    type: string,
  ) => Promise<boolean>;
  /** The numbering of records, for a supplier a buying list makes (`buying-list.ts`); absent where nothing is numbered. */
  readonly numbering?: () => NumberingService;
  /** The audit trail, for the supplier a buying list makes or corrects (`buying-list.ts`); absent where nothing is audited. */
  readonly audit?: () => AuditService | undefined;
  /** How much of the identity group of the sheet and of the supplier the person has; absent where groups are not read. */
  readonly identityLevel?: (
    caller: DocumentCaller,
  ) => Promise<'edit' | 'view' | 'hidden'>;
}

export function refuse(
  reason: PurchasingErrorReason,
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never {
  throw new DocumentError(reason, message, field, undefined, metadata);
}

export const today = (): string =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });

export const lineField = (index: number, name: string): string =>
  `lines.items.${index}.${name}`;

export interface SupplierView {
  readonly id: string;
  readonly name: string;
  readonly active: boolean;
  readonly isFrozen: boolean;
  /** Orders and receipts are held: everything is on hold and the release day has not come. */
  readonly held: boolean;
  readonly currency: string | null;
  readonly taxCategory: string | null;
  readonly priceList: string | null;
  readonly paymentTerms: string | null;
}

export async function readSupplier(
  tx: DatabaseConnection,
  id: string,
): Promise<SupplierView> {
  const row = await tx.query
    .selectFrom('suppliers')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!row)
    throw new DocumentError(
      'INVALID_VALUE',
      'The supplier does not exist.',
      'supplier',
    );
  const groupId = text(row.supplierGroup);
  const group = groupId
    ? await tx.query
        .selectFrom('supplierGroups')
        .selectAll()
        .where('id', '=', groupId)
        .executeTakeFirst<Row>()
    : undefined;
  const release = dateText(row.releaseDate);
  return {
    id,
    name: text(row.name) ?? id,
    active: flag(row.active),
    isFrozen: flag(row.isFrozen),
    held:
      flag(row.onHold) &&
      (text(row.holdType) ?? 'all') === 'all' &&
      (!release || release >= today()),
    currency: text(row.defaultCurrency),
    taxCategory: text(row.taxCategory),
    priceList: text(row.defaultPriceList) ?? text(group?.defaultPriceList),
    paymentTerms: text(row.paymentTerms) ?? text(group?.paymentTerms),
  };
}

export function assertSupplierUsable(supplier: SupplierView): void {
  if (!supplier.active || supplier.isFrozen)
    throw new DocumentError(
      'INVALID_VALUE',
      `The supplier ${supplier.name} is not in use.`,
      'supplier',
    );
  if (supplier.held)
    refuse(
      'PURCHASING_PO_SUPPLIER_HOLD',
      `The supplier ${supplier.name} is on hold.`,
      'supplier',
      { supplier: supplier.name },
    );
}

/**
 * The currency and rate of a purchase document: what was typed, else the supplier's currency and the day's buying rate
 * (the rate the company's bank sells at). A foreign currency with no rate is refused.
 */
export async function currencyOf(
  tx: DatabaseConnection,
  input: {
    readonly currency: unknown;
    readonly conversionRate: unknown;
    readonly fallback: string | null;
    readonly date: string;
  },
): Promise<{ currency: string; conversionRate: number; company: string }> {
  const company = (await readCompany(tx)).defaultCurrency;
  const currency = text(input.currency) ?? input.fallback ?? company;
  if (currency === company) return { currency, conversionRate: 1, company };
  const typed = numberOf(input.conversionRate);
  const rate =
    typed > 0
      ? typed
      : await getExchangeRate(tx, currency, company, input.date, 'forBuying');
  if (!(rate > 0))
    refuse(
      'PURCHASING_PO_EXCHANGE_RATE',
      `There is no exchange rate from ${currency} to ${company} for ${input.date}.`,
      'conversionRate',
      { currency },
    );
  return { currency, conversionRate: rate, company };
}

export interface ItemView {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly itemGroup: string | null;
  readonly stockUom: string;
  readonly purchaseUom: string | null;
  readonly isStockItem: boolean;
  readonly isPurchaseItem: boolean;
  readonly defaultWarehouse: string | null;
  readonly hasBatchNo: boolean;
  /** K57d: the item is a fixed asset; a receipt takes it in as cards, not as stock. */
  readonly isFixedAsset: boolean;
}

export async function readItems(
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<Map<string, ItemView>> {
  const unique = [...new Set(ids)].filter(Boolean);
  if (!unique.length) return new Map();
  const rows = await tx.query
    .selectFrom('items')
    .selectAll()
    .where('id', 'in', unique)
    .execute<Row>();
  return new Map(
    rows.map((row) => [
      String(row.id),
      {
        id: String(row.id),
        name: text(row.name) ?? String(row.id),
        description: text(row.description),
        itemGroup: text(row.itemGroup),
        stockUom: String(row.uom),
        purchaseUom: text(row.purchaseUom),
        isStockItem: flag(row.isStockItem),
        isPurchaseItem: flag(row.isPurchaseItem),
        defaultWarehouse: text(row.defaultWarehouse),
        hasBatchNo: flag(row.hasBatchNo),
        isFixedAsset: flag(row.isFixedAsset),
      },
    ]),
  );
}

/** What this item cost per stock unit on its latest approved receipt, in company currency. */
export async function lastBaseRate(
  tx: DatabaseConnection,
  itemId: string,
): Promise<number | null> {
  const row = await tx.query
    .selectFrom('purchaseReceiptItems')
    .innerJoin(
      'purchaseReceipts',
      'purchaseReceipts.id',
      'purchaseReceiptItems.documentId',
    )
    .select([
      'purchaseReceiptItems.baseRate as baseRate',
      'purchaseReceiptItems.conversionFactor as conversionFactor',
    ])
    .where('purchaseReceiptItems.itemCode', '=', itemId)
    .where('purchaseReceipts.status', 'in', ['approved', 'active', 'completed'])
    .orderBy('purchaseReceipts.postingDate', 'desc')
    .orderBy('purchaseReceipts.createdAt', 'desc')
    .limit(1)
    .executeTakeFirst<Row>();
  if (!row) return null;
  const rate = numberOf(row.baseRate);
  return rate > 0
    ? roundTo(rate / (numberOf(row.conversionFactor) || 1), 9)
    : null;
}

/** {@link lastBaseRate} of many items in one read, by item; an item never received is left out. */
export async function lastBaseRates(
  tx: DatabaseConnection,
  itemIds: readonly string[],
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!itemIds.length) return out;
  const rows = await tx.query
    .selectFrom('purchaseReceiptItems')
    .innerJoin(
      'purchaseReceipts',
      'purchaseReceipts.id',
      'purchaseReceiptItems.documentId',
    )
    .select([
      'purchaseReceiptItems.itemCode as itemCode',
      'purchaseReceiptItems.baseRate as baseRate',
      'purchaseReceiptItems.conversionFactor as conversionFactor',
    ])
    .where('purchaseReceiptItems.itemCode', 'in', [...itemIds])
    .where('purchaseReceipts.status', 'in', ['approved', 'active', 'completed'])
    .orderBy('purchaseReceipts.postingDate', 'desc')
    .orderBy('purchaseReceipts.createdAt', 'desc')
    .execute<Row>();
  const seen = new Set<string>();
  for (const row of rows) {
    const item = String(row.itemCode);
    // The newest receipt of an item answers for it, with a price or without one.
    if (seen.has(item)) continue;
    seen.add(item);
    const rate = numberOf(row.baseRate);
    if (rate > 0)
      out.set(item, roundTo(rate / (numberOf(row.conversionFactor) || 1), 9));
  }
  return out;
}

import type { DatabaseConnection } from '@nocobase/db';

import { readCompany } from '../accounting/company.js';
import { getExchangeRate } from '../accounting/fx.js';
import { numberOf } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import type { AuditService } from '../audit/service.js';
import { DocumentError } from '../documents/values.js';
import type { FeatureKey } from '../features/manifest.js';
import type { SalesErrorReason } from './errors.js';

export type Row = Record<string, unknown>;

/** What the rules of the quotation and the order need from the application, read when they run (never at start). */
export interface SalesDeps {
  /** The root connection, for what is read before a write transaction opens. */
  readonly connection: () => DatabaseConnection;
  /** The parts of the software that are switched off, read through `tx`. */
  readonly closed: (
    tx: DatabaseConnection,
  ) => Promise<{ has(key: FeatureKey): boolean }>;
  /** Whether the person holds the role of this key. */
  readonly holdsRole: (userId: string, role: string) => Promise<boolean>;
  /** The people who hold the role of this key (the box of a customer over the limit names them). */
  readonly holders?: (role: string) => Promise<string[]>;
  readonly audit?: () => AuditService | undefined;
}

export function refuse(
  reason: SalesErrorReason,
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never {
  throw new DocumentError(reason, message, field, undefined, metadata);
}

/** A quotation replaced by "Báo giá lại" is not ordered, sent, lost or quoted again: its number points to the new one. */
export function refuseSuperseded(
  row: Readonly<Record<string, unknown>>,
  field?: string,
): never {
  const number = text(row.number) ?? '';
  const by = text(row.supersededByNumber) ?? '';
  refuse(
    'SALES_QUOTATION_SUPERSEDED',
    `The quotation ${number} is replaced by ${by}.`,
    field,
    { number, by },
  );
}

export const today = (): string =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });

export const lineField = (index: number, name: string): string =>
  `lines.items.${index}.${name}`;

/** The days a quotation stays valid when nobody says (quotation.json `valid_till` is set 30 days on by the form). */
export const QUOTATION_VALID_DAYS = 30;

export const addDays = (day: string, days: number): string => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

export interface CustomerView {
  readonly id: string;
  readonly name: string;
  readonly active: boolean;
  readonly isFrozen: boolean;
  readonly currency: string | null;
  readonly taxCategory: string | null;
  readonly priceList: string | null;
  readonly paymentTerms: string | null;
  readonly group: string | null;
  readonly address: string | null;
  readonly contactName: string | null;
  readonly email: string | null;
}

export async function readCustomer(
  tx: DatabaseConnection,
  id: string,
): Promise<CustomerView> {
  const row = await tx.query
    .selectFrom('customers')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!row)
    throw new DocumentError(
      'INVALID_VALUE',
      'The customer does not exist.',
      'customer',
    );
  const groupId = text(row.customerGroup);
  const group = groupId
    ? await tx.query
        .selectFrom('customerGroups')
        .selectAll()
        .where('id', '=', groupId)
        .executeTakeFirst<Row>()
    : undefined;
  return {
    id,
    name: text(row.name) ?? id,
    active: flag(row.active),
    isFrozen: flag(row.isFrozen),
    currency: text(row.defaultCurrency),
    taxCategory: text(row.taxCategory),
    priceList: text(row.defaultPriceList) ?? text(group?.defaultPriceList),
    paymentTerms: text(row.paymentTerms) ?? text(group?.paymentTerms),
    group: groupId,
    address: text(row.address),
    contactName: text(row.contactName),
    email: text(row.email),
  };
}

export function assertCustomerUsable(customer: CustomerView): void {
  if (!customer.active || customer.isFrozen)
    throw new DocumentError(
      'INVALID_VALUE',
      `The customer ${customer.name} is not in use.`,
      'customer',
    );
}

/**
 * The currency and rate of a sales document: what was typed, else the customer's currency and the day's selling rate (the rate the
 * company's bank buys at). A foreign currency with no rate is refused.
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
      : await getExchangeRate(tx, currency, company, input.date, 'forSelling');
  if (!(rate > 0))
    refuse(
      'SALES_EXCHANGE_RATE',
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
  readonly isStockItem: boolean;
  readonly isSalesItem: boolean;
  readonly defaultWarehouse: string | null;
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
        isStockItem: flag(row.isStockItem),
        isSalesItem: flag(row.isSalesItem),
        defaultWarehouse: text(row.defaultWarehouse),
      },
    ]),
  );
}

export { dateText };

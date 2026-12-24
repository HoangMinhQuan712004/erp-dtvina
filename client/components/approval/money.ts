import type { DocumentFieldInfo } from './model.js';

/** The names of the field that holds a document's amount; `server/approval/money.ts` reads the same ones. */
export const MONEY_FIELD_NAMES = [
  'amount',
  'totalAmount',
  'grandTotal',
  'total',
  'netTotal',
  // A payment voucher: what was paid, in the company's currency. Last, so an invoice still says its grand total.
  'basePaidAmount',
] as const;

/** Whether this field of a document is its amount. */
export function isMoneyField(field: DocumentFieldInfo): boolean {
  return (
    field.type === 'decimal' &&
    (MONEY_FIELD_NAMES as readonly string[]).includes(field.name)
  );
}

/** The field a document's amount is read from: the first of the names above that it has. */
export function moneyFieldAmong(
  fields: readonly DocumentFieldInfo[],
  held: (name: string) => boolean,
): DocumentFieldInfo | undefined {
  for (const name of MONEY_FIELD_NAMES) {
    const field = fields.find((item) => item.name === name);
    if (field && isMoneyField(field) && held(name)) return field;
  }
  return undefined;
}

/** An amount in the company's currency (dong), written "70.000.000 đ" as the app writes it everywhere. */
export function formatMoney(value: number, locale: string): string {
  return `${formatAmount(value, locale)} đ`;
}

/** The same amount inside a table, whose column already says it is money. */
export function formatAmount(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(
    value,
  );
}

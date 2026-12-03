import type { DocumentFieldInfo } from './model.js';

/** The names of the field that holds a document's amount; `server/approval/money.ts` reads the same ones. */
export const MONEY_FIELD_NAMES = [
  'amount',
  'totalAmount',
  'grandTotal',
  'total',
  'netTotal',
] as const;

/** Whether this field of a document is its amount. */
export function isMoneyField(field: DocumentFieldInfo): boolean {
  return (
    field.type === 'decimal' &&
    (MONEY_FIELD_NAMES as readonly string[]).includes(field.name)
  );
}

/** An amount in the company's currency (dong): "70.000.000 ₫" in Vietnamese, "₫70,000,000" in English. */
export function formatMoney(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(value);
}

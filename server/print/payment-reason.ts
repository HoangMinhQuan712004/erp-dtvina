import type { PrintLanguage } from './language.js';

type Values = Record<string, unknown>;

const text = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

/** What a row of the slip's references is, in the words of "Lý do chi" / "Lý do nộp". */
const PAID: Readonly<Record<string, readonly [vi: string, en: string]>> = {
  salesInvoice: ['hoá đơn', 'invoice'],
  purchaseInvoice: ['hoá đơn', 'invoice'],
  salesOrder: ['đơn', 'order'],
  purchaseOrder: ['đơn', 'order'],
};

/**
 * ERPNext writes a payment entry's remarks from what it pays when the person types none (`payment_entry.py set_remarks`):
 * the slip of such a voucher says which invoices or orders it pays. Only on the paper; the saved record keeps its empty box.
 * `data` is the print's data, its references already named by number (`readableIds`).
 */
export function paymentReason(data: Values, language: PrintLanguage): string {
  const type = (data.paymentType as { value?: unknown } | undefined)?.value;
  if (type !== 'pay' && type !== 'receive') return '';
  const paid = new Map<string, string[]>();
  for (const row of (data.references ?? []) as Values[]) {
    const kind = text(
      (row.referenceDoctype as { value?: unknown } | undefined)?.value,
    );
    const words = PAID[kind];
    const number = text(row.referenceName);
    if (!words || !number) continue;
    const word = words[language === 'vi-VN' ? 0 : 1];
    paid.set(word, [...(paid.get(word) ?? []), number]);
  }
  if (!paid.size) return '';
  const list = [...paid]
    .map(([word, numbers]) => `${word} ${numbers.join(', ')}`)
    .join('; ');
  return language === 'vi-VN'
    ? `${type === 'pay' ? 'Trả' : 'Thu'} tiền ${list}`
    : `${type === 'pay' ? 'Payment' : 'Receipt'} for ${list}`;
}

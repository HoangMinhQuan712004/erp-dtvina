import type { DocumentType } from '../documents/registry.js';

/**
 * The field that holds what a document costs, for the Inbox's amount chip and the total of a batch approval
 * (docs/design/inbox-redo.md, "Duyệt hàng loạt"). A document type does not declare one, so it is the first decimal field
 * with one of these names; a type without one has no amount. `client/components/approval/money.ts` reads the same names.
 */
export const MONEY_FIELD_NAMES = [
  'amount',
  'totalAmount',
  'grandTotal',
  'total',
  'netTotal',
  // A payment voucher: what was paid, in the company's currency. Last, so an invoice still says its grand total.
  'basePaidAmount',
] as const;

export function moneyFieldOf(type: DocumentType): string | null {
  for (const name of MONEY_FIELD_NAMES)
    if (type.fields[name]?.type === 'decimal') return name;
  return null;
}

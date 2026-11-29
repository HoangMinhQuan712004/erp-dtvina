/** Where a journal entry opens (its list's route, the entry as its drawer). */
export const JOURNAL_ROUTE_PATH = '/accounting/journal-entries';

/**
 * The filter that finds the journals of exchange gain or loss: the type the server gives them. Their date follows Accounts Settings
 * (the payment's or the invoice's), so the date is not part of it; the payment's number is in the remark, which the block matches.
 */
export function filterOf(): string {
  return JSON.stringify([
    { field: 'voucherType', op: 'eq', value: 'exchangeGainOrLoss' },
  ]);
}

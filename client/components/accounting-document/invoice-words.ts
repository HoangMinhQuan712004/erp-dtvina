type Translate = (
  key: string,
  options?: { readonly defaultValue?: string },
) => string;

/**
 * A sales invoice (a customer pays us) says "thu", "Đã thu", "Thu tiền"; a purchase invoice says "trả". Both read the same
 * `accountingInvoice.*` keys; a sales invoice reads `accountingInvoice.sale.*` first and falls back to the shared word.
 * The record of a sale carries `customer`, one of a purchase carries `supplier`.
 */
export const isSaleRecord = (
  record: Readonly<Record<string, unknown>> | undefined,
): boolean => Boolean(record) && 'customer' in (record ?? {}) && !('supplier' in (record ?? {}));

/** The words of an invoice: `key` is a path under `accountingInvoice` (`tabs.payments`, `totals.settled`). */
export function invoiceWord(t: Translate, sale: boolean, key: string): string {
  const shared = t(`accountingInvoice.${key}`);
  return sale
    ? t(`accountingInvoice.sale.${key}`, { defaultValue: shared })
    : shared;
}

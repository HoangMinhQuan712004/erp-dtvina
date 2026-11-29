/**
 * The locale key that names a document a payment settles ("Hoá đơn bán", "Hoá đơn bán trả hàng"). A return is a credit note
 * with a negative amount owed, so it is never called by the plain invoice's name (its amount is rightly negative; its name
 * must say why). Only the invoices have a return form; any other type keeps its own label.
 */
export function documentKindKey(type: string, isReturn: boolean): string {
  return isReturn && (type === 'salesInvoice' || type === 'purchaseInvoice')
    ? `accountingPayment.unreconcile.returnTypes.${type}`
    : `accountingPayment.unreconcile.types.${type}`;
}

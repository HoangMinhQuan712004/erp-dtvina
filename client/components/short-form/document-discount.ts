/**
 * The discount on the whole document, said in its totals: without it the lines add up to one figure and "Tiền hàng"
 * reads another. `goods` is the lines before it, `off` what it takes away.
 */
export function documentDiscount(source: {
  readonly total: unknown;
  readonly netTotal: unknown;
  readonly discountAmount: unknown;
  readonly percent: unknown;
  /** The document's tax rows: with tax included in the price the amount itself is what was taken off. */
  readonly taxes?: readonly { readonly includedInPrintRate?: unknown }[];
}): { goods: number; off: number; percent: number } | undefined {
  const amount = Number(source.discountAmount) || 0;
  if (!amount) return undefined;
  const goods = Number(source.total) || 0;
  const inclusive = (source.taxes ?? []).some(
    (row) => String(row.includedInPrintRate) === 'true',
  );
  const off = inclusive ? amount : goods - (Number(source.netTotal) || 0);
  if (Math.abs(off) < 1e-6) return undefined;
  return { goods, off, percent: Number(source.percent) || 0 };
}

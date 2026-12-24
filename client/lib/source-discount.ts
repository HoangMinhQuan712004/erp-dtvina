/**
 * The discount agreed on a source document, taken onto the invoice made from it: per line the price before it and the
 * discount, on the head the discount on the whole document (ERPNext maps both).
 */
export interface SourceLineDiscount {
  readonly priceListRate?: number;
  readonly discountPercentage?: number;
  readonly discountAmount?: number;
}

export interface SourceHeadDiscount {
  readonly applyDiscountOn?: string | null;
  readonly additionalDiscountPercentage?: number;
  readonly discountAmount?: number;
}

export function lineDiscount(
  line: SourceLineDiscount,
): Record<string, string> {
  const { priceListRate, discountPercentage, discountAmount } = line;
  if (!priceListRate || (!discountPercentage && !discountAmount)) return {};
  return {
    priceListRate: String(priceListRate),
    ...(discountPercentage
      ? { discountPercentage: String(discountPercentage) }
      : { discountAmount: String(discountAmount) }),
  };
}

/** Nothing where the invoice already holds a discount of its own. */
export function headDiscount(
  held: Readonly<Record<string, string | undefined>>,
  source: SourceHeadDiscount | undefined,
): Record<string, string> {
  if (Number(held.additionalDiscountPercentage) || Number(held.discountAmount))
    return {};
  const percent = source?.additionalDiscountPercentage;
  const amount = source?.discountAmount;
  if (!percent && !amount) return {};
  return {
    ...(source?.applyDiscountOn
      ? { applyDiscountOn: source.applyDiscountOn }
      : {}),
    ...(percent
      ? { additionalDiscountPercentage: String(percent) }
      : { discountAmount: String(amount) }),
  };
}

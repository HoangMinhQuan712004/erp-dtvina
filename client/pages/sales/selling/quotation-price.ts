import { numberOf } from '../../purchasing/model.js';

type Values = Readonly<Record<string, string>>;

/**
 * "Đơn giá" and "CK (%)" as columns of one line, kept the way the server reads them (`calculate_item_rate`): a discount only
 * exists against `priceListRate`, and a `rate` that is not exactly the discounted price drops it. So a typed discount keeps the
 * price it is taken off as `priceListRate` and leaves `rate` empty, and both the screen and the server work the net price out.
 */
export function withDiscount(values: Values, typed: string): Values {
  // What the discount is taken off: the price before an earlier discount, else the price the row shows.
  const base =
    numberOf(values.discountPercentage) > 0
      ? values.priceListRate
      : values.rate || values.priceListRate;
  return {
    ...values,
    discountPercentage: numberOf(typed) > 0 ? typed : '',
    discountAmount: '',
    priceListRate: base ?? '',
    // With no price yet there is nothing to take off: the server applies it to the price list's price.
    rate: base ? '' : (values.rate ?? ''),
  };
}

/**
 * A typed price. With a discount on the row the price typed is the one before it (chủ dự án 2026-12-22: "Đơn giá" is always the
 * price before "CK (%)"), so the discount stays. Without one it is the net price.
 */
export function withPrice(values: Values, typed: string): Values {
  return numberOf(values.discountPercentage) > 0
    ? { ...values, priceListRate: typed, rate: '', discountAmount: '' }
    : { ...values, rate: typed, discountPercentage: '', discountAmount: '' };
}

/** What "Đơn giá" shows: with a discount the price before it, else the net price (the price list's while none was typed). */
export const boxPrice = (values: Values): string =>
  numberOf(values.discountPercentage) > 0
    ? (values.priceListRate ?? '')
    : values.rate || values.priceListRate || '';

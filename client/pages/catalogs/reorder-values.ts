type Values = Readonly<Record<string, string>>;

const round9 = (value: number): number => Math.round(value * 1e9) / 1e9;

/** A row from before the maximum (a quantity each time) reads as its minimum plus that quantity. */
export function maxShown(values: Values): string {
  if (values.maxLevel !== undefined && values.maxLevel !== '')
    return values.maxLevel;
  const qty = Number(values.reorderQty || 0);
  if (!(qty > 0)) return '';
  const sum = round9(Number(values.reorderLevel || 0) + qty);
  return Number.isFinite(sum) ? String(sum) : '';
}

/** The same row with the maximum it shows written down, which the save keeps instead of the quantity. */
export const withMax = (values: Values): Values =>
  Number(values.reorderQty || 0) > 0
    ? { ...values, maxLevel: maxShown(values), reorderQty: '' }
    : values;

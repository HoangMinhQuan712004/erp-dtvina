import type { EntryPurpose } from '../voucher-config.js';

interface CatalogRow {
  readonly id: string;
  readonly [field: string]: unknown;
}

const flag = (value: unknown): boolean => value === true || value === 'true' || value === 1;

export const isTransit = (type: Readonly<Record<string, unknown>> | undefined): boolean =>
  flag(type?.addToTransit);

/**
 * The entry type of the choices of the short form, found by what a type does and never by its name: a purpose, whether the
 * goods go on the road, whether they are thrown away. '' when the company has none.
 */
export function entryTypeFor(
  rows: readonly CatalogRow[],
  purpose: EntryPurpose,
  want: { readonly transit: boolean; readonly disposal: boolean },
): string {
  const found = rows.find(
    (row) =>
      row.purpose === purpose &&
      flag(row.addToTransit) === want.transit &&
      flag(row.isDisposal) === want.disposal,
  );
  return found?.id ?? '';
}

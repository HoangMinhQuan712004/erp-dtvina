import { textOf, type LineDraft } from '../../pages/catalogs/form-model.js';

/**
 * The preview of the server's `withItemTaxRows`: the accounts (marks) that only a line's own tax names get a row at 0 %,
 * as ERPNext adds them, so the estimate shows the money the save will have.
 */
export function withItemTaxRows(
  own: readonly LineDraft[],
  itemTemplates: Readonly<
    Record<
      string,
      readonly {
        readonly taxType: string;
        readonly notApplicable?: boolean;
      }[]
    >
  >,
  used: readonly string[],
  add: boolean,
): readonly LineDraft[] {
  if (!add) return own;
  const accounts = new Set(own.map((row) => row.values.accountHead));
  const added: LineDraft[] = [];
  for (const id of new Set(used.filter(Boolean)))
    for (const row of itemTemplates[id] ?? []) {
      if (!row.taxType || row.notApplicable || accounts.has(row.taxType))
        continue;
      accounts.add(row.taxType);
      added.push({
        key: `item-tax-${row.taxType}`,
        values: {
          chargeType: 'onNetTotal',
          accountHead: row.taxType,
          rate: textOf(0),
          category: 'total',
          addDeductTax: 'add',
          setByItemTaxTemplate: 'true',
        },
      });
    }
  return added.length ? [...own, ...added] : own;
}

/** A stored row the save adds by itself: the preview derives it from the lines again. */
export function addedByItemTax(row: LineDraft): boolean {
  return ['true', '1'].includes(String(row.values.setByItemTaxTemplate ?? ''));
}

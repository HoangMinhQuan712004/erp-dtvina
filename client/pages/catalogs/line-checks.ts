import type { CatalogDraft, FormProblems, LineDraft } from './form-model.js';

const isBlankLine = (line: LineDraft): boolean =>
  Object.values(line.values).every((value) => !value.trim());

/**
 * What a form can tell about a whole line table before asking the server, ported from the checks ERPNext makes on the
 * document (the server makes them again and is the one that decides): the shares of a payment terms template add to 100
 * (payment_terms_template.py 33 to 39), no term repeats (48 to 56), a tax row refers only to an earlier row (taxes.py 286
 * to 309) and is included in the price only where it can be (345 to 370), a tax rate list has a row and names an account
 * once (item_tax_template.py 44 to 83). A problem about the table as a whole stands at `lines.<table>`, one about a cell at
 * `lines.<table>.<row>.<field>`; rows are counted on screen.
 */
export function lineChecks(
  catalog: string,
  table: string,
  draft: CatalogDraft,
): FormProblems {
  const rows = draft.lines[table] ?? [];
  const filled = rows.filter((row) => !isBlankLine(row)).length;
  const problems: Record<string, FormProblems[string]> = {};
  const noRows = () => {
    if (!filled) problems[`lines.${table}`] = { key: 'catalogs.errors.noRows' };
  };

  if (catalog === 'paymentTermsTemplate' && table === 'terms') {
    noRows();
    if (!filled) return problems;
    const total = rows.reduce(
      (sum, row) =>
        sum +
        (isBlankLine(row) ? 0 : Number(row.values.invoicePortion || 0) || 0),
      0,
    );
    if (Math.round(total * 100) !== 10000)
      problems[`lines.${table}`] = {
        key: 'catalogs.errors.portionTotal',
        values: { total: Math.round(total * 100) / 100 },
      };
    const seen = new Map<string, number>();
    rows.forEach((row, index) => {
      if (isBlankLine(row)) return;
      const key = JSON.stringify([
        row.values.paymentTerm || null,
        Number(row.values.creditDays || 0),
        Number(row.values.creditMonths || 0),
        row.values.dueDateBasedOn || null,
      ]);
      const first = seen.get(key);
      if (first !== undefined)
        problems[`lines.${table}.${index}.dueDateBasedOn`] = {
          key: 'catalogs.errors.duplicateTerm',
          values: { line: first + 1 },
        };
      else seen.set(key, index);
    });
  }

  if (
    (catalog === 'salesTaxesAndChargesTemplate' ||
      catalog === 'purchaseTaxesAndChargesTemplate') &&
    table === 'taxes'
  ) {
    rows.forEach((row, index) => {
      if (isBlankLine(row)) return;
      const position = index + 1;
      const type = row.values.chargeType;
      const reference = Number(row.values.rowId || 0);
      const previous =
        type === 'onPreviousRowAmount' || type === 'onPreviousRowTotal';
      if (previous && position === 1)
        problems[`lines.${table}.${index}.chargeType`] = {
          key: 'catalogs.errors.taxFirstRow',
        };
      else if (previous && reference >= position)
        problems[`lines.${table}.${index}.rowId`] = {
          key: 'catalogs.errors.taxRowLater',
        };
      if (row.values.includedInPrintRate === 'true') {
        if (type === 'actual')
          problems[`lines.${table}.${index}.includedInPrintRate`] = {
            key: 'catalogs.errors.taxIncludedActual',
          };
        else if (
          type === 'onPreviousRowAmount' &&
          rows[reference - 1]?.values.includedInPrintRate !== 'true'
        )
          problems[`lines.${table}.${index}.includedInPrintRate`] = {
            key: 'catalogs.errors.taxIncludedPrevious',
            values: { rows: String(reference) },
          };
        else if (
          type === 'onPreviousRowTotal' &&
          !rows
            .slice(0, reference)
            .every((item) => item.values.includedInPrintRate === 'true')
        )
          problems[`lines.${table}.${index}.includedInPrintRate`] = {
            key: 'catalogs.errors.taxIncludedPrevious',
            values: { rows: `1 - ${reference}` },
          };
        else if (row.values.category === 'valuation')
          problems[`lines.${table}.${index}.includedInPrintRate`] = {
            key: 'catalogs.errors.taxIncludedValuation',
          };
      }
    });
  }

  // item.py 495 to 504: the largest net price of a tax row is not below the smallest. An empty end counts as 0, as it does
  // on the server, so "from 5, to nothing" is refused too.
  if (catalog === 'item' && table === 'taxes')
    rows.forEach((row, index) => {
      if (isBlankLine(row)) return;
      const least = Number(row.values.minimumNetRate || 0);
      const most = Number(row.values.maximumNetRate || 0);
      if (Number.isFinite(least) && Number.isFinite(most) && most < least)
        problems[`lines.${table}.${index}.maximumNetRate`] = {
          key: 'catalogs.errors.netRateRange',
        };
    });

  if (catalog === 'itemTaxTemplate' && table === 'taxes') {
    noRows();
    const seen = new Map<string, number>();
    rows.forEach((row, index) => {
      const account = row.values.taxType;
      if (isBlankLine(row) || !account) return;
      const first = seen.get(account);
      if (first !== undefined)
        problems[`lines.${table}.${index}.taxType`] = {
          key: 'catalogs.errors.duplicateLineAt',
          values: { line: first + 1 },
        };
      else seen.set(account, index);
    });
  }

  return problems;
}

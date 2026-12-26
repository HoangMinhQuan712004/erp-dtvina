/**
 * The tax of one line of a saved document, as it was recorded (#282): the tax amounts written for the line, else its own
 * tax template. A rate of the whole document never stands on a line that records something else.
 */
type Values = Readonly<Record<string, unknown>>;

export interface SavedLineTax {
  /** The percent to show; null when the line's own template names none ("Không chịu thuế"). */
  readonly rate: number | null;
  /** The line's tax; null when nothing is recorded and nothing names one. */
  readonly amount: number | null;
}

const sum = (rows: readonly Values[], key: string): number =>
  rows.reduce((total, row) => total + (Number(row[key]) || 0), 0);

export function savedLineTax(
  record: Values,
  index: number,
  templateName: string,
  ownTemplate: boolean,
): SavedLineTax {
  const lines = (record.lines ?? {}) as {
    taxes?: readonly Values[];
    itemWiseTaxDetails?: readonly Values[];
  };
  const details = lines.itemWiseTaxDetails ?? [];
  const mine = details.filter((row) => Number(row.itemRow) === index + 1);
  if (mine.length)
    return { rate: sum(mine, 'rate'), amount: sum(mine, 'amount') };
  if (ownTemplate) {
    const said = /(\d+(?:[.,]\d+)?)\s*%/u.exec(templateName)?.[1];
    const rate = said ? Number(said.replace(',', '.')) : null;
    // Lines are recorded and this one is not among them: it bears none.
    return { rate, amount: details.length || rate === null ? 0 : null };
  }
  // A document written without per-line records: its single rate is all that was recorded.
  const taxes = lines.taxes ?? [];
  const rate =
    !details.length &&
    taxes.length === 1 &&
    taxes[0]?.chargeType === 'onNetTotal'
      ? Number(taxes[0].rate)
      : null;
  return { rate, amount: null };
}

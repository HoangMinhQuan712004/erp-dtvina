import type { LineDraft } from '../../catalogs/form-model.js';

/** The sum of the shares of the lines, to six places. */
export function percentTotal(rows: readonly LineDraft[]): number {
  const sum = rows.reduce((total, row) => {
    const value = Number(row.values.percentage ?? '');
    return total + (Number.isFinite(value) ? value : 0);
  }, 0);
  return Math.round(sum * 1e6) / 1e6;
}


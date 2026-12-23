import type { RecordPageContextValue } from '#components/record-page/context';

import { numberOf } from '../../purchasing/model.js';

/**
 * What the tax column says of a line with no tax template of its own: the rate of the document's one tax on the goods, or
 * that no tax was chosen. Several tax rows say nothing here; the totals carry them.
 */
export function documentTax(
  page: RecordPageContextValue,
  number: (value: number) => string,
  none: string,
): string {
  const rows =
    (
      page.bundle.record.lines as
        Record<string, Record<string, unknown>[]> | undefined
    )?.taxes ?? [];
  if (!rows.length) return none;
  return rows.length === 1 && rows[0]?.chargeType === 'onNetTotal'
    ? `${number(numberOf(rows[0].rate))}%`
    : '';
}

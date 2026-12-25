/**
 * What "Xuất nguyên liệu" and "Nhập thành phẩm" say at the left of an order going on: done in full with who confirmed the last
 * paper and when, else who has the work and what is still to do. Read from the confirmed papers (`overview.papers`), so a
 * cancelled paper brings the earlier words back.
 */
import { useTranslation } from 'react-i18next';

import { dayText } from '#lib/day-text';

import { formatAmount } from '../../catalogs/form-model.js';
import type { WorkOrderOverview } from './overview.js';

export interface PaperLine {
  readonly key: 'issue' | 'entry';
  readonly done: boolean;
  readonly value: string;
  /** Who confirmed the last paper and when, under a line that is done. */
  readonly by?: string;
}

export function usePaperLines(
  work: WorkOrderOverview['work'],
  papers: WorkOrderOverview['papers'],
  uom: string,
): readonly PaperLine[] {
  const { t, i18n } = useTranslation();
  const word = (key: string, options: Record<string, unknown> = {}): string =>
    t(`manufacturingScreens.workOrder.paperLine.${key}`, options);
  return (['issue', 'entry'] as const).flatMap((key): PaperLine[] => {
    const paper = papers?.[key];
    if (paper?.last && paper.lacking === 0)
      return [
        {
          key,
          done: true,
          value: word(key === 'issue' ? 'issued' : 'received'),
          by: [paper.last.name, dayText(paper.last.date)]
            .filter(Boolean)
            .join(', '),
        },
      ];
    const holder = (key === 'issue' ? work?.transfer : work?.entry)?.holder;
    if (!holder) return [];
    const held = t('homeBoard.assignedTo', { name: holder });
    if (!paper?.last) return [{ key, done: false, value: held }];
    const rest =
      key === 'issue'
        ? word('materialsLeft', { count: paper.lacking })
        : paper.left === undefined
          ? word('itemsLeft', { count: paper.lacking })
          : word('qtyLeft', {
              qty: formatAmount(
                String(Math.round(paper.left * 1000) / 1000),
                i18n.language,
              ),
              uom,
            });
    return [{ key, done: false, value: `${held}, ${rest}` }];
  });
}

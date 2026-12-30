import { useTranslation } from '@nocobase/i18n/client';
import { createElement, Fragment, type ReactNode } from 'react';

import type { RecordPageContextValue } from '#components/record-page/context';

import { formatAmount, textOf } from '../../../pages/catalogs/form-model.js';
import { useWorkNext } from '../order/use-order-next.js';

type Row = Readonly<Record<string, unknown>>;

/**
 * What the table of materials of a work order says beside the core's own words (`client/pages/manufacturing/work-order/view.tsx`):
 * how many kinds are in the warehouse and how many are not, and what the warehouse holds of each one still to be issued.
 */
export function useWorkStock({ bundle: { record } }: RecordPageContextValue): {
  /** In place of the core's count of kinds; undefined where the core's stays. */
  readonly count: string | undefined;
  readonly cell: <T extends ReactNode>(
    row: Row,
    column: string,
    drawn: T,
  ) => T | ReturnType<typeof createElement>;
} {
  const { t, i18n } = useTranslation();
  const materials =
    useWorkNext(textOf(record.id), record.status)?.materials ?? [];
  const lines =
    (record.lines as { readonly items?: readonly Row[] } | undefined)?.items ??
    [];
  const kinds = new Set(lines.map((row) => textOf(row.itemId))).size;
  const short = materials.filter((row) => row.short > 0).length;
  return {
    count: materials.length
      ? t(short ? 'dtvOrder.work.kindsShort' : 'dtvOrder.work.kindsEnough', {
          count: kinds,
          enough: kinds - short,
          short,
        })
      : undefined,
    cell: (row, column, drawn) => {
      const held = materials.find((one) => one.itemId === textOf(row.itemId));
      if (column !== 'issued' || !held) return drawn;
      return createElement(
        Fragment,
        null,
        drawn,
        createElement(
          'small',
          {
            className: `block text-13 ${held.short > 0 ? 'text-destructive' : 'text-muted-foreground'}`,
          },
          t('dtvOrder.work.inStock', {
            qty: formatAmount(String(held.onHand), i18n.language),
          }),
        ),
      );
    },
  };
}

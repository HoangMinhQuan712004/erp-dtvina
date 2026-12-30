import { useTranslation } from '@nocobase/i18n/client';
import { createElement, type ReactNode } from 'react';

import type { RecordPageContextValue } from '#components/record-page/context';

import { formatAmount, textOf } from '../../../pages/catalogs/form-model.js';
import { awaitedOf, missingOf } from '../order/model.js';
import { useWorkNext } from '../order/use-order-next.js';

type Row = Readonly<Record<string, unknown>>;

/**
 * What the table of materials of a work order says beside the core's own words (`client/pages/manufacturing/work-order/view.tsx`):
 * how many kinds are in the warehouse, how many are on their way and how many have to be bought, and what the warehouse holds of each one still to be issued.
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
  const buy = missingOf(materials).length;
  const waits = awaitedOf(materials).length;
  const states = (
    [
      ['issued', kinds - materials.length],
      ['enough', materials.length - buy - waits],
      ['waits', waits],
      ['buy', buy],
    ] as const
  ).flatMap(([key, count]) =>
    count > 0 ? [t(`dtvOrder.work.states.${key}`, { count })] : [],
  );
  return {
    count: materials.length
      ? buy || waits || kinds > materials.length
        ? t('dtvOrder.work.kinds', { count: kinds, states: states.join(', ') })
        : t('dtvOrder.work.kindsEnough', { count: kinds })
      : undefined,
    cell: (row, column, drawn) => {
      const held = materials.find((one) => one.itemId === textOf(row.itemId));
      if (column !== 'issued' || !held) return drawn;
      // A box of its own: the cell lays what is loose in it side by side, and the two figures ran into each other.
      return createElement(
        'span',
        { className: 'grid w-full min-w-0 gap-1' },
        drawn,
        createElement(
          'small',
          {
            className: `block text-13 ${held.short <= 0 ? 'text-muted-foreground' : held.missing > 0 ? 'text-destructive' : 'text-tone-amber-foreground'}`,
          },
          t('dtvOrder.work.inStock', {
            qty: formatAmount(String(held.onHand), i18n.language),
          }),
        ),
      );
    },
  };
}

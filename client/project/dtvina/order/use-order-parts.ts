import { useTranslation } from '@nocobase/i18n/client';
import { createElement, type ReactNode } from 'react';

import type {
  RecordCreateItem,
  RecordStep,
} from '#components/record-page/record-page';
import { StatusBadge } from '#components/status-badge';

import { underTest } from '../../../../server/features/project.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { useStepsWithMoney } from '../cash/use-money-step.js';
import { stateOf } from './model.js';
import { useOrderNext } from './use-order-next.js';
import { useRequest } from './use-request.js';

/** The entries of "Tạo" that only suit an order the workshop makes something for. */
const WORKSHOP: ReadonlySet<string> = new Set(['workOrder', 'rawMaterial']);
const HINTED: ReadonlySet<string> = new Set([...WORKSHOP, 'advance']);

/** What the core's record page takes from us (`client/components/record-page/record-page.tsx`), the same for a type we say nothing of. */
export interface RecordParts {
  readonly steps: (steps: readonly RecordStep[]) => readonly RecordStep[];
  readonly creates: (
    items: readonly RecordCreateItem[],
  ) => readonly RecordCreateItem[];
  readonly badges: (badges: ReactNode) => ReactNode;
}

const TONE = {
  ship: 'border-tone-amber-border bg-tone-amber-surface text-tone-amber-foreground',
  short:
    'border-tone-rose-border bg-tone-rose-surface text-tone-rose-foreground',
  making:
    'border-tone-violet-border bg-tone-violet-surface text-tone-violet-foreground',
  buying:
    'border-tone-cyan-border bg-tone-cyan-surface text-tone-cyan-foreground',
} as const;

/** The core's tests, which know nothing of the parts, draw the core's page. */
export function useOrderParts(
  type: string,
  id: string,
  status: unknown,
): RecordParts {
  const { t } = useTranslation();
  const steps = useStepsWithMoney(type, id, status);
  const { next, failed } = useOrderNext(type, id, status);
  const canBuy = useDocumentCan(
    type === 'salesOrder' ? 'materialRequest' : '',
    'create',
  ).can;
  const request = useRequest(id);
  const state = stateOf(next);
  return {
    steps,
    creates: (items) => {
      if (type !== 'salesOrder') return items;
      const works = failed || (next?.step === 'lines' && next.makes);
      const kept = items
        .filter((item) => works || !WORKSHOP.has(item.key))
        .map((item) =>
          HINTED.has(item.key)
            ? { ...item, hint: t(`dtvOrder.menu.hints.${item.key}`) }
            : item,
        );
      if (!canBuy || !next?.lines.some((line) => line.step === 'buy'))
        return kept;
      const goods: RecordCreateItem = {
        key: 'dtvBuyGoods',
        label: t('dtvOrder.menu.buyGoods'),
        hint: t('dtvOrder.menu.hints.buyGoods'),
        onSelect: () => void request.ask({ kind: 'goods' }),
      };
      const money = kept.findIndex((item) => item.key === 'advance');
      return money < 0
        ? [...kept, goods]
        : [...kept.slice(0, money), goods, ...kept.slice(money)];
    },
    badges: (badges) =>
      state
        ? createElement(
            StatusBadge,
            { size: 'sm', className: TONE[state] },
            t(`dtvOrder.states.${state}`),
          )
        : badges,
  };
}

const same: RecordParts = {
  steps: (steps) => steps,
  creates: (items) => items,
  badges: (badges) => badges,
};
export const useRecordParts: typeof useOrderParts = underTest
  ? () => same
  : useOrderParts;

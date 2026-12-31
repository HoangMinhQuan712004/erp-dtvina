import { useTranslation } from '@nocobase/i18n/client';
import { createElement, lazy, Suspense } from 'react';

import type {
  RecordCreateItem,
  RecordPageProps,
} from '#components/record-page/record-page';
import { StatusBadge } from '#components/status-badge';
import { useFeatureOff } from '#lib/features';

import { underTest } from '../../../../server/features/project.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { useStepsWithMoney } from '../cash/use-money-step.js';
import { stateOf } from './model.js';
import { useOrderNext } from './use-order-next.js';
import { useRequest } from './use-request.js';

/** The entries of "Tạo" that only suit an order the workshop makes something for. */
const WORKSHOP: ReadonlySet<string> = new Set(['workOrder', 'rawMaterial']);
const ORDERS: ReadonlySet<string> = new Set(['salesOrder', 'purchaseOrder']);
const HINTED: ReadonlySet<string> = new Set([...WORKSHOP, 'advance']);

/** What of the core's record page we answer in its place; nothing for a type we say nothing of. */
type RecordParts = Partial<
  Pick<RecordPageProps, 'stateSteps' | 'createItems' | 'badges' | 'above'>
>;

/** The road of a work order (`../plan/road.tsx`), drawn only where the page of one is open. */
const WorkRoad = lazy(() => import('../plan/road.js'));
/** What a paper belongs to and who goes on after it (`../plan/paper-chain.tsx`). */
const PaperChain = lazy(() => import('../plan/paper-chain.js'));
/** As `CHAINED` of `server/project/dtvina/plan/chain.ts`. */
const CHAINED: ReadonlySet<string> = new Set([
  'manufactureTransfer',
  'manufactureEntry',
  'dtvInspection',
  'materialRequest',
  'dtvGoodsIssue',
]);

const TONE = {
  ship: 'border-tone-amber-border bg-tone-amber-surface text-tone-amber-foreground',
  short:
    'border-tone-rose-border bg-tone-rose-surface text-tone-rose-foreground',
  making:
    'border-tone-violet-border bg-tone-violet-surface text-tone-violet-foreground',
  buying:
    'border-tone-cyan-border bg-tone-cyan-surface text-tone-cyan-foreground',
} as const;

/** For the record page of the core (`client/components/record-page/record-page.tsx`), over what the screen of the type gave it. */
export function useOrderParts(
  { type, recordId, stateSteps, createItems, badges }: RecordPageProps,
  status: unknown,
): RecordParts {
  const { t } = useTranslation();
  const withMoney = useStepsWithMoney(type, recordId, status);
  const { next, failed } = useOrderNext(type, recordId, status);
  const sales = type === 'salesOrder';
  const canBuy = useDocumentCan(sales ? 'materialRequest' : '', 'create').can;
  const request = useRequest(`dtv/orders/${encodeURIComponent(recordId)}`);
  const state = stateOf(next);
  const ours = useFeatureOff('dtvPapers');
  if (ours && (type === 'workOrder' || CHAINED.has(type)))
    return {
      above: (page) =>
        createElement(
          Suspense,
          { fallback: null },
          type === 'workOrder'
            ? createElement(WorkRoad, { page })
            : createElement(PaperChain, { type, page }),
        ),
    };
  if (!ORDERS.has(type)) return {};
  const steps: RecordParts = {
    stateSteps: (context) => withMoney(stateSteps?.(context) ?? []),
  };
  if (!sales) return steps;
  return {
    ...steps,
    createItems: (bundle) => {
      // Left out once it is read that nothing of the order is made here, or nothing is left to make.
      const works =
        failed ||
        !next ||
        next.step === 'none' ||
        (next.step === 'lines' && next.makes);
      const kept = (createItems?.(bundle) ?? [])
        .filter((item) => works || !WORKSHOP.has(item.key))
        .map((item) =>
          HINTED.has(item.key)
            ? { ...item, hint: t(`dtvOrder.menu.hints.${item.key}`) }
            : item,
        );
      if (
        !canBuy ||
        !next?.lines.some((line) => line.bought && line.uncovered > 0)
      )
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
    badges: (bundle) =>
      state
        ? createElement(
            StatusBadge,
            { size: 'sm', className: TONE[state] },
            t(`dtvOrder.states.${state}`),
          )
        : badges?.(bundle),
  };
}

/** The core's tests, which know nothing of the parts, draw the core's page. */
export const useRecordParts: typeof useOrderParts = underTest
  ? () => ({})
  : useOrderParts;

import type {
  Road,
  StepPaper,
  WhyCode,
  WorkStep,
} from '../../../../server/project/dtvina/plan/steps.js';
import { PAPER_PATH } from '../../../pages/manufacturing/paper/model.js';
import { WORK_ORDER_PATH } from '../../../pages/manufacturing/work-order/model.js';
import { INSPECTIONS_PATH } from '../quality/model.js';
import { SLIP_PATHS } from '../slip-paths.js';

export type { Road, StepPaper, WorkStep };
export type StepKey = WorkStep['key'];

export const roadPath = (orderId: string): string =>
  `dtv/workOrders/${encodeURIComponent(orderId)}/road`;

const LISTS: Readonly<Record<string, string | undefined>> = {
  manufactureTransfer: PAPER_PATH.manufactureTransfer,
  manufactureEntry: PAPER_PATH.manufactureEntry,
  dtvInspection: INSPECTIONS_PATH,
  dtvGoodsIssue: SLIP_PATHS.dtvGoodsIssue,
  salesOrder: '/sales/orders',
  workOrder: WORK_ORDER_PATH,
};
/** The page of a paper of a step; undefined for one the person may not open. */
export function stepPaperPath({ type, id }: StepPaper): string | undefined {
  const list = LISTS[type];
  return id && list ? `${list}/${encodeURIComponent(id)}` : undefined;
}

/** Who does each step, for a person who may not. */
export const STEP_DEPARTMENT: Readonly<
  Record<StepKey, 'production' | 'stock' | 'quality'>
> = {
  release: 'production',
  materials: 'stock',
  make: 'production',
  check: 'quality',
  receive: 'stock',
  ship: 'stock',
};

/** Said at length under the steps, with the way out of it (`next-details.tsx`), so not in the box of the step too. */
const SAID_BELOW: ReadonlySet<WhyCode> = new Set<WhyCode>([
  'missing',
  'waits',
  'lacking',
]);
export const saidInBox = ({ why }: WorkStep): boolean =>
  why !== null && !SAID_BELOW.has(why.code);

/**
 * The step whose button is the solid one: the first under way that has a button, or an inspection that failed. Of another step
 * held up the way out stands under the steps, with a solid button of its own.
 */
export const leading = (
  steps: readonly WorkStep[],
  offered: ReadonlySet<StepKey>,
): StepKey | undefined =>
  steps.find(
    ({ key, state }) =>
      (state === 'doing' || (state === 'blocked' && key === 'check')) &&
      offered.has(key),
  )?.key;

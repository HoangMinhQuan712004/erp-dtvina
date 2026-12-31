import type { RecordStep } from '#components/record-page/record-page';
import {
  createElement,
  Fragment,
  type ReactElement,
  type ReactNode,
} from 'react';

import type { RecordPageContextValue } from '#components/record-page/context';

import { textOf } from '../../../pages/catalogs/form-model.js';
import { OrderMachineWarnings } from '../machines/order-warnings.js';
import type { Row } from '../output/model.js';
import { useOutputStep } from '../output/use-output-step.js';
import { useNoCards } from './card-links.js';

type LeftColumn = (page: RecordPageContextValue) => ReactNode;

/**
 * Everything of ours on the screen of a work order (`client/pages/manufacturing/work-order/record-drawer.tsx`), so that the core's
 * file is joined in one place however many parts have something to say there. What is to do next, with its button, is on the road
 * over the page (`../plan/road.tsx`), so the head holds no step of its own; the core's edition keeps the core's.
 */
export function useWorkOrderParts(): {
  /** No page makes a job card here. */
  readonly noCards: boolean;
  /** Something can be written on the order now: the core's screen of several goods then puts no button of its own there. */
  readonly leads: (record: Row) => boolean;
  /** The buttons of the head; undefined where the core's own stay. */
  readonly steps: () => readonly RecordStep[] | undefined;
  /** What stands over the facts at the left. */
  readonly over: (left: LeftColumn) => LeftColumn;
} {
  const output = useOutputStep();
  const noCards = useNoCards();
  return {
    noCards,
    leads: output.offered,
    steps: () => (noCards ? [] : undefined),
    over:
      (left) =>
      (page): ReactElement =>
        createElement(
          Fragment,
          null,
          createElement(OrderMachineWarnings, {
            orderId: textOf(page.bundle.record.id),
          }),
          left(page),
        ),
  };
}

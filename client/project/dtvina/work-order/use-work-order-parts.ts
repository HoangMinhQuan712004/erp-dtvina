import {
  createElement,
  Fragment,
  type ReactElement,
  type ReactNode,
} from 'react';

import type { RecordPageContextValue } from '#components/record-page/context';
import type { RecordPageBundle } from '#components/record-page/model';
import type { RecordStep } from '#components/record-page/record-page';

import { textOf } from '../../../pages/catalogs/form-model.js';
import { OrderMachineWarnings } from '../machines/order-warnings.js';
import type { Row } from '../output/model.js';
import { useOutputStep } from '../output/use-output-step.js';
import { useInspectionStep } from '../quality/use-inspection-step.js';
import { useNoCards } from './card-links.js';

type LeftColumn = (page: RecordPageContextValue) => ReactNode;

/**
 * Everything of ours on the screen of a work order (`client/pages/manufacturing/work-order/record-drawer.tsx`), so that the core's
 * file is joined in one place however many parts have something to say there. Each part keeps its own folder and is quiet in the
 * core's edition.
 */
export function useWorkOrderParts(orderId: string): {
  /** No page makes a job card here. */
  readonly noCards: boolean;
  /** A step of ours stands in the head. */
  readonly leads: (record: Row) => boolean;
  /** The buttons of the head, the last the main one; nothing where the core's own stay as they are. */
  readonly steps: (
    record: Row,
    core: readonly RecordStep[],
  ) => readonly RecordStep[] | undefined;
  /** Beside the state of the order. */
  readonly badge: ReactElement | null;
  /** What stands over the facts at the left. */
  readonly over: (left: LeftColumn) => LeftColumn;
  readonly dialogs: (
    bundle: RecordPageBundle | undefined,
  ) => ReactElement | null;
} {
  const output = useOutputStep();
  const inspection = useInspectionStep(orderId);
  const noCards = useNoCards();
  return {
    noCards,
    leads: output.offered,
    steps: (record, core) => {
      const main = output.offered(record) ? [output.step] : [];
      return main.length || inspection.steps.length
        ? [...inspection.steps, ...core, ...main]
        : undefined;
    },
    badge: inspection.badge,
    over: (left) => (page) =>
      createElement(
        Fragment,
        null,
        createElement(OrderMachineWarnings, {
          orderId: textOf(page.bundle.record.id),
        }),
        left(page),
      ),
    dialogs: output.dialogOf,
  };
}

import { useTranslation } from '@nocobase/i18n/client';
import {
  createElement,
  Fragment,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router';

import type { RecordPageContextValue } from '#components/record-page/context';
import type { RecordPageBundle } from '#components/record-page/model';
import type { RecordStep } from '#components/record-page/record-page';

import { textOf } from '../../../pages/catalogs/form-model.js';
import { OrderMachineWarnings } from '../machines/order-warnings.js';
import type { Row } from '../output/model.js';
import { useOutputStep } from '../output/use-output-step.js';
import { useInspectionStep } from '../quality/use-inspection-step.js';
import { useEntryDraft } from './use-entry-draft.js';
import { useNoCards } from './card-links.js';
import { WorkNextFrame } from './next-frame.js';

type LeftColumn = (page: RecordPageContextValue) => ReactNode;

const nothingIssued = (record: Row): boolean =>
  (
    (record.lines as { readonly items?: readonly Row[] } | undefined)?.items ??
    []
  ).every((row) => !(Number(row.transferredQty ?? 0) > 0));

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
  /** What it waits for, over the operations and the materials. */
  readonly main: (
    page: RecordPageContextValue,
    main: ReactElement,
  ) => ReactElement;
  readonly dialogs: (
    bundle: RecordPageBundle | undefined,
  ) => ReactElement | null;
} {
  const output = useOutputStep();
  const inspection = useInspectionStep(orderId);
  const noCards = useNoCards();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const draft = useEntryDraft(noCards ? orderId : '').path;
  return {
    noCards,
    leads: output.offered,
    steps: (record, core) => {
      const main = output.offered(record) ? [output.step] : [];
      if (!noCards)
        return main.length || inspection.steps.length
          ? [...inspection.steps, ...core, ...main]
          : undefined;
      const said = core.map((step) =>
        step.key === 'issue'
          ? { ...step, title: t('dtvOrder.work.issueHint') }
          : step.key === 'entry' && draft
            ? { ...step, onSelect: () => void navigate(draft) }
            : step,
      );
      // The last is the main one: nothing can be made before the material is out.
      const first = said.filter(
        ({ key }) => key === 'issue' && nothingIssued(record),
      );
      return [
        ...inspection.steps,
        ...said.filter((step) => !first.includes(step)),
        ...main,
        ...first,
      ];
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
    main: (page, main) =>
      noCards
        ? createElement(
            'div',
            { className: 'grid min-w-0 content-start gap-4' },
            createElement(WorkNextFrame, { page }),
            main,
          )
        : main,
    dialogs: output.dialogOf,
  };
}

import { createElement, lazy, Suspense } from 'react';

import type { RecordPageProps } from '#components/record-page/record-page';

/** The road of a work order, drawn only where the page of one is open. */
const WorkRoad = lazy(() => import('./road.js'));
/** What a paper belongs to and who goes on after it. */
const PaperChain = lazy(() => import('./paper-chain.js'));
/** As `CHAINED` of `server/project/dtvina/plan/chain.ts`. */
const CHAINED: ReadonlySet<string> = new Set([
  'manufactureTransfer',
  'manufactureEntry',
  'dtvInspection',
  'materialRequest',
  'dtvGoodsIssue',
]);

/** Over the page of a work order its road, over that of its papers what they belong to (`../record-parts.ts`). */
export function aboveOf(type: string): Pick<RecordPageProps, 'above'> {
  if (type !== 'workOrder' && !CHAINED.has(type)) return {};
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
}

import { createElement, Fragment } from 'react';

import type { RecordPageProps } from '#components/record-page/record-page';

import { useFeatureOff } from '#lib/features';

import { underTest } from '../../../server/features/project.js';
import { textOf } from '../../pages/catalogs/form-model.js';
import { BOM_KEY } from '../../pages/manufacturing/bom/model.js';
import { ProductOfBom } from './item-specs/bom-tab.js';
import { useItemBom } from './item-specs/item-boms.js';
import { useOrderParts } from './order/use-order-parts.js';
import { aboveOf } from './plan/above.js';

/** What of the core's record page we answer in its place; nothing for a type we say nothing of. */
export type RecordParts = Partial<
  Pick<
    RecordPageProps,
    | 'stateSteps'
    | 'createItems'
    | 'badges'
    | 'comments'
    | 'tabs'
    | 'leftColumn'
    | 'above'
  >
>;

/** Nobody discusses these on their page (owner, 2026-12-31). */
const NO_COMMENTS: ReadonlySet<string> = new Set(['quotation', 'dtvContract']);

const without = (
  tabs: RecordPageProps['tabs'],
  value: string,
): RecordPageProps['tabs'] => tabs.filter((tab) => tab.value !== value);

/** For the record page of the core (`client/components/record-page/record-page.tsx`), over what the screen of the type gave it. */
function useOwnParts(props: RecordPageProps, status: unknown): RecordParts {
  const { type, recordId, tabs, leftColumn } = props;
  const order = useOrderParts(props, status);
  const { made } = useItemBom(type === 'item' ? recordId : '');
  const ours = useFeatureOff('dtvPapers');
  if (NO_COMMENTS.has(type)) return { comments: false };
  // The papers of a customer are in the tabs of their own: orders, contracts.
  if (type === 'customer') return { tabs: without(tabs, 'papers') };
  if (type === 'item')
    return made?.product ? {} : { tabs: without(tabs, 'dtvBom') };
  if (type === BOM_KEY && leftColumn)
    return {
      leftColumn: (page) => {
        const { itemId, itemName } = page.bundle.record;
        return createElement(
          Fragment,
          null,
          itemId
            ? createElement(ProductOfBom, {
                itemId: textOf(itemId),
                name: textOf(itemName),
              })
            : null,
          leftColumn(page),
        );
      },
    };
  return { ...order, ...(ours ? aboveOf(type) : {}) };
}

/** The core's tests, which know nothing of the parts, draw the core's page. */
export const useRecordParts: typeof useOwnParts = underTest
  ? () => ({})
  : useOwnParts;

import { useTranslation } from '@nocobase/i18n/client';
import { createElement, Fragment } from 'react';

import type { RecordPageProps } from '#components/record-page/record-page';

import { useFeatureOff } from '#lib/features';

import { underTest } from '../../../server/features/project.js';
import { textOf } from '../../pages/catalogs/form-model.js';
import { BOM_KEY } from '../../pages/manufacturing/bom/model.js';
import { ContractOfOrder } from './contract/contract-of-order.js';
import { FilesTab } from './files-tab.js';
import { ProductOfBom } from './item-specs/bom-tab.js';
import { useItemBom } from './item-specs/item-boms.js';
import { useOrderParts } from './order/use-order-parts.js';
import { aboveOf } from './plan/above.js';
import { useFileCount } from './use-file-count.js';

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

const without = (
  tabs: RecordPageProps['tabs'],
  value: string,
): RecordPageProps['tabs'] => tabs.filter((tab) => tab.value !== value);

/** Nobody discusses these on their page (owner, 2026-12-31). */
const NO_COMMENTS: ReadonlySet<string> = new Set(['quotation', 'dtvContract']);

/** First in the column at the left, or over the form while the record is a draft: a draft has no such column. */
const leading = (
  { leftColumn }: RecordPageProps,
  first: NonNullable<RecordPageProps['above']>,
): RecordParts =>
  leftColumn
    ? {
        leftColumn: (page) =>
          createElement(Fragment, null, first(page), leftColumn(page)),
      }
    : {
        above: (page) =>
          createElement(
            'div',
            { className: 'px-4 pt-3 empty:hidden sm:px-6' },
            first(page),
          ),
      };

/** For the record page of the core (`client/components/record-page/record-page.tsx`), over what the screen of the type gave it. */
function useOwnParts(props: RecordPageProps, status: unknown): RecordParts {
  const { type, recordId, tabs } = props;
  const { t } = useTranslation();
  const order = useOrderParts(props, status);
  const { made } = useItemBom(type === 'item' ? recordId : '');
  const ours = useFeatureOff('dtvPapers');
  const files = useFileCount(type, NO_COMMENTS.has(type) ? recordId : '');
  // What was attached to it stays: the core keeps a file in a comment, so the tab of comments took the files with it.
  if (NO_COMMENTS.has(type))
    return {
      comments: false,
      tabs: [
        ...tabs,
        {
          value: 'dtvFiles',
          label: t('dtvFiles.title'),
          count: files,
          content: createElement(FilesTab, { type, recordId, count: files }),
          deps: [type, recordId, files],
        },
      ],
    };
  // The papers of a customer are in the tabs of their own: orders, contracts.
  if (type === 'customer') return { tabs: without(tabs, 'papers') };
  if (type === 'item')
    return made?.product ? {} : { tabs: without(tabs, 'dtvBom') };
  if (type === BOM_KEY)
    return leading(props, (page) => {
      const { itemId, itemName } = page.bundle.record;
      return itemId
        ? createElement(ProductOfBom, {
            itemId: textOf(itemId),
            name: textOf(itemName),
          })
        : null;
    });
  if (type === 'salesOrder')
    return {
      ...order,
      ...leading(props, () =>
        createElement(ContractOfOrder, { orderId: recordId }),
      ),
    };
  return { ...order, ...(ours ? aboveOf(type) : {}) };
}

/** The core's tests, which know nothing of the parts, draw the core's page. */
export const useRecordParts: typeof useOwnParts = underTest
  ? () => ({})
  : useOwnParts;

import { useTranslation } from '@nocobase/i18n/client';
import type { RecordSummaryItem } from '#components/record-page/context';
import type { RecordPageBundle } from '#components/record-page/model';

import { useItemSummary } from '../catalogs/item-summary.js';
import type { CatalogPlace } from '../catalogs/modules.js';
import {
  ItemAccountBlock,
  ItemFigures,
  ItemStockFields,
} from './item-stock-fields.js';
import { useItemPanel } from './item-panel.js';
import { useFeatureOff } from '#lib/features';

const SIDE_FIELDS: readonly string[] = ['defaultWarehouse'];
const NO_FIELDS: readonly string[] = [];

/** The fields of an item the side column holds a box for, so the form does not draw a second one. */
export function useItemSideFields(
  bundle: RecordPageBundle | undefined,
): readonly string[] {
  const panel = useItemPanel(bundle ? String(bundle.record.id) : '').data?.data;
  return panel?.isStockItem ? SIDE_FIELDS : NO_FIELDS;
}

/**
 * The side column of an item: "Có trong bảng giá" as before, then the stock fields as two groups of their own once the item is a stock
 * item the viewer may read (the panel answers 403 otherwise and the groups stay out). docs/design/kho-ui.md, mục 8.
 */
export function useItemStockSummary(
  bundle: RecordPageBundle | undefined,
  place: CatalogPlace,
): readonly RecordSummaryItem[] {
  const { t } = useTranslation();
  const noAccounting = useFeatureOff('accounting');
  const base = useItemSummary(bundle, place);
  const id = bundle ? String(bundle.record.id) : '';
  const panel = useItemPanel(id).data?.data;
  if (!bundle || !panel) return base;
  return [
    ...base,
    {
      label: t('stockUi.item.groups.figures'),
      section: true,
      value: <ItemFigures panel={panel} />,
    },
    {
      label: t('stockUi.item.groups.stock'),
      section: true,
      value: (
        <ItemStockFields
          panel={panel}
          id={id}
          name={
            typeof bundle.record.name === 'string' ? bundle.record.name : ''
          }
          canEdit={
            bundle.permissions.update === true && bundle.record.active !== false
          }
        />
      ),
    },
    ...(panel.isStockItem && !noAccounting
      ? [
          {
            label: t('stockUi.item.groups.accounting'),
            section: true,
            value: <ItemAccountBlock panel={panel} />,
          },
        ]
      : []),
  ];
}

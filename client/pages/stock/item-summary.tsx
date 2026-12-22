import { useTranslation } from '@nocobase/i18n/client';
import { useState } from 'react';
import type { RecordSummaryItem } from '#components/record-page/context';
import type { RecordPageBundle } from '#components/record-page/model';

import { useItemSummary } from '../catalogs/item-summary.js';
import type { CatalogPlace } from '../catalogs/modules.js';
import {
  ItemAccountBlock,
  ItemFigures,
  ItemStockFields,
  type Draft,
} from './item-stock-fields.js';
import { useItemPanel } from './item-panel.js';
import { useFeatureOff } from '#lib/features';
import { useVariantGrid } from './variants/use-variant-grid.js';
import {
  TemplateSideGroups,
  VariantSideGroups,
} from './variants/side-groups.js';

const SIDE_FIELDS: readonly string[] = ['defaultWarehouse'];
const NO_FIELDS: readonly string[] = [];

/** The fields of an item the side column holds a box for, so the form does not draw a second one. */
export function useItemSideFields(
  bundle: RecordPageBundle | undefined,
): readonly string[] {
  const panel = useItemPanel(bundle ? String(bundle.record.id) : '').data?.data;
  const variantsOff = useFeatureOff('itemVariants');
  // A template and a variant draw their own side groups (no stock fields), so the form keeps the default warehouse box.
  const own =
    !variantsOff &&
    (bundle?.record.hasVariants === true ||
      (typeof bundle?.record.variantOf === 'string' &&
        bundle.record.variantOf !== ''));
  return panel?.isStockItem && !own ? SIDE_FIELDS : NO_FIELDS;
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
  // The stock box's draft lives here, above the page: the page draws this summary in another element when its width
  // crosses 48rem, and the box is mounted again there (qt-mold re-check, item 14). It belongs to one item.
  const [typed, setTyped] = useState<{ id: string; draft: Draft }>();
  const panel = useItemPanel(id).data?.data;
  // K57a: a template and a variant have side groups of their own (mock bien-the.html) instead of the stock fields.
  const variantsOff = useFeatureOff('itemVariants');
  const isTemplate = bundle?.record.hasVariants === true;
  const parentId =
    typeof bundle?.record.variantOf === 'string' ? bundle.record.variantOf : '';
  const ownGrid = useVariantGrid(id, isTemplate && !variantsOff).data?.data;
  const parentGrid = useVariantGrid(parentId, parentId !== '' && !variantsOff)
    .data?.data;
  if (bundle && !variantsOff && isTemplate && ownGrid)
    return [
      ...base,
      {
        label: t('k57.variants.side.title'),
        section: true,
        value: (
          <TemplateSideGroups
            grid={ownGrid}
            code={typeof bundle.record.code === 'string' ? bundle.record.code : ''}
          />
        ),
      },
    ];
  if (bundle && !variantsOff && parentId && parentGrid && panel) {
    const own = parentGrid.variants.find((variant) => variant.id === id);
    return [
      ...base,
      {
        label: t('k57.variants.side.variantTitle'),
        section: true,
        value: (
          <VariantSideGroups
            parent={parentGrid}
            attributes={own?.attributes ?? {}}
            panel={panel}
          />
        ),
      },
    ];
  }
  if (!bundle || !panel) return base;
  // The price-list line goes last: the mock (lo-han-dung-mh) opens the column with the stock figures.
  return [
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
          edit={typed?.id === id ? typed.draft : undefined}
          onEdit={(draft) => setTyped(draft ? { id, draft } : undefined)}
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
    // A section, so the column's own order keeps it after the stock groups (the column draws plain rows first).
    ...base.map((item) => ({ ...item, section: true as const })),
  ];
}

import { useTranslation } from '@nocobase/i18n/client';
import { Link } from 'react-router';

import type { RecordPageBundle } from '#components/record-page/model';
import { StatusBadge } from '#components/status-badge';

import type { CatalogHead } from '../catalogs/parts.js';
import { HeadFact } from './head-fact.js';
import { numberText } from './data.js';
import { useFeatureOff } from '#lib/features';
import { useVariantGrid } from './variants/use-variant-grid.js';
import { useItemPanel } from './item-panel.js';

const ITEM_PATH = '/stock/items';

/**
 * The head of an item (mock mat-hang.html): the chip "Đang dùng", the line "<mã>, <nhóm> tính bằng <đơn vị>", the facts row (group, unit,
 * stock over every warehouse) and the count of warehouses that hold it on the "Tồn kho" tab.
 */
export function useItemHead(bundle: RecordPageBundle | undefined): CatalogHead {
  const { t, i18n } = useTranslation();
  const id = bundle ? String(bundle.record.id) : '';
  const panel = useItemPanel(id).data?.data;
  // K57a: the "Biến thể" tab is a template's, and only while the switch is on.
  const variantsOff = useFeatureOff('itemVariants');
  const isTemplate = bundle?.record.hasVariants === true;
  const variantGrid = useVariantGrid(id, isTemplate && !variantsOff).data?.data;
  const variantCount = variantGrid?.variants.length;
  // A template holds no stock and no barcode: its tabs are the information and the variants (mock bien-the.html).
  const lotsOff = useFeatureOff('batchExpiry');
  const serialsOff = useFeatureOff('serialNumbers');
  const qualityOff = useFeatureOff('qualityInspection');
  const keepsLots = panel?.hasBatchNo === true && !lotsOff;
  const keepsSerials = panel?.hasSerialNo === true && !serialsOff;
  const hiddenTabs = [
    ...(!variantsOff && isTemplate ? ['stock', 'barcodes'] : ['variants']),
    ...(keepsLots && !isTemplate ? [] : ['lots']),
    ...(keepsSerials && !isTemplate ? [] : ['serials']),
    ...(qualityOff || isTemplate ? ['quality'] : []),
  ];
  // K57a: a variant says which template it comes from, among the facts under its name (mock bien-the.html), and what left in 30 days.
  const parentId =
    typeof bundle?.record.variantOf === 'string' ? bundle.record.variantOf : '';
  const parentGrid = useVariantGrid(parentId, parentId !== '' && !variantsOff).data
    ?.data;
  const own = parentGrid?.variants.find((variant) => variant.id === id);
  const badge = bundle ? (
    <StatusBadge tone='success' size='sm'>
      {t('stockUi.item.inUse')}
    </StatusBadge>
  ) : undefined;
  if (!bundle || !panel) return { badge, hiddenTabs };
  const unit = panel.uomName ?? '';
  return {
    badge,
    purpose: (
      <span className='flex flex-col gap-2'>
        <span>
          {t('stockUi.item.headLine', {
            code: panel.itemNumber ?? panel.itemCode,
            group: (panel.groupName ?? '').toLowerCase(),
            unit,
          })}
        </span>
        <span className='flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm'>
          <HeadFact label={t('stockUi.item.facts.group')}>
            {panel.groupName ?? t('stockUi.unset')}
          </HeadFact>
          <HeadFact label={t('stockUi.item.facts.uom')}>
            {unit || t('stockUi.unset')}
          </HeadFact>
          {parentId && parentGrid ? (
            <>
              <HeadFact label={t('k57.variants.parentLabel')}>
                <Link
                  data-slot='variant-parent'
                  to={`${ITEM_PATH}/${parentId}`}
                  className='font-medium text-primary hover:underline'
                >
                  {parentGrid.template.name}
                </Link>
              </HeadFact>
              {own ? (
                <HeadFact label={t('k57.variants.facts.issued')}>
                  {`${numberText(own.issuedQty, i18n.language, 3)} ${unit}`.trim()}
                </HeadFact>
              ) : null}
            </>
          ) : null}
          {variantGrid ? (
            <>
              <HeadFact label={t('k57.variants.facts.variants')}>
                {t('k57.variants.facts.variantsValue', {
                  made: variantGrid.variants.length,
                  all: variantGrid.attributes.reduce(
                    (product, attribute) =>
                      product * Math.max(attribute.values.length, 1),
                    variantGrid.attributes.length ? 1 : 0,
                  ),
                })}
              </HeadFact>
              <HeadFact label={t('k57.variants.facts.stock')}>
                {`${numberText(
                  variantGrid.variants.reduce(
                    (sum, variant) => sum + variant.stockQty,
                    0,
                  ),
                  i18n.language,
                  3,
                )} ${unit}`.trim()}
              </HeadFact>
            </>
          ) : null}
          {variantGrid ? null : (
            <HeadFact label={t('stockUi.item.facts.stock')}>
              {t('stockUi.item.facts.stockValue', {
                qty: `${numberText(panel.totalQty, i18n.language, 3)} ${unit}`.trim(),
                count: panel.balances.length,
              })}
            </HeadFact>
          )}
        </span>
      </span>
    ),
    hiddenTabs,
    // A variant opens on its stock (mock bien-the.html), a template on its variants.
    firstTab: variantsOff ? undefined : isTemplate ? 'variants' : parentId ? 'stock' : undefined,
    counts: {
      stock: panel.balances.length,
      ...(variantCount === undefined ? {} : { variants: variantCount }),
    },
  };
}

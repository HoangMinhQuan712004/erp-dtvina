import { useTranslation } from '@nocobase/i18n/client';

import type { RecordPageBundle } from '#components/record-page/model';
import { StatusBadge } from '#components/status-badge';

import type { CatalogHead } from '../catalogs/parts.js';
import { HeadFact } from './head-fact.js';
import { numberText } from './data.js';
import { useItemPanel } from './item-panel.js';

/**
 * The head of an item (mock mat-hang.html): the chip "Đang dùng", the line "<mã>, <nhóm> tính bằng <đơn vị>", the facts row (group, unit,
 * stock over every warehouse) and the count of warehouses that hold it on the "Tồn kho" tab.
 */
export function useItemHead(bundle: RecordPageBundle | undefined): CatalogHead {
  const { t, i18n } = useTranslation();
  const id = bundle ? String(bundle.record.id) : '';
  const panel = useItemPanel(id).data?.data;
  const badge = bundle ? (
    <StatusBadge tone='success' size='sm'>
      {t('stockUi.item.inUse')}
    </StatusBadge>
  ) : undefined;
  if (!bundle || !panel) return { badge };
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
          <HeadFact label={t('stockUi.item.facts.stock')}>
            {t('stockUi.item.facts.stockValue', {
              qty: `${numberText(panel.totalQty, i18n.language, 3)} ${unit}`.trim(),
              count: panel.balances.length,
            })}
          </HeadFact>
        </span>
      </span>
    ),
    counts: { stock: panel.balances.length },
  };
}

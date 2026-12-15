import { useTranslation } from '@nocobase/i18n/client';

import type { RecordPageBundle } from '#components/record-page/model';
import { StatusBadge } from '#components/status-badge';

import type { CatalogHead } from '../catalogs/parts.js';
import { HeadFact } from './head-fact.js';
import { numberText } from './data.js';
import { useWarehousePanel } from './warehouse-panel.js';

const text = (value: unknown): string =>
  typeof value === 'string' ? value : '';

/**
 * The head of a warehouse (mock kho.html): the chip "Đang dùng", the facts row (type, parent, address), the counts of its tabs and the
 * reasons "Ngừng dùng kho" and Xoá are not offered while it still holds stock or has ledger rows.
 */
export function useWarehouseHead(
  bundle: RecordPageBundle | undefined,
): CatalogHead {
  const { t, i18n } = useTranslation();
  const id = bundle ? String(bundle.record.id) : '';
  const panel = useWarehousePanel(id).data?.data;
  const badge = bundle ? (
    <StatusBadge tone='success' size='sm'>
      {t('stockUi.item.inUse')}
    </StatusBadge>
  ) : undefined;
  if (!bundle || !panel) return { badge };
  const address = [text(bundle.record.addressLine1), text(bundle.record.city)]
    .filter(Boolean)
    .join(', ');
  const facts = [
    panel.warehouseType
      ? { label: t('stockUi.warehouse.facts.type'), value: panel.warehouseType }
      : undefined,
    panel.parentName
      ? { label: t('stockUi.warehouse.facts.parent'), value: panel.parentName }
      : undefined,
    address
      ? { label: t('stockUi.warehouse.facts.address'), value: address }
      : undefined,
  ].flatMap((fact) => (fact ? [fact] : []));
  return {
    badge,
    purpose:
      facts.length > 0 ? (
        <span className='flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm'>
          {facts.map((fact) => (
            <HeadFact key={fact.label} label={fact.label}>
              {fact.value}
            </HeadFact>
          ))}
        </span>
      ) : undefined,
    counts: {
      stock: panel.itemsWithStock,
      children: panel.children,
    },
    hiddenTabs: panel.isGroup ? [] : ['children'],
    deactivateBlocked:
      panel.itemsWithStock > 0
        ? t('stockUi.warehouse.deactivateBlocked', {
            count: panel.itemsWithStock,
            formatted: numberText(panel.itemsWithStock, i18n.language),
          })
        : undefined,
    deleteBlocked:
      panel.ledgerRows > 0
        ? t('stockUi.warehouse.deleteBlocked', {
            count: panel.ledgerRows,
            formatted: numberText(panel.ledgerRows, i18n.language),
          })
        : undefined,
  };
}

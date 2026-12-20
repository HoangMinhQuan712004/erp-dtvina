import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';

import { DocLines, type DocLineColumn } from '#components/document-form';

import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { formatAmount } from '../../catalogs/form-model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import type { PreviewItem } from './model.js';

/** Goods already sold or used: some of what was received is no longer in the warehouse. */
// eslint-disable-next-line react-refresh/only-export-components -- helpers sit beside the cells that use them
export const isPartial = (items: readonly PreviewItem[]): boolean =>
  items.some((item) => item.total !== undefined) &&
  items.some(
    (item) =>
      item.remainingQty !== null &&
      item.remainingQty !== undefined &&
      item.remainingQty < item.receivedQty,
  );

/**
 * "Giá nhập sau khi thêm chi phí": per line what it took, and the price before and after. Without the price fields
 * (`total` absent) only the goods and their quantity show. Where goods are gone it says what went into the stock and what
 * into the cost of goods already issued (mock `hang-da-ban`).
 */
export function ResultTable({
  items,
  manual,
  tableId = 'purchasing.landedResult',
}: {
  readonly items: readonly PreviewItem[];
  /** A share typed by hand, for the "Gõ tay" way of sharing. */
  readonly manual?: {
    readonly value: (item: PreviewItem) => string;
    readonly onChange: (item: PreviewItem, value: string) => void;
  };
  readonly tableId?: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const uoms = useCatalogRows('uom');
  const priced = items.some((item) => item.total !== undefined);
  const partial = isPartial(items);
  const figure = (value: number | string): string =>
    formatAmount(String(value), i18n.language);
  const price = (value: number): string =>
    figure(Math.round(value * 100) / 100);
  const unit = (item: PreviewItem): string => uoms.name(item.uom ?? '');

  const columns: DocLineColumn[] = [
    { key: 'item', header: t('purchasingLanded.result.item'), role: 'name' },
    ...(!partial
      ? [
          {
            key: 'qty',
            header: t('purchasingLanded.result.qty'),
            role: 'quantity' as const,
            width: '7.5rem',
          },
          {
            key: 'uom',
            header: t('purchasingScreens.unitColumn'),
            role: 'text' as const,
            width: 'minmax(3.5rem,7rem)',
          },
        ]
      : []),
    ...(partial
      ? [
          {
            key: 'left',
            header: t('purchasingLanded.result.left'),
            role: 'amount' as const,
            width: '6.5rem',
            wrapHeader: true,
          },
        ]
      : []),
    ...(priced && !partial
      ? [
          {
            key: 'before',
            header: t('purchasingLanded.result.before'),
            role: 'amount' as const,
            width: '7rem',
          },
        ]
      : []),
    ...(priced && !partial
      ? [
          {
            key: 'share',
            header: t('purchasingLanded.result.share'),
            role: 'amount' as const,
            width: manual ? '9.5rem' : '7rem',
            wrapHeader: true,
          },
        ]
      : []),
    ...(partial
      ? [
          {
            key: 'toStock',
            header: t('purchasingLanded.result.toStock'),
            role: 'amount' as const,
            width: '7rem',
            wrapHeader: true,
          },
          {
            key: 'toIssued',
            header: t('purchasingLanded.result.toIssued'),
            role: 'amount' as const,
            width: '7rem',
            wrapHeader: true,
          },
        ]
      : []),
    ...(priced
      ? [
          {
            key: 'after',
            header: t('purchasingLanded.result.after'),
            role: 'amount' as const,
            width: '8rem',
          },
          {
            key: 'rise',
            header: t('purchasingLanded.result.rise'),
            role: 'amount' as const,
            width: '6.5rem',
          },
        ]
      : []),
  ];

  const cell = (item: PreviewItem, column: DocLineColumn): ReactNode => {
    switch (column.key) {
      case 'item':
        return (
          <span className='grid'>
            <span className='font-medium break-words'>{item.itemName}</span>
            {partial ? (
              <span className='text-12 text-muted-foreground tabular-nums'>
                {t('purchasingLanded.result.receivedOf', {
                  qty: figure(item.lineQty),
                  unit: unit(item),
                })}
                {item.total === undefined
                  ? ''
                  : t('purchasingLanded.result.shareOf', {
                      amount: figure(item.total),
                    })}
              </span>
            ) : null}
          </span>
        );
      case 'qty':
        return (
          <span className='tabular-nums'>{figure(item.lineQty)}</span>
        );
      // The unit has its own column (owner 2026-12-19, record-layout rule 22b).
      case 'uom':
        return <span>{unit(item)}</span>;
      case 'left':
        return (
          <span className='tabular-nums'>
            {item.remainingQty === null ? '' : figure(item.remainingQty)}
          </span>
        );
      case 'before':
        return (
          <span className='tabular-nums'>{price(item.rateBefore ?? 0)}</span>
        );
      case 'share':
        return manual ? (
          <NumberCell
            value={manual.value(item)}
            onChange={(next) => manual.onChange(item, next)}
            unit='money'
            column='share'
            label={`${t('purchasingLanded.result.share')}: ${item.itemName}`}
            placeholder='0'
            className='w-full min-w-0 pointer-coarse:h-11'
          />
        ) : (
          <span className='tabular-nums'>{figure(item.total ?? 0)}</span>
        );
      case 'toStock':
        return (
          <span className='tabular-nums'>{figure(item.toStock ?? 0)}</span>
        );
      case 'toIssued':
        return (
          <span className='tabular-nums'>{figure(item.toIssued ?? 0)}</span>
        );
      case 'rise':
        return (
          <span className='tabular-nums'>
            {figure(
              Math.round(((item.rateAfter ?? 0) - (item.rateBefore ?? 0)) * 100) /
                100,
            )}
          </span>
        );
      default:
        return (
          <span className='font-semibold tabular-nums'>
            {price(item.rateAfter ?? 0)}
          </span>
        );
    }
  };

  return (
    <DocLines<PreviewItem & { readonly id: string }>
      mode='view'
      tableId={tableId}
      rows={items.map((item) => ({ ...item, id: item.receiptItemId }))}
      columns={columns}
      renderCell={(row, column) => cell(row, column)}
      cardBody={(row) => (
        <div className='grid gap-1 text-13'>
          {columns.slice(1).map((column) => (
            <div
              key={column.key}
              className='flex items-center justify-between gap-3'
            >
              <span className='text-muted-foreground'>{column.header}</span>
              {cell(row, column)}
            </div>
          ))}
        </div>
      )}
      cellDeps={[t, i18n.language, items, manual]}
      rowLabel={(_row, index) =>
        t('purchasingScreens.rowLabel', { number: index + 1 })
      }
      rowTitle={(row) => row.itemName}
    />
  );
}

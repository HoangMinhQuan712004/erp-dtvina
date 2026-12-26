/** "Sổ kho" of a voucher in a project of short forms (mau xem-khac): goods in and goods out apart, the cost of each move. */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import type { DocLineColumn } from '#components/document-form';
import { SHORT_WIDTH } from '#components/short-form';
import { dayText } from '#lib/day-text';

import { formatAmount, type LineDraft } from '../catalogs/form-model.js';
import type { LedgerRow } from './ledger-rows.js';
import { viewItem, ViewLines } from './view-parts.js';

const LOT_PATH = '/stock/batches';

export function ShortLedger({
  rows,
}: {
  readonly rows: readonly LedgerRow[];
}): ReactElement {
  const { t, i18n } = useTranslation();
  const amount = (value: number): string =>
    formatAmount(String(Math.round(value * 1000) / 1000), i18n.language);
  const money = (value: number): string =>
    formatAmount(String(Math.round(value)), i18n.language);
  const head = (key: string): string => t(`stockScreens.ledger.${key}`);
  const byKey = new Map<string, LedgerRow>(
    rows.map((row, index) => [`${row.id}-${index}`, row] as const),
  );
  const lines: readonly LineDraft[] = [...byKey.keys()].map((key) => ({
    key,
    values: {},
  }));
  // The server sends no money to a person without "Giá mua, giá vốn": then no money column either.
  const priced = rows.some((row) => row.valuationRate !== undefined);
  const column = (
    key: string,
    header: string,
    role: DocLineColumn['role'],
    width?: string,
  ): DocLineColumn => ({ key, header, role, width });
  const columns: DocLineColumn[] = [
    column('item', head('item'), 'name'),
    ...(rows.some((row) => row.batchNo)
      ? [column('batch', head('batchNo'), 'text', SHORT_WIDTH.own)]
      : []),
    // A phone's card says the warehouse at the right of its figures, without a label.
    {
      ...column('warehouse', head('warehouse'), 'text', SHORT_WIDTH.own),
      cardBare: true,
    },
    column('in', head('in'), 'quantity', SHORT_WIDTH.qty),
    column('out', head('out'), 'quantity', SHORT_WIDTH.qty),
    column('uom', head('uom'), 'text', SHORT_WIDTH.uom),
    column('after', head('qtyAfterTransaction'), 'quantity', SHORT_WIDTH.qty),
    ...(priced
      ? [column('cost', head('cost'), 'amount', SHORT_WIDTH.amount)]
      : []),
  ];
  const cell = (line: LineDraft, key: string): ReactNode => {
    const row = byKey.get(line.key);
    if (!row) return null;
    const dim = row.isCancelled ? 'text-muted-foreground' : '';
    const figure = (text: string, extra?: string): ReactNode =>
      text ? (
        <span className={cn('tabular-nums', extra, dim)}>{text}</span>
      ) : null;
    switch (key) {
      case 'item':
        return viewItem(row.itemCode, row.itemName);
      case 'batch':
        return row.batchNo ? (
          <span className='grid'>
            {row.batchId ? (
              <Link
                to={`${LOT_PATH}/${encodeURIComponent(row.batchId)}`}
                className='font-semibold text-primary'
              >
                {row.batchNo}
              </Link>
            ) : (
              <span>{row.batchNo}</span>
            )}
            {row.expiryDate ? (
              <span className='text-xs text-muted-foreground'>
                {t('stockScreens.ledger.expires', {
                  day: dayText(row.expiryDate),
                })}
              </span>
            ) : null}
          </span>
        ) : null;
      case 'warehouse':
        return (
          <span
            className={cn('ledger-warehouse', dim)}
            title={row.warehouseName}
          >
            {row.warehouseName}
          </span>
        );
      case 'in':
        return figure(
          row.actualQty > 0 ? amount(row.actualQty) : '',
          'font-bold text-tone-green-foreground',
        );
      case 'out':
        return figure(
          row.actualQty < 0 ? amount(-row.actualQty) : '',
          'font-bold text-tone-orange-foreground',
        );
      case 'uom':
        return row.uomName ?? '';
      case 'after':
        return figure(amount(row.qtyAfterTransaction), 'font-bold');
      case 'cost':
        return figure(money(Math.abs(row.stockValueDifference)));
      default:
        return null;
    }
  };
  return (
    <ViewLines
      tableId='stock.voucher.ledger.short'
      rows={lines}
      columns={columns}
      cell={cell}
      nameOf={(line) => byKey.get(line.key)?.itemName ?? ''}
      shortCardColumns={
        priced
          ? ['warehouse', 'in', 'out', 'uom', 'cost']
          : ['warehouse', 'in', 'out', 'uom']
      }
    />
  );
}

import { useTranslation } from '@nocobase/i18n/client';
import { Info } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';

import {
  DocLines,
  DocumentFrame,
  DocView,
  type DocLineColumn,
} from '#components/document-form';
import { FigureRow, PropertyGroup } from '#components/record-frame/groups';
import { dayText } from '#lib/day-text';

import { formatAmount } from '../../catalogs/form-model.js';
import { useMoney, usePurchaseDefaults } from '../shared-hooks.js';
import { returnFacts } from './facts.js';
import type { ReturnView } from './model.js';

type Line = ReturnView['lines'][number];

/** A confirmed or cancelled return: what went back, what it took off the debt and what was handed over. */
export function ReturnDetails({
  view,
}: {
  readonly view: ReturnView;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const { companyCurrency } = usePurchaseDefaults();
  const withUnit = useMoney(view.currency, companyCurrency);
  const figure = (value: number): string =>
    formatAmount(String(value), i18n.language);
  const prices = view.money !== undefined;
  const short = view.lines.some((line) => line.orderShort !== null);

  const columns: DocLineColumn[] = [
    { key: 'item', header: t('purchasingReturns.form.item'), role: 'name' },
    {
      key: 'qty',
      header: t('purchasingReturns.view.qty'),
      role: 'quantity',
      width: '5.5rem',
    },
    { key: 'uom', header: t('k57b.unitColumn'), role: 'text', width: '4.5rem' },
    ...(prices
      ? [
          {
            key: 'rate',
            header: t('purchasingReturns.view.rate'),
            role: 'amount' as const,
            width: '6rem',
          },
          {
            key: 'amount',
            header: t('purchasingReturns.view.amount'),
            role: 'amount' as const,
            width: '7.5rem',
          },
        ]
      : []),
    ...(short
      ? [
          {
            key: 'short',
            header: t('purchasingReturns.view.short'),
            role: 'amount' as const,
            width: '6.5rem',
            wrapHeader: true,
          },
        ]
      : []),
  ];
  const qtyText = (line: Line): string =>
    `${figure(line.qty)} ${line.uomName ?? ''}`;
  const shortNode = (line: Line): ReactNode =>
    line.orderShort === null ? null : line.orderShort > 0 ? (
      <span className='font-semibold text-destructive tabular-nums'>
        {`${figure(line.orderShort)} ${line.uomName ?? ''}`}
      </span>
    ) : (
      <span className='font-medium text-tone-green-foreground'>
        {t('purchasingReturns.form.full')}
      </span>
    );
  const cell = (line: Line, column: DocLineColumn): ReactNode => {
    switch (column.key) {
      case 'item':
        // The reason sits under the name: a column of its own pushes the money out of the drawer.
        return (
          <span className='grid min-w-0'>
            <span className='font-medium break-words'>{line.itemName}</span>
            <span className='text-12 break-words text-muted-foreground'>
              {line.returnReason}
            </span>
          </span>
        );
      case 'qty':
        return <span className='tabular-nums'>{figure(line.qty)}</span>;
      case 'uom':
        return (
          <span className='text-muted-foreground'>{line.uomName ?? ''}</span>
        );
      case 'rate':
        return (
          <span className='tabular-nums'>
            {line.rate === undefined ? '' : figure(line.rate)}
          </span>
        );
      case 'amount':
        return (
          <span className='tabular-nums'>
            {line.amount === undefined ? '' : figure(line.amount)}
          </span>
        );
      default:
        return shortNode(line);
    }
  };
  const card = (line: Line): ReactNode => (
    <div className='grid gap-1 text-13'>
      <div className='flex flex-wrap justify-between gap-x-3'>
        <span className='tabular-nums'>
          {qtyText(line)}
          {line.rate === undefined ? '' : ` × ${figure(line.rate)}`}
        </span>
        {line.amount === undefined ? null : (
          <span className='font-semibold tabular-nums'>
            {figure(line.amount)}
          </span>
        )}
      </div>
      <div className='flex flex-wrap justify-between gap-x-3 text-muted-foreground'>
        <span className='break-words'>{line.returnReason}</span>
        {line.orderShort ? (
          <span>
            {t('purchasingReturns.view.shortOf', {
              qty: `${figure(line.orderShort)} ${line.uomName ?? ''}`,
            })}
          </span>
        ) : null}
      </div>
    </div>
  );

  const money = view.money;
  const locked = view.buttons.cancel.shown && view.buttons.cancel.reason;
  const handed: [string, string][] = [
    [
      t('purchasingReturns.view.at'),
      view.postingDate
        ? `${dayText(view.postingDate)} ${(view.postingTime ?? '').slice(0, 5)}`
        : '',
    ],
    [
      t('purchasingReturns.fields.returnDocumentNo'),
      view.returnDocumentNo ?? '',
    ],
    [t('purchasingReturns.fields.collectedBy'), view.collectedBy ?? ''],
    [t('purchasingReturns.fields.billNo'), view.billNo ?? ''],
    [
      t('purchasingReturns.fields.billDate'),
      view.billDate ? dayText(view.billDate) : '',
    ],
    [
      t('purchasingReturns.adjustment.receivedDate'),
      view.adjustmentReceivedDate ? dayText(view.adjustmentReceivedDate) : '',
    ],
  ];

  return (
    <DocumentFrame
      summary={[view.supplierName ?? ''].filter(Boolean)}
      top={
        <DocView
          facts
          meta={returnFacts(t, {
            type: view.type,
            supplierName: view.supplierName,
            source: view.source,
            orders: view.orders,
            warehouses: view.lines.map((line) => line.warehouseName),
          })}
        />
      }
      lines={
        <div className='grid min-w-0 gap-3'>
          {locked ? (
            <div
              data-slot='return-locked'
              className='flex gap-2 rounded-lg border px-3 py-2 text-13'
            >
              <Info
                aria-hidden
                className='mt-0.5 size-4 shrink-0 text-primary'
              />
              <p>
                {t(`docs.errors.${view.buttons.cancel.reason}`, {
                  list: view.buttons.cancel.list,
                })}
              </p>
            </div>
          ) : null}
          <DocLines<Line>
            mode='view'
            tableId='purchasing.returnViewLines'
            rows={view.lines}
            columns={columns}
            renderCell={(row, column, _index, layout) =>
              layout === 'card' && column.key === 'item' ? (
                <span className='text-14 font-semibold break-words'>
                  {row.itemName}
                </span>
              ) : (
                cell(row, column)
              )
            }
            cardBody={(row) => card(row)}
            cellDeps={[t, i18n.language, view]}
            rowLabel={(_row, index) =>
              t('purchasingScreens.rowLabel', { number: index + 1 })
            }
            rowTitle={(row) => row.itemName ?? ''}
          />
        </div>
      }
      totals={
        money ? (
          <PropertyGroup title={t('purchasingReturns.view.money')}>
            <FigureRow
              label={t('purchasingReturns.money.goods')}
              value={figure(money.goods)}
            />
            {money.tax ? (
              <FigureRow
                label={t('purchasingReturns.money.tax')}
                value={figure(money.tax)}
              />
            ) : null}
            {view.status === 'cancelled' || view.status === 'review' ? (
              <FigureRow
                big
                label={t('purchasingReturns.view.total')}
                value={withUnit(money.total)}
              />
            ) : (
              <>
                <FigureRow
                  label={t('purchasingReturns.view.takenOff')}
                  value={figure(money.takenOff)}
                />
                <FigureRow
                  label={t('purchasingReturns.money.left')}
                  value={figure(money.sourceOwed)}
                />
                <FigureRow
                  big
                  label={
                    money.owedBack > 0
                      ? t('purchasingReturns.money.owedBack')
                      : t('purchasingReturns.view.total')
                  }
                  value={withUnit(
                    money.owedBack > 0 ? money.owedBack : money.total,
                  )}
                />
                {money.taxLater > 0 ? (
                  <p className='text-12 text-muted-foreground'>
                    {t('purchasingReturns.view.taxLater', {
                      amount: withUnit(money.taxLater),
                    })}
                  </p>
                ) : null}
              </>
            )}
          </PropertyGroup>
        ) : undefined
      }
      totalsWide
      placement='page'
      after={
        <div className='grid gap-4'>
          <PropertyGroup title={t('purchasingReturns.view.handed')}>
            {handed.map(([label, value]) =>
              value ? (
                <FigureRow key={label} label={label} value={value} />
              ) : null,
            )}
          </PropertyGroup>
        </div>
      }
    />
  );
}

type StockRow = {
  readonly id: string;
  readonly itemName: string | null;
  readonly warehouseName: string | null;
  readonly qty: number;
  readonly uomName?: string | null;
  readonly value?: number;
};

/** "Sổ kho" of a confirmed return: what left each warehouse, in stock units. */
export function ReturnStock({
  view,
}: {
  readonly view: ReturnView;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const figure = (value: number): string =>
    formatAmount(String(value), i18n.language);
  const rows = (view.stock as readonly Omit<StockRow, 'id'>[]).map(
    (row, index) => ({ ...row, id: String(index) }),
  );
  if (!rows.length)
    return (
      <p className='py-6 text-center text-13 text-muted-foreground'>
        {t('purchasingReturns.view.noStock')}
      </p>
    );
  const columns: DocLineColumn[] = [
    { key: 'item', header: t('purchasingReturns.form.item'), role: 'name' },
    {
      key: 'warehouse',
      header: t('purchasingReturns.warehouse'),
      role: 'text',
      width: '10rem',
    },
    {
      key: 'qty',
      header: t('purchasingReturns.view.stockQty'),
      role: 'quantity',
      width: '9rem',
    },
    ...(rows.some((row) => row.value !== undefined)
      ? [
          {
            key: 'value',
            header: t('purchasingReturns.view.stockValue'),
            role: 'amount' as const,
            width: '8rem',
          },
        ]
      : []),
  ];
  return (
    <DocLines<StockRow>
      mode='view'
      tableId='purchasing.returnStock'
      rows={rows}
      columns={columns}
      renderCell={(row, column) =>
        column.key === 'item' ? (
          <span className='font-medium break-words'>{row.itemName}</span>
        ) : column.key === 'warehouse' ? (
          row.warehouseName
        ) : (
          <span className='tabular-nums'>
            {column.key === 'qty'
              ? `${figure(row.qty)} ${row.uomName ?? ''}`.trim()
              : figure(row.value ?? 0)}
          </span>
        )
      }
      cardBody={(row) => (
        <div className='flex flex-wrap justify-between gap-x-3 text-13'>
          <span>{row.warehouseName}</span>
          <span className='tabular-nums'>
            {`${figure(row.qty)} ${row.uomName ?? ''}`.trim()}
          </span>
          {row.value === undefined ? null : (
            <span className='tabular-nums'>{figure(row.value)}</span>
          )}
        </div>
      )}
      cellDeps={[t, i18n.language, view]}
      rowLabel={(_row, index) =>
        t('purchasingScreens.rowLabel', { number: index + 1 })
      }
      rowTitle={(row) => row.itemName ?? ''}
    />
  );
}

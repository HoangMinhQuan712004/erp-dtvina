/** The view of a stock count or an opening stock that is no longer a draft, in a project of short forms (mau-that/xem-kiem-ke). */
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import type { DocLineColumn } from '#components/document-form';
import type { DocumentTypeDescription } from '#components/document-list';
import type { RecordPageContextValue } from '#components/record-page/context';
import { SHORT_WIDTH, ShortFacts, ShortTotals } from '#components/short-form';
import { ViewFact } from '#components/short-form/view';
import { dayText } from '#lib/day-text';

import {
  draftOf,
  textOf,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { useCatalogRows } from '../catalog-rows.js';
import { useViewText, viewItem, ViewLines } from '../view-parts.js';
import { figuresOf, numberOf, totalsOf, type CountState } from './model.js';

const rowsOfRecord = (
  page: RecordPageContextValue,
  description: DocumentTypeDescription,
): readonly LineDraft[] =>
  draftOf(description, page.bundle.record).lines.items ?? [];

const pricedOf = (description: DocumentTypeDescription): boolean =>
  Boolean(
    description.lines
      .find((line) => line.key === 'items')
      ?.fields.some((field) => field.name === 'valuationRate'),
  );

const openingOf = (page: RecordPageContextValue): boolean =>
  textOf(page.bundle.record.purpose) === 'openingStock';

const openingValueOf = (rows: readonly LineDraft[]): number =>
  rows.reduce(
    (sum, row) =>
      sum + numberOf(row.values.qty) * numberOf(row.values.valuationRate),
    0,
  );

const signedText = (value: number, text: string): string =>
  value > 0 ? `+${text}` : text;

export function CountViewLeft({
  page,
  description,
}: {
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  const warehouses = useCatalogRows('warehouse');
  const text = useViewText();
  if (!description) return null;
  const record = page.bundle.record;
  const opening = openingOf(page);
  const rows = rowsOfRecord(page, description);
  const totals = totalsOf(rows);
  const value = opening ? openingValueOf(rows) : totals.net;
  return (
    <>
      {pricedOf(description) ? (
        <section data-short-party>
          <span className='text-13 font-semibold text-muted-foreground'>
            {t(
              opening
                ? 'stockShort.count.openingTotal'
                : 'stockShort.count.net',
            )}
          </span>
          <b className='block text-3xl tabular-nums'>
            {opening ? text.money(value) : signedText(value, text.money(value))}{' '}
            <small className='text-14 font-normal text-muted-foreground'>
              {t('stockScreens.currency')}
            </small>
          </b>
          {opening ? null : (
            <dl className='mt-3 grid grid-cols-[1fr_auto] gap-y-2 border-t pt-3 text-14'>
              <dt className='text-muted-foreground'>
                {t('stockShort.view.over')}
              </dt>
              <dd className='font-semibold text-tone-amber-foreground tabular-nums'>
                {signedText(totals.over.value, text.money(totals.over.value))}
              </dd>
              <dt className='text-muted-foreground'>
                {t('stockShort.view.short')}
              </dt>
              <dd className='font-semibold text-destructive tabular-nums'>
                {totals.short.value
                  ? text.money(-totals.short.value)
                  : text.money(0)}
              </dd>
            </dl>
          )}
        </section>
      ) : null}
      <ShortFacts>
        <ViewFact
          label={t('stockVouchers.stockReconciliation.fields.setWarehouse')}
        >
          {warehouses.name(record.setWarehouse)}
        </ViewFact>
        <ViewFact
          label={t(
            opening
              ? 'stockShort.count.startAt'
              : 'stockShort.count.countedAt',
          )}
        >
          {`${dayText(textOf(record.postingDate))} ${textOf(record.postingTime).slice(0, 5)}`.trim()}
        </ViewFact>
        <ViewFact
          label={t('stockVouchers.stockReconciliation.fields.purpose')}
        >
          {t(`stockVouchers.options.purpose.${textOf(record.purpose)}`, {
            defaultValue: textOf(record.purpose),
          })}
        </ViewFact>
        <ViewFact
          label={t('stockShort.view.note')}
          empty={t('stockShort.noNote')}
        >
          {textOf(record.remarks)}
        </ViewFact>
      </ShortFacts>
    </>
  );
}

type Filter = 'all' | 'match' | 'over' | 'short';

export function CountViewMain({
  page,
  description,
}: {
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription;
}): ReactElement {
  const { t } = useTranslation();
  const warehouses = useCatalogRows('warehouse');
  const uoms = useCatalogRows('uom');
  const items = useCatalogRows('item');
  const text = useViewText();
  const [filter, setFilter] = useState<Filter>('all');
  const record = page.bundle.record;
  const opening = openingOf(page);
  const priced = pricedOf(description);
  const rows = rowsOfRecord(page, description);
  const totals = totalsOf(rows);
  const nameOf = (row: LineDraft): string =>
    textOf(
      page.bundle.refs?.catalogs?.item?.[row.values.itemCode ?? '']?.name,
    ) ||
    row.values.itemName ||
    items.name(row.values.itemCode);
  const shown =
    opening || filter === 'all'
      ? rows
      : rows.filter((row) => figuresOf(row).state === (filter as CountState));
  const column = (
    key: string,
    header: string,
    role: DocLineColumn['role'],
    width?: string,
  ): DocLineColumn => ({ key, header, role, width });
  const lot = rows.some((row) => row.values.batchNo)
    ? [column('batch', t('stockShort.lot'), 'text', '128px')]
    : [];
  const otherPlaces = rows.some(
    (row) =>
      row.values.warehouse && row.values.warehouse !== record.setWarehouse,
  )
    ? [column('warehouse', t('stockShort.count.place'), 'text', SHORT_WIDTH.own)]
    : [];
  const item = column('item', t('stockScreens.entry.lines.item'), 'name');
  const uom = column('uom', t('k57b.unitColumn'), 'text', '64px');
  const columns: DocLineColumn[] = opening
    ? [
        item,
        column(
          'counted',
          t('stockScreens.count.lines.openQty'),
          'quantity',
          SHORT_WIDTH.qty,
        ),
        uom,
        ...(priced
          ? [
              column('rate', t('stockShort.rate'), 'rate', SHORT_WIDTH.rate),
              column(
                'amount',
                t('stockScreens.entry.lines.amount'),
                'amount',
                SHORT_WIDTH.amount,
              ),
            ]
          : []),
        ...lot,
        ...otherPlaces,
      ]
    : [
        item,
        ...lot,
        column('book', t('stockScreens.count.lines.book'), 'quantity', '88px'),
        column(
          'counted',
          t('stockScreens.count.lines.counted'),
          'quantity',
          '88px',
        ),
        uom,
        column('diff', t('stockScreens.count.lines.diff'), 'text', '104px'),
        ...(priced
          ? [
              column('rate', t('stockShort.rate'), 'rate', '104px'),
              column(
                'diffValue',
                t('stockShort.count.value'),
                'amount',
                '112px',
              ),
            ]
          : []),
        ...otherPlaces,
      ];
  const rateOf = (row: LineDraft): number =>
    opening ? numberOf(row.values.valuationRate) : figuresOf(row).rate;
  const cell = (row: LineDraft, key: string): ReactNode => {
    const figures = figuresOf(row);
    switch (key) {
      case 'item':
        return (
          <span className='flex min-w-0 flex-col gap-1'>
            {viewItem(row.values.itemCode ?? '', nameOf(row))}
            {/* A phone's card shows the name and one figure: the count is said under the name. */}
            {opening ? null : (
              <span className='text-13 text-muted-foreground sm:hidden'>
                {t('stockShort.view.counted', {
                  book: text.qty(figures.book),
                  counted:
                    figures.counted === null
                      ? t('stockScreens.count.lines.notCounted')
                      : text.qty(figures.counted),
                })}
              </span>
            )}
          </span>
        );
      case 'batch':
        return row.values.batchNo ?? '';
      case 'book':
        return <span className='tabular-nums'>{text.qty(figures.book)}</span>;
      case 'counted':
        return figures.counted === null ? (
          <span className='text-muted-foreground'>
            {t('stockScreens.count.lines.notCounted')}
          </span>
        ) : (
          <b className='tabular-nums'>{text.qty(figures.counted)}</b>
        );
      case 'uom':
        return uoms.name(row.values.stockUom);
      case 'diff': {
        if (figures.state === 'uncounted')
          return (
            <span className='text-muted-foreground'>
              {t('stockScreens.count.lines.keep')}
            </span>
          );
        const qty = figures.diffQty;
        return (
          <span
            className={cn(
              'inline-flex rounded-md px-2 py-0.5 text-13 font-semibold whitespace-nowrap tabular-nums',
              qty < 0
                ? 'bg-destructive/10 text-destructive'
                : qty > 0
                  ? 'bg-tone-amber-surface text-tone-amber-foreground'
                  : 'bg-tone-green-surface text-tone-green-foreground',
            )}
          >
            {qty < 0
              ? t('stockShort.count.under', { qty: text.qty(-qty) })
              : qty > 0
                ? t('stockShort.count.over', { qty: text.qty(qty) })
                : t('stockShort.count.same')}
          </span>
        );
      }
      case 'rate':
        return <span className='tabular-nums'>{text.money(rateOf(row))}</span>;
      case 'amount':
        return (
          <b className='tabular-nums'>
            {text.money(numberOf(row.values.qty) * rateOf(row))}
          </b>
        );
      case 'diffValue':
        return figures.diffValue ? (
          <b
            className={cn(
              'tabular-nums',
              figures.diffValue < 0 && 'text-destructive',
            )}
          >
            {signedText(figures.diffValue, text.money(figures.diffValue))}
          </b>
        ) : null;
      case 'warehouse':
        return warehouses.name(row.values.warehouse);
      default:
        return null;
    }
  };
  const tile = (
    value: Filter,
    label: string,
    count: number,
    note: string,
    tone?: string,
  ): ReactElement => (
    <button
      type='button'
      aria-pressed={filter === value}
      onClick={() => setFilter(value)}
      className={cn(
        'flex min-h-16 min-w-0 flex-col gap-1 rounded-xl border bg-card px-3 py-2 text-left',
        filter === value && 'border-primary bg-primary/5',
      )}
    >
      <span className='text-13 font-semibold text-muted-foreground'>
        {label}
      </span>
      <span className='flex min-w-0 items-baseline gap-2'>
        <b className={cn('text-xl tabular-nums', tone)}>{count}</b>
        <span className='truncate text-12 text-muted-foreground'>{note}</span>
      </span>
    </button>
  );
  return (
    <div data-slot='view-main' className='flex min-h-0 flex-1 flex-col gap-3'>
      {opening ? null : (
        <div
          role='group'
          aria-label={t('stockScreens.count.filters.label')}
          className='grid shrink-0 grid-cols-2 gap-2 @min-[40rem]/doc:grid-cols-4'
        >
          {tile(
            'all',
            t('stockShort.count.all'),
            totals.total,
            t('stockShort.count.counted', { count: totals.counted }),
          )}
          {tile(
            'match',
            t('stockShort.count.match'),
            totals.match,
            '',
            'text-tone-green-foreground',
          )}
          {tile(
            'over',
            t('stockShort.view.over'),
            totals.over.lines,
            priced ? text.money(totals.over.value) : '',
            'text-tone-amber-foreground',
          )}
          {tile(
            'short',
            t('stockShort.view.short'),
            totals.short.lines,
            priced ? text.money(totals.short.value) : '',
            'text-destructive',
          )}
        </div>
      )}
      <ViewLines
        tableId={opening ? 'stock.openingView' : 'stock.countView'}
        rows={shown}
        columns={columns}
        cell={cell}
        nameOf={nameOf}
      />
      <ShortTotals
        total={
          priced
            ? {
                key: 'total',
                label: t(
                  opening
                    ? 'stockShort.count.openingTotal'
                    : 'stockShort.count.net',
                ),
                value: `${
                  opening
                    ? text.money(openingValueOf(rows))
                    : signedText(totals.net, text.money(totals.net))
                } ${t('stockScreens.currency')}`,
              }
            : {
                key: 'total',
                label: t('stockShort.count.progress'),
                value: `${totals.counted} / ${totals.total}`,
              }
        }
      />
    </div>
  );
}

/** The view of a lot in a project of short forms (mau-that/xem-lo): what is left of it, where, and what moved it. */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import type { DocLineColumn } from '#components/document-form';
import { ItemThumb } from '#components/item-photo';
import type { RecordPageContextValue } from '#components/record-page/context';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import { textOf, type LineDraft } from '../catalogs/form-model.js';
import { useCatalogRows } from './catalog-rows.js';
import { useVoucherPath } from './reports/model.js';
import { useViewText, ViewLines } from './view-parts.js';

interface Move {
  readonly date: string;
  readonly voucherType: string;
  /** Of a stock entry: receipt, issue or transfer. */
  readonly purpose?: string | null;
  readonly voucherId: string;
  readonly voucherNumber: string | null;
  readonly warehouseName: string;
  readonly qty: number;
  readonly remaining: number;
}

interface Trace {
  readonly subject?: {
    readonly itemName: string;
    readonly itemNumber: string | null;
    readonly uomName: string | null;
    readonly manufacturingDate: string | null;
    readonly expiryDate: string | null;
  };
  readonly summary?: {
    readonly received: number;
    readonly issued: number;
    readonly remaining: number;
  };
  readonly rows?: readonly Move[];
}

interface Balance {
  readonly warehouse: string;
  readonly warehouseName: string;
  readonly closing: number;
  /** Absent for whoever sees no cost. */
  readonly closingValue?: number;
  readonly uomName: string | null;
}

/** The last movements shown; the whole trail is on "Truy vết". */
const LATEST = 50;

function useTrace(itemCode: string, batchNo: string) {
  return useListData<{ data: Trace }>(
    `stock/lots/moves?${new URLSearchParams({ itemCode, batchNo })}`,
    { active: Boolean(itemCode && batchNo), scopes: ['stock/panel'] },
  ).data?.data;
}

export function LotViewLeft({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement | null {
  const { t } = useTranslation();
  const text = useViewText();
  const record = page.bundle.record;
  const itemCode = textOf(record.itemCode);
  const picture = useCatalogRows('item').byId.get(itemCode)?.imageFileId;
  const trace = useTrace(itemCode, textOf(record.name));
  const subject = trace?.subject;
  const summary = trace?.summary;
  if (!subject || !summary) return null;
  const unit = subject.uomName ?? '';
  const amount = (value: number): string => `${text.qty(value)} ${unit}`;
  return (
    <>
      <div className='flex items-center gap-3 @min-[73.75rem]/record:grid'>
        <div className='flex size-[88px] shrink-0 items-center justify-center rounded-xl bg-muted/60 @min-[73.75rem]/record:h-44 @min-[73.75rem]/record:w-full'>
          <ItemThumb
            fileId={typeof picture === 'string' ? picture : undefined}
            itemId={itemCode}
            size={88}
          />
        </div>
        <div className='min-w-0'>
          <Link
            to={`/stock/items/${encodeURIComponent(itemCode)}`}
            className='block text-lg font-bold break-words hover:underline'
          >
            {subject.itemName}
          </Link>
          <span className='text-13 font-semibold text-primary'>
            {subject.itemNumber}
          </span>
        </div>
      </div>
      <section data-short-party>
        <span className='text-13 font-semibold text-muted-foreground'>
          {t('stockShort.view.lotLeft')}
        </span>
        <p className='text-[2rem] leading-tight font-bold tabular-nums'>
          {text.qty(summary.remaining)}{' '}
          <span className='text-base font-semibold text-muted-foreground'>
            {unit}
          </span>
        </p>
        <div className='mt-2 grid gap-1 border-t pt-2 text-sm'>
          <div className='flex justify-between'>
            <span className='text-muted-foreground'>
              {t('stockShort.view.lotIn')}
            </span>
            <b className='tabular-nums'>{amount(summary.received)}</b>
          </div>
          <div className='flex justify-between'>
            <span className='text-muted-foreground'>
              {t('stockShort.view.lotOut')}
            </span>
            <b className='tabular-nums'>{amount(summary.issued)}</b>
          </div>
        </div>
      </section>
    </>
  );
}

export function LotViewMain({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t } = useTranslation();
  const pathOf = useVoucherPath();
  const text = useViewText();
  const record = page.bundle.record;
  const itemCode = textOf(record.itemCode);
  const batchNo = textOf(record.name);
  const trace = useTrace(itemCode, batchNo);
  const held =
    useListData<{ data: { rows: readonly Balance[] } }>(
      `stock/trace/batch-balance?${new URLSearchParams({ itemCode, batchNo })}`,
      { active: Boolean(itemCode && batchNo), scopes: ['stock/panel'] },
    ).data?.data.rows ?? [];
  const moves = [...(trace?.rows ?? [])].reverse().slice(0, LATEST);
  const priced = held.some((row) => row.closingValue !== undefined);

  const column = (
    key: string,
    header: string,
    role: DocLineColumn['role'],
    width?: string,
  ): DocLineColumn => ({ key, header, role, width });

  const stockRows: LineDraft[] = held.map((row) => ({
    key: row.warehouse,
    values: {
      warehouse: row.warehouseName,
      left: String(row.closing),
      uom: row.uomName ?? '',
      value: String(row.closingValue ?? ''),
    },
  }));
  const moveRows: LineDraft[] = moves.map((move, index) => ({
    key: `${move.voucherId}-${index}`,
    values: {
      number: move.voucherNumber ?? '',
      type: move.voucherType,
      purpose: move.purpose ?? '',
      id: move.voucherId,
      date: move.date,
      warehouse: move.warehouseName,
      in: move.qty > 0 ? String(move.qty) : '',
      out: move.qty < 0 ? String(-move.qty) : '',
      left: String(move.remaining),
    },
  }));

  return (
    <div data-slot='view-main' className='flex flex-col gap-6'>
      <section className='flex flex-col gap-2'>
        <Heading
          title={t('stockShort.view.lotWhere')}
          note={
            trace ? t('stockShort.view.lotPlaces', { count: held.length }) : ''
          }
        />
        {trace && stockRows.length === 0 ? (
          <Nothing>{t('stockShort.view.lotNoStock')}</Nothing>
        ) : null}
        {stockRows.length ? (
          <ViewLines
            tableId='view.lot.stock'
            shortCardColumns={priced ? ['left', 'value'] : ['left']}
            rows={stockRows}
            columns={[
              column('warehouse', t('stockShort.view.warehouse'), 'name'),
              column('left', t('stockShort.view.onHand'), 'quantity'),
              column('uom', t('k57b.unitColumn'), 'text', '5rem'),
              ...(priced
                ? [column('value', t('stockShort.view.value'), 'amount')]
                : []),
            ]}
            nameOf={(row) => row.values.warehouse ?? ''}
            cell={(row, key) => {
              if (key === 'left')
                return (
                  <b className='tabular-nums'>{text.qty(row.values.left)}</b>
                );
              if (key === 'value')
                return (
                  <span className='tabular-nums'>
                    {text.money(row.values.value)}
                  </span>
                );
              return <span className='font-semibold'>{row.values[key]}</span>;
            }}
          />
        ) : null}
      </section>
      {/* Six columns on a tablet: the voucher gives up room before the figures leave the frame. */}
      <section className='flex flex-col gap-2 [&_[data-short-table]]:[--short-name:9rem]!'>
        <Heading
          title={t('stockShort.view.lotMoves')}
          note={
            trace
              ? t('stockShort.view.lotLatest', { count: moveRows.length })
              : ''
          }
        />
        {trace && moveRows.length === 0 ? (
          <Nothing>{t('stockShort.view.lotNoMoves')}</Nothing>
        ) : null}
        {moveRows.length ? (
          <ViewLines
            tableId='view.lot.moves'
            shortCardColumns={['in', 'out', 'left']}
            rows={moveRows}
            columns={[
              column('number', t('stockShort.view.voucherColumn'), 'name'),
              column('date', t('stockShort.date'), 'text', '7.5rem'),
              column(
                'warehouse',
                t('stockShort.view.warehouse'),
                'text',
                'minmax(8rem,1fr)',
              ),
              column('in', t('stockShort.view.in'), 'quantity', '4rem'),
              column('out', t('stockShort.view.out'), 'quantity', '4rem'),
              column(
                'left',
                t('stockShort.view.lotLeft'),
                'quantity',
                '6.5rem',
              ),
            ]}
            nameOf={(row) => row.values.number ?? ''}
            cell={(row, key) => {
              if (key === 'number') {
                const path = pathOf(
                  row.values.type ?? '',
                  row.values.id ?? '',
                );
                return (
                  <span className='flex flex-col'>
                    {path ? (
                      <Link to={path} className='font-semibold text-primary'>
                        {row.values.number}
                      </Link>
                    ) : (
                      <b>{row.values.number}</b>
                    )}
                    <span className='text-12 text-muted-foreground'>
                      {t(
                        row.values.purpose
                          ? `stockShort.titles.${row.values.purpose}`
                          : `stockShort.view.voucher.${row.values.type}`,
                        { defaultValue: '' },
                      )}
                    </span>
                  </span>
                );
              }
              if (key === 'date') return dayText(row.values.date ?? '');
              if (key === 'in')
                return row.values.in ? (
                  <b className='text-tone-green-foreground tabular-nums'>
                    {text.qty(row.values.in)}
                  </b>
                ) : null;
              if (key === 'out')
                return row.values.out ? (
                  <b className='text-tone-orange-foreground tabular-nums'>
                    {text.qty(row.values.out)}
                  </b>
                ) : null;
              if (key === 'left')
                return (
                  <b className='tabular-nums'>{text.qty(row.values.left)}</b>
                );
              return row.values[key];
            }}
          />
        ) : null}
      </section>
    </div>
  );
}

function Heading({
  title,
  note,
}: {
  readonly title: string;
  readonly note: string;
}): ReactElement {
  return (
    <h3 className='flex flex-wrap items-baseline gap-x-2 font-bold'>
      {title}
      <span className='text-13 font-normal text-muted-foreground'>{note}</span>
    </h3>
  );
}

/** An empty table says why in a sentence, never an empty frame. */
function Nothing({ children }: { readonly children: string }): ReactElement {
  return (
    <p className='rounded-xl border border-dashed p-4 text-sm text-muted-foreground'>
      {children}
    </p>
  );
}

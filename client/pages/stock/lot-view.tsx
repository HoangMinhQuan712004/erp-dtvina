/** The view of a lot in a project of short forms (mau-that/xem-lo): what is left of it, where, and what moved it. */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import type { DocLineColumn } from '#components/document-form';
import { ItemThumb } from '#components/item-photo';
import type { RecordPageContextValue } from '#components/record-page/context';
import { ShortFacts } from '#components/short-form';
import { ViewFact } from '#components/short-form/view';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import { textOf, type LineDraft } from '../catalogs/form-model.js';
import { useCatalogRows } from './catalog-rows.js';
import { voucherPath } from './reports/model.js';
import { useViewText, ViewLines } from './view-parts.js';

interface Move {
  readonly date: string;
  readonly voucherType: string;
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
      <div className='flex items-center gap-3'>
        <ItemThumb
          fileId={typeof picture === 'string' ? picture : undefined}
          itemId={itemCode}
          size={64}
        />
        <div className='min-w-0'>
          <Link
            to={`/stock/items/${encodeURIComponent(itemCode)}`}
            className='block font-semibold break-words hover:underline'
          >
            {subject.itemName}
          </Link>
          <span className='text-13 text-muted-foreground'>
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
      <ShortFacts>
        <ViewFact label={t('stockShort.mfg')} empty={t('stockShort.view.none')}>
          {subject.manufacturingDate ? dayText(subject.manufacturingDate) : ''}
        </ViewFact>
        <ViewFact label={t('stockShort.exp')} empty={t('stockShort.view.none')}>
          {subject.expiryDate ? dayText(subject.expiryDate) : ''}
        </ViewFact>
      </ShortFacts>
    </>
  );
}

export function LotViewMain({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t } = useTranslation();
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
      id: move.voucherId,
      date: move.date,
      warehouse: move.warehouseName,
      in: move.qty > 0 ? String(move.qty) : '',
      out: move.qty < 0 ? String(-move.qty) : '',
      left: String(move.remaining),
    },
  }));
  const unit = trace?.subject?.uomName ?? '';

  return (
    <div data-slot='view-main' className='flex flex-col gap-6'>
      <section className='flex flex-col gap-2'>
        <h3 className='font-bold'>{t('stockShort.view.lotWhere')}</h3>
        <ViewLines
          tableId='view.lot.stock'
          shortCardColumns={priced ? ['left', 'value'] : ['left']}
          rows={stockRows}
          columns={[
            column('warehouse', t('stockShort.view.warehouse'), 'name'),
            column('left', t('stockShort.view.onHand'), 'quantity'),
            column('uom', t('k57b.unitColumn'), 'text'),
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
      </section>
      <section className='flex flex-col gap-2'>
        <h3 className='font-bold'>{t('stockShort.view.lotMoves')}</h3>
        <ViewLines
          tableId='view.lot.moves'
          shortCardColumns={['in', 'out', 'left']}
          rows={moveRows}
          columns={[
            column('number', t('stockShort.view.voucherColumn'), 'name'),
            column('date', t('stockShort.date'), 'text'),
            column('warehouse', t('stockShort.view.warehouse'), 'text'),
            column('in', t('stockShort.view.in'), 'quantity'),
            column('out', t('stockShort.view.out'), 'quantity'),
            column('left', t('stockShort.view.lotLeft'), 'quantity'),
          ]}
          nameOf={(row) => row.values.number ?? ''}
          cell={(row, key) => {
            if (key === 'number') {
              const path = voucherPath(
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
                    {t(`stockShort.view.voucher.${row.values.type}`, {
                      defaultValue: '',
                    })}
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
                <b className='tabular-nums'>
                  {text.qty(row.values.left)} {unit}
                </b>
              );
            return row.values[key];
          }}
        />
      </section>
    </div>
  );
}

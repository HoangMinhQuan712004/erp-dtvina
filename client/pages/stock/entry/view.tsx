/** The view of a stock voucher that is no longer a draft, in a project of short forms (mau-that/xem-*). */
import { useTranslation } from '@nocobase/i18n/client';
import { Truck, Warehouse } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';

import type { DocLineColumn } from '#components/document-form';
import type { DescribedField } from '#components/document-list';
import type { RecordPageContextValue } from '#components/record-page/context';
import {
  SHORT_WIDTH,
  ShortFacts,
  ShortTotals,
} from '#components/short-form';
import {
  ViewFact,
  ViewProgress,
  toneOfPercent,
} from '#components/short-form/view';
import { dayText } from '#lib/day-text';

import {
  draftOf,
  textOf,
  type LineDraft,
} from '../../catalogs/form-model.js';
import type { DocumentTypeDescription } from '#components/document-list';
import { useCatalogRows } from '../catalog-rows.js';
import { useViewText, viewItem, ViewLines } from '../view-parts.js';
import { ENTRY_PATH } from '../voucher-config.js';
import { WarehouseRow } from './short.js';

export function EntryViewLeft({
  page,
  source,
}: {
  readonly page: RecordPageContextValue;
  /** The voucher these goods came from (a receipt of goods in transit). */
  readonly source?: { readonly id: string; readonly number?: unknown };
}): ReactElement {
  const { t } = useTranslation();
  const warehouses = useCatalogRows('warehouse');
  const types = useCatalogRows('stockEntryType');
  const record = page.bundle.record;
  const purpose = textOf(record.purpose);
  const from = textOf(record.fromWarehouse);
  const to = textOf(record.toWarehouse);
  const place = (id: string): ReactNode => (
    <span data-short-party-plain>{warehouses.name(id)}</span>
  );
  return (
    <>
      <section data-short-party>
        <div className='grid gap-3'>
          {purpose === 'materialReceipt' ? (
            <WarehouseRow
              tone='bg-muted text-muted-foreground'
              icon={<Truck />}
              label={t('stockShort.from')}
            >
              <span data-short-party-plain>{t('stockShort.outside')}</span>
            </WarehouseRow>
          ) : from ? (
            <WarehouseRow
              tone='bg-tone-orange-surface text-tone-orange-foreground'
              icon={<Warehouse />}
              label={t('stockShort.takeFrom')}
            >
              {place(from)}
            </WarehouseRow>
          ) : null}
          {to ? (
            <WarehouseRow
              tone='bg-tone-green-surface text-tone-green-foreground'
              icon={<Warehouse />}
              label={t(
                purpose === 'materialReceipt'
                  ? 'stockShort.into'
                  : 'stockShort.to',
              )}
            >
              {place(to)}
            </WarehouseRow>
          ) : null}
        </div>
      </section>
      <ShortFacts>
        <ViewFact label={t('stockShort.date')}>
          {dayText(textOf(record.postingDate))}
        </ViewFact>
        <ViewFact label={t('stockVouchers.stockEntry.fields.stockEntryType')}>
          {textOf(types.byId.get(textOf(record.stockEntryType))?.name)}
        </ViewFact>
        {source ? (
          <ViewFact
            label={t('stockVouchers.stockEntry.fields.outgoingStockEntry')}
          >
            <Link
              to={`${ENTRY_PATH}/${encodeURIComponent(source.id)}`}
              className='font-semibold text-primary'
            >
              {textOf(source.number)}
            </Link>
          </ViewFact>
        ) : null}
        <ViewFact label={t('stockShort.view.note')} empty={t('stockShort.noNote')}>
          {textOf(record.remarks)}
        </ViewFact>
      </ShortFacts>
    </>
  );
}

export function EntryViewMain({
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
  const record = page.bundle.record;
  const purpose = textOf(record.purpose);
  const rows = draftOf(description, record).lines.items ?? [];
  const lineFields: readonly DescribedField[] =
    description.lines.find((line) => line.key === 'items')?.fields ?? [];
  const priced = lineFields.some((field) => field.name === 'basicRate');
  const nameOf = (row: LineDraft): string =>
    textOf(page.bundle.refs?.catalogs?.item?.[row.values.itemCode ?? '']?.name) ||
    row.values.itemName ||
    items.name(row.values.itemCode);
  const rateOf = (row: LineDraft): number =>
    Number(row.values.valuationRate || row.values.basicRate || 0);
  const amountOf = (row: LineDraft): number =>
    Number(row.values.amount || 0) ||
    Number(row.values.transferQty || row.values.qty || 0) * rateOf(row);
  const has = (name: string): boolean =>
    rows.some((row) => Boolean(row.values[name]));
  const column = (
    key: string,
    header: string,
    role: DocLineColumn['role'],
    width?: string,
  ): DocLineColumn => ({ key, header, role, width });
  const own = purpose === 'materialReceipt' ? 'tWarehouse' : 'sWarehouse';
  const columns: DocLineColumn[] = [
    column('item', t('stockScreens.entry.lines.item'), 'name'),
    column(
      'qty',
      t('stockVouchers.stockEntryItem.fields.qty'),
      'quantity',
      SHORT_WIDTH.qty,
    ),
    column('uom', t('k57b.unitColumn'), 'text', SHORT_WIDTH.uom),
    ...(has('batchNo')
      ? [column('batch', t('stockShort.lot'), 'text', SHORT_WIDTH.own)]
      : []),
    ...(rows.some(
      (row) => row.values[own] && row.values[own] !== record[own === 'tWarehouse' ? 'toWarehouse' : 'fromWarehouse'],
    )
      ? [column('own', t('stockShort.ownWarehouse'), 'text', SHORT_WIDTH.own)]
      : []),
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
  ];
  const cell = (row: LineDraft, key: string): ReactNode => {
    switch (key) {
      case 'item':
        return viewItem(row.values.itemCode ?? '', nameOf(row));
      case 'qty':
        return <b className='tabular-nums'>{text.qty(row.values.qty)}</b>;
      case 'uom':
        return uoms.name(row.values.uom || row.values.stockUom);
      case 'batch':
        return row.values.batchNo ?? '';
      case 'own':
        return warehouses.name(row.values[own]);
      case 'rate':
        return <span className='tabular-nums'>{text.money(rateOf(row))}</span>;
      case 'amount':
        return <b className='tabular-nums'>{text.money(amountOf(row))}</b>;
      default:
        return null;
    }
  };
  const total = rows.reduce((sum, row) => sum + amountOf(row), 0);
  const transit = record.addToTransit === true;
  const percent = Number(record.perTransferred ?? 0);
  return (
    <div data-slot='view-main'>
      {transit && textOf(record.status) === 'approved' ? (
        <ViewProgress
          label={t('stockShort.view.received')}
          steps={[
            {
              key: 'received',
              icon: <Truck aria-hidden />,
              label: t('stockShort.view.received'),
              title: `${text.qty(percent)}%`,
              percent,
              tone: toneOfPercent(percent),
            },
          ]}
        />
      ) : null}
      <ViewLines
        tableId={`stock.entryView.${purpose}`}
        rows={rows}
        columns={columns}
        cell={cell}
        nameOf={nameOf}
      />
      {priced ? (
        <ShortTotals
          total={{
            key: 'total',
            label: t(`stockShort.total.${purpose || 'materialReceipt'}`),
            value: `${text.money(total)} ${t('stockScreens.currency')}`,
          }}
        />
      ) : null}
    </div>
  );
}

/** The view of a stock voucher that is no longer a draft, in a project of short forms (mau-that/xem-*). */
import { useTranslation } from '@nocobase/i18n/client';
import { FlaskConical, Trash2, Truck, Warehouse } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';

import type { DocLineColumn } from '#components/document-form';
import type { DescribedField } from '#components/document-list';
import type { RecordPageContextValue } from '#components/record-page/context';
import {
  SHORT_WIDTH,
  ShortFacts,
  ShortMore,
  ShortTotals,
} from '#components/short-form';
import {
  ViewFact,
} from '#components/short-form/view';
import { dayText } from '#lib/day-text';
import { useListData } from '#hooks/use-list-data';

import {
  draftOf,
  textOf,
  type LineDraft,
} from '../../catalogs/form-model.js';
import type { DocumentTypeDescription } from '#components/document-list';
import { useCatalogRows } from '../catalog-rows.js';
import { useStockLedgerRows } from '../ledger-rows.js';
import { useViewText, viewItem, ViewLines } from '../view-parts.js';
import { ENTRY_PATH } from '../voucher-config.js';
import { WarehouseRow } from './short.js';
import { REQUEST_PATH } from '../../purchasing/request/model.js';

/** A request the lines were taken from, by its number; nothing for who may not read it. */
function RequestLink({ id }: { readonly id: string }): ReactElement | null {
  const found = useListData<{ data: { number?: string | null } }>(
    `documents/materialRequest/records/${encodeURIComponent(id)}`,
  );
  const number = textOf(found.data?.data.number);
  return number ? (
    <Link
      to={`${REQUEST_PATH}/${encodeURIComponent(id)}`}
      className='font-semibold text-primary'
    >
      {number}
    </Link>
  ) : null;
}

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
  // A voucher whose lines carry the warehouses has none in its head: say what the lines say.
  const rows = (record.lines as { items?: readonly Record<string, unknown>[] })
    ?.items;
  const placesOf = (head: unknown, key: 'sWarehouse' | 'tWarehouse') =>
    textOf(head)
      ? [textOf(head)]
      : [...new Set((rows ?? []).map((row) => textOf(row[key])))].filter(
          Boolean,
        );
  const from = placesOf(record.fromWarehouse, 'sWarehouse');
  const to = placesOf(record.toWarehouse, 'tWarehouse');
  const requests = [
    ...new Set((rows ?? []).map((row) => textOf(row.materialRequest))),
  ].filter(Boolean);
  const type = types.byId.get(textOf(record.stockEntryType));
  const disposal = type?.isDisposal === true || type?.isDisposal === 'true';
  const place = (ids: readonly string[]): ReactNode => (
    <span data-short-party-plain>
      {ids.map((id) => warehouses.name(id)).join(', ')}
    </span>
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
          ) : from.length ? (
            <WarehouseRow
              tone='bg-tone-orange-surface text-tone-orange-foreground'
              icon={<Warehouse />}
              label={t('stockShort.takeFrom')}
            >
              {place(from)}
            </WarehouseRow>
          ) : null}
          {to.length ? (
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
          {purpose === 'materialIssue' ? (
            <WarehouseRow
              tone='bg-tone-green-surface text-tone-green-foreground'
              icon={disposal ? <Trash2 /> : <FlaskConical />}
              label={t('stockShort.useFor')}
            >
              <span data-short-party-plain>
                {t(disposal ? 'stockShort.disposal' : 'stockShort.use')}
              </span>
            </WarehouseRow>
          ) : null}
        </div>
      </section>
      <ShortFacts>
        <ViewFact secondary label={t('stockShort.date')}>
          {dayText(textOf(record.postingDate))}
        </ViewFact>
        {requests.length ? (
          <ViewFact secondary label={t('purchasingScreens.request.title')}>
            <span className='flex flex-wrap gap-x-3'>
              {requests.map((id) => (
                <RequestLink key={id} id={id} />
              ))}
            </span>
          </ViewFact>
        ) : null}
        {source ? (
          <ViewFact
          secondary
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
        {record.addToTransit === true ? (
          <ViewFact secondary label={t('stockShort.view.how')}>
            {t('stockShort.view.onRoad')}
          </ViewFact>
        ) : null}
        <ViewFact secondary label={t('stockShort.view.note')} empty={t('stockShort.noNote')}>
          {textOf(record.remarks)}
        </ViewFact>
        <ShortMore />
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
  // The head already says the warehouse (its own, or the one every line shares), so only a line that differs says its own.
  const moved = purpose === 'materialTransfer';
  const places = new Set(rows.map((row) => row.values[own]).filter(Boolean));
  const headPlace =
    textOf(
      purpose === 'materialReceipt' ? record.toWarehouse : record.fromWarehouse,
    ) || (places.size === 1 ? [...places][0] : '');
  const transit = record.addToTransit === true;
  const onRoad = transit && textOf(record.status) === 'approved';
  const sentOf = (row: LineDraft): number =>
    Number(row.values.transferQty || row.values.qty || 0);
  const gotOf = (row: LineDraft): number =>
    Number(row.values.transferredQty || 0);
  const columns: DocLineColumn[] = [
    column('item', t('stockScreens.entry.lines.item'), 'name'),
    ...(has('batchNo')
      ? [column('batch', t('stockShort.lot'), 'text', SHORT_WIDTH.own)]
      : []),
    column(
      'qty',
      t('stockVouchers.stockEntryItem.fields.qty'),
      'quantity',
      SHORT_WIDTH.qty,
    ),
    column('uom', t('k57b.unitColumn'), 'text', SHORT_WIDTH.uom),
    ...(onRoad
      ? [column('received', t('stockShort.view.received'), 'text', '180px')]
      : []),
    ...(rows.some((row) => row.values[own] && row.values[own] !== headPlace)
      ? [
          column(
            'own',
            t(moved ? 'stockShort.ownWarehouse' : 'stockShort.view.warehouse'),
            'text',
            SHORT_WIDTH.own,
          ),
        ]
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
      case 'received': {
        const left = Math.max(0, sentOf(row) - gotOf(row));
        return (
          <span className='block'>
            <span className='flex justify-between gap-2 text-13 tabular-nums'>
              <span>{text.qty(String(gotOf(row)))}</span>
              <b
                className={
                  left ? 'text-tone-amber-foreground' : 'text-(--status-success)'
                }
              >
                {left
                  ? t('stockShort.view.stillLeft', {
                      qty: text.qty(String(left)),
                    })
                  : t('stockShort.view.enough')}
              </b>
            </span>
            <span className='mt-1 block h-1.75 overflow-hidden rounded bg-muted'>
              <span
                className={
                  left
                    ? 'block h-full bg-amber-500'
                    : 'block h-full bg-(--status-success)'
                }
                style={{
                  width: `${Math.min(100, (gotOf(row) / (sentOf(row) || 1)) * 100)}%`,
                }}
              />
            </span>
          </span>
        );
      }
      case 'batch': {
        const lot = lotOf.get(row.values.batchNo ?? '');
        return (
          <span className='flex min-w-0 flex-col'>
            {lot?.batchId ? (
              <Link
                to={`/stock/batches/${encodeURIComponent(lot.batchId)}`}
                className='font-semibold break-words text-primary'
              >
                {row.values.batchNo}
              </Link>
            ) : (
              (row.values.batchNo ?? '')
            )}
            {lot?.expiryDate ? (
              <span className='text-12 text-muted-foreground'>
                {t('stockScreens.ledger.expires', {
                  day: dayText(lot.expiryDate),
                })}
              </span>
            ) : null}
          </span>
        );
      }
      case 'own':
        return row.values[own] === headPlace
          ? null
          : warehouses.name(row.values[own]);
      case 'rate':
        return <span className='tabular-nums'>{text.money(rateOf(row))}</span>;
      case 'amount':
        return <b className='tabular-nums'>{text.money(amountOf(row))}</b>;
      default:
        return null;
    }
  };
  const total = rows.reduce((sum, row) => sum + amountOf(row), 0);
  // A batch's card and the day it expires come with the rows of the stock ledger.
  const ledger = useStockLedgerRows(
    'entries',
    String(record.id),
    textOf(record.status),
    page.refreshKey,
    has('batchNo') && textOf(record.status) !== 'draft',
  );
  const lotOf = new Map(
    ledger.rows.map((row) => [row.batchNo ?? '', row] as const),
  );
  const got = rows.reduce((sum, row) => sum + gotOf(row) * rateOf(row), 0);
  const percent = Number(record.perTransferred ?? 0);
  return (
    <div data-slot='view-main'>
      <ViewLines
        tableId={`stock.entryView.${purpose}`}
        rows={rows}
        columns={columns}
        cell={cell}
        nameOf={nameOf}
      />
      {priced ? (
        <ShortTotals
          middle={
            onRoad ? (
              <span className='grid w-full gap-2'>
                <span className='text-13 text-muted-foreground'>
                  {t('stockShort.view.receivedOf', {
                    got: text.money(got),
                    of: text.money(total),
                  })}
                </span>
                <span className='block h-2.5 overflow-hidden rounded bg-muted'>
                  <span
                    className='block h-full bg-(--status-success)'
                    style={{ width: `${Math.min(100, percent)}%` }}
                  />
                </span>
              </span>
            ) : undefined
          }
          total={{
            key: 'total',
            // A confirmed paper's value is no estimate any more.
            label: t(
              textOf(record.status) === 'approved' &&
                (purpose === 'materialIssue' || moved)
                ? `stockShort.totalDone.${purpose}`
                : `stockShort.total.${purpose || 'materialReceipt'}`,
            ),
            value: `${text.money(total)} ${t('stockScreens.currency')}`,
          }}
        />
      ) : null}
    </div>
  );
}

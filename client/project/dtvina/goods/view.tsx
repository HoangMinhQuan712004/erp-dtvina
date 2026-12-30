import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';

import type { DocLineColumn } from '#components/document-form';
import type { DocumentTypeDescription } from '#components/document-list';
import type { RecordPageContextValue } from '#components/record-page/context';
import {
  SHORT_WIDTH,
  ShortFacts,
  ShortMore,
  ShortParty,
  ShortTotals,
} from '#components/short-form';
import { ViewFact } from '#components/short-form/view';
import { dayText } from '#lib/day-text';

import {
  draftOf,
  textOf,
  type LineDraft,
} from '../../../pages/catalogs/form-model.js';
import { useCatalogRows } from '../../../pages/stock/catalog-rows.js';
import {
  useViewText,
  viewItem,
  ViewLines,
} from '../../../pages/stock/view-parts.js';
import { useOwed } from '../cash/use-money-step.js';
import type { SlipKind } from './kinds.js';
import { numberOf, orderNumberOf } from './model.js';
import { useLineFacts } from './use-line-facts.js';
import { WaitingOrders } from './waiting.js';

const withinADay = (moment: string): boolean =>
  Date.now() - Date.parse(moment) < 86_400_000;

export function SlipViewLeft({
  kind,
  page,
  description,
}: {
  readonly kind: SlipKind;
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const warehouses = useCatalogRows('warehouse');
  const record = page.bundle.record;
  const title = (name: string): string =>
    t(`dtvGoods.${kind.key}.fields.${name}`);
  const party = textOf(record[kind.party]);
  const name = textOf(
    page.bundle.refs?.catalogs?.[kind.partyCatalog]?.[party]?.name,
  );
  const order = orderNumberOf(kind, page);
  return (
    <>
      <ShortParty
        label={title(kind.party)}
        id={party}
        name={name || t('dtvGoods.form.noSupplier')}
      />
      <ShortFacts>
        {order ? (
          <ViewFact label={title(kind.orderId)}>
            <Link
              to={`${kind.orderPath}/${encodeURIComponent(textOf(record[kind.orderId]))}`}
              className='font-semibold text-primary'
            >
              {order}
            </Link>
          </ViewFact>
        ) : null}
        <ViewFact secondary label={title('warehouseId')}>
          {warehouses.name(record.warehouseId)}
        </ViewFact>
        <ViewFact secondary label={title('postingDate')}>
          {dayText(textOf(record.postingDate))}
        </ViewFact>
        {description?.fields.some((field) => field.name === 'address') ? (
          <ViewFact
            secondary
            label={title('address')}
            empty={t('dtvGoods.form.empty.address')}
          >
            {textOf(record.address)}
          </ViewFact>
        ) : null}
        <ViewFact
          secondary
          label={title('remarks')}
          empty={t('stockShort.noNote')}
        >
          {textOf(record.remarks)}
        </ViewFact>
        <ShortMore />
      </ShortFacts>
    </>
  );
}

export function SlipViewMain({
  kind,
  page,
  description,
}: {
  readonly kind: SlipKind;
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription;
}): ReactElement {
  const { t } = useTranslation();
  const warehouses = useCatalogRows('warehouse');
  const items = useCatalogRows('item');
  const text = useViewText();
  const record = page.bundle.record;
  // What was paid of it, for who may see the price; nothing of goods that came with no supplier.
  const debt = useOwed(kind.key, textOf(record.id), record.status);
  const settled = debt?.party && debt.owed !== undefined ? debt : undefined;
  const head = textOf(record.warehouseId);
  const rows = draftOf(description, record).lines.items ?? [];
  const facts = useLineFacts(kind, rows, head);
  const priced = Boolean(
    description.lines
      .find((line) => line.key === 'items')
      ?.fields.some((field) => field.name === 'rate'),
  );
  const nameOf = (row: LineDraft): string =>
    textOf(page.bundle.refs?.catalogs?.item?.[row.values.itemId ?? '']?.name) ||
    items.name(row.values.itemId);
  const column = (
    key: string,
    role: DocLineColumn['role'],
    width?: string,
  ): DocLineColumn => ({
    key,
    header: t(`dtvGoods.form.columns.${key}`),
    role,
    width,
  });
  // The head says the warehouse, so only a line that differs says its own.
  const elsewhere = rows.some(
    (row) => row.values.warehouseId && row.values.warehouseId !== head,
  );
  const columns: DocLineColumn[] = [
    column('item', 'name'),
    column('qty', 'quantity', SHORT_WIDTH.qty),
    column('uom', 'text', SHORT_WIDTH.uom),
    ...(priced
      ? [
          column('rate', 'rate', SHORT_WIDTH.rate),
          column('vatPercent', 'quantity', SHORT_WIDTH.discount),
          column('amount', 'amount', SHORT_WIDTH.amount),
        ]
      : []),
    ...(elsewhere ? [column('warehouse', 'text', SHORT_WIDTH.own)] : []),
  ];
  const cell = (row: LineDraft, key: string): ReactNode => {
    switch (key) {
      case 'item':
        return viewItem(row.values.itemId ?? '', nameOf(row));
      case 'qty':
        return <b className='tabular-nums'>{text.qty(row.values.qty)}</b>;
      case 'uom':
        return facts.get(row.key)?.uom ?? '';
      case 'rate':
        return (
          <span className='tabular-nums'>{text.money(row.values.rate)}</span>
        );
      case 'vatPercent':
        return row.values.vatPercent ? (
          <span className='tabular-nums'>
            {`${text.qty(row.values.vatPercent)}%`}
          </span>
        ) : null;
      case 'amount':
        return (
          <b className='tabular-nums'>
            {text.money(numberOf(row.values.qty) * numberOf(row.values.rate))}
          </b>
        );
      case 'warehouse':
        return row.values.warehouseId === head
          ? null
          : warehouses.name(row.values.warehouseId);
      default:
        return null;
    }
  };
  // On the day it is confirmed; later the orders speak for themselves.
  const justIn =
    !kind.out &&
    record.status === 'approved' &&
    withinADay(textOf(record.updatedAt));
  return (
    <div data-slot='view-main'>
      {justIn ? <WaitingOrders slipId={textOf(record.id)} /> : null}
      <ViewLines
        tableId={`dtv.${kind.words}View`}
        rows={rows}
        columns={columns}
        cell={cell}
        nameOf={nameOf}
      />
      {priced ? (
        <ShortTotals
          cells={
            settled && [
              {
                key: 'total',
                label: t('dtvGoods.form.total'),
                value: text.money(settled.total),
              },
              {
                key: 'paid',
                label: t(`dtvCash.slip.${kind.out ? 'collected' : 'paid'}`),
                value: text.money(settled.paid),
              },
            ]
          }
          total={{
            key: settled ? 'owed' : 'total',
            label: t(settled ? 'dtvCash.slip.owed' : 'dtvGoods.form.total'),
            value: `${text.money(settled ? settled.owed : record.totalAmount)} ${t('stockScreens.currency')}`,
          }}
        />
      ) : null}
    </div>
  );
}

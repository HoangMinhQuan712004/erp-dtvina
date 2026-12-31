/**
 * "Tổng quan" of a customer in a project of short forms (`de-bai-man-xem.md`, mock `xem-khach-hang`): the invoices that still
 * owe, read a page at a time from the receivables list. Who may not see that report gets the words, not the table.
 */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';
import { useState } from 'react';
import { cn } from 'cn';
import { Mail, Phone } from 'lucide-react';
import { Link } from 'react-router';

import { DocLines, type DocLineColumn } from '#components/document-form';
import { ItemThumb } from '#components/item-photo';
import { ShortFacts, ShortParty, ShortTable } from '#components/short-form';
import { useOwnerState } from '#components/record-page/use-owner-state';
import { OwnerRow } from '#components/record-page/record-side';
import { ViewFact } from '#components/short-form/view';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { useCatalogRows } from '../stock/catalog-rows.js';
import { PartyDebtCard } from './party-debt-card.js';
import { TerritoryFact } from '../../project/dtvina/customer/territory-fact.js';

interface OpenRow {
  readonly id: string;
  readonly invoice: string;
  readonly number: string | null;
  readonly postingDate: string | null;
  readonly dueDate: string | null;
  readonly grandTotal: number;
  readonly outstanding: number;
  readonly daysOverdue: number;
  readonly daysLeft: number | null;
}

interface OwingLine {
  readonly currency: string;
  readonly own: {
    readonly total: number;
    readonly overdue: number;
    readonly advances: number;
  };
  readonly creditLimit: number;
  readonly creditLeft: number | null;
  readonly unbilled?: number;
}

const PAGE = 20;

interface WaitingRow {
  readonly id: string;
  readonly order: string;
  readonly number: string | null;
  readonly deliveryDate: string | null;
  readonly itemCode: string;
  readonly itemName: string;
  readonly uom: string;
  readonly left: number;
  readonly value?: number;
}

/** "Hàng đang chờ giao": the lines of confirmed orders not delivered yet. */
function WaitingGoods({
  customerId,
}: {
  readonly customerId: string;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const [limit, setLimit] = useState(PAGE);
  const read = useListData<{
    data: { rows: readonly WaitingRow[]; total: number; orders: number };
  }>(
    `sales/customers/${encodeURIComponent(customerId)}/waitingGoods?limit=${limit}`,
    {
      keepPreviousData: true,
      scopes: ['documents/salesOrder', 'documents/deliveryNote'],
    },
  );
  // The pictures come with the item list, one request for the table.
  const items = useCatalogRows('item');
  const data = read.data?.data;
  if (!data?.total) return null;
  const number = (value: number): string =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 6 }).format(
      value,
    );
  const priced = data.rows.some((row) => row.value !== undefined);
  const columns: DocLineColumn[] = [
    { key: 'order', header: t('sales.screens.delivery.order'), role: 'name' },
    {
      key: 'date',
      header: t('sales.screens.order.deliveryDate'),
      role: 'text',
      width: '9rem',
    },
    {
      key: 'goods',
      header: t('shortForms.view.goodsWaiting'),
      role: 'text',
      width: '22rem',
    },
    ...(priced
      ? [
          {
            key: 'value',
            header: t('shortForms.view.valueLeft'),
            role: 'amount' as const,
            width: '9rem',
          },
        ]
      : []),
  ];
  return (
    <>
      <h3 className='mt-3 flex items-baseline gap-3 text-16 font-bold'>
        {t('shortForms.view.waitingGoods')}
        <small className='text-13 font-normal text-muted-foreground'>
          {t('shortForms.view.waitingCount', {
            orders: data.orders,
            items: data.total,
          })}
        </small>
      </h3>
      <ShortTable>
        <DocLines<WaitingRow>
          mode='view'
          short
          shortCardLabels
          tableId='customer.waitingGoods'
          shortCardColumns={['date', 'value']}
          rows={data.rows}
          columns={columns}
          renderCell={(row, column) =>
            column.key === 'order' ? (
              <Link
                to={`/sales/orders/${encodeURIComponent(row.order)}`}
                className='font-bold text-primary hover:underline pointer-coarse:py-3'
              >
                {row.number ?? row.order}
              </Link>
            ) : column.key === 'date' ? (
              row.deliveryDate ? (
                dayText(row.deliveryDate)
              ) : (
                ''
              )
            ) : column.key === 'goods' ? (
              <span className='flex min-w-0 items-center gap-3'>
                <ItemThumb
                  itemId={row.itemCode}
                  fileId={
                    (items.byId.get(row.itemCode)?.imageFileId as
                      string | undefined) ?? null
                  }
                  size={32}
                />
                <span className='min-w-0'>
                  {t('shortForms.view.notDelivered', {
                    item: row.itemName,
                    amount: number(row.left),
                    uom: row.uom,
                  })}
                </span>
              </span>
            ) : (
              <b>{number(row.value ?? 0)}</b>
            )
          }
          rowLabel={(_row, index) => String(index + 1)}
          rowTitle={(row) => row.itemName}
        />
      </ShortTable>
      {data.total > data.rows.length && limit < 200 ? (
        <Button
          variant='outline'
          className='justify-self-center'
          onClick={() => setLimit(limit + PAGE)}
        >
          {t('shortForms.view.showMore')}
        </Button>
      ) : null}
    </>
  );
}

export function CustomerOverview({
  customerId,
}: {
  readonly customerId: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const stockOff = useFeatureOff('stock');
  const [limit, setLimit] = useState(PAGE);
  const read = useListData<{
    data: { invoices: readonly Omit<OpenRow, 'id'>[]; total: number };
  }>(
    `sales/receivables?view=invoice&customer=${encodeURIComponent(customerId)}&limit=${limit}`,
    {
      keepPreviousData: true,
      scopes: ['documents/salesInvoice', 'documents/paymentEntry'],
    },
  );
  if (read.error && !read.data)
    return (
      <p className='py-6 text-center text-13 text-muted-foreground'>
        {t('shortForms.view.noDebtView')}
      </p>
    );
  if (!read.data) return <Skeleton className='m-4 h-40' />;
  const { invoices, total } = read.data.data;
  const rows: OpenRow[] = invoices.map((row) => ({ ...row, id: row.invoice }));
  const number = (value: number): string =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(
      value,
    );
  const figure = (
    key: string,
    header: string,
    role: DocLineColumn['role'],
    width: string,
  ): DocLineColumn => ({
    key,
    header,
    role,
    width,
  });
  const columns: DocLineColumn[] = [
    { key: 'invoice', header: t('shortForms.view.invoice'), role: 'name' },
    figure('date', t('shortForms.view.invoiceDate'), 'text', '8rem'),
    figure('due', t('shortForms.view.dueDate'), 'text', '9rem'),
    figure('total', t('shortForms.view.invoiceTotal'), 'amount', '9rem'),
    figure('collected', t('shortForms.view.collected'), 'amount', '8rem'),
    figure('left', t('shortForms.view.stillDue'), 'amount', '9rem'),
  ];
  const cell = (row: OpenRow, column: DocLineColumn): ReactNode => {
    switch (column.key) {
      case 'invoice':
        return (
          <Link
            to={`/sales/sales-invoices/${encodeURIComponent(row.invoice)}`}
            className='font-bold text-primary hover:underline'
          >
            {row.number ?? row.invoice}
          </Link>
        );
      case 'date':
        return row.postingDate ? dayText(row.postingDate) : '';
      case 'due':
        return row.dueDate ? (
          <span className='grid'>
            {dayText(row.dueDate)}
            <small
              className={
                row.daysOverdue > 0
                  ? 'text-13 font-semibold text-destructive'
                  : 'text-13 text-muted-foreground'
              }
            >
              {row.daysOverdue > 0
                ? t('salesCollect.overdueDays', { count: row.daysOverdue })
                : row.daysLeft !== null
                  ? t('shortForms.view.daysLeft', { count: row.daysLeft })
                  : ''}
            </small>
          </span>
        ) : (
          ''
        );
      case 'total':
        return number(row.grandTotal);
      case 'collected':
        return number(row.grandTotal - row.outstanding);
      case 'left':
        return <b>{number(row.outstanding)}</b>;
      default:
        return '';
    }
  };
  return (
    <div
      data-slot='customer-overview'
      className='@container/doc grid content-start gap-3 py-4'
    >
      <h3 className='flex items-baseline gap-3 text-16 font-bold'>
        {t('shortForms.view.openInvoices')}
        <small className='text-13 font-normal text-muted-foreground'>
          {t('shortForms.view.invoices', { count: total })}
        </small>
      </h3>
      {rows.length ? (
        <ShortTable>
          <DocLines<OpenRow>
            mode='view'
            short
            shortCardLabels
            tableId='customer.openInvoices'
            shortCardColumns={['due', 'left']}
            rows={rows}
            columns={columns}
            renderCell={(row, column) => cell(row, column)}
            rowLabel={(_row, index) => String(index + 1)}
            rowTitle={(row) => row.number ?? row.invoice}
          />
        </ShortTable>
      ) : (
        <p className='py-6 text-center text-13 text-muted-foreground'>
          {t('shortForms.view.noOpenInvoices')}
        </p>
      )}
      {total > rows.length && limit < 200 ? (
        <Button
          variant='outline'
          className='justify-self-center'
          onClick={() => setLimit(limit + PAGE)}
        >
          {t('shortForms.view.showMore')}
        </Button>
      ) : null}
      {stockOff ? null : <WaitingGoods customerId={customerId} />}
    </div>
  );
}

/** The column beside the tabs: whom to call, what is still to collect against the limit, then what the record declares. */
export function CustomerViewLeft({
  customerId,
  record,
  group,
  owner,
}: {
  readonly customerId: string;
  readonly name: string;
  readonly record: Readonly<Record<string, unknown>>;
  readonly group: string;
  readonly owner: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const mayChangeOwner = useOwnerState().canChange;
  const read = useListData<{
    data: { currency: string; customers: readonly OwingLine[] };
  }>(
    `sales/receivables?view=customer&customer=${encodeURIComponent(customerId)}`,
    { scopes: ['documents/salesInvoice', 'documents/paymentEntry'] },
  );
  // The line in the company's currency carries the limit; a customer who owes nothing has no line.
  const data = read.data?.data;
  const line =
    data?.customers.find((one) => one.currency === data.currency) ??
    data?.customers[0];
  const number = (value: number): string =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(
      value,
    );
  const text = (value: unknown): string =>
    typeof value === 'string' ? value : '';
  const contact = text(record.contactName);
  const phone = text(record.phone);
  const email = text(record.email);
  const kind = text(record.customerType);
  // What may still be owed counts the goods ordered or delivered and not yet invoiced: the credit status says it
  // (refused without sales orders, the line of the receivables list stands in).
  const status = useListData<{
    data: { limit?: number | null; outstanding?: number };
  }>(`sales/creditStatus?customer=${encodeURIComponent(customerId)}`, {
    active: Boolean(data),
    scopes: ['documents/salesOrder'],
  });
  const limit = line?.creditLimit ?? status.data?.data.limit ?? 0;
  const total = line?.own.total ?? 0;
  const used = status.data?.data.outstanding ?? total + (line?.unbilled ?? 0);
  const unbilled = Math.max(0, Math.round((used - total) * 100) / 100);
  const contactRows = (
    <>
      {phone ? (
        <div data-short-link>
          <span>{t('shortForms.view.phone')}</span>
          <a
            href={`tel:${phone.replace(/\s+/gu, '')}`}
            className='font-bold text-primary pointer-coarse:py-3'
          >
            {phone}
          </a>
        </div>
      ) : null}
      {email ? (
        <div data-short-link>
          <span>{t('shortForms.view.mail')}</span>
          <a
            href={`mailto:${email}`}
            className='min-w-0 truncate font-bold text-primary pointer-coarse:py-3'
          >
            {email}
          </a>
        </div>
      ) : null}
    </>
  );
  return (
    <>
      {contact || phone || email ? (
        <div data-view-wide>
          {/* A card of a person only when a person is named: a lone number is not somebody's name. */}
          {contact ? (
            <ShortParty
              label={t('shortForms.view.contact')}
              id={customerId}
              name={contact}
            >
              {phone || email ? (
                <div className='mr-2 grid gap-1'>{contactRows}</div>
              ) : null}
            </ShortParty>
          ) : (
            <div data-short-facts className='grid gap-1 px-3.5 py-3'>
              {contactRows}
            </div>
          )}
        </div>
      ) : null}
      {data ? (
        <PartyDebtCard
          label={t('shortForms.view.toCollect')}
          value={number(total)}
          unit={!data.currency || data.currency === 'VND' ? 'đ' : data.currency}
        >
          {unbilled > 0 ? (
            <div data-short-link>
              <span>{t('shortForms.frame.unbilled')}</span>
              <b>{number(unbilled)}</b>
            </div>
          ) : null}
          {limit > 0 ? (
            <>
              <div
                data-short-meter
                role='progressbar'
                aria-label={t('shortForms.view.creditLimit')}
                aria-valuenow={Math.round(
                  Math.min(100, Math.max(0, (used / limit) * 100)),
                )}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <i
                  data-adds
                  style={{
                    width: `${Math.min(100, Math.max(0, (used / limit) * 100))}%`,
                  }}
                />
              </div>
              <div data-short-link>
                <span>{t('shortForms.view.creditLimit')}</span>
                <b>{number(limit)}</b>
              </div>
              {/* The same figure as the order, the invoice and "Công nợ phải thu" say. */}
              <div data-short-link>
                <span>{t('shortForms.frame.creditLeft')}</span>
                <b>{number(Math.max(0, limit - used))}</b>
              </div>
            </>
          ) : null}
          <div data-short-link className='border-t pt-2'>
            <span>{t('shortForms.view.overdue')}</span>
            <b
              className={cn((line?.own.overdue ?? 0) > 0 && 'text-destructive')}
            >
              {number(line?.own.overdue ?? 0)}
            </b>
          </div>
          {line && line.own.advances ? (
            <div data-short-link>
              <span>{t('shortForms.view.advances')}</span>
              <b>{number(Math.abs(line.own.advances))}</b>
            </div>
          ) : null}
        </PartyDebtCard>
      ) : null}
      {phone || email ? (
        <div data-view-narrow>
          <div className='grid auto-cols-fr grid-flow-col gap-2.5'>
            {phone ? (
              <Button
                variant='outline'
                className='min-h-12'
                render={<a href={`tel:${phone.replace(/\s+/gu, '')}`} />}
                nativeButton={false}
              >
                <Phone aria-hidden />
                {t('shortForms.view.call')}
              </Button>
            ) : null}
            {email ? (
              <Button
                variant='outline'
                className='min-h-12'
                render={<a href={`mailto:${email}`} />}
                nativeButton={false}
              >
                <Mail aria-hidden />
                {t('shortForms.view.mail')}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      <div data-view-wide>
        <ShortFacts>
          <ViewFact label={t('shortForms.view.partyKind')}>
            {kind ? t(`catalogs.options.customerType.${kind}`) : ''}
          </ViewFact>
          <ViewFact label={t('shortForms.view.partyGroup')}>{group}</ViewFact>
          <ViewFact label={t('shortForms.view.taxId')}>
            {text(record.taxId)}
          </ViewFact>
          {/* Project edition: dtvina, the territory over the address. */}
          <TerritoryFact />
          <ViewFact label={t('shortForms.view.partyAddress')}>
            {text(record.address)}
          </ViewFact>
          <ViewFact label={t('shortForms.view.assignee')}>
            {mayChangeOwner ? <OwnerRow box /> : owner}
          </ViewFact>
        </ShortFacts>
      </div>
    </>
  );
}

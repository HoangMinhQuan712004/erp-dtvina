/**
 * "Tổng quan" of a supplier in a project of short forms (`de-bai-man-xem.md`, mock `xem-nha-cung-cap`): the invoices still
 * owed and the goods still to arrive, and beside the tabs whom to call and what is still to pay. It takes the place of the
 * tab "Công nợ"; who may not see that report gets the words, not the figures.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import { DocLines, type DocLineColumn } from '#components/document-form';
import { ItemThumb } from '#components/item-photo';
import {
  ShortFacts,
  ShortParty,
  ShortTable,
} from '#components/short-form';
import { ViewFact } from '#components/short-form/view';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import { today } from '../../accounting/invoices/draft.js';
import { textOf } from '../../catalogs/form-model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { ORDER_PATH } from '../config.js';
import { INVOICE_PATH } from '../invoice/goods-model.js';
import { useSupplierOverview } from './model.js';
import { PartyDebtCard } from '../../catalogs/party-debt-card.js';

const PAGE = 20;
const SCOPES = ['documents/purchaseInvoice', 'documents/paymentEntry'] as const;

interface OpenRow {
  readonly id: string;
  readonly voucherType: string;
  readonly voucherId: string;
  readonly number: string | null;
  readonly billNo: string | null;
  readonly invoiceDate: string | null;
  readonly dueDate: string | null;
  readonly currency: string;
  readonly outstanding: number;
  readonly grandTotal: number | null;
  readonly overdueDays: number;
  readonly daysLeft: number | null;
}

interface ArrivingRow {
  readonly id: string;
  readonly order: string;
  readonly number: string | null;
  readonly scheduleDate: string | null;
  readonly itemCode: string;
  readonly itemName: string;
  readonly uom: string;
  readonly left: number;
  readonly value?: number;
}

interface SupplierFigures {
  readonly rows: readonly {
    readonly supplier: string;
    readonly currency: string;
    readonly debt: number;
    readonly overdue: number;
    readonly thisWeek: number;
    readonly prepaid: number;
  }[];
}

function useNumber(): (value: number) => string {
  const { i18n } = useTranslation();
  return (value) =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(
      value,
    );
}

const Heading = ({
  title,
  count,
}: {
  readonly title: string;
  readonly count: string;
}): ReactElement => (
  <h3 className='flex items-baseline gap-3 text-16 font-bold'>
    {title}
    <small className='text-13 font-normal text-muted-foreground'>{count}</small>
  </h3>
);

function ArrivingGoods({
  supplierId,
}: {
  readonly supplierId: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const number = useNumber();
  const [limit, setLimit] = useState(PAGE);
  const items = useCatalogRows('item').byId;
  const read = useListData<{
    data: { rows: readonly ArrivingRow[]; total: number; orders: number };
  }>(
    `purchasing/suppliers/${encodeURIComponent(supplierId)}/waitingGoods?limit=${limit}`,
    {
      keepPreviousData: true,
      scopes: ['documents/purchaseOrder', 'documents/purchaseReceipt'],
    },
  );
  const data = read.data?.data;
  if (!data?.total) return null;
  const priced = data.rows.some((row) => row.value !== undefined);
  const columns: DocLineColumn[] = [
    { key: 'order', header: t('shortForms.purchaseView.order'), role: 'name' },
    {
      key: 'date',
      header: t('shortForms.purchaseView.neededOn'),
      role: 'text',
      width: '9rem',
    },
    {
      key: 'goods',
      header: t('shortForms.purchaseView.goodsShort'),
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
  const needed = (row: ArrivingRow): ReactNode => {
    if (!row.scheduleDate) return '';
    const days = Math.round(
      (Date.parse(row.scheduleDate) - Date.parse(today())) / 86_400_000,
    );
    return (
      <span className='grid'>
        {dayText(row.scheduleDate)}
        <small
          className={
            days < 0
              ? 'text-13 font-semibold text-destructive'
              : 'text-13 text-muted-foreground'
          }
        >
          {days < 0
            ? t('homeBoard.lateDays', { count: -days })
            : t('homeBoard.inDays', { count: days })}
        </small>
      </span>
    );
  };
  return (
    <>
      <Heading
        title={t('shortForms.purchaseView.arriving')}
        count={t('shortForms.purchaseView.arrivingCount', {
          orders: data.orders,
        })}
      />
      <ShortTable>
        <DocLines<ArrivingRow>
          mode='view'
          short
          shortCardLabels
          shortCardColumns={['date', 'value']}
          tableId='supplier.arrivingGoods'
          rows={data.rows}
          columns={columns}
          renderCell={(row, column) =>
            column.key === 'order' ? (
              <Link
                to={`${ORDER_PATH}/${encodeURIComponent(row.order)}`}
                className='font-bold text-primary hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
              >
                {row.number ?? row.order}
              </Link>
            ) : column.key === 'date' ? (
              needed(row)
            ) : column.key === 'goods' ? (
              <span className='flex min-w-0 items-center gap-2.5'>
                <ItemThumb
                  itemId={row.itemCode}
                  fileId={textOf(items.get(row.itemCode)?.imageFileId) || null}
                  size={32}
                  className='rounded-[8px]'
                />
                {t('shortForms.purchaseView.shortItem', {
                  item: row.itemName,
                  amount: number(row.left),
                  uom: row.uom,
                })}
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

export function SupplierShortOverview({
  supplierId,
}: {
  readonly supplierId: string;
}): ReactElement {
  const { t } = useTranslation();
  const number = useNumber();
  const [limit, setLimit] = useState(PAGE);
  const read = useListData<{
    data: { rows: readonly Omit<OpenRow, 'id'>[]; total: number };
  }>(
    `purchasing/payables?view=invoice&supplier=${encodeURIComponent(supplierId)}&pageSize=${limit}`,
    { keepPreviousData: true, scopes: [...SCOPES] },
  );
  const figure = (
    key: string,
    header: string,
    role: DocLineColumn['role'],
    width: string,
  ): DocLineColumn => ({ key, header, role, width });
  const data = read.data?.data;
  const rows: OpenRow[] = (data?.rows ?? []).map((row) => ({
    ...row,
    id: row.voucherId,
  }));
  const columns: DocLineColumn[] = [
    { key: 'invoice', header: t('shortForms.view.invoice'), role: 'name' },
    figure('date', t('shortForms.view.invoiceDate'), 'text', '8rem'),
    figure('due', t('homeBoard.columns.payBy'), 'text', '9rem'),
    ...(rows.some((row) => row.grandTotal !== null)
      ? [
          figure('total', t('shortForms.view.invoiceTotal'), 'quantity', '9rem'),
          figure('paid', t('homeBoard.columns.paid'), 'quantity', '8rem'),
        ]
      : []),
    figure('left', t('shortForms.view.stillDue'), 'amount', '9rem'),
  ];
  const cell = (row: OpenRow, column: DocLineColumn): ReactNode => {
    switch (column.key) {
      case 'invoice':
        return (
          <span className='grid'>
            {row.voucherType === 'purchaseInvoice' ? (
              <Link
                to={`${INVOICE_PATH}/${encodeURIComponent(row.voucherId)}`}
                className='font-bold text-primary hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
              >
                {row.number ?? row.voucherId}
              </Link>
            ) : (
              <b>{row.number ?? row.voucherId}</b>
            )}
            {row.billNo ? (
              <small className='text-13 text-muted-foreground'>
                {t('shortForms.purchaseView.billNumber', {
                  number: row.billNo,
                })}
              </small>
            ) : null}
          </span>
        );
      case 'date':
        return row.invoiceDate ? dayText(row.invoiceDate) : '';
      case 'due':
        return row.dueDate ? (
          <span className='grid'>
            {dayText(row.dueDate)}
            <small
              className={
                row.overdueDays > 0
                  ? 'text-13 font-semibold text-destructive'
                  : row.daysLeft !== null && row.daysLeft <= 7
                    ? 'text-13 font-semibold text-(--status-warning)'
                    : 'text-13 text-muted-foreground'
              }
            >
              {row.overdueDays > 0
                ? t('salesCollect.overdueDays', { count: row.overdueDays })
                : row.daysLeft !== null
                  ? t('homeBoard.inDays', { count: row.daysLeft })
                  : ''}
            </small>
          </span>
        ) : (
          ''
        );
      case 'total':
        return row.grandTotal === null ? '' : number(row.grandTotal);
      case 'paid':
        return row.grandTotal === null
          ? ''
          : number(Math.max(row.grandTotal - row.outstanding, 0));
      case 'left':
        return number(row.outstanding);
      default:
        return '';
    }
  };
  return (
    <div
      data-slot='supplier-overview'
      className='@container/doc grid content-start gap-3 py-4'
    >
      {read.error && !data ? (
        <p className='py-6 text-center text-13 text-muted-foreground'>
          {t('shortForms.purchaseView.noDebtView')}
        </p>
      ) : !data ? (
        <Skeleton className='m-4 h-40' />
      ) : (
        <>
          <Heading
            title={t('shortForms.view.openInvoices')}
            count={t('shortForms.view.invoices', { count: data.total })}
          />
          {rows.length ? (
            <ShortTable>
              <DocLines<OpenRow>
                mode='view'
                short
                shortCardLabels
                tableId='supplier.openInvoices'
                shortCardColumns={['due', 'left']}
                rows={rows}
                columns={columns}
                renderCell={(row, column) => cell(row, column)}
                rowLabel={(_row, index) => String(index + 1)}
                rowTitle={(row) => row.number ?? row.voucherId}
              />
            </ShortTable>
          ) : (
            <p className='py-6 text-center text-13 text-muted-foreground'>
              {t('shortForms.view.noOpenInvoices')}
            </p>
          )}
          {data.total > rows.length && limit < 200 ? (
            <Button
              variant='outline'
              className='justify-self-center'
              onClick={() => setLimit(limit + PAGE)}
            >
              {t('shortForms.view.showMore')}
            </Button>
          ) : null}
        </>
      )}
      <ArrivingGoods supplierId={supplierId} />
    </div>
  );
}

/** The column beside the tabs: whom to call, and what is still to pay. */
export function SupplierViewLeft({
  supplierId,
  record,
  group,
  owner,
}: {
  readonly supplierId: string;
  readonly record: Readonly<Record<string, unknown>>;
  readonly group: string;
  readonly owner: string;
}): ReactElement {
  const { t } = useTranslation();
  const number = useNumber();
  const overview = useSupplierOverview(supplierId).data;
  // Refused without the right to the debt reports: the figures are simply not there.
  const read = useListData<{ data: SupplierFigures }>(
    `purchasing/payables?view=supplier&supplier=${encodeURIComponent(supplierId)}`,
    { scopes: [...SCOPES] },
  );
  const data = read.data?.data;
  const owed = data?.rows.find((row) => row.supplier === supplierId);
  const phone = textOf(record.phone);
  const email = textOf(record.email);
  const contact = textOf(record.contactPerson);
  const payee = overview?.payee;
  return (
    <>
      {/* The contact, never the company again: the head already names it. */}
      {contact || phone || email ? (
        <div data-view-wide>
          <ShortParty
            label={t('shortForms.view.contact')}
            id={supplierId}
            name={contact || phone || email}
          >
            {phone || email ? (
              <div className='mr-2 grid gap-1'>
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
              </div>
            ) : null}
          </ShortParty>
        </div>
      ) : null}
      {data ? (
        <PartyDebtCard
          label={t('shortForms.purchaseView.toPay')}
          value={number(owed ? owed.debt - owed.prepaid : 0)}
          unit={t('purchasingScreens.currency')}
        >
          {owed ? (
            <>
              <div data-short-link className='border-t pt-2'>
                <span>{t('shortForms.view.overdue')}</span>
                <b className={owed.overdue > 0 ? 'text-destructive' : ''}>{number(owed.overdue)}</b>
              </div>
              <div data-short-link>
                <span>{t('shortForms.purchaseView.thisWeek')}</span>
                <b>{number(owed.thisWeek)}</b>
              </div>
              {owed.prepaid ? (
                <div data-short-link>
                  <span>{t('shortForms.purchaseView.prepaid')}</span>
                  <b>{number(owed.prepaid)}</b>
                </div>
              ) : null}
            </>
          ) : null}
        </PartyDebtCard>
      ) : null}
      {[record.taxId, record.address, group, owner, payee].some(Boolean) ? (
        <ShortFacts>
          <ViewFact label={t('shortForms.view.taxId')}>
            {textOf(record.taxId)}
          </ViewFact>
          <ViewFact label={t('shortForms.view.partyAddress')}>
            {textOf(record.address)}
          </ViewFact>
          <ViewFact label={t('shortForms.purchaseView.group')}>
            {group}
          </ViewFact>
          <ViewFact label={t('shortForms.view.assignee')}>{owner}</ViewFact>
          {payee ? (
            <ViewFact label={t('shortForms.purchaseView.payee')}>
              {[payee.bank, payee.accountNo].filter(Boolean).join(' ')}
            </ViewFact>
          ) : null}
        </ShortFacts>
      ) : null}
    </>
  );
}

import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { PackageCheck, TriangleAlert, Truck } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';
import { Link, useNavigate } from 'react-router';

import type { DocLineColumn } from '#components/document-form';
import { Button } from '#components/ui/button';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { settleSubmission } from '#hooks/use-submissions';
import { dayText } from '#lib/day-text';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { formatAmount, type CatalogDraft } from '../../catalogs/form-model.js';
import { RECEIPT_KEY, RECEIPT_PATH } from '../config.js';
import { numberOf } from '../model.js';

export const INVOICE_KEY = 'purchaseInvoice';
export const INVOICE_PATH = '/purchasing/purchase-invoices';

interface Link {
  readonly id: string;
  readonly number: string;
}

export interface GoodsLine {
  readonly id: string;
  readonly mode: 'matched' | 'stocked' | 'awaiting' | 'plain';
  readonly qty: number;
  readonly receivedQty: number;
  readonly missingQty: number;
  readonly awaitingQty: number;
  readonly missingHandling: string | null;
  readonly receipt: Link | null;
  readonly order: Link | null;
  readonly rate?: number;
  readonly orderRate?: number;
  readonly rateDifference?: number;
}

export type Handling = 'await' | 'supplierAdjusts' | 'unknown';

export interface InvoiceGoods {
  readonly currency: string;
  readonly awaitingAdjustment: boolean;
  readonly lines: readonly GoodsLine[];
  readonly choices: readonly {
    readonly handling: Handling;
    readonly payable?: number;
  }[];
  readonly cashLoss?: {
    readonly lostVat: number;
    readonly disallowed: number;
    readonly paid: number;
    readonly supplier: string;
    readonly date: string;
  };
}

/** What the server says about the rows of a saved purchase invoice; nothing while there is no record. */
export function useInvoiceGoods(
  id: string | undefined,
): InvoiceGoods | undefined {
  const read = useListData<{ data: InvoiceGoods }>(
    `purchasing/invoices/${encodeURIComponent(id ?? '')}/goods`,
    { active: Boolean(id), scopes: [`documents/${INVOICE_KEY}`] },
  );
  const data = read.data?.data;
  return data?.lines ? data : undefined;
}

/** Goods of this invoice already entered the stock, or wait for it: returning them is not available yet. */
export function touchesStock(goods: InvoiceGoods | undefined): boolean {
  return Boolean(goods?.lines.some((line) => line.mode !== 'plain'));
}

/** Rows with a quantity still on its way. */
export function onTheWay(goods: InvoiceGoods | undefined): GoodsLine[] {
  return (goods?.lines ?? []).filter((line) => numberOf(line.awaitingQty) > 0);
}

/** The columns the rows' chain adds to the item table (mock: "Phiếu nhận", "Giá trên đơn", "Đã nhận", "Chưa về"). */
export function goodsColumns(
  goods: InvoiceGoods | undefined,
  t: (key: string) => string,
): DocLineColumn[] {
  const lines = goods?.lines ?? [];
  const label = (key: string) => t(`purchasingScreens.invoice.columns.${key}`);
  // Only where a receipt and the invoice disagree: goods wholly on the way are said by the block over the table.
  const short = lines.some(
    (line) => line.mode === 'matched' && numberOf(line.missingQty) > 0,
  );
  const found: (DocLineColumn | false)[] = [
    lines.some((line) => line.receipt) && {
      key: 'receipt',
      header: label('receipt'),
      role: 'text',
      width: '7rem',
    },
    lines.some((line) => line.orderRate !== undefined) && {
      key: 'orderRate',
      header: label('orderRate'),
      role: 'amount',
      width: '6rem',
    },
    short && {
      key: 'received',
      header: label('received'),
      role: 'amount',
      width: '5rem',
    },
    short && {
      key: 'missing',
      header: label('missing'),
      role: 'amount',
      width: '5rem',
    },
  ];
  return found.filter((column): column is DocLineColumn => column !== false);
}

const GOODS_KEYS = new Set(['receipt', 'orderRate', 'received', 'missing']);

/** The cell of one of those columns; `undefined` for any other column. */
export function goodsCell(
  goods: InvoiceGoods | undefined,
  column: string,
  lineId: string,
  language: string,
  t: (key: string) => string,
): ReactNode | undefined {
  if (!GOODS_KEYS.has(column)) return undefined;
  const line = goods?.lines.find((item) => item.id === lineId);
  if (!line) return null;
  const figure = (value: number) => formatAmount(String(value), language);
  if (column === 'receipt')
    return line.receipt ? (
      <Link
        to={`${RECEIPT_PATH}/${encodeURIComponent(line.receipt.id)}`}
        className='font-medium text-primary underline-offset-4 hover:underline'
      >
        {line.receipt.number}
      </Link>
    ) : null;
  if (column === 'orderRate')
    return line.orderRate === undefined ? null : (
      <span className='tabular-nums'>{figure(line.orderRate)}</span>
    );
  const missing = Math.max(
    numberOf(line.missingQty),
    numberOf(line.awaitingQty),
  );
  if (column === 'received')
    return (
      <span className='tabular-nums'>
        {figure(Math.max(0, numberOf(line.qty) - missing))}
      </span>
    );
  return missing > 0 ? (
    <span className='font-semibold tabular-nums text-destructive'>
      {figure(missing)}
    </span>
  ) : (
    <span className='text-tone-green-foreground'>
      {t('purchasingScreens.invoice.columns.enough')}
    </span>
  );
}

const TONES = {
  amber: 'border-tone-amber-border bg-tone-amber-surface',
  violet: 'border-tone-violet-border bg-tone-violet-surface',
} as const;

function Block({
  color,
  icon,
  title,
  text,
  action,
  slot,
}: {
  readonly color: keyof typeof TONES;
  readonly icon: ReactNode;
  readonly title: string;
  readonly text?: ReactNode;
  readonly action?: ReactNode;
  readonly slot: string;
}): ReactElement {
  return (
    <section
      data-slot={slot}
      className={cn('rounded-lg border p-3', TONES[color])}
    >
      <div className='flex flex-wrap items-start gap-x-3 gap-y-2'>
        <span aria-hidden className='mt-0.5 [&>svg]:size-4'>
          {icon}
        </span>
        <div className='min-w-0 flex-1 basis-56'>
          <p className='text-sm font-semibold'>{title}</p>
          {text ? (
            <p className='text-13 text-muted-foreground'>{text}</p>
          ) : null}
        </div>
        {action}
      </div>
    </section>
  );
}

/**
 * The questions and warnings over a purchase invoice (mockups/mua-hang/hoa-don.html): a price above the order's, goods
 * not arrived, the ways of handling what is short, a waiting adjusting invoice, cash above the limit.
 */
export function GoodsNotices({
  goods,
  recordId,
  draft,
  onChange,
  nameOf,
  unitOf,
}: {
  readonly goods: InvoiceGoods;
  readonly recordId: string;
  readonly draft: CatalogDraft;
  /** Present while the invoice is a draft being edited. */
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly nameOf: (lineId: string) => string;
  readonly unitOf: (lineId: string) => string;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const submission = useSubmission();
  const [busy, setBusy] = useState(false);
  const maySubmit = useDocumentCan(INVOICE_KEY, 'submit').can;
  const mayCreate = useDocumentCan(INVOICE_KEY, 'create').can;
  const mayReceive = useDocumentCan(RECEIPT_KEY, 'create').can;
  const money = (value: number): string =>
    formatAmount(String(value), i18n.language);
  const words = (key: string, values: Record<string, unknown> = {}): string =>
    t(`purchasingScreens.invoice.${key}`, values);
  const qtyOf = (line: GoodsLine, qty: number): string =>
    `${money(qty)} ${unitOf(line.id)}`.trim();

  async function command(
    name: 'awaitMissing' | 'adjustment' | 'receipt',
  ): Promise<void> {
    const path = `purchasing/invoices/${encodeURIComponent(recordId)}/${name}`;
    setBusy(true);
    try {
      const made = await submission.run({ path, body: {} }, (key, signal) =>
        api
          .request<{ data: { id: string } }>({
            path,
            method: 'POST',
            json: {},
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(({ data }) => data),
      );
      if (!made) return;
      announceDataChange({
        scopes: [`documents/${INVOICE_KEY}`, `documents/${RECEIPT_KEY}`],
      });
      if (name === 'receipt')
        await navigate(`${RECEIPT_PATH}/${encodeURIComponent(made.id)}`);
      else if (name === 'adjustment')
        await navigate(`${INVOICE_PATH}/${encodeURIComponent(made.id)}`);
    } catch (error) {
      settleSubmission(submission, error);
      const reason = (error as { reason?: string } | null)?.reason ?? '';
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${reason}`, {
          defaultValue: words('commandFailed'),
        }),
      });
    } finally {
      setBusy(false);
    }
  }

  const draftRows = draft.lines.items ?? [];
  const rowValues = (id: string): Readonly<Record<string, string>> =>
    draftRows.find((row) => row.key === id)?.values ?? {};
  const setRows = (
    ids: ReadonlySet<string>,
    name: string,
    value: (id: string) => string,
  ): void =>
    onChange?.({
      ...draft,
      lines: {
        ...draft.lines,
        items: draftRows.map((row) =>
          ids.has(row.key)
            ? { ...row, values: { ...row.values, [name]: value(row.key) } }
            : row,
        ),
      },
    });

  // ---- A price above the order's.
  const rateOf = (line: GoodsLine): number =>
    numberOf(rowValues(line.id).rate ?? line.rate);
  const dearer = goods.lines.filter(
    (line) => line.orderRate !== undefined && rateOf(line) > line.orderRate,
  );
  const extra = dearer.reduce(
    (sum, line) =>
      sum +
      (rateOf(line) - (line.orderRate ?? 0)) *
        numberOf(rowValues(line.id).qty ?? line.qty),
    0,
  );

  // ---- What is short of what the invoice says.
  const short = goods.lines.filter(
    (line) => line.mode === 'matched' && numberOf(line.missingQty) > 0,
  );
  const handlingOf = (line: GoodsLine): string =>
    rowValues(line.id).missingHandling ?? line.missingHandling ?? '';
  const first = short[0] ? handlingOf(short[0]) : '';
  const chosen = short.every((line) => handlingOf(line) === first) ? first : '';

  const way = onTheWay(goods);
  const loss = goods.cashLoss;
  const blocks: ReactElement[] = [];

  if (loss && (loss.lostVat > 0 || loss.disallowed > 0))
    blocks.push(
      <Block
        key='cash'
        slot='invoice-cash-warning'
        color='amber'
        icon={<TriangleAlert />}
        title={words('cash.title', {
          supplier: loss.supplier,
          date: dayText(loss.date),
        })}
        text={words('cash.text', {
          vat: money(loss.lostVat),
          cost: money(loss.disallowed),
        })}
      />,
    );
  if (dearer.length)
    blocks.push(
      <Block
        key='price'
        slot='invoice-price-difference'
        color='amber'
        icon={<TriangleAlert />}
        title={words(dearer.length > 1 ? 'price.titleMore' : 'price.title', {
          name: nameOf(dearer[0]!.id),
          others: dearer.length - 1,
          amount: money(Math.round(extra)),
        })}
        text={onChange ? words('price.text') : undefined}
        action={
          onChange ? (
            <Button
              type='button'
              variant='outline'
              size='sm'
              className='pointer-coarse:min-h-11'
              onClick={() =>
                setRows(new Set(dearer.map((line) => line.id)), 'rate', (id) =>
                  String(dearer.find((line) => line.id === id)!.orderRate),
                )
              }
            >
              {words('price.useOrder')}
            </Button>
          ) : undefined
        }
      />,
    );
  if (short.length && onChange)
    blocks.push(
      <fieldset
        key='short'
        data-slot='invoice-shortage'
        className={cn('rounded-lg border p-3', TONES.amber)}
      >
        <legend className='sr-only'>{words('short.legend')}</legend>
        <p className='text-sm font-semibold'>
          {words('short.question', {
            items: short
              .map(
                (line) => `${qtyOf(line, line.missingQty)} ${nameOf(line.id)}`,
              )
              .join(', '),
          })}
        </p>
        <div className='mt-2 grid gap-2 @min-[40rem]/doc:grid-cols-3'>
          {goods.choices.map((choice) => (
            <label
              key={choice.handling}
              className='flex min-h-11 cursor-pointer items-start gap-2 rounded-lg border bg-card p-2.5 has-checked:border-primary has-checked:ring-1 has-checked:ring-primary'
            >
              <input
                type='radio'
                name={`shortage-${recordId}`}
                className='mt-1 size-4 accent-primary'
                checked={chosen === choice.handling}
                onChange={() =>
                  setRows(
                    new Set(short.map((line) => line.id)),
                    'missingHandling',
                    () => choice.handling,
                  )
                }
              />
              <span className='min-w-0'>
                <span className='block text-sm font-medium'>
                  {words(`short.${choice.handling}.title`)}
                </span>
                <span className='block text-13 text-muted-foreground'>
                  {choice.payable === undefined
                    ? words(`short.${choice.handling}.plain`)
                    : words(`short.${choice.handling}.text`, {
                        amount: money(choice.payable),
                      })}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>,
    );
  if (goods.awaitingAdjustment)
    blocks.push(
      <Block
        key='adjust'
        slot='invoice-awaiting-adjustment'
        color='violet'
        icon={<TriangleAlert />}
        title={words('adjust.title')}
        text={words('adjust.text')}
        action={
          <span className='flex flex-wrap gap-2'>
            {maySubmit ? (
              <Button
                type='button'
                variant='outline'
                size='sm'
                disabled={busy}
                className='pointer-coarse:min-h-11'
                onClick={() => void command('awaitMissing')}
              >
                {words('adjust.await')}
              </Button>
            ) : null}
            {mayCreate ? (
              <Button
                type='button'
                size='sm'
                disabled={busy}
                className='pointer-coarse:min-h-11'
                onClick={() => void command('adjustment')}
              >
                {words('adjust.enter')}
              </Button>
            ) : null}
          </span>
        }
      />,
    );
  if (way.length)
    blocks.push(
      <Block
        key='way'
        slot='invoice-goods-on-way'
        color='violet'
        icon={<Truck />}
        title={words(onChange ? 'way.draftTitle' : 'way.title')}
        text={way
          .map((line) => `${qtyOf(line, line.awaitingQty)} ${nameOf(line.id)}`)
          .join(', ')}
        action={
          !onChange && mayReceive ? (
            <Button
              type='button'
              size='sm'
              disabled={busy}
              className='pointer-coarse:min-h-11'
              onClick={() => void command('receipt')}
            >
              <PackageCheck aria-hidden />
              {words('way.receive')}
            </Button>
          ) : undefined
        }
      />,
    );
  return blocks.length ? <div className='grid gap-3'>{blocks}</div> : null;
}

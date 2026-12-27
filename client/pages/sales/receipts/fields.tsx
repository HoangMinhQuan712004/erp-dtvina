import { owedNote } from '#components/short-form/owed-note';
import { freeOf } from '#components/pending-note';
import { FRAME_FILL_FLUSH } from '#components/document-form/frame-fill';
import {
  ShortAmount,
  ShortFact,
  ShortFacts,
  ShortMore,
  ShortTable,
  ShortForm,
  ShortNotices,
  ShortParty,
  ShortToolbar,
  ShortTotals,
  usePartyRecord,
} from '#components/short-form';
import { useTranslation } from '@nocobase/i18n/client';
import { Contact } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { CatalogPicker } from '#components/catalog-picker';
import { DatePicker } from '#components/date-picker';
import {
  DocBar,
  DocErrorStrip,
  DocField,
  DocumentFrame,
  DocView,
  focusDocField,
  type DocError,
  type DocMetaItem,
} from '#components/document-form';
import {
  FigureRow,
  PropertyGroup,
  ReadRow,
} from '#components/record-frame/groups';
import { SegmentedButtons } from '#components/segmented-buttons';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { BAND_FRAME } from '../../accounting/band-grid.js';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { ChoiceField } from '../../catalogs/inputs.js';
import { PAYMENT_PATH } from './paths.js';
import { ORDER_PATH } from '../selling/config.js';
import { OptionalRow } from '../../purchasing/optional-row.js';
import { INVOICE_PATH } from '../return/model.js';
import { useMoney } from '../../purchasing/shared-hooks.js';
import { ShortPayTable } from './short-table.js';
import { PayLines, type PayLine } from './lines.js';
import { OwingCustomers, OwingSearch } from './owing.js';
import { bankRefDate, useAmountText } from './model.js';
import {
  amountOfRows,
  creditsTotal,
  sourceLabel,
  switchMode,
  toNumber,
  type PayForm,
  type PaymentDetail,
} from './model.js';
import type { PayData } from './use-pay.js';

/**
 * The head: one row of four (five with a rate) wherever the pane gives 44rem, two below; on a phone the customer and the
 * source have a row each and the amount and the day share one (mocks, 1440 and 390).
 */
const HEAD_ROW =
  'grid min-w-0 grid-cols-2 gap-x-4 gap-y-3 [&>*]:min-w-0 [&_label]:whitespace-nowrap @max-[30rem]/band:[&>[data-doc-field=customer]]:col-span-2 @max-[30rem]/band:[&>[data-doc-field=source]]:col-span-2 @min-[44rem]/band:grid-cols-4';

/** The line between the lines and the column beside them, down the whole pane (layout line, mock 1440). */
const BESIDE =
  '@min-[64rem]/doc:[&_[data-slot=document-totals-slot]]:max-h-none @min-[64rem]/doc:[&_[data-slot=document-totals-slot]]:self-stretch @min-[64rem]/doc:[&_[data-slot=document-totals-slot]]:border-l @min-[64rem]/doc:[&_[data-slot=document-totals-slot]]:pl-7 @max-[64rem]/doc:[&_[data-slot=document-totals-slot]]:contents';

/** The customer's name linking to its page. */
function CustomerLink({
  id,
  name,
}: {
  readonly id: string;
  readonly name: string;
}): ReactElement {
  return (
    <Link
      to={`/sales/customers/${encodeURIComponent(id)}`}
      className='font-medium text-primary underline-offset-4 hover:underline'
    >
      {name}
    </Link>
  );
}

/** The three lists of a receipt, in the order of the mock. */
const PAY_MODES: readonly PayForm['mode'][] = ['invoices', 'orders', 'refund'];

export interface PayFieldsProps {
  readonly form: PayForm;
  /** Left out, the payment is only read (`detail` then says it all). */
  readonly data?: PayData;
  readonly onChange?: (form: PayForm) => void;
  readonly detail?: PaymentDetail;
  readonly companyCurrency: string;
  readonly problems: Readonly<Record<string, string>>;
  readonly errors?: readonly DocError[];
  readonly idPrefix: string;
  /**
   * The screen of a new payment, which has no record page around it: the head spans the pane and everything that is not
   * the lines stands in the column beside them, as on a saved voucher.
   */
  readonly standalone?: boolean;
  readonly bar?: {
    readonly edited: number;
    readonly busy?: boolean;
    readonly pageSaves?: boolean;
    readonly onDiscard: () => void;
    readonly onSave: () => void;
    /** "Xác nhận thu": sends the voucher from the foot; left out where the page's head does. */
    readonly send?: {
      readonly label: ReactNode;
      readonly onSelect: () => void;
      /** No money comes in: the only thing to do is take the returns off, and there is no draft of that. */
      readonly only?: boolean;
    };
  };
}

export function PayFields({
  form,
  data,
  onChange,
  detail,
  companyCurrency,
  problems,
  errors = [],
  idPrefix,
  bar,
  standalone = false,
}: PayFieldsProps): ReactElement {
  const { t } = useTranslation();
  const live = Boolean(data && onChange);
  // A kept draft naming a voucher that has changed since: say which, the rows are already brought up to date.
  const gone = live ? (data?.gone ?? []) : [];
  const staleNote = gone.length
    ? t('salesCollect.changedSince', {
        numbers:
          [
            ...(detail?.invoices ?? []),
            ...(detail?.orders ?? []),
            ...(detail?.credits ?? []).map((one) => ({
              id: one.invoiceId,
              number: one.number,
            })),
          ]
            .filter((one) => gone.includes(one.id))
            .map((one) => one.number)
            .join(', ') || String(gone.length),
      })
    : '';
  const amount = useAmountText();
  const open = data?.open;
  const currency = live
    ? (data?.currency ?? companyCurrency)
    : (detail?.debtCurrency ?? companyCurrency);
  const money = useMoney(currency, companyCurrency);
  const sourceMoney = useMoney(
    live
      ? (data?.sourceCurrency ?? companyCurrency)
      : (detail?.currency ?? companyCurrency),
    companyCurrency,
  );
  const set = (patch: Partial<PayForm>): void =>
    onChange?.({ ...form, ...patch });
  const idOf = (name: string): string => `${idPrefix}-${name}`;
  const sources = data?.sources ?? [];
  const source = sources.find((one) => one.id === form.source);
  const cash = live ? form.source === 'cash' : detail?.source.kind === 'cash';
  const needRate = Boolean(live && data && data.sourceCurrency !== currency);
  const cashText = t('salesCollect.cash');
  const noAccounting = useFeatureOff('accounting');
  const shortEntry = useFeatureOff('fullEntry');
  const party = usePartyRecord(
    'customer',
    shortEntry && live ? form.customer : '',
  );
  const debtCurrency = currency;
  const foreign = currency !== companyCurrency;
  // A debt in another currency is never a bare number.
  const debt = (value: number): string =>
    foreign ? `${amount(value)} ${currency}` : amount(value);

  // ---- The head -----------------------------------------------------------------------------------------------------
  const top = live ? (
    <div data-slot='pay-head' className={BAND_FRAME}>
      <div
        className={cn(HEAD_ROW, needRate && '@min-[60rem]/band:grid-cols-5')}
      >
        <DocField
          name='customer'
          label={t('salesCollect.customer')}
          required
          error={problems.customer}
          htmlFor={idOf('customer')}
        >
          <CatalogPicker
            id={idOf('customer')}
            label={t('salesCollect.customer')}
            noun={t('salesCollect.customerNoun')}
            source='documents/salesInvoice/options/customer'
            icon={Contact}
            tone='blue'
            value={form.customer || null}
            selected={
              detail && detail.customer.id === form.customer
                ? { code: '', name: detail.customer.name, active: true }
                : undefined
            }
            invalid={Boolean(problems.customer)}
            onChange={(next) =>
              set({
                customer: next ?? '',
                currency: '',
                exchangeRate: '',
                amount: '',
                invoices: {},
                orders: {},
                credits: {},
                mode: 'invoices',
              })
            }
          />
        </DocField>
        <DocField
          name='source'
          label={t('salesCollect.source')}
          required
          error={problems.source}
          htmlFor={idOf('source')}
        >
          <ChoiceField
            search
            id={idOf('source')}
            label={t('salesCollect.source')}
            value={form.source}
            disabled={!sources.length}
            placeholder={t('salesCollect.sourcePlaceholder')}
            invalid={Boolean(problems.source)}
            options={sources.map((one) => ({
              value: one.id,
              label: sourceLabel(one, cashText),
            }))}
            onChange={(next) => set({ source: next, exchangeRate: '' })}
          />
        </DocField>
        <DocField
          name='amount'
          label={t('salesCollect.amount')}
          required
          error={problems.amount}
          htmlFor={idOf('amount')}
        >
          <NumberCell
            id={idOf('amount')}
            label={t('salesCollect.amount')}
            unit='money'
            className='font-semibold'
            invalid={Boolean(problems.amount)}
            value={form.amount}
            onChange={(next) => data?.typeAmount(next)}
          />
        </DocField>
        <DocField
          name='date'
          label={t('salesCollect.date')}
          required
          error={problems.date}
          htmlFor={idOf('date')}
        >
          <DatePicker
            id={idOf('date')}
            label={t('salesCollect.date')}
            clearable={false}
            value={form.date}
            onChange={(next) => set({ date: next })}
          />
        </DocField>
        {open && open.currencies.length > 1 ? (
          <DocField
            name='currency'
            label={t('salesCollect.debtCurrency')}
            htmlFor={idOf('currency')}
          >
            <ChoiceField
              search
              id={idOf('currency')}
              label={t('salesCollect.debtCurrency')}
              value={currency}
              options={open.currencies.map((code) => ({
                value: code,
                label: code,
              }))}
              onChange={(next) =>
                set({
                  currency: next,
                  exchangeRate: '',
                  amount: '',
                  invoices: {},
                  orders: {},
                  credits: {},
                })
              }
            />
          </DocField>
        ) : null}
        {needRate ? (
          <DocField
            name='exchangeRate'
            label={t('salesCollect.exchangeRate')}
            required
            error={problems.exchangeRate}
            htmlFor={idOf('exchangeRate')}
          >
            <NumberCell
              id={idOf('exchangeRate')}
              label={t('salesCollect.exchangeRate')}
              unit='number'
              value={form.exchangeRate}
              invalid={Boolean(problems.exchangeRate)}
              onChange={(next) => set({ exchangeRate: next })}
            />
          </DocField>
        ) : null}
      </div>
    </div>
  ) : (
    <div data-slot='pay-head' className='min-w-0'>
      <DocView
        facts
        meta={
          detail
            ? ([
                {
                  key: 'customer',
                  label: t('salesCollect.customer'),
                  value: (
                    <CustomerLink
                      id={detail.customer.id}
                      name={detail.customer.name}
                    />
                  ),
                  strong: true,
                },
                {
                  key: 'source',
                  label: t('salesCollect.source'),
                  value: sourceLabel(
                    {
                      id: detail.source.kind === 'cash' ? 'cash' : null,
                      name: detail.source.name,
                      accountNo: detail.source.accountNo,
                    },
                    cashText,
                  ),
                },
                {
                  key: 'amount',
                  label: t('salesCollect.amount'),
                  value: sourceMoney(detail.amount),
                  strong: true,
                },
                {
                  key: 'date',
                  label: t('salesCollect.date'),
                  value: detail.date ? dayText(detail.date) : '',
                },
              ] satisfies DocMetaItem[])
            : []
        }
      />
    </div>
  );

  // ---- The lines ----------------------------------------------------------------------------------------------------
  const invoiceRows: PayLine[] = (
    live ? (open?.invoices ?? []) : (detail?.invoices ?? [])
  )
    .filter((one) =>
      live
        ? !('currency' in one) || one.currency === currency
        : !('amount' in one) || one.amount > 0,
    )
    .map((one) => ({
      id: one.id,
      type: one.type,
      number: one.number,
      einvoiceNumber: one.einvoiceNumber,
      date: one.invoiceDate,
      dueDate: one.dueDate,
      daysOverdue: one.daysOverdue,
      daysLeft: one.daysLeft,
      figure: one.outstanding,
      pending: 'pending' in one ? one.pending : undefined,
    }));
  const spreadTotal = Object.values(form.invoices).reduce(
    (sum, value) => sum + toNumber(value),
    0,
  );
  const lateInvoices = (open?.invoices ?? []).filter(
    (one) => one.currency === currency && one.daysOverdue > 0,
  );
  const lateCleared =
    lateInvoices.length > 0 &&
    lateInvoices.every(
      (one) => toNumber(form.invoices[one.id]) >= one.outstanding,
    );
  // A refund lists the returns the customer is owed for, each ticked to pay back.
  const refundRows: PayLine[] = (open?.credits ?? [])
    .filter((one) => one.currency === currency)
    .map((one) => ({
      id: one.invoiceId,
      number: one.number,
      einvoiceNumber: one.einvoiceNumber,
      date: one.date,
      dueDate: null,
      figure: one.amount,
      ...(one.salesOrder
        ? {
            order: {
              id: one.salesOrder,
              number: one.salesOrderNumber ?? null,
            },
          }
        : {}),
    }));
  const openOrders = (open?.orders ?? []).filter(
    (one) => one.currency === currency,
  );
  const orderRows: PayLine[] = live
    ? openOrders.map((one) => ({
        id: one.id,
        number: one.number,
        date: one.orderDate,
        dueDate: one.deliveryDate,
        figure: one.total,
        left: one.left,
      }))
    : (detail?.orders ?? []).map((one) => ({
        id: one.id,
        number: one.number,
        date: one.orderDate,
        dueDate: one.deliveryDate,
        figure: one.total,
      }));
  const paidInvoices = live
    ? form.invoices
    : Object.fromEntries(
        (detail?.invoices ?? []).map((one) => [one.id, String(one.amount)]),
      );
  const paidOrders = live
    ? form.orders
    : Object.fromEntries(
        (detail?.orders ?? []).map((one) => [one.id, String(one.amount)]),
      );
  const showOrders = live
    ? form.mode === 'orders'
    : Boolean(detail?.orders.length);
  const refunding = live ? form.mode === 'refund' : detail?.kind === 'refund';
  const showInvoices =
    !refunding &&
    (live ? form.mode === 'invoices' : Boolean(detail?.invoices.length));

  const withAdvance = openOrders.find(
    (one) => form.orders[one.id] !== undefined && one.advance,
  );
  const ticked = openOrders.filter((one) => form.orders[one.id] !== undefined);
  const prepayChoice = !ticked.length
    ? ''
    : ticked.every((one) => Number(form.orders[one.id]) === one.left)
      ? 'full'
      : ticked.every(
            (one) =>
              one.advance && Number(form.orders[one.id]) === one.advance.amount,
          )
        ? 'terms'
        : '';

  const ordersOnly = live
    ? !refunding &&
      !Object.keys(form.invoices).length &&
      (form.mode === 'orders' || Object.keys(form.orders).length > 0)
    : showOrders && !showInvoices;
  // The lists there is something in: with one only, there is nothing to switch.
  const modes: PayForm['mode'][] = [
    ...(invoiceRows.length ? (['invoices'] as const) : []),
    ...(orderRows.length ? (['orders'] as const) : []),
    ...(refundRows.length ? (['refund'] as const) : []),
  ];
  // What the ticks add up to, as the person reads it above the money received.
  const sumOf = (rows: Readonly<Record<string, string>>): number =>
    Object.values(rows).reduce((sum, value) => sum + toNumber(value), 0);
  const lines: ReactNode = (
    <div data-slot='pay-body' className='grid min-w-0 content-start gap-3'>
      {live && !form.customer ? (
        <OwingCustomers
          refund={form.mode === 'refund'}
          companyCurrency={companyCurrency}
          onChoose={(customer) => set({ customer })}
        />
      ) : null}
      {live && open && modes.length > 1 ? (
        <div data-slot='pay-modes' className='min-w-0 overflow-x-auto'>
          <SegmentedButtons
            ariaLabel={t('salesCollect.modes.label')}
            value={form.mode}
            options={modes.map((mode) => ({
              value: mode,
              label: t(`salesCollect.modes.${mode}`),
            }))}
            onChange={(mode) =>
              onChange?.(switchMode(form, mode, open, currency))
            }
          />
        </div>
      ) : null}
      {staleNote ? (
        <p role='status' className='text-13 text-warning'>
          {staleNote}
        </p>
      ) : null}
      {live && data?.failed ? (
        <p role='alert' className='text-13 text-destructive'>
          {t('salesCollect.loadFailed')}
        </p>
      ) : null}
      {live && refunding && refundRows.length ? (
        <PayLines
          kind='invoices'
          refund
          {...(foreign ? { currency } : {})}
          rows={refundRows}
          paid={form.credits}
          onTick={(id, value) => data?.tick('credits', id, value)}
        />
      ) : null}
      {showInvoices && (invoiceRows.length || !live) ? (
        <>
          {live && spreadTotal > 0 && invoiceRows.length > 1 ? (
            <div
              data-slot='pay-spread-note'
              className='rounded-lg border bg-card px-3 py-2 text-13'
            >
              <p className='font-semibold'>
                {t('salesCollect.spreadNote', { amount: debt(spreadTotal) })}
              </p>
              {lateCleared ? (
                <p className='text-muted-foreground'>
                  {t('salesCollect.spreadClears')}
                </p>
              ) : null}
              {data?.preview?.frees?.length ? (
                <p className='text-muted-foreground'>
                  {t('salesCollect.freesOrders', {
                    numbers: data.preview.frees
                      .map((one) => one.number ?? '')
                      .join(', '),
                    count: data.preview.frees.length,
                  })}
                </p>
              ) : null}
            </div>
          ) : null}
          {live && invoiceRows.length > 1 ? (
            <div className='flex flex-wrap items-center gap-x-3 gap-y-2'>
              <span className='text-13 font-medium'>
                {t('salesCollect.payWhich')}
              </span>
              <SegmentedButtons
                ariaLabel={t('salesCollect.payWhich')}
                value={data?.choice ?? ''}
                options={[
                  { value: 'overdue', label: t('salesCollect.overdue') },
                  { value: 'week', label: t('salesCollect.thisWeek') },
                  { value: 'all', label: t('salesCollect.all') },
                ]}
                onChange={(next) => data?.choose(next)}
              />
            </div>
          ) : null}
          <PayLines
            kind='invoices'
            {...(foreign ? { currency } : {})}
            rows={invoiceRows}
            paid={paidInvoices}
            onTick={
              live
                ? (id, value) => data?.tick('invoices', id, value)
                : undefined
            }
          />
        </>
      ) : null}
      {showOrders && orderRows.length ? (
        <>
          {live && openOrders.some((one) => one.advance) ? (
            <div className='flex flex-wrap items-center gap-x-3 gap-y-2'>
              <span className='text-13 font-medium'>
                {t('salesCollect.prepay')}
              </span>
              <SegmentedButtons
                ariaLabel={t('salesCollect.prepay')}
                value={prepayChoice}
                options={[
                  {
                    value: 'terms',
                    label: t('salesCollect.byTerms', {
                      percent: Math.round(
                        (withAdvance ?? openOrders.find((one) => one.advance))
                          ?.advance?.percent ?? 0,
                      ),
                    }),
                  },
                  { value: 'full', label: t('salesCollect.fullOrder') },
                ]}
                onChange={(next) => {
                  const chosen = ticked.length
                    ? ticked
                    : openOrders.slice(0, 1);
                  for (const one of chosen)
                    data?.tick(
                      'orders',
                      one.id,
                      String(
                        next === 'terms' && one.advance
                          ? one.advance.amount
                          : one.left,
                      ),
                    );
                }}
              />
            </div>
          ) : null}
          <PayLines
            kind='orders'
            {...(foreign ? { currency } : {})}
            rows={orderRows}
            paid={paidOrders}
            onTick={
              live ? (id, value) => data?.tick('orders', id, value) : undefined
            }
          />
        </>
      ) : null}
      {live && form.customer && open && refunding && !refundRows.length ? (
        <p className='rounded-lg border border-dashed px-3 py-6 text-center text-13 text-muted-foreground'>
          {t('salesCollect.nothingToRefund')}
        </p>
      ) : null}
      {live &&
      form.customer &&
      open &&
      !refunding &&
      !invoiceRows.length &&
      !showOrders ? (
        <div className='flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed px-3 py-4 text-13 text-muted-foreground'>
          <p className='min-w-0'>
            {openOrders.length
              ? t('salesCollect.nothingOwedAhead')
              : t('salesCollect.nothingOwed')}
          </p>
          {openOrders.length ? (
            <Button
              type='button'
              variant='outline'
              size='sm'
              className='pointer-coarse:min-h-11'
              onClick={() => onChange?.({ ...form, mode: 'orders' })}
            >
              {t('salesCollect.prepayByOrder')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );

  // ---- The column beside --------------------------------------------------------------------------------------------
  // Until the preview answers, a saved draft shows what it was read with.
  const owed = live ? (data?.preview?.owed ?? detail?.owed) : detail?.owed;
  const remaining = live
    ? (data?.preview?.remaining ?? detail?.remaining)
    : detail?.remaining;
  const due = (open?.invoices ?? [])
    .filter((one) => one.currency === currency)
    .slice(0, 3);
  const first = due[0];
  const dueNow = (open?.invoices ?? []).filter(
    (one) => one.currency === currency && one.dueDate === first?.dueDate,
  );
  // The sum on screen: what is ticked, less the returns, plus what is kept ahead, is the money received.
  const added = live && !needRate && Boolean(open);
  const taking = Object.keys(form.invoices).length ? creditsTotal(form) : 0;
  const invoiced = sumOf(form.invoices);
  const ordered = sumOf(form.orders);
  const ahead = data?.preview?.ahead ?? 0;
  const moneyRows = !added ? null : refunding ? (
    <>
      <FigureRow
        name='ticked'
        label={t('salesCollect.sums.refunding')}
        value={debt(sumOf(form.credits))}
      />
      <FigureRow
        big
        name='received'
        label={t('salesCollect.sums.paidBack')}
        value={sourceMoney(toNumber(form.amount))}
      />
    </>
  ) : (
    <>
      {invoiced ? (
        <FigureRow
          name='ticked'
          label={t('salesCollect.sums.invoices')}
          value={debt(invoiced)}
        />
      ) : null}
      {ordered ? (
        <FigureRow
          name='orders'
          label={t('salesCollect.sums.orders')}
          value={debt(ordered)}
        />
      ) : null}
      {taking ? (
        <FigureRow
          name='returns'
          label={t('salesCollect.sums.returns')}
          value={`−${debt(taking)}`}
        />
      ) : null}
      {ahead > 0 ? (
        <FigureRow
          name='ahead'
          label={t('salesCollect.sums.ahead')}
          value={money(ahead)}
        />
      ) : null}
      <FigureRow
        big
        name='received'
        label={t('salesCollect.sums.received')}
        value={sourceMoney(toNumber(form.amount))}
      />
    </>
  );
  const totals: ReactNode =
    ordersOnly || refunding ? (
      form.customer && moneyRows ? (
        <PropertyGroup title={t('salesCollect.sums.title')}>
          {moneyRows}
        </PropertyGroup>
      ) : null
    ) : remaining !== undefined && owed !== undefined ? (
      <PropertyGroup title={t('salesCollect.debt')}>
        {moneyRows}
        <FigureRow
          name='owed'
          label={t('salesCollect.owedByInvoice')}
          value={debt(owed)}
        />
        <FigureRow
          big
          name='remaining'
          label={t(
            detail && !live && detail.status !== 'draft'
              ? 'salesCollect.remainingAfterDone'
              : 'salesCollect.remainingAfter',
          )}
          value={money(remaining)}
        />
      </PropertyGroup>
    ) : null;

  // Money through a bank is not confirmed without the transaction's number and date.
  const starred = (label: string): string => `${label}\u00a0*`;
  const textRow = (
    name: 'referenceNo' | 'payerName',
    hint: string,
  ): ReactNode => (
    <OptionalRow
      name={name}
      label={
        name === 'referenceNo'
          ? starred(t(`salesCollect.${name}`))
          : t(`salesCollect.${name}`)
      }
      hint={hint}
      value={form[name]}
      error={problems[name]}
      control={
        <Input
          aria-label={t(`salesCollect.${name}`)}
          maxLength={140}
          value={form[name]}
          onChange={(event) => set({ [name]: event.target.value })}
        />
      }
    />
  );
  // Nothing to pay into or from until someone is chosen.
  const paymentBox =
    live && !form.customer ? null : cash ? (
      <PropertyGroup
        title={t('salesCollect.cashVoucher')}
        empty={!live && !detail?.payeeName}
      >
        {live ? (
          textRow('payerName', t('salesCollect.typeName'))
        ) : (
          <ReadRow
            label={t(
              detail?.kind === 'refund'
                ? 'salesCollect.payeeName'
                : 'salesCollect.payerName',
            )}
          >
            {detail?.payeeName}
          </ReadRow>
        )}
      </PropertyGroup>
    ) : source || (!live && detail) ? (
      <PropertyGroup
        title={t('salesCollect.bankTransfer')}
        empty={!live && !detail?.referenceNo && !detail?.referenceDate}
      >
        {live ? (
          <>
            {textRow('referenceNo', t('salesCollect.typeWhenSent'))}
            <OptionalRow
              name='referenceDate'
              label={starred(t('salesCollect.referenceDate'))}
              hint={t('salesCollect.chooseDay')}
              value={bankRefDate(form) ? dayText(bankRefDate(form)) : ''}
              control={
                <DatePicker
                  label={t('salesCollect.referenceDate')}
                  clearable={false}
                  value={bankRefDate(form)}
                  onChange={(next) => set({ referenceDate: next })}
                />
              }
            />
          </>
        ) : (
          <>
            {detail?.referenceNo ? (
              <ReadRow label={t('salesCollect.referenceNo')}>
                {detail.referenceNo}
              </ReadRow>
            ) : null}
            {detail?.referenceDate ? (
              <ReadRow label={t('salesCollect.referenceDate')}>
                {dayText(detail.referenceDate)}
              </ReadRow>
            ) : null}
          </>
        )}
      </PropertyGroup>
    ) : null;

  const advances = live ? (open?.advances ?? []) : (detail?.advances ?? []);
  // What the customer owes for returns: ticked to come off this payment, or what a saved one took off.
  const credits = live
    ? (open?.credits ?? []).filter((one) => one.currency === currency)
    : [...(detail?.returns ?? []), ...(detail?.credits ?? [])].map((one) => ({
        currency: debtCurrency,
        ...one,
      }));
  const taken = credits.filter((one) =>
    live ? form.credits[one.invoiceId] !== undefined : true,
  );
  const setCredit = (id: string, value: string | undefined): void => {
    const next = { ...form.credits };
    if (value === undefined) delete next[id];
    else next[id] = value;
    const changed = { ...form, credits: next };
    onChange?.({ ...changed, amount: amountOfRows(changed) });
  };
  const creditBox =
    credits.length && !ordersOnly && !refunding ? (
      <PropertyGroup title={t('salesCollect.credits')}>
        <div className='grid gap-1.5' data-slot='pay-credits'>
          {credits.map((one) => {
            const ticked = live
              ? form.credits[one.invoiceId] !== undefined
              : true;
            return (
              <div
                key={one.invoiceId}
                className='flex min-h-8 items-center justify-between gap-2 text-13 pointer-coarse:min-h-11'
              >
                <span className='flex min-w-0 items-center gap-2'>
                  {live ? (
                    <Checkbox
                      checked={ticked}
                      aria-label={t('salesCollect.takeCredit', {
                        number: one.number ?? '',
                      })}
                      onCheckedChange={(next) =>
                        setCredit(
                          one.invoiceId,
                          next === true ? String(one.amount) : undefined,
                        )
                      }
                    />
                  ) : null}
                  <Link
                    to={`${INVOICE_PATH}/${encodeURIComponent(one.invoiceId)}`}
                    className='truncate font-medium text-primary hover:underline'
                  >
                    {one.number}
                  </Link>
                </span>
                {live && ticked ? (
                  <NumberCell
                    unit='money'
                    className='w-32 pointer-coarse:h-11'
                    label={t('salesCollect.takeCredit', {
                      number: one.number ?? '',
                    })}
                    value={form.credits[one.invoiceId] ?? ''}
                    onChange={(next) => setCredit(one.invoiceId, next)}
                  />
                ) : (
                  <span className='tabular-nums'>{debt(one.amount)}</span>
                )}
              </div>
            );
          })}
        </div>
        {taken.length ? (
          <FigureRow
            label={t('salesCollect.creditsTaken')}
            value={`−${debt(
              live
                ? creditsTotal(form)
                : taken.reduce((sum, one) => sum + one.amount, 0),
            )}`}
          />
        ) : null}
      </PropertyGroup>
    ) : null;
  const after = (
    <>
      {creditBox}
      {paymentBox}
      {!noAccounting && live && !detail && data?.preview?.entries?.length ? (
        <PropertyGroup title={t('salesCollect.ledgerOnConfirm')}>
          {data.preview.entries.map((row) => (
            <FigureRow
              key={`${row.account}-${row.debit > 0 ? 'dr' : 'cr'}`}
              label={t(row.debit > 0 ? 'salesCollect.dr' : 'salesCollect.cr', {
                account: row.account,
                name: row.name,
              })}
              value={amount(row.debit || row.credit)}
            />
          ))}
        </PropertyGroup>
      ) : null}
      {!noAccounting && detail?.status === 'draft' && detail.ledger?.length ? (
        <PropertyGroup title={t('salesCollect.ledgerOnConfirm')}>
          {detail.ledger.map((row) => (
            <FigureRow
              key={`${row.account}-${row.debit}-${row.credit}`}
              label={t(row.debit > 0 ? 'salesCollect.dr' : 'salesCollect.cr', {
                account: row.account,
                name: row.name,
              })}
              value={amount(row.debit || row.credit)}
            />
          ))}
        </PropertyGroup>
      ) : null}
      {advances.length && !ordersOnly ? (
        <PropertyGroup title={t('salesCollect.paidAhead')}>
          {advances.map((one) => (
            <FigureRow
              key={one.paymentId}
              label={
                one.order ? (
                  <Link
                    to={`${ORDER_PATH}/${encodeURIComponent(one.order.id)}`}
                    className='font-medium text-primary hover:underline'
                  >
                    {one.order.number}
                  </Link>
                ) : (
                  <Link
                    to={`${PAYMENT_PATH}/${encodeURIComponent(one.paymentId)}`}
                    className='font-medium text-primary hover:underline'
                  >
                    {one.number ?? t('salesCollect.paidAhead')}
                  </Link>
                )
              }
              value={debt(one.amount)}
            />
          ))}
          {advances.some((one) => one.order) ? (
            <p className='text-12 text-muted-foreground'>
              {t('salesCollect.paidAheadNote')}
            </p>
          ) : null}
        </PropertyGroup>
      ) : null}
      {live && ordersOnly && due.length ? (
        <PropertyGroup title={t('salesCollect.owedNotPaid')}>
          {due.map((one) => (
            <FigureRow
              key={one.id}
              label={t('salesCollect.dueOn', {
                date: one.dueDate ? dayText(one.dueDate) : '',
              })}
              value={debt(one.outstanding)}
              tone={one.daysOverdue > 0 ? 'danger' : undefined}
            />
          ))}
          <Button
            type='button'
            variant='link'
            className='h-auto justify-self-start p-0 text-13 pointer-coarse:min-h-11'
            onClick={() => {
              for (const one of dueNow)
                data?.tick(
                  'invoices',
                  one.id,
                  String(freeOf(one.outstanding, one)),
                );
            }}
          >
            {first && first.daysOverdue > 0
              ? t('salesCollect.payOverdueToo')
              : first?.daysLeft === 1
                ? t('salesCollect.payTomorrowToo')
                : t('salesCollect.payDayToo', {
                    date: first?.dueDate ? dayText(first.dueDate) : '',
                  })}
          </Button>
        </PropertyGroup>
      ) : null}
    </>
  );

  const invoiceCount = Object.keys(paidInvoices).length;
  const orderCount = Object.keys(paidOrders).length;
  const summary = refunding
    ? t('salesCollect.returnCount', { count: Object.keys(form.credits).length })
    : ordersOnly
      ? t('salesCollect.prepayFor', { count: orderCount })
      : live && invoiceRows.length > invoiceCount
        ? t('salesCollect.countOf', {
            count: invoiceCount,
            of: invoiceRows.length,
          })
        : t('salesCollect.invoiceCount', { count: invoiceCount });

  // A project of short forms: the shared short frame (mb-moi-thu-tien, mb-moi-tien-khac, mb-moi-luc-moi-mo).
  if (shortEntry && live && data) {
    const inRecord = !standalone;
    const frameClass = inRecord ? FRAME_FILL_FLUSH : undefined;
    const strip = errors.length ? <DocErrorStrip errors={errors} /> : undefined;
    const picker = (
      <CatalogPicker
        id={idOf('customer')}
        label={t('salesCollect.customer')}
        noun={t('salesCollect.customerNoun')}
        source='documents/salesInvoice/options/customer'
        icon={Contact}
        tone='blue'
        value={form.customer || null}
        selected={
          detail && detail.customer.id === form.customer
            ? { code: '', name: detail.customer.name, active: true }
            : undefined
        }
        invalid={Boolean(problems.customer)}
        onChange={(next) =>
          set({
            customer: next ?? '',
            currency: '',
            exchangeRate: '',
            amount: '',
            invoices: {},
            orders: {},
            credits: {},
            mode:
              form.mode === 'refund' && !form.customer ? 'refund' : 'invoices',
          })
        }
      />
    );
    const choose = (customer: string): void =>
      set({
        customer,
        currency: '',
        exchangeRate: '',
        amount: '',
        invoices: {},
        orders: {},
        credits: {},
      });
    const barNode = bar ? (
      <DocBar
        discardOnPhone
        shortcuts={!bar.pageSaves}
        errors={errors.length}
        onNextError={() => {
          const problem = errors[0];
          if (problem) focusDocField(problem.field, problem.reveal);
        }}
        onDiscard={bar.onDiscard}
        busy={bar.busy}
        sendInline
        send={bar.send?.only ? undefined : bar.send}
        primary={
          bar.send?.only
            ? { label: bar.send.label, onSelect: bar.send.onSelect }
            : {
                label: t('salesCollect.screens.saveDraft'),
                shortcut: 'Ctrl S',
                variant: 'outline',
                onSelect: bar.onSave,
              }
        }
      />
    ) : undefined;
    // Nobody chosen yet: who owes takes the whole width.
    if (!form.customer)
      return (
        <div
          data-slot='pay-edit'
          className={cn('flex min-w-0 flex-1 flex-col gap-4 p-4', frameClass)}
        >
          {strip}
          <OwingSearch
            picker={picker}
            refund={form.mode === 'refund'}
            companyCurrency={companyCurrency}
            onChoose={choose}
          />
        </div>
      );
    const balance = open?.balance?.[currency];
    const owedNow = Math.max(0, balance?.owed ?? 0);
    const netted = balance ? owedNote(t, balance, debt) : '';
    const refundable = refundRows.reduce((sum, row) => sum + row.figure, 0);
    const refunded = sumOf(form.credits);
    // The money typed, which may pass the net debt while returns are left unticked.
    const rate = toNumber(form.exchangeRate) || 1;
    const paidNow =
      live && toNumber(form.amount) > 0
        ? Math.round((toNumber(form.amount) / rate) * 100) / 100
        : owed !== undefined && remaining !== undefined
          ? Math.max(0, owed - remaining)
          : 0;
    const textFact = (
      name: 'referenceNo' | 'payerName',
      label: string,
      hint: string,
    ): ReactElement => (
      <ShortFact
        secondary
        required={name === 'referenceNo'}
        name={name}
        label={label}
        htmlFor={idOf(name)}
        error={problems[name]}
      >
        <Input
          id={idOf(name)}
          maxLength={140}
          placeholder={hint}
          value={form[name]}
          aria-invalid={Boolean(problems[name]) || undefined}
          onChange={(event) => set({ [name]: event.target.value })}
        />
      </ShortFact>
    );
    const lateSum = lateInvoices.reduce((sum, one) => sum + one.outstanding, 0);
    const which =
      !refunding && form.mode === 'invoices' ? (
        <SegmentedButtons
          ariaLabel={t('salesCollect.payWhich')}
          value={data.choice ?? ''}
          options={[
            { value: 'overdue', label: t('salesCollect.overdue') },
            { value: 'week', label: t('salesCollect.thisWeek') },
            { value: 'all', label: t('salesCollect.all') },
          ]}
          onChange={(next) => data.choose(next)}
        />
      ) : form.mode === 'orders' && openOrders.some((one) => one.advance) ? (
        <SegmentedButtons
          ariaLabel={t('salesCollect.prepay')}
          value={prepayChoice}
          options={[
            {
              value: 'terms',
              label: t('salesCollect.byTerms', {
                percent: Math.round(
                  (withAdvance ?? openOrders.find((one) => one.advance))
                    ?.advance?.percent ?? 0,
                ),
              }),
            },
            { value: 'full', label: t('salesCollect.fullOrder') },
          ]}
          onChange={(next) => {
            const chosen = ticked.length ? ticked : openOrders.slice(0, 1);
            for (const one of chosen)
              data.tick(
                'orders',
                one.id,
                String(
                  next === 'terms' && one.advance
                    ? one.advance.amount
                    : one.left,
                ),
              );
          }}
        />
      ) : null;
    const kind = refunding
      ? 'refund'
      : form.mode === 'orders'
        ? 'orders'
        : 'invoices';
    const rows =
      kind === 'refund'
        ? refundRows
        : kind === 'orders'
          ? orderRows
          : invoiceRows;
    const pickMode = (mode: PayForm['mode']): void => {
      if (open) onChange?.(switchMode(form, mode, open, currency));
    };
    const offsets =
      kind === 'invoices' && (credits.length > 0 || advances.length > 0);
    // Money taken beyond the net debt: said so, never as "nothing left to collect". Money for orders is meant.
    const over =
      kind === 'invoices' && owed !== undefined
        ? Math.max(0, Math.round((paidNow - ordered - owed) * 100) / 100)
        : 0;
    const unticked = credits.reduce(
      (sum, one) =>
        sum +
        Math.max(0, one.amount - toNumber(form.credits[one.invoiceId] ?? '')),
      0,
    );
    const paidAhead = advances.reduce((sum, one) => sum + one.amount, 0);
    const warn = { color: 'var(--status-warning)' };
    const ledgerRows = noAccounting
      ? []
      : detail?.status === 'draft'
        ? (detail.ledger ?? [])
        : (data.preview?.entries ?? []);
    return (
      <ShortForm
        slot='pay-edit'
        className={cn(frameClass, 'sales-pay')}
        strip={strip}
        bar={barNode}
        left={
          <>
            <ShortParty
              field='customer'
              label={t('salesCollect.customer')}
              required
              id={form.customer}
              name={
                detail?.customer.id === form.customer
                  ? detail.customer.name
                  : String(party?.name ?? '')
              }
              control={picker}
              sub={
                refunding
                  ? refundable
                    ? t('salesShort.weOwe', { amount: debt(refundable) })
                    : undefined
                  : owedNow || netted
                    ? [t('salesShort.owing', { amount: debt(owedNow) }), netted]
                        .filter(Boolean)
                        .join(', ')
                    : undefined
              }
              error={problems.customer}
            />
            <ShortAmount
              field='amount'
              label={t(
                refunding ? 'salesShort.amountBack' : 'salesShort.amountIn',
              )}
              required
              error={problems.amount}
              unit={data.sourceCurrency === 'VND' ? 'đ' : data.sourceCurrency}
            >
              <NumberCell
                id={idOf('amount')}
                label={t(
                  refunding ? 'salesShort.amountBack' : 'salesShort.amountIn',
                )}
                unit='money'
                className='text-16 font-bold'
                invalid={Boolean(problems.amount)}
                value={form.amount}
                onChange={(next) => data.typeAmount(next)}
              />
            </ShortAmount>
            <ShortFacts>
              <ShortFact
                name='date'
                secondary
                label={t(
                  refunding ? 'salesShort.dayBack' : 'salesCollect.date',
                )}
                htmlFor={idOf('date')}
                required
                error={problems.date}
              >
                <DatePicker
                  id={idOf('date')}
                  label={t('salesCollect.date')}
                  clearable={false}
                  value={form.date}
                  onChange={(next) => set({ date: next })}
                />
              </ShortFact>
              <ShortFact
                name='source'
                label={t('salesCollect.source')}
                htmlFor={idOf('source')}
                required
                error={problems.source}
              >
                <ChoiceField
                  search
                  id={idOf('source')}
                  label={t('salesCollect.source')}
                  value={form.source}
                  disabled={!sources.length}
                  placeholder={t('salesCollect.sourcePlaceholder')}
                  invalid={Boolean(problems.source)}
                  options={sources.map((one) => ({
                    value: one.id,
                    label: sourceLabel(one, cashText),
                  }))}
                  onChange={(next) => set({ source: next, exchangeRate: '' })}
                />
              </ShortFact>
              {open && open.currencies.length > 1 ? (
                <ShortFact
                  name='currency'
                  label={t('salesCollect.debtCurrency')}
                  htmlFor={idOf('currency')}
                >
                  <ChoiceField
                    search
                    id={idOf('currency')}
                    label={t('salesCollect.debtCurrency')}
                    value={currency}
                    options={open.currencies.map((code) => ({
                      value: code,
                      label: code,
                    }))}
                    onChange={(next) =>
                      set({
                        currency: next,
                        exchangeRate: '',
                        amount: '',
                        invoices: {},
                        orders: {},
                        credits: {},
                      })
                    }
                  />
                </ShortFact>
              ) : null}
              {needRate ? (
                <ShortFact
                  name='exchangeRate'
                  label={t('salesCollect.exchangeRate')}
                  htmlFor={idOf('exchangeRate')}
                  required
                  error={problems.exchangeRate}
                >
                  <NumberCell
                    id={idOf('exchangeRate')}
                    label={t('salesCollect.exchangeRate')}
                    unit='number'
                    value={form.exchangeRate}
                    invalid={Boolean(problems.exchangeRate)}
                    onChange={(next) => set({ exchangeRate: next })}
                  />
                </ShortFact>
              ) : null}
              {cash ? (
                textFact(
                  'payerName',
                  t(
                    refunding
                      ? 'salesCollect.payeeName'
                      : 'salesCollect.payerName',
                  ),
                  t('salesCollect.typeName'),
                )
              ) : source ? (
                <>
                  {textFact(
                    'referenceNo',
                    t('salesCollect.referenceNo'),
                    t('salesCollect.typeWhenSent'),
                  )}
                  <ShortFact
                    name='referenceDate'
                    required
                    secondary
                    label={t('salesCollect.referenceDate')}
                    htmlFor={idOf('referenceDate')}
                  >
                    <DatePicker
                      id={idOf('referenceDate')}
                      label={t('salesCollect.referenceDate')}
                      placeholder={t('salesCollect.chooseDay')}
                      clearable={false}
                      value={bankRefDate(form)}
                      onChange={(next) => set({ referenceDate: next })}
                    />
                  </ShortFact>
                </>
              ) : null}
              <ShortMore />
            </ShortFacts>
          </>
        }
      >
        <ShortToolbar
          tabs={
            <>
              <div
                data-slot='pay-modes'
                className='hidden min-w-0 overflow-x-auto @min-[40rem]/doc:block'
              >
                <SegmentedButtons
                  className='short-tabs'
                  ariaLabel={t('salesCollect.modes.label')}
                  value={form.mode}
                  options={PAY_MODES.map((mode) => ({
                    value: mode,
                    label: t(`salesCollect.modes.${mode}`),
                  }))}
                  onChange={pickMode}
                />
              </div>
              <div
                data-slot='pay-mode-select'
                className='flex w-full items-center gap-3 @min-[40rem]/doc:hidden'
              >
                <span className='text-13 text-muted-foreground'>
                  {t('salesShort.payFor')}
                </span>
                <span className='min-w-0 flex-1'>
                  <ChoiceField
                    id={idOf('mode')}
                    label={t('salesShort.payFor')}
                    value={form.mode}
                    options={PAY_MODES.map((mode) => ({
                      value: mode,
                      label: t(`salesCollect.modes.${mode}`),
                    }))}
                    onChange={(next) => pickMode(next as PayForm['mode'])}
                  />
                </span>
              </div>
            </>
          }
        >
          {which ? (
            <div
              data-short-seg='quick'
              className={
                form.mode === 'invoices'
                  ? 'hidden @min-[40rem]/doc:block'
                  : undefined
              }
            >
              {which}
            </div>
          ) : null}
          {/* A phone says how many are ticked, with the quick choices behind one link. */}
          {which && form.mode === 'invoices' ? (
            <div
              data-slot='pay-quick-phone'
              className='flex w-full items-center justify-between gap-3 @min-[40rem]/doc:hidden'
            >
              <b className='text-15'>
                {t('salesShort.chosenInvoices', {
                  count: Object.keys(form.invoices).length,
                })}
              </b>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      type='button'
                      variant='link'
                      className='pointer-coarse:min-h-11'
                    />
                  }
                >
                  {t('salesShort.quickPick')}
                </DropdownMenuTrigger>
                <DropdownMenuContent align='end'>
                  {(['overdue', 'week', 'all'] as const).map((choice) => (
                    <DropdownMenuItem
                      key={choice}
                      onClick={() => data.choose(choice)}
                    >
                      {t(
                        `salesCollect.${choice === 'week' ? 'thisWeek' : choice}`,
                      )}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ) : null}
        </ShortToolbar>
        <ShortNotices
          items={[
            staleNote
              ? { key: 'changed', tone: 'warn', title: staleNote }
              : null,
            data.failed
              ? {
                  key: 'failed',
                  tone: 'danger',
                  title: t('salesCollect.loadFailed'),
                }
              : null,
            ordersOnly && lateInvoices.length
              ? {
                  key: 'late',
                  tone: 'warn',
                  title: t('salesShort.lateTitle', { amount: debt(lateSum) }),
                  text: lateInvoices[0]?.dueDate
                    ? t('salesShort.lateText', {
                        date: dayText(lateInvoices[0].dueDate),
                      })
                    : undefined,
                  actions: (
                    <Button
                      type='button'
                      variant='outline'
                      size='sm'
                      className='pointer-coarse:min-h-11'
                      onClick={() => {
                        for (const one of lateInvoices)
                          data.tick(
                            'invoices',
                            one.id,
                            String(freeOf(one.outstanding, one)),
                          );
                      }}
                    >
                      {t('salesCollect.payOverdueToo')}
                    </Button>
                  ),
                }
              : null,
            kind === 'invoices' &&
            spreadTotal > 0 &&
            data.preview?.frees?.length
              ? {
                  key: 'frees',
                  tone: 'info',
                  title: t('salesCollect.freesOrders', {
                    numbers: data.preview.frees
                      .map((one) => one.number ?? '')
                      .join(', '),
                    count: data.preview.frees.length,
                  }),
                }
              : null,
          ]}
        />
        <div data-slot='pay-body' className='contents'>
          <ShortTable className='short-pay-table short-pay-sales'>
            {!open ? null : !rows.length ? (
              <p className='rounded-lg border border-dashed px-3 py-6 text-center text-13 text-muted-foreground'>
                {t(
                  kind === 'refund'
                    ? 'salesCollect.nothingToRefund'
                    : openOrders.length
                      ? 'salesCollect.nothingOwedAhead'
                      : 'salesCollect.nothingOwed',
                )}
              </p>
            ) : (
              <ShortPayTable
                key={kind}
                kind={kind}
                {...(foreign ? { currency } : {})}
                rows={rows}
                paid={
                  kind === 'refund'
                    ? form.credits
                    : kind === 'orders'
                      ? form.orders
                      : form.invoices
                }
                onTick={(id, value) =>
                  data.tick(kind === 'refund' ? 'credits' : kind, id, value)
                }
              />
            )}
          </ShortTable>
        </div>
        {offsets ? (
          <section data-slot='pay-deduct' className='grid flex-none gap-2'>
            <h3 className='text-15 font-bold'>{t('salesShort.deduct')}</h3>
            {over > 0 && (unticked > 0 || paidAhead > 0) ? (
              <p
                data-slot='pay-over-hint'
                className='text-13 font-medium'
                style={warn}
              >
                {unticked > 0
                  ? t('shortForms.view.uncredited', { amount: debt(unticked) })
                  : t('shortForms.view.aheadUnused', {
                      amount: debt(paidAhead),
                    })}
              </p>
            ) : null}
            <div className='grid gap-3 @min-[64rem]/doc:grid-cols-2'>
              {credits.length ? (
                <div
                  data-slot='pay-credits'
                  className='grid content-start gap-2'
                >
                  {credits.map((one) => {
                    const on = form.credits[one.invoiceId] !== undefined;
                    const label = t('salesCollect.takeCredit', {
                      number: one.number ?? '',
                    });
                    return (
                      <div
                        key={one.invoiceId}
                        className='flex min-h-15.5 items-center gap-3 rounded-xl border bg-card px-4 py-2'
                      >
                        <Checkbox
                          checked={on}
                          aria-label={label}
                          onCheckedChange={(next) =>
                            setCredit(
                              one.invoiceId,
                              next === true ? String(one.amount) : undefined,
                            )
                          }
                        />
                        <span className='grid min-w-0 flex-1'>
                          <b className='text-14 font-semibold'>
                            {t('salesShort.returnedGoods')}
                          </b>
                          <Link
                            to={`${INVOICE_PATH}/${encodeURIComponent(one.invoiceId)}`}
                            className='truncate text-13 font-medium text-primary hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5'
                          >
                            {one.number}
                          </Link>
                        </span>
                        {on ? (
                          <span className='block w-36'>
                            <NumberCell
                              unit='money'
                              className='pointer-coarse:h-11'
                              label={label}
                              value={form.credits[one.invoiceId] ?? ''}
                              onChange={(next) =>
                                setCredit(one.invoiceId, next)
                              }
                            />
                          </span>
                        ) : (
                          <span className='text-muted-foreground tabular-nums'>
                            {debt(one.amount)}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : null}
              {advances.length ? (
                <div
                  data-slot='pay-advances'
                  className='grid content-start gap-2'
                >
                  {advances.map((one) => (
                    <div
                      key={one.paymentId}
                      className='flex min-h-15.5 items-center gap-3 rounded-xl border bg-card px-4 py-2'
                    >
                      <span className='grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)]'>
                        <b className='text-14 font-semibold'>
                          {t('salesCollect.paidAhead')}
                        </b>
                        <span className='text-13 whitespace-normal text-muted-foreground'>
                          <Link
                            to={
                              one.order
                                ? `${ORDER_PATH}/${encodeURIComponent(one.order.id)}`
                                : `${PAYMENT_PATH}/${encodeURIComponent(one.paymentId)}`
                            }
                            className='font-medium text-primary hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5'
                          >
                            {one.order?.number ?? one.number}
                          </Link>
                          {one.order ? t('salesCollect.paidAheadAfter') : ''}
                        </span>
                      </span>
                      <span className='font-medium whitespace-nowrap text-muted-foreground tabular-nums'>
                        {debt(one.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </section>
        ) : null}
        {ledgerRows.length ? (
          <PropertyGroup title={t('salesCollect.ledgerOnConfirm')}>
            {ledgerRows.map((row) => (
              <FigureRow
                key={`${row.account}-${row.debit}-${row.credit}`}
                label={t(
                  row.debit > 0 ? 'salesCollect.dr' : 'salesCollect.cr',
                  { account: row.account, name: row.name },
                )}
                value={amount(row.debit || row.credit)}
              />
            ))}
          </PropertyGroup>
        ) : null}
        <ShortTotals
          slot='pay-totals'
          cells={[
            kind === 'refund'
              ? {
                  key: 'ticked',
                  label: t('salesShort.returnsChosen'),
                  value: debt(refunded),
                }
              : null,
            kind !== 'refund' && invoiced
              ? {
                  key: 'ticked',
                  label: t('salesShort.invoicesChosen'),
                  value: debt(invoiced),
                }
              : null,
            ordered
              ? {
                  key: 'orders',
                  label: t('salesCollect.prepayFor', {
                    count: Object.keys(form.orders).length,
                  }),
                  value: debt(ordered),
                }
              : null,
            kind !== 'refund' && taking
              ? {
                  key: 'returns',
                  label: t('salesShort.returnsTaken'),
                  value: `−${debt(taking)}`,
                }
              : null,
            kind === 'invoices' && ahead > 0
              ? {
                  key: 'ahead',
                  label: t('salesCollect.sums.ahead'),
                  value: money(ahead),
                }
              : null,
            kind === 'orders' && owed !== undefined
              ? {
                  key: 'owed',
                  label: t('salesShort.owedByInvoice'),
                  value: debt(owed),
                }
              : null,
          ]}
          middle={
            kind === 'invoices' &&
            owed !== undefined &&
            (owed > 0 || over > 0) &&
            remaining !== undefined ? (
              <>
                <span data-short-total-label data-row='owed'>
                  {t('salesShort.progress', {
                    paid: debt(paidNow),
                    owed: debt(owed),
                  })}
                </span>
                <div data-short-total-value>
                  <span
                    aria-hidden
                    className='block h-2.5 w-full min-w-24 overflow-hidden rounded-sm bg-muted'
                  >
                    <span
                      className='block h-full'
                      style={{
                        width: `${over > 0 ? 100 : Math.min(100, (paidNow / owed) * 100)}%`,
                        background: `var(--status-${over > 0 ? 'warning' : 'success'})`,
                      }}
                    />
                  </span>
                </div>
              </>
            ) : undefined
          }
          total={
            kind === 'refund'
              ? {
                  key: 'remaining',
                  label: t('salesCollect.columns.refundLeft'),
                  value: money(Math.max(0, refundable - refunded)),
                }
              : over > 0
                ? {
                    key: 'over',
                    label: (
                      <span style={warn}>
                        {t('shortForms.view.overCollected')}
                      </span>
                    ),
                    value: <span style={warn}>{money(over)}</span>,
                  }
                : kind === 'invoices' && remaining !== undefined
                  ? {
                      key: 'remaining',
                      label: t('salesCollect.columns.outstanding'),
                      value: money(remaining),
                    }
                  : {
                      key: 'received',
                      label: t('salesShort.amountIn'),
                      value: sourceMoney(toNumber(form.amount)),
                    }
          }
        />
      </ShortForm>
    );
  }

  const frame = (
    <DocumentFrame
      summary={[
        String(detail?.customer.name ?? ''),
        form.date ? dayText(form.date) : '',
        toNumber(form.amount) ? sourceMoney(toNumber(form.amount)) : '',
      ].filter(Boolean)}
      strip={live ? <DocErrorStrip errors={errors} /> : null}
      {...(standalone
        ? {
            totals: (
              // Narrow: what is owed stands above the lines, as on the saved voucher; the rest stays under them.
              <div className='grid content-start gap-3 @max-[64rem]/doc:contents'>
                <div className='min-w-0 @max-[64rem]/doc:-order-1'>
                  {totals}
                </div>
                <div className='grid min-w-0 content-start gap-3 @max-[64rem]/doc:order-2'>
                  {after}
                </div>
              </div>
            ),
            className: BESIDE,
          }
        : { top, totals, after })}
      lines={lines}
      totalsWide
      placement='page'
      bar={
        bar ? (
          <DocBar
            discardOnPhone
            shortcuts={!bar.pageSaves}
            edited={bar.edited}
            errors={errors.length}
            onNextError={() => {
              const problem = errors[0];
              if (problem) focusDocField(problem.field, problem.reveal);
            }}
            onDiscard={bar.onDiscard}
            busy={bar.busy}
            summary={summary}
            sendInline
            send={bar.send?.only ? undefined : bar.send}
            primary={
              bar.send?.only
                ? { label: bar.send.label, onSelect: bar.send.onSelect }
                : {
                    label: t('salesCollect.screens.saveDraft'),
                    shortcut: 'Ctrl S',
                    variant: 'outline',
                    onSelect: bar.onSave,
                  }
            }
          />
        ) : undefined
      }
    />
  );
  if (!standalone) return frame;
  return (
    <>
      <div className='px-3 pt-3 @min-[40rem]/overlay:px-6'>{top}</div>
      {frame}
    </>
  );
}

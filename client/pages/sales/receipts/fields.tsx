import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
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
import { PayLines, type PayLine } from './lines.js';
import { useAmountText } from './model.js';
import {
  amountOfRows,
  creditsTotal,
  sourceLabel,
  plainNumber,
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
  const source = open?.sources.find((one) => one.id === form.source);
  const cash = live ? form.source === 'cash' : detail?.source.kind === 'cash';
  const needRate = Boolean(live && data && data.sourceCurrency !== currency);
  const cashText = t('salesCollect.cash');
  const noAccounting = useFeatureOff('accounting');
  const { session } = useAuthentication();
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
            id={idOf('source')}
            label={t('salesCollect.source')}
            value={form.source}
            disabled={!open}
            placeholder={t('salesCollect.sourcePlaceholder')}
            invalid={Boolean(problems.source)}
            options={(open?.sources ?? []).map((one) => ({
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
    }));
  // What the person is told above the invoices: how the amount is spread, and the returns that could come off it.
  const owedReturns = (open?.credits ?? []).filter(
    (one) => one.currency === currency,
  );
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
  const returnsLeft = owedReturns.filter(
    (one) => form.credits[one.invoiceId] === undefined,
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
    ? form.mode === 'orders' || Object.keys(form.orders).length > 0
    : Boolean(detail?.orders.length);
  const refunding = live ? form.mode === 'refund' : detail?.kind === 'refund';
  const showInvoices =
    !refunding &&
    (live
      ? form.mode === 'invoices' || Object.keys(form.invoices).length > 0
      : Boolean(detail?.invoices.length));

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

  const lines: ReactNode = (
    <div data-slot='pay-body' className='grid min-w-0 content-start gap-3'>
      {live && !form.customer ? (
        <p className='rounded-lg border border-dashed px-3 py-6 text-center text-13 text-muted-foreground'>
          {t('salesCollect.chooseCustomer')}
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
          {live && returnsLeft.length > 0 && spreadTotal > 0 ? (
            <div
              data-slot='pay-return-note'
              className='flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2 text-13'
            >
              <p className='min-w-0'>
                {t('salesCollect.returnNote', {
                  number: returnsLeft[0]?.number ?? '',
                  amount: debt(
                    returnsLeft.reduce((sum, one) => sum + one.amount, 0),
                  ),
                  left: debt(
                    Math.max(
                      0,
                      spreadTotal -
                        returnsLeft.reduce((sum, one) => sum + one.amount, 0),
                    ),
                  ),
                })}
              </p>
              <Button
                type='button'
                variant='outline'
                size='sm'
                className='pointer-coarse:min-h-11'
                onClick={() => {
                  for (const one of returnsLeft)
                    data?.tick('credits', one.invoiceId, String(one.amount));
                }}
              >
                {t('salesCollect.takeReturns')}
              </Button>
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
              {live ? (
                <Button
                  type='button'
                  variant='link'
                  className='ml-auto h-auto p-0 text-13 pointer-coarse:min-h-11'
                  onClick={() => {
                    for (const one of invoiceRows)
                      data?.tick('invoices', one.id, plainNumber(one.figure));
                  }}
                >
                  {t('salesCollect.payAll')}
                </Button>
              ) : null}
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
  const ordersOnly = showOrders && !showInvoices;
  const due = (open?.invoices ?? [])
    .filter((one) => one.currency === currency)
    .slice(0, 3);
  const first = due[0];
  const dueNow = (open?.invoices ?? []).filter(
    (one) => one.currency === currency && one.dueDate === first?.dueDate,
  );
  const totals: ReactNode =
    ordersOnly || refunding ? null : remaining !== undefined &&
      owed !== undefined ? (
      <PropertyGroup title={t('salesCollect.debt')}>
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
        {live && data?.preview && data.preview.ahead > 0 ? (
          <FigureRow
            name='ahead'
            label={t('salesCollect.aheadLeft')}
            value={money(data.preview.ahead)}
          />
        ) : null}
      </PropertyGroup>
    ) : null;

  const textRow = (
    name: 'referenceNo' | 'payerName',
    hint: string,
  ): ReactNode => (
    <OptionalRow
      name={name}
      label={t(`salesCollect.${name}`)}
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
  const paymentBox = cash ? (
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
            label={t('salesCollect.referenceDate')}
            hint={t('salesCollect.chooseDay')}
            value={form.referenceDate ? dayText(form.referenceDate) : ''}
            control={
              <DatePicker
                label={t('salesCollect.referenceDate')}
                value={form.referenceDate}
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
      {live && !detail ? (
        <PropertyGroup title={t('salesCollect.people')}>
          <FigureRow
            label={t('salesCollect.madeBy')}
            value={session?.user.name ?? ''}
          />
          <FigureRow
            label={t('salesCollect.assignedTo')}
            value={t('salesCollect.assignAfterSave')}
          />
        </PropertyGroup>
      ) : null}
      {!noAccounting && detail?.status === 'draft' && detail.ledger?.length ? (
        <PropertyGroup title={t('salesCollect.ledgerOnConfirm')}>
          {detail.ledger.map((row, index) => (
            <FigureRow
              key={index}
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
                data?.tick('invoices', one.id, String(one.outstanding));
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
            primary={{
              label: t('salesCollect.screens.saveDraft'),
              shortcut: 'Ctrl S',
              variant: 'outline',
              onSelect: bar.onSave,
            }}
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

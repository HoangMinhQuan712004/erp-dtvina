import { useTranslation } from '@nocobase/i18n/client';
import { Contact, Landmark, TriangleAlert } from 'lucide-react';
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
import { Input } from '#components/ui/input';
import { dayText } from '#lib/day-text';

import { BAND_FRAME, BAND_ROW } from '../../accounting/band-grid.js';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { ChoiceField } from '../../catalogs/inputs.js';
import { ORDER_PATH } from '../config.js';
import { OptionalRow } from '../optional-row.js';
import { useMoney } from '../shared-hooks.js';
import { SupplierLink } from '../order/fields.js';
import { PayLines, useAmountText, type PayLine } from './lines.js';
import {
  sourceLabel,
  toNumber,
  type CashWarning,
  type OpenInvoice,
  type PayForm,
  type PaymentDetail,
} from './model.js';
import type { PayData } from './use-pay.js';

/** On a phone the source has a row of its own, the amount and the day share one (mock, 390). */
const PHONE_PAIRS =
  '@max-[30rem]/band:grid @max-[30rem]/band:grid-cols-2 @max-[30rem]/band:[&>[data-doc-field=supplier]]:col-span-2 @max-[30rem]/band:[&>[data-doc-field=source]]:col-span-2';

/** The limit from which cash loses the deduction, as the server's rule has it (only to choose the sentence). */
const CASH_LIMIT = 5_000_000;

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
  const cashText = t('purchasingPay.cash');

  // ---- The head -----------------------------------------------------------------------------------------------------
  const top = live ? (
    <div data-slot='pay-head' className={BAND_FRAME}>
      <div className={cn(BAND_ROW, PHONE_PAIRS)}>
        <DocField
          name='supplier'
          label={t('purchasingPay.supplier')}
          required
          error={problems.supplier}
          htmlFor={idOf('supplier')}
        >
          <CatalogPicker
            id={idOf('supplier')}
            label={t('purchasingPay.supplier')}
            noun={t('purchasingPay.supplierNoun')}
            source='documents/purchaseInvoice/options/supplier'
            icon={Contact}
            tone='blue'
            value={form.supplier || null}
            selected={
              detail && detail.supplier.id === form.supplier
                ? { code: '', name: detail.supplier.name, active: true }
                : undefined
            }
            invalid={Boolean(problems.supplier)}
            onChange={(next) =>
              set({
                supplier: next ?? '',
                currency: '',
                exchangeRate: '',
                discount: '',
                amount: '',
                invoices: {},
                orders: {},
                mode: 'invoices',
              })
            }
          />
        </DocField>
        <DocField
          name='source'
          label={t('purchasingPay.source')}
          required
          error={problems.source}
          htmlFor={idOf('source')}
        >
          <ChoiceField
            id={idOf('source')}
            label={t('purchasingPay.source')}
            value={form.source}
            disabled={!open}
            placeholder={t('purchasingPay.sourcePlaceholder')}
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
          label={t('purchasingPay.amount')}
          required
          error={problems.amount}
          htmlFor={idOf('amount')}
        >
          <NumberCell
            id={idOf('amount')}
            label={t('purchasingPay.amount')}
            unit='money'
            className='font-semibold'
            invalid={Boolean(problems.amount)}
            value={form.amount}
            onChange={(next) => data?.typeAmount(next)}
          />
        </DocField>
        <DocField
          name='date'
          label={t('purchasingPay.date')}
          required
          error={problems.date}
          htmlFor={idOf('date')}
        >
          <DatePicker
            id={idOf('date')}
            label={t('purchasingPay.date')}
            clearable={false}
            value={form.date}
            onChange={(next) => set({ date: next })}
          />
        </DocField>
        {open && open.currencies.length > 1 ? (
          <DocField
            name='currency'
            label={t('purchasingPay.debtCurrency')}
            htmlFor={idOf('currency')}
          >
            <ChoiceField
              id={idOf('currency')}
              label={t('purchasingPay.debtCurrency')}
              value={currency}
              options={open.currencies.map((code) => ({
                value: code,
                label: code,
              }))}
              onChange={(next) =>
                set({
                  currency: next,
                  exchangeRate: '',
                  discount: '',
                  amount: '',
                  invoices: {},
                  orders: {},
                })
              }
            />
          </DocField>
        ) : null}
        {needRate ? (
          <DocField
            name='exchangeRate'
            label={t('purchasingPay.exchangeRate')}
            required
            error={problems.exchangeRate}
            htmlFor={idOf('exchangeRate')}
          >
            <NumberCell
              id={idOf('exchangeRate')}
              label={t('purchasingPay.exchangeRate')}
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
                  key: 'supplier',
                  label: t('purchasingPay.supplier'),
                  value: (
                    <SupplierLink
                      id={detail.supplier.id}
                      name={detail.supplier.name}
                    />
                  ),
                  strong: true,
                },
                {
                  key: 'source',
                  label: t('purchasingPay.source'),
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
                  label: t('purchasingPay.amount'),
                  value: sourceMoney(detail.amount),
                  strong: true,
                },
                {
                  key: 'date',
                  label: t('purchasingPay.date'),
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
    .filter(
      (one) =>
        !live ||
        !('currency' in one) ||
        (one as OpenInvoice).currency === currency,
    )
    .map((one) => ({
      id: one.id,
      number: one.number,
      billNo: one.billNo,
      date: one.invoiceDate,
      dueDate: one.dueDate,
      overdueDays: one.overdueDays,
      daysLeft: one.daysLeft,
      figure: one.outstanding,
    }));
  const openOrders = (open?.orders ?? []).filter(
    (one) => one.currency === currency,
  );
  const orderRows: PayLine[] = live
    ? openOrders.map((one) => ({
        id: one.id,
        number: one.number,
        date: one.orderDate,
        dueDate: one.scheduleDate,
        figure: one.total,
        left: one.left,
      }))
    : (detail?.orders ?? []).map((one) => ({
        id: one.id,
        number: one.number,
        date: one.orderDate,
        dueDate: one.scheduleDate,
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
  const showInvoices = live
    ? form.mode === 'invoices' || Object.keys(form.invoices).length > 0
    : Boolean(detail?.invoices.length);

  const warning: CashWarning | null | undefined = live
    ? cash
      ? data?.preview?.cashWarning
      : null
    : detail?.status === 'draft'
      ? detail.cashWarning
      : null;
  const bank = open?.sources.find((one) => one.id !== 'cash');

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
              one.advance &&
              Number(form.orders[one.id]) === one.advance.amount,
          )
        ? 'terms'
        : '';

  const lines: ReactNode = (
    <div data-slot='pay-body' className='grid min-w-0 content-start gap-3'>
      {warning ? (
        <CashNote
          warning={warning}
          invoices={invoiceRows}
          money={money}
          onBank={
            live && bank
              ? () => set({ source: bank.id, exchangeRate: '' })
              : undefined
          }
        />
      ) : null}
      {live && !form.supplier ? (
        <p className='rounded-lg border border-dashed px-3 py-6 text-center text-13 text-muted-foreground'>
          {t('purchasingPay.chooseSupplier')}
        </p>
      ) : null}
      {live && data?.failed ? (
        <p role='alert' className='text-13 text-destructive'>
          {t('purchasingPay.loadFailed')}
        </p>
      ) : null}
      {showInvoices && (invoiceRows.length || !live) ? (
        <>
          {live && !warning && invoiceRows.length > 1 ? (
            <div className='flex flex-wrap items-center gap-x-3 gap-y-2'>
              <span className='text-13 font-medium'>
                {t('purchasingPay.payWhich')}
              </span>
              <SegmentedButtons
                ariaLabel={t('purchasingPay.payWhich')}
                value={data?.choice ?? ''}
                options={[
                  { value: 'overdue', label: t('purchasingPay.overdue') },
                  { value: 'week', label: t('purchasingPay.thisWeek') },
                  { value: 'all', label: t('purchasingPay.all') },
                ]}
                onChange={(next) => data?.choose(next as 'week')}
              />
            </div>
          ) : null}
          <PayLines
            kind='invoices'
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
                {t('purchasingPay.prepay')}
              </span>
              <SegmentedButtons
                ariaLabel={t('purchasingPay.prepay')}
                value={prepayChoice}
                options={[
                  {
                    value: 'terms',
                    label: t('purchasingPay.byTerms', {
                      percent: Math.round(
                        (
                          withAdvance ??
                          openOrders.find((one) => one.advance)
                        )?.advance?.percent ?? 0,
                      ),
                    }),
                  },
                  { value: 'full', label: t('purchasingPay.fullOrder') },
                ]}
                onChange={(next) => {
                  const chosen = ticked.length ? ticked : openOrders.slice(0, 1);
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
            rows={orderRows}
            paid={paidOrders}
            onTick={
              live
                ? (id, value) => data?.tick('orders', id, value)
                : undefined
            }
          />
        </>
      ) : null}
      {live && form.supplier && open && !invoiceRows.length && !showOrders ? (
        <p className='rounded-lg border border-dashed px-3 py-6 text-center text-13 text-muted-foreground'>
          {t('purchasingPay.nothingOwed')}
        </p>
      ) : null}
    </div>
  );

  // ---- The column beside --------------------------------------------------------------------------------------------
  const owed = live ? data?.preview?.owed : detail?.owed;
  const remaining = live ? data?.preview?.remaining : detail?.remaining;
  const discount = live ? form.discount : String(detail?.discount || '');
  const ordersOnly = showOrders && !showInvoices;
  const due = (open?.invoices ?? [])
    .filter((one) => one.currency === currency)
    .slice(0, 3);
  const first = due[0];
  const dueNow = (open?.invoices ?? []).filter(
    (one) => one.currency === currency && one.dueDate === first?.dueDate,
  );
  const totals: ReactNode = ordersOnly ? null : remaining !== undefined &&
    owed !== undefined ? (
    <PropertyGroup title={t('purchasingPay.debt')}>
      <FigureRow
        name='owed'
        label={t('purchasingPay.owedByInvoice')}
        value={amount(owed)}
      />
      <FigureRow
        big
        name='remaining'
        label={t(
          detail && !live && detail.status !== 'draft'
            ? 'purchasingPay.remainingAfterDone'
            : 'purchasingPay.remainingAfter',
        )}
        value={money(remaining)}
      />
      {live ? (
        <OptionalRow
          name='discount'
          label={t('purchasingPay.discount')}
          hint={t('purchasingPay.typeAmount')}
          value={
            toNumber(discount) > 0 ? amount(toNumber(discount)) : ''
          }
          error={problems.discount}
          control={
            <NumberCell
              unit='money'
              label={t('purchasingPay.discount')}
              value={form.discount}
              onChange={(next) => data?.typeDiscount(next)}
            />
          }
        />
      ) : toNumber(discount) > 0 ? (
        <ReadRow label={t('purchasingPay.discount')}>
          {money(toNumber(discount))}
        </ReadRow>
      ) : null}
    </PropertyGroup>
  ) : null;

  const textRow = (
    name: 'referenceNo' | 'payeeName',
    hint: string,
  ): ReactNode => (
    <OptionalRow
      name={name}
      label={t(`purchasingPay.${name}`)}
      hint={hint}
      value={form[name]}
      error={problems[name]}
      control={
        <Input
          aria-label={t(`purchasingPay.${name}`)}
          maxLength={140}
          value={form[name]}
          onChange={(event) => set({ [name]: event.target.value })}
        />
      }
    />
  );
  const paymentBox = cash ? (
    <PropertyGroup
      title={t('purchasingPay.cashVoucher')}
      empty={!live && !detail?.payeeName}
    >
      {live ? (
        textRow('payeeName', t('purchasingPay.typeName'))
      ) : (
        <ReadRow label={t('purchasingPay.payeeName')}>
          {detail?.payeeName}
        </ReadRow>
      )}
    </PropertyGroup>
  ) : source || (!live && detail) ? (
    <PropertyGroup
      title={t('purchasingPay.bankTransfer')}
      empty={!live && !detail?.referenceNo && !detail?.referenceDate}
    >
      {live ? (
        <>
          {textRow('referenceNo', t('purchasingPay.typeWhenSent'))}
          <OptionalRow
            name='referenceDate'
            label={t('purchasingPay.referenceDate')}
            hint={t('purchasingPay.chooseDay')}
            value={form.referenceDate ? dayText(form.referenceDate) : ''}
            control={
              <DatePicker
                label={t('purchasingPay.referenceDate')}
                value={form.referenceDate}
                onChange={(next) => set({ referenceDate: next })}
              />
            }
          />
        </>
      ) : (
        <>
          {detail?.referenceNo ? (
            <ReadRow label={t('purchasingPay.referenceNo')}>
              {detail.referenceNo}
            </ReadRow>
          ) : null}
          {detail?.referenceDate ? (
            <ReadRow label={t('purchasingPay.referenceDate')}>
              {dayText(detail.referenceDate)}
            </ReadRow>
          ) : null}
        </>
      )}
    </PropertyGroup>
  ) : null;

  const advances = live ? (open?.advances ?? []) : (detail?.advances ?? []);
  const after = (
    <>
      {paymentBox}
      {detail?.status === 'draft' && detail.ledger?.length ? (
        <PropertyGroup title={t('purchasingPay.ledgerOnConfirm')}>
          {detail.ledger.map((row, index) => (
            <FigureRow
              key={index}
              label={t(
                row.debit > 0 ? 'purchasingPay.dr' : 'purchasingPay.cr',
                { account: row.account, name: row.name },
              )}
              value={amount(row.debit || row.credit)}
            />
          ))}
        </PropertyGroup>
      ) : null}
      {advances.length && !ordersOnly ? (
        <PropertyGroup title={t('purchasingPay.paidAhead')}>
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
                ) : one.date ? (
                  dayText(one.date)
                ) : (
                  t('purchasingPay.paidAhead')
                )
              }
              value={amount(one.amount)}
            />
          ))}
          <p className='text-12 text-muted-foreground'>
            {t('purchasingPay.paidAheadNote')}
          </p>
        </PropertyGroup>
      ) : null}
      {live && ordersOnly && due.length ? (
        <PropertyGroup title={t('purchasingPay.owedNotPaid')}>
          {due.map((one) => (
            <FigureRow
              key={one.id}
              label={t('purchasingPay.dueOn', {
                date: one.dueDate ? dayText(one.dueDate) : '',
              })}
              value={amount(one.outstanding)}
              tone={one.overdueDays > 0 ? 'danger' : undefined}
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
            {first && first.overdueDays > 0
              ? t('purchasingPay.payOverdueToo')
              : first?.daysLeft === 1
                ? t('purchasingPay.payTomorrowToo')
                : t('purchasingPay.payDayToo', {
                    date: first?.dueDate ? dayText(first.dueDate) : '',
                  })}
          </Button>
        </PropertyGroup>
      ) : null}
    </>
  );

  const invoiceCount = Object.keys(paidInvoices).length;
  const orderCount = Object.keys(paidOrders).length;
  const summary = ordersOnly
    ? t('purchasingPay.prepayFor', { count: orderCount })
    : live && invoiceRows.length > invoiceCount
      ? t('purchasingPay.countOf', {
          count: invoiceCount,
          of: invoiceRows.length,
        })
      : t('purchasingPay.invoiceCount', { count: invoiceCount });

  return (
    <DocumentFrame
      summary={[
        String(detail?.supplier.name ?? ''),
        form.date ? dayText(form.date) : '',
        toNumber(form.amount) ? sourceMoney(toNumber(form.amount)) : '',
      ].filter(Boolean)}
      strip={live ? <DocErrorStrip errors={errors} /> : null}
      top={top}
      lines={lines}
      totals={totals}
      totalsWide
      placement='page'
      after={after}
      bar={
        bar ? (
          <DocBar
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
              label: t('purchasingScreens.saveDraft'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
          />
        ) : undefined
      }
    />
  );
}

/** Why paying this in cash loses money, with the way out. */
function CashNote({
  warning,
  invoices,
  money,
  onBank,
}: {
  readonly warning: CashWarning;
  readonly invoices: readonly PayLine[];
  readonly money: (value: number) => string;
  readonly onBank?: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const named = invoices.filter((row) =>
    warning.invoices.includes(row.number ?? ''),
  );
  // Several invoices of one day, none of them at the limit alone: the sentence says why they count together.
  const together =
    named.length > 1 &&
    named.every((row) => row.figure < CASH_LIMIT && row.date === named[0]?.date);
  const values = {
    vat: money(warning.lostVat),
    disallowed: money(warning.disallowed),
    count: named.length,
    date: named[0]?.date ? dayText(named[0].date) : '',
  };
  return (
    <div
      role='alert'
      data-slot='cash-warning'
      className='flex flex-wrap items-center gap-3 rounded-lg border border-tone-amber-border bg-tone-amber-surface p-3'
    >
      <TriangleAlert
        aria-hidden
        className='size-4 shrink-0 text-tone-amber-foreground'
      />
      <div className='min-w-0 flex-1 basis-60 text-13'>
        <p className='font-semibold'>
          {warning.lostVat > 0
            ? t('purchasingPay.cashNote.title', values)
            : t('purchasingPay.cashNote.titleExpense')}
        </p>
        <p>
          {together
            ? t('purchasingPay.cashNote.together', values)
            : t('purchasingPay.cashNote.single')}{' '}
          {warning.lostVat > 0
            ? t('purchasingPay.cashNote.then', values)
            : t('purchasingPay.cashNote.thenExpense', values)}
        </p>
      </div>
      {onBank ? (
        <Button
          type='button'
          className='pointer-coarse:min-h-11 @max-[30rem]/doc:w-full'
          onClick={onBank}
        >
          <Landmark aria-hidden className='size-4' />
          {t('purchasingPay.payByBank')}
        </Button>
      ) : null}
    </div>
  );
}

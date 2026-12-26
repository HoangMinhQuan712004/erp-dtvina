import { owedNote } from '#components/short-form/owed-note';
import { freeOf } from '#components/pending-note';
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { CatalogPicker } from '#components/catalog-picker';
import { DatePicker } from '#components/date-picker';
import {
  DocBar,
  DocErrorStrip,
  DocField,
  focusDocField,
  type DocError,
} from '#components/document-form';
import { FRAME_FILL_FLUSH } from '#components/document-form/frame-fill';
import {
  FootCard,
  FootRow,
  ShortFoot,
} from '#components/document-form/short-foot';
import { SegmentedButtons } from '#components/segmented-buttons';
import {
  ShortAmount,
  ShortFact,
  ShortFacts,
  ShortForm,
  ShortNotices,
  ShortParty,
  ShortTable,
  ShortToolbar,
  ShortTotals,
  usePartyRecord,
} from '#components/short-form';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';
import { Contact } from 'lucide-react';

import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { ChoiceField } from '../../catalogs/inputs.js';
import { ORDER_PATH, PAYMENT_PATH } from '../config.js';
import { returnPath } from '../return/model.js';
import { useMoney } from '../shared-hooks.js';
import { CashNote } from './cash-note.js';
import { PayTable } from './edit-table.js';
import type { PayLine } from './lines.js';
import {
  amountOfRows,
  LINK,
  creditsTotal,
  sourceLabel,
  toNumber,
  useAmountText,
  type PayForm,
  type PaymentDetail,
} from './model.js';
import { bankRefDate } from './model.js';
import { OwedSearch, OwedSuppliers, type OwedRow } from './owed.js';
import type { PayData } from './use-pay.js';

/** Four boxes across wherever the pane gives 44rem; on a phone the supplier and the source have a row each. */
const HEAD_ROW =
  'grid min-w-0 grid-cols-2 gap-x-5 gap-y-3 [&>*]:min-w-0 [&_label]:whitespace-nowrap @max-[30rem]/doc:[&>[data-doc-field=supplier]]:col-span-2 @max-[30rem]/doc:[&>[data-doc-field=source]]:col-span-2 @min-[56rem]/doc:grid-cols-[minmax(0,1.6fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.9fr)]';

export interface PayBar {
  readonly busy?: boolean;
  readonly pageSaves?: boolean;
  readonly onDiscard: () => void;
  readonly onSave: () => void;
  /** "Xác nhận" (or "Vẫn trả tiền mặt"): the form's own foot sends it. */
  readonly send?:
    | {
        readonly label: string;
        readonly disabled?: boolean;
        /** Cash that loses the deduction: the button is not the recommended one. */
        readonly weak?: boolean;
        readonly onSelect: () => void;
      }
    | undefined;
}

export interface PayEditFormProps {
  readonly form: PayForm;
  readonly data: PayData;
  readonly onChange: (form: PayForm) => void;
  /** The saved draft being worked on. */
  readonly detail?: PaymentDetail;
  readonly companyCurrency: string;
  readonly problems: Readonly<Record<string, string>>;
  readonly errors?: readonly DocError[];
  readonly idPrefix: string;
  readonly bar: PayBar;
  /** Inside a record page, where the form fills the room under its head and tabs itself. */
  readonly inRecord?: boolean;
}

/** A box of the foot with its words on the left. */
function Line({
  label,
  htmlFor,
  children,
}: {
  readonly label: string;
  readonly htmlFor: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div className='grid grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] items-center gap-3'>
      <label htmlFor={htmlFor}>{label}</label>
      <div className='min-w-0'>{children}</div>
    </div>
  );
}

/** The form of a payment being filled: a new one, or a saved draft. */
export function PayEditForm({
  form,
  data,
  onChange,
  detail,
  companyCurrency,
  problems,
  errors = [],
  idPrefix,
  bar,
  inRecord = false,
}: PayEditFormProps): ReactElement {
  const { t } = useTranslation();
  const amount = useAmountText();
  const { open, currency } = data;
  const money = useMoney(currency, companyCurrency);
  const sourceMoney = useMoney(data.sourceCurrency, companyCurrency);
  const noAccounting = useFeatureOff('accounting');
  const short = useFeatureOff('fullEntry');
  const party = usePartyRecord('supplier', short ? form.supplier : '');
  const foreign = currency !== companyCurrency;
  // A debt in another currency is never a bare number.
  const debt = (value: number): string =>
    foreign ? `${amount(value)} ${currency}` : amount(value);
  const set = (patch: Partial<PayForm>): void =>
    onChange({ ...form, ...patch });
  const idOf = (name: string): string => `${idPrefix}-${name}`;
  const cashText = t('purchasingPay.cash');
  const cash = form.source === 'cash';
  const source = data.sources.find((one) => one.id === form.source);
  const bank = data.sources.find((one) => one.id !== 'cash');
  const needRate = data.sourceCurrency !== currency && Boolean(open);

  // ---- What there is to pay -----------------------------------------------------------------------------------------
  const invoiceRows: PayLine[] = (open?.invoices ?? [])
    .filter((one) => one.currency === currency)
    .map((one) => ({
      id: one.id,
      type: one.type,
      number: one.number,
      billNo: one.billNo,
      date: one.invoiceDate,
      dueDate: one.dueDate,
      overdueDays: one.overdueDays,
      daysLeft: one.daysLeft,
      figure: one.outstanding,
      pending: one.pending,
    }));
  const openOrders = (open?.orders ?? []).filter(
    (one) => one.currency === currency,
  );
  const orderRows: PayLine[] = openOrders.map((one) => ({
    id: one.id,
    number: one.number,
    date: one.orderDate,
    dueDate: one.scheduleDate,
    figure: one.total,
    left: one.left,
  }));
  // Which table is on screen is the screen's own, not an edit of the payment.
  // eslint-disable-next-line react/hook-use-state -- `side` is read off `picked` for the supplier on screen
  const [picked, setSide] = useState<{
    supplier: string;
    side: PayForm['mode'];
  }>();
  const wanted = picked?.supplier === form.supplier ? picked.side : form.mode;
  const both = invoiceRows.length > 0 && orderRows.length > 0;
  const side: PayForm['mode'] = both
    ? wanted
    : orderRows.length
      ? 'orders'
      : 'invoices';

  const invoiceIds = Object.keys(form.invoices);
  const orderIds = Object.keys(form.orders);
  const invoiceSum = Object.values(form.invoices).reduce(
    (sum, value) => sum + toNumber(value),
    0,
  );
  const orderSum = Object.values(form.orders).reduce(
    (sum, value) => sum + toNumber(value),
    0,
  );
  const credits = (open?.credits ?? []).filter(
    (one) => one.currency === currency,
  );
  const creditSum = creditsTotal(form);
  const discount = toNumber(form.discount);
  const advances = open?.advances ?? [];
  // Returns and the discount come off invoices; a payment of orders alone has neither.
  const deducts = side === 'invoices' || invoiceIds.length > 0;

  const warning = cash ? data.preview?.cashWarning : null;

  const setCredit = (id: string, value: string | undefined): void => {
    const next = { ...form.credits };
    if (value === undefined) delete next[id];
    else next[id] = value;
    const changed = { ...form, credits: next };
    onChange({ ...changed, amount: amountOfRows(changed) });
  };

  const choose = (row: OwedRow): void =>
    set({
      supplier: row.supplier,
      currency: row.currency === companyCurrency ? '' : row.currency,
      exchangeRate: '',
      discount: '',
      amount: '',
      invoices: {},
      orders: {},
      credits: {},
      mode: 'invoices',
    });

  // ---- The head ------------------------------------------------------------------------------------------------------
  const supplierPicker = (
    <CatalogPicker
      id={idOf('supplier')}
      {...(short && !form.supplier
        ? { placeholder: t('shortForms.pay.search') }
        : {})}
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
          credits: {},
          mode: 'invoices',
        })
      }
    />
  );
  const sourceChoice = (
    <ChoiceField
      search
      id={idOf('source')}
      label={t('purchasingPay.source')}
      value={form.source}
      disabled={!data.sources.length}
      placeholder={t('purchasingPay.sourcePlaceholder')}
      invalid={Boolean(problems.source)}
      options={data.sources.map((one) => ({
        value: one.id,
        label: sourceLabel(one, cashText),
      }))}
      onChange={(next) => set({ source: next, exchangeRate: '' })}
    />
  );
  const amountCell = (
    <NumberCell
      id={idOf('amount')}
      label={t('purchasingPay.amount')}
      unit='money'
      className='text-16 font-bold'
      invalid={Boolean(problems.amount)}
      value={form.amount}
      onChange={(next) => data.typeAmount(next, side)}
    />
  );
  const dateCell = (
    <DatePicker
      id={idOf('date')}
      label={t('purchasingPay.date')}
      clearable={false}
      value={form.date}
      onChange={(next) => set({ date: next })}
    />
  );
  const currencyChoice = (
    <ChoiceField
      search
      id={idOf('currency')}
      label={t('purchasingPay.debtCurrency')}
      value={currency}
      options={(open?.currencies ?? []).map((code) => ({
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
          credits: {},
        })
      }
    />
  );
  const rateCell = (
    <NumberCell
      id={idOf('exchangeRate')}
      label={t('purchasingPay.exchangeRate')}
      unit='number'
      value={form.exchangeRate}
      invalid={Boolean(problems.exchangeRate)}
      onChange={(next) => set({ exchangeRate: next })}
    />
  );
  const head = (
    <div data-slot='pay-head' className={HEAD_ROW}>
      <DocField
        name='supplier'
        label={t('purchasingPay.supplier')}
        required
        error={problems.supplier}
        htmlFor={idOf('supplier')}
      >
        {supplierPicker}
      </DocField>
      <DocField
        name='source'
        label={t('purchasingPay.source')}
        required
        error={problems.source}
        htmlFor={idOf('source')}
      >
        {sourceChoice}
      </DocField>
      <DocField
        name='amount'
        label={t('purchasingPay.amount')}
        required
        error={problems.amount}
        htmlFor={idOf('amount')}
      >
        {amountCell}
      </DocField>
      <DocField
        name='date'
        label={t('purchasingPay.date')}
        required
        error={problems.date}
        htmlFor={idOf('date')}
      >
        {dateCell}
      </DocField>
      {open && open.currencies.length > 1 ? (
        <DocField
          name='currency'
          label={t('purchasingPay.debtCurrency')}
          htmlFor={idOf('currency')}
        >
          {currencyChoice}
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
          {rateCell}
        </DocField>
      ) : null}
    </div>
  );

  // ---- The tables ----------------------------------------------------------------------------------------------------
  const ticked = openOrders.filter((one) => form.orders[one.id] !== undefined);
  const withTerms =
    ticked.find((one) => one.advance) ?? openOrders.find((one) => one.advance);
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

  const sideTabs = both ? (
    <SegmentedButtons
      className={short ? 'short-tabs' : undefined}
      ariaLabel={t('purchasingPay.sideLabel')}
      value={side}
      options={[
        { value: 'invoices', label: t('purchasingPay.sideInvoices') },
        { value: 'orders', label: t('purchasingPay.sideOrders') },
      ]}
      onChange={(next) =>
        setSide({
          supplier: form.supplier,
          side: next === 'orders' ? 'orders' : 'invoices',
        })
      }
    />
  ) : null;
  const whichChoice =
    side === 'invoices' && invoiceRows.length > 1 ? (
      <div
        data-short-seg='quick'
        className='flex flex-wrap items-center gap-x-3 gap-y-2'
      >
        {short ? null : (
          <span className='text-13 text-muted-foreground'>
            {t('purchasingPay.payWhich')}
          </span>
        )}
        <SegmentedButtons
          ariaLabel={t('purchasingPay.payWhich')}
          value={data.choice}
          options={[
            { value: 'overdue', label: t('purchasingPay.overdue') },
            { value: 'week', label: t('purchasingPay.thisWeek') },
            { value: 'all', label: t('purchasingPay.all') },
          ]}
          onChange={(next) => data.choose(next)}
        />
      </div>
    ) : side === 'orders' && withTerms?.advance ? (
      <div
        data-short-seg='quick'
        className='flex flex-wrap items-center gap-x-3 gap-y-2'
      >
        <span className='text-13 text-muted-foreground'>
          {t('purchasingPay.prepay')}
        </span>
        <SegmentedButtons
          ariaLabel={t('purchasingPay.prepay')}
          value={prepayChoice}
          options={[
            {
              value: 'terms',
              label: t('purchasingPay.byTerms', {
                percent: Math.round(withTerms.advance.percent),
              }),
            },
            { value: 'full', label: t('purchasingPay.fullOrder') },
          ]}
          onChange={(next) => {
            for (const one of ticked.length ? ticked : openOrders.slice(0, 1))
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
      </div>
    ) : null;
  const picks = (
    <div className='flex flex-wrap items-center justify-between gap-x-4 gap-y-2'>
      {sideTabs ?? <span />}
      {whichChoice}
    </div>
  );

  // Invoices owed and not ticked, said under the orders: the oldest three, and the way to pay the first day's too.
  const due = (open?.invoices ?? []).filter(
    (one) => one.currency === currency && form.invoices[one.id] === undefined,
  );
  const first = due[0];
  const dueNow = due.filter((one) => one.dueDate === first?.dueDate);
  const owedBand =
    side === 'orders' && first ? (
      <div
        data-slot='pay-due'
        className='flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4 text-13'
      >
        <div className='min-w-0 flex-1 basis-60'>
          <p className='font-semibold'>{t('purchasingPay.owedNotPaid')}</p>
          <p className='flex flex-wrap gap-x-3'>
            {due.slice(0, 3).map((one) => (
              <span key={one.id}>
                {t('purchasingPay.dueOn', {
                  date: one.dueDate ? dayText(one.dueDate) : '',
                })}{' '}
                <span
                  className={cn(
                    'font-semibold tabular-nums',
                    one.overdueDays > 0 && 'text-destructive',
                  )}
                >
                  {debt(one.outstanding)}
                </span>
              </span>
            ))}
          </p>
        </div>
        <Button
          type='button'
          variant='outline'
          className='pointer-coarse:min-h-11'
          onClick={() => {
            for (const one of dueNow)
              data.tick(
                'invoices',
                one.id,
                String(freeOf(one.outstanding, one)),
              );
          }}
        >
          {first.overdueDays > 0
            ? t('purchasingPay.payOverdueToo')
            : first.daysLeft === 1
              ? t('purchasingPay.payTomorrowToo')
              : t('purchasingPay.payDayToo', {
                  date: first.dueDate ? dayText(first.dueDate) : '',
                })}
        </Button>
      </div>
    ) : null;

  const tables = !form.supplier ? (
    <OwedSuppliers companyCurrency={companyCurrency} onChoose={choose} />
  ) : !open ? null : !invoiceRows.length && !orderRows.length ? (
    <p className='rounded-lg border border-dashed px-3 py-6 text-center text-13 text-muted-foreground'>
      {t('purchasingPay.nothingOwed')}
    </p>
  ) : (
    <div className='grid min-w-0 gap-3'>
      {picks}
      <PayTable
        key={side}
        framed={short}
        kind={side}
        {...(foreign ? { currency } : {})}
        rows={side === 'orders' ? orderRows : invoiceRows}
        paid={side === 'orders' ? form.orders : form.invoices}
        onTick={(id, value) => data.tick(side, id, value)}
      />
      {owedBand}
    </div>
  );

  // ---- The foot ------------------------------------------------------------------------------------------------------
  const text = (
    name: 'referenceNo' | 'payeeName',
    hint: string,
  ): ReactElement => (
    <Line label={t(`purchasingPay.${name}`)} htmlFor={idOf(name)}>
      <Input
        id={idOf(name)}
        maxLength={140}
        placeholder={hint}
        value={form[name]}
        aria-invalid={Boolean(problems[name]) || undefined}
        className='pointer-coarse:h-11'
        onChange={(event) => set({ [name]: event.target.value })}
      />
    </Line>
  );
  const paymentBox = cash ? (
    <FootCard title={t('purchasingPay.cashVoucher')} slot='pay-money-box'>
      {text('payeeName', t('purchasingPay.typeName'))}
    </FootCard>
  ) : source ? (
    <FootCard title={t('purchasingPay.bankTransfer')} slot='pay-money-box'>
      {text('referenceNo', t('purchasingPay.typeWhenSent'))}
      <Line
        label={t('purchasingPay.referenceDate')}
        htmlFor={idOf('referenceDate')}
      >
        <DatePicker
          id={idOf('referenceDate')}
          label={t('purchasingPay.referenceDate')}
          clearable={false}
          value={bankRefDate(form)}
          onChange={(next) => set({ referenceDate: next })}
        />
      </Line>
    </FootCard>
  ) : undefined;

  const deductBox = deducts ? (
    <FootCard title={t('purchasingPay.deduct')} slot='pay-deduct'>
      {credits.length ? (
        <div className='grid gap-2' data-slot='pay-credits'>
          {credits.map((one) => {
            const on = form.credits[one.invoiceId] !== undefined;
            const label = t('purchasingPay.takeCredit', {
              number: one.number ?? '',
            });
            return (
              <div
                key={one.invoiceId}
                className='flex min-h-9 flex-wrap items-center justify-between gap-2 pointer-coarse:min-h-11'
              >
                <span className='flex min-w-0 items-center gap-2'>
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
                  <span>
                    {t('purchasingPay.returnedGoods')}{' '}
                    <Link
                      to={returnPath('purchaseInvoice', one.invoiceId)}
                      className={LINK}
                    >
                      {one.number}
                    </Link>
                  </span>
                </span>
                {on ? (
                  <span className='ml-auto block w-32'>
                    <NumberCell
                      unit='money'
                      className='pointer-coarse:h-11'
                      label={label}
                      value={form.credits[one.invoiceId] ?? ''}
                      onChange={(next) => setCredit(one.invoiceId, next)}
                    />
                  </span>
                ) : (
                  <span className='ml-auto tabular-nums'>
                    {debt(one.amount)}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      ) : null}
      <div
        data-doc-field='discount'
        className='flex items-center justify-between gap-3'
      >
        <label htmlFor={idOf('discount')}>{t('purchasingPay.discount')}</label>
        <span className='block w-32'>
          <NumberCell
            id={idOf('discount')}
            unit='money'
            className='pointer-coarse:h-11'
            label={t('purchasingPay.discount')}
            value={form.discount}
            invalid={Boolean(problems.discount)}
            onChange={(next) => data.typeDiscount(next)}
          />
        </span>
      </div>
      {advances.length ? (
        <div className='grid gap-2 border-t pt-3' data-slot='pay-advances'>
          {advances.map((one) => (
            <div
              key={one.paymentId}
              className='flex items-center justify-between gap-3'
            >
              <span className='flex min-w-0 flex-wrap gap-x-2'>
                <span>{t('purchasingPay.paidAhead')}</span>
                <Link
                  to={
                    one.order
                      ? `${ORDER_PATH}/${encodeURIComponent(one.order.id)}`
                      : `${PAYMENT_PATH}/${encodeURIComponent(one.paymentId)}`
                  }
                  className={LINK}
                >
                  {one.order?.number ?? one.number}
                </Link>
              </span>
              <span className='font-medium whitespace-nowrap tabular-nums'>
                {debt(one.amount)}
              </span>
            </div>
          ))}
          {advances.some((one) => one.order) ? (
            <p className='text-12 text-muted-foreground'>
              {t('purchasingPay.paidAheadNote')}
            </p>
          ) : null}
        </div>
      ) : null}
    </FootCard>
  ) : undefined;

  // Until the preview answers, a saved draft shows what it was read with.
  const owed = data.preview?.owed ?? detail?.owed;
  const remaining = data.preview?.remaining ?? detail?.remaining;
  const totals = (
    <FootCard tone='money' slot='pay-totals'>
      {invoiceIds.length ? (
        <FootRow name='chosen' label={t('purchasingPay.payChosen')}>
          {debt(invoiceSum)}
        </FootRow>
      ) : null}
      {orderIds.length ? (
        <FootRow
          name='ahead'
          label={t('purchasingPay.prepayFor', { count: orderIds.length })}
        >
          {debt(orderSum)}
        </FootRow>
      ) : null}
      {invoiceIds.length && creditSum ? (
        <FootRow name='credits' label={t('purchasingPay.creditsTaken')}>
          −{debt(creditSum)}
        </FootRow>
      ) : null}
      {discount > 0 ? (
        <FootRow name='discount' label={t('purchasingPay.discount')}>
          −{debt(discount)}
        </FootRow>
      ) : null}
      <FootRow name='amount' label={t('purchasingPay.payAmount')} strong>
        <span className='text-16 font-bold whitespace-nowrap'>
          {sourceMoney(toNumber(form.amount))}
        </span>
      </FootRow>
      {owed !== undefined && remaining !== undefined ? (
        <>
          <div className='border-t' />
          <FootRow name='owed' label={t('purchasingPay.owedByInvoice')}>
            {debt(owed)}
          </FootRow>
          <FootRow
            name='remaining'
            label={t('purchasingPay.remainingAfter')}
            strong
          >
            <span className='text-16 font-bold whitespace-nowrap'>
              {money(remaining)}
            </span>
          </FootRow>
        </>
      ) : null}
    </FootCard>
  );

  const ledger =
    !noAccounting && detail?.status === 'draft' && detail.ledger?.length ? (
      <FootCard
        title={t('purchasingPay.ledgerOnConfirm')}
        slot='pay-ledger'
        className='mt-4 h-auto'
      >
        {detail.ledger.map((row, index) => (
          <FootRow
            // eslint-disable-next-line react/no-array-index-key, @eslint-react/no-array-index-key -- ledger rows have no identity and never reorder
            key={index}
            label={t(row.debit > 0 ? 'purchasingPay.dr' : 'purchasingPay.cr', {
              account: row.account,
              name: row.name,
            })}
          >
            {amount(row.debit || row.credit)}
          </FootRow>
        ))}
      </FootCard>
    ) : null;

  const counted = [
    invoiceIds.length || !orderIds.length
      ? invoiceRows.length > invoiceIds.length
        ? t('purchasingPay.countOf', {
            count: invoiceIds.length,
            of: invoiceRows.length,
          })
        : t('purchasingPay.invoiceCount', { count: invoiceIds.length })
      : '',
    orderIds.length
      ? t(
          invoiceIds.length
            ? 'purchasingPay.prepayForAlso'
            : 'purchasingPay.prepayFor',
          { count: orderIds.length },
        )
      : '',
  ].filter(Boolean);

  const bar_ = (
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
      // The short form's foot holds its buttons only (mb-moi-tra-tien).
      summary={!short && form.supplier && open ? counted.join(', ') : null}
      primary={{
        label: t('purchasingScreens.saveDraft'),
        shortcut: 'Ctrl S',
        variant: 'outline',
        onSelect: bar.onSave,
      }}
      {...(bar.send
        ? {
            sendInline: true,
            send: {
              label:
                short && !bar.send.weak
                  ? t('shortForms.pay.confirm')
                  : bar.send.label,
              onSelect: bar.send.onSelect,
              ...(bar.send.disabled ? { disabled: true } : {}),
              // The short form keeps it solid: it is the screen's one main button.
              ...(bar.send.weak && !short
                ? { variant: 'outline' as const }
                : {}),
            },
          }
        : {})}
    />
  );

  if (short) {
    const balance = open?.balance?.[currency];
    const owedNow = Math.max(0, balance?.owed ?? 0);
    const netted = balance ? owedNote(t, balance, debt) : '';
    // What the money typed settles (with the discount), which may pass the net debt while returns are left unticked.
    const rate = toNumber(form.exchangeRate) || 1;
    const paidNow =
      toNumber(form.amount) > 0
        ? Math.round(
            (toNumber(form.amount) / rate + toNumber(form.discount)) * 100,
          ) / 100
        : owed !== undefined && remaining !== undefined
          ? Math.max(0, owed - remaining)
          : 0;
    // Money on the voucher that no invoice and no order carries: it is shown, so the foot adds up to what is paid.
    const loose =
      !invoiceIds.length && !orderIds.length ? toNumber(form.amount) : 0;
    const textFact = (
      name: 'referenceNo' | 'payeeName',
      hint: string,
      required = false,
    ): ReactElement => (
      <ShortFact
        name={name}
        label={t(`purchasingPay.${name}`)}
        htmlFor={idOf(name)}
        required={required}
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
    const frameClass = inRecord ? FRAME_FILL_FLUSH : undefined;
    const strip = errors.length ? <DocErrorStrip errors={errors} /> : undefined;
    // Nobody chosen yet: who is owed takes the whole width (mb-moi-luc-moi-mo).
    if (!form.supplier)
      return (
        <div
          data-slot='pay-edit'
          className={cn(
            'flex min-w-0 flex-1 flex-col gap-4 p-3 sm:p-5',
            frameClass,
          )}
        >
          {strip}
          <OwedSearch
            picker={supplierPicker}
            companyCurrency={companyCurrency}
            onChoose={choose}
          />
        </div>
      );
    const offsets = deducts && (credits.length > 0 || advances.length > 0);
    // Money paid beyond the net debt: said so, never as "nothing left to pay". Money for orders is meant.
    const over =
      !loose && invoiceIds.length && owed !== undefined
        ? Math.max(0, Math.round((paidNow - orderSum - owed) * 100) / 100)
        : 0;
    const unticked = credits.reduce(
      (sum, one) =>
        sum +
        Math.max(0, one.amount - toNumber(form.credits[one.invoiceId] ?? '')),
      0,
    );
    const paidAhead = advances.reduce((sum, one) => sum + one.amount, 0);
    const warn = { color: 'var(--status-warning)' };
    return (
      <ShortForm
        slot='pay-edit'
        className={frameClass}
        strip={strip}
        bar={bar_}
        left={
          <>
            <ShortParty
              field='supplier'
              label={t('purchasingPay.supplier')}
              required
              id={form.supplier}
              name={detail?.supplier.name || party?.name || ''}
              control={supplierPicker}
              sub={
                owedNow || netted
                  ? [
                      t('shortForms.pay.owing', { amount: debt(owedNow) }),
                      netted,
                    ]
                      .filter(Boolean)
                      .join(', ')
                  : undefined
              }
              error={problems.supplier}
            />
            <ShortAmount
              field='amount'
              label={t('shortForms.pay.amount')}
              required
              error={problems.amount}
              unit={data.sourceCurrency === 'VND' ? 'đ' : data.sourceCurrency}
            >
              {amountCell}
            </ShortAmount>
            <ShortFacts>
              <ShortFact
                name='date'
                label={t('purchasingPay.date')}
                htmlFor={idOf('date')}
                required
                error={problems.date}
              >
                {dateCell}
              </ShortFact>
              <ShortFact
                name='source'
                label={t('purchasingPay.source')}
                htmlFor={idOf('source')}
                required
                error={problems.source}
              >
                {sourceChoice}
              </ShortFact>
              {open && open.currencies.length > 1 ? (
                <ShortFact
                  name='currency'
                  label={t('purchasingPay.debtCurrency')}
                  htmlFor={idOf('currency')}
                >
                  {currencyChoice}
                </ShortFact>
              ) : null}
              {needRate ? (
                <ShortFact
                  name='exchangeRate'
                  label={t('purchasingPay.exchangeRate')}
                  htmlFor={idOf('exchangeRate')}
                  required
                  error={problems.exchangeRate}
                >
                  {rateCell}
                </ShortFact>
              ) : null}
              {cash ? (
                textFact('payeeName', t('purchasingPay.typeName'))
              ) : source ? (
                <>
                  {textFact(
                    'referenceNo',
                    t('purchasingPay.typeWhenSent'),
                    true,
                  )}
                  <ShortFact
                    name='referenceDate'
                    label={t('purchasingPay.referenceDate')}
                    htmlFor={idOf('referenceDate')}
                    required
                  >
                    <DatePicker
                      id={idOf('referenceDate')}
                      label={t('purchasingPay.referenceDate')}
                      clearable={false}
                      value={bankRefDate(form)}
                      onChange={(next) => set({ referenceDate: next })}
                    />
                  </ShortFact>
                </>
              ) : null}
            </ShortFacts>
          </>
        }
      >
        <ShortToolbar
          title={both ? undefined : t('purchasingPay.sideInvoices')}
          tabs={sideTabs}
        >
          {whichChoice}
        </ShortToolbar>
        {warning ? (
          <CashNote
            short
            warning={warning}
            invoices={invoiceRows}
            money={money}
            onBank={
              bank
                ? () => set({ source: bank.id, exchangeRate: '' })
                : undefined
            }
          />
        ) : null}
        <ShortNotices
          items={[
            data.failed
              ? {
                  key: 'failed',
                  tone: 'danger',
                  title: t('purchasingPay.loadFailed'),
                }
              : null,
          ]}
        />
        <ShortTable className='short-pay-table'>
          {!open ? null : !invoiceRows.length && !orderRows.length ? (
            <p className='rounded-lg border border-dashed px-3 py-6 text-center text-13 text-muted-foreground'>
              {t('purchasingPay.nothingOwed')}
            </p>
          ) : (
            <PayTable
              key={side}
              framed
              kind={side}
              {...(foreign ? { currency } : {})}
              rows={side === 'orders' ? orderRows : invoiceRows}
              paid={side === 'orders' ? form.orders : form.invoices}
              onTick={(id, value) => data.tick(side, id, value)}
            />
          )}
        </ShortTable>
        {owedBand}
        {offsets ? (
          <section data-slot='pay-deduct' className='grid flex-none gap-2'>
            <h3 className='text-15 font-bold'>{t('shortForms.pay.deduct')}</h3>
            {over > 0 && (unticked > 0 || paidAhead > 0) ? (
              <p
                data-slot='pay-over-hint'
                className='text-13 font-medium'
                style={warn}
              >
                {unticked > 0
                  ? t('shortForms.view.uncreditedSupplier', {
                      amount: debt(unticked),
                    })
                  : t('shortForms.view.aheadUnusedSupplier', {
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
                    const label = t('purchasingPay.takeCredit', {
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
                            {t('purchasingPay.returnedGoods')}
                          </b>
                          <Link
                            to={returnPath('purchaseInvoice', one.invoiceId)}
                            className={LINK}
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
                          <span className='tabular-nums text-muted-foreground'>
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
                  className={cn(
                    'grid content-start gap-2',
                    !credits.length &&
                      '@min-[64rem]/doc:col-span-2 @min-[64rem]/doc:grid-cols-2',
                  )}
                >
                  {advances.map((one) => (
                    <div
                      key={one.paymentId}
                      className='flex min-h-15.5 items-center gap-3 rounded-xl border bg-card px-4 py-2'
                    >
                      <span className='grid min-w-0 flex-1'>
                        <b className='text-14 font-semibold'>
                          {t('purchasingPay.paidAhead')}
                        </b>
                        <span className='text-13 text-muted-foreground'>
                          <Link
                            to={
                              one.order
                                ? `${ORDER_PATH}/${encodeURIComponent(one.order.id)}`
                                : `${PAYMENT_PATH}/${encodeURIComponent(one.paymentId)}`
                            }
                            className={LINK}
                          >
                            {one.order?.number ?? one.number}
                          </Link>
                          {one.order
                            ? ` ${t('purchasingPay.paidAheadNote')}`
                            : ''}
                        </span>
                      </span>
                      <span className='font-medium whitespace-nowrap tabular-nums text-muted-foreground'>
                        {debt(one.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </section>
        ) : null}
        {ledger}
        <ShortTotals
          slot='pay-totals'
          cells={[
            invoiceIds.length
              ? {
                  key: 'chosen',
                  label: t('purchasingPay.payChosen'),
                  value: debt(invoiceSum),
                }
              : null,
            orderIds.length
              ? {
                  key: 'ahead',
                  label: t('purchasingPay.prepayFor', {
                    count: orderIds.length,
                  }),
                  value: debt(orderSum),
                }
              : null,
            loose > 0
              ? {
                  key: 'loose',
                  label: t('shortForms.pay.loose'),
                  value: sourceMoney(loose),
                }
              : null,
            invoiceIds.length && creditSum
              ? {
                  key: 'credits',
                  label: t('purchasingPay.creditsTaken'),
                  value: `−${debt(creditSum)}`,
                }
              : null,
            deducts && {
              key: 'discount',
              label: t('purchasingPay.discount'),
              control: (
                <span className='block w-32' data-doc-field='discount'>
                  <NumberCell
                    id={idOf('discount')}
                    unit='money'
                    label={t('purchasingPay.discount')}
                    value={form.discount}
                    invalid={Boolean(problems.discount)}
                    onChange={(next) => data.typeDiscount(next)}
                  />
                </span>
              ),
            },
          ]}
          middle={
            !loose &&
            owed !== undefined &&
            (owed > 0 || over > 0) &&
            remaining !== undefined ? (
              <>
                <span data-short-total-label data-row='owed'>
                  {t('shortForms.pay.progress', {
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
            over > 0
              ? {
                  key: 'over',
                  label: (
                    <span style={warn}>{t('shortForms.view.overPaid')}</span>
                  ),
                  value: <span style={warn}>{money(over)}</span>,
                }
              : remaining !== undefined
                ? {
                    key: 'remaining',
                    label: t('shortForms.pay.remaining'),
                    value: money(remaining),
                  }
                : {
                    key: 'amount',
                    label: t('purchasingPay.payAmount'),
                    value: sourceMoney(toNumber(form.amount)),
                  }
          }
        />
      </ShortForm>
    );
  }

  return (
    <div
      data-slot='pay-edit'
      className={cn(
        '@container/doc flex min-w-0 flex-1 flex-col',
        inRecord && FRAME_FILL_FLUSH,
      )}
    >
      <div className='flex min-w-0 flex-1 flex-col gap-4 px-3 py-4 @min-[40rem]/doc:px-6'>
        <DocErrorStrip errors={errors} />
        {head}
        {warning ? (
          <CashNote
            warning={warning}
            invoices={invoiceRows}
            money={money}
            onBank={
              bank
                ? () => set({ source: bank.id, exchangeRate: '' })
                : undefined
            }
          />
        ) : null}
        {data.failed ? (
          <p role='alert' className='text-13 text-destructive'>
            {t('purchasingPay.loadFailed')}
          </p>
        ) : null}
        {tables}
        {form.supplier && open ? (
          <div className='min-w-0'>
            <ShortFoot
              note={paymentBox}
              middle={deductBox}
              totals={totals}
              totalsFirst
            />
            {ledger}
          </div>
        ) : null}
      </div>
      {bar_}
    </div>
  );
}

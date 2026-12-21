import { moneyInWords } from '@erp2/accounting-calc';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert, Eraser, ListChecks } from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import {
  DocBar,
  DocErrorStrip,
  DocField,
  DocKindPicker,
  DocSection,
  DocSwitchField,
  DocView,
  DocumentFrame,
  focusDocField,
  type DocError,
  useOpenRowControl,
} from '#components/document-form';
import {
  FigureRow,
  PropertyGroup,
  ReadRow,
} from '#components/record-frame/groups';
import { DatePicker } from '#components/date-picker';
import { useRateDateNote } from '#hooks/use-exchange-rate';
import { useFeatureOff } from '#lib/features';
import type {
  CatalogRefs,
  DescribedField,
  DocumentTypeDescription,
} from '#components/document-list';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';

import { AllowUpdateBar } from '#components/accounting-document/allow-on-submit';
import { useAllowOnSubmit } from '#components/accounting-document/allow-on-submit-context';
import { AllowRow } from '#components/accounting-document/allow-row';
import { useAccountingControls } from '#components/accounting-document/frozen-controls';
import { frozenNotes } from '#components/accounting-document/frozen-notes';
import { holds } from '../../catalogs/conditions.js';
import { BAND_FRAME, BAND_ROW } from '../band-grid.js';
import {
  fieldShown,
  formatAmount,
  type CatalogDraft,
} from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { today } from '../invoices/draft.js';
import { allocateOldestFirst, amountOf, plain, referenceRow } from './calc.js';
import { DocCurrencyProvider } from '#hooks/doc-currency';
import { COMPANY_CURRENCY, useCurrencies } from '#hooks/use-currencies';
import { CurrencyField } from '../../catalogs/currency-field.js';
import { NumberCell } from '../invoices/number-cell.js';
import { DocControl } from './doc-control.js';
import { PaymentSourceControl } from './pay-source.js';
import { GainLossBlock } from './gain-loss-block.js';
import { readValue } from './read-value.js';
import { describeFor } from './describe.js';
import { SALES_RECEIPTS, usePaymentsBase } from './base.js';
import { usePaymentEngine, usePaymentSettings, sidesOf } from './engine.js';
import { checkConfig, PAYMENT_MONEY, PAYMENT_TYPE } from './kinds.js';
import { DimensionsRead } from '../dimensions/dimensions-read.js';
import {
  useDimensionDefaults,
  useDimensions,
} from '../dimensions/use-dimensions.js';
import { DeductionsTable, TaxesTable } from './line-tables.js';
import {
  OutstandingDialog,
  type TakenDocuments,
} from './outstanding-dialog.js';
import { useReferenceFacts } from './outstanding.js';
import { ReferencesTable } from './references-table.js';

/**
 * The payment entry on the shared document frame (docs/design/accounting-ui.md, "Làm lại 2", 3.1 to 3.4, luồng 4, 7 and 8):
 * the kind picker and one grid of fields at the head, the allocation table with its "Lấy chứng từ còn nợ", the totals in a
 * right column, and the rarely used groups (deductions, taxes, accounting, the words) folded, each with a line of what it
 * holds. The same component draws the document in view (no `onChange`): meta, the allocation table, the totals, and
 * "Sửa sau khi duyệt" in place. The engine (`engine.ts`) sits between the person and the draft: every change works the
 * figures out again.
 */

const subset = (
  problems: Readonly<Record<string, string>>,
  prefix: string,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(problems).filter(([path]) => path.startsWith(prefix)),
  );

export interface PaymentBarProps {
  readonly onSave: () => void;
  readonly busy?: boolean;
  readonly edited: number;
  readonly onDiscard?: () => void;
  /** The main button's words (default "Lưu nháp"). */
  readonly label?: string;
  /** The page already binds Ctrl S (a record page does). */
  readonly pageSaves?: boolean;
}

export interface PaymentFieldsProps {
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  /** Left out, the payment reads only. */
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems?: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  readonly autoFocus?: string;
  /** The save bar at the foot (a form only). */
  readonly bar?: PaymentBarProps;
  /** The record's status: a cancelled one says so at the head of the view. */
  readonly status?: string;
  /** B17: the saved payment, so its view can name the journals of its exchange gain or loss. */
  readonly saved?: {
    readonly id: string;
    readonly number: string;
  };
}

const ACCOUNTING_SWITCHES = [
  'bookAdvancePaymentsInSeparatePartyAccount',
  'reconcileOnAdvancePaymentDate',
  'isOpening',
] as const;

export function PaymentFields({
  description: described,
  draft,
  onChange,
  problems = {},
  refs,
  idPrefix,
  autoFocus,
  bar,
  status,
  saved,
}: PaymentFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const { active: dimensions, enabled: dimensionsOn } = useDimensions();
  const allow = useAllowOnSubmit();
  const language = i18n.language;
  const { settings, company } = usePaymentSettings();
  const booksOff = useFeatureOff('accounting');
  // Opened under Bán hàng ("Thu tiền"): the money from a customer only, said in the seller's words.
  const receipts = usePaymentsBase() === SALES_RECEIPTS;
  const engine = usePaymentEngine({ draft, onChange, settings, company });
  const edit = onChange ? engine.change : undefined;
  const editing = Boolean(onChange);
  const values = draft.values;
  const kind = values.paymentType || 'receive';
  const description = useMemo(
    () => describeFor(described, kind, t),
    [described, kind, t],
  );
  const config = useMemo(() => checkConfig(), []);
  const controls = useAccountingControls();
  const transfer = kind === 'internalTransfer';
  const party = Boolean(values.partyType && values.party);
  const [taking, setTaking] = useState(false);
  const [writeOffNote, setWriteOffNote] = useState(false);
  // Held outside the form: choosing a line or moving the panel does not draw the form (doc-lines.tsx, `OpenRowControl`).
  const openRow = useOpenRowControl();
  // "Cho sửa ngày hạch toán": the date starts as today and is locked until the padlock is opened; a saved draft on another day
  // starts open.
  const rateOfSide = (
    currency: string | undefined,
    value: string | undefined,
  ) => ({
    from: editing ? currency : undefined,
    to: COMPANY_CURRENCY,
    date: values.postingDate,
    value,
    forType: 'paymentEntry',
  });
  const sourceRateDate = useRateDateNote(
    rateOfSide(values.paidFromAccountCurrency, values.sourceExchangeRate),
  );
  const targetRateDate = useRateDateNote(
    rateOfSide(values.paidToAccountCurrency, values.targetExchangeRate),
  );
  const [unlocked, setUnlocked] = useState(
    () => Boolean(values.postingDate) && values.postingDate !== today(),
  );

  const byName = useMemo(
    () => new Map(description.fields.map((field) => [field.name, field])),
    [description],
  );
  const lineFields = (key: string): readonly DescribedField[] =>
    description.lines.find((line) => line.key === key)?.fields ?? [];
  const references = draft.lines.references ?? [];
  // A company with no foreign currency switched on sees nothing new.
  const foreignInUse = useCurrencies().list.some(
    (item) => item.enabled && item.code !== COMPANY_CURRENCY,
  );
  const deductions = draft.lines.deductions ?? [];
  const taxes = draft.lines.taxes ?? [];

  // What the allocation rows say about their documents: one read for the whole payment.
  const facts = useReferenceFacts({
    partyType: values.partyType ?? '',
    party: values.party ?? '',
    ids: references.map((row) => row.values.referenceName ?? ''),
  });
  const [taken, setTaken] = useState<Readonly<Record<string, string>>>({});
  const [lone, setLone] = useState<Readonly<Record<string, string>>>({});
  const numbers = useMemo(
    () => ({ ...lone, ...facts.numbers, ...taken }),
    [lone, facts.numbers, taken],
  );
  // A document the one read did not return (a cancelled one, more than 200 open ones): its number alone, once.
  const askedRef = useRef(new Set<string>());
  const recordOf = engine.record;
  const missing = references
    .map((row) => ({
      type: row.values.referenceDoctype ?? '',
      id: row.values.referenceName ?? '',
    }))
    .filter((item) => item.id && !(item.id in numbers))
    .map((item) => `${item.type}:${item.id}`)
    .join(',');
  useEffect(() => {
    if (!missing) return;
    let live = true;
    for (const entry of new Set(missing.split(','))) {
      if (askedRef.current.has(entry)) continue;
      askedRef.current.add(entry);
      const [type, id] = entry.split(':');
      // A buying cost typed by hand carries the number of its receipt.
      const held = type === 'buyingCharge' ? 'purchaseReceipt' : type;
      void recordOf(held, id).then((found) => {
        if (!live) return;
        setLone((held) => ({
          ...held,
          [id]: typeof found?.number === 'string' ? found.number : '',
        }));
      });
    }
    return () => {
      live = false;
    };
  }, [missing, recordOf]);

  function take({ documents, spread, costCenter }: TakenDocuments): void {
    const paid = amountOf(values.paidAmount);
    const owed = documents.reduce((sum, item) => sum + item.outstanding, 0);
    // With no amount typed yet the payment is what the documents owe.
    const amount = paid > 0 ? paid : Math.abs(owed);
    const share = spread
      ? allocateOldestFirst(
          documents,
          amount,
          (value) => value,
          deductions.reduce((sum, row) => sum + amountOf(row.values.amount), 0),
        )
      : new Map(documents.map((item) => [item.id, 0] as const));
    const rows = documents.map((item, index) =>
      referenceRow(
        item,
        share.get(item.id) ?? 0,
        kind,
        `new-line-taken-${item.id}-${index}`,
      ),
    );
    setTaken((held) => ({
      ...held,
      ...Object.fromEntries(documents.map((item) => [item.id, item.number])),
    }));
    const owedIn = documents[0]?.currency || COMPANY_CURRENCY;
    // Documents in another currency than the payment's set it, and the rates follow.
    const apply =
      owedIn === (draft.values.partyCurrency || COMPANY_CURRENCY)
        ? engine.commit
        : engine.change;
    apply({
      ...draft,
      values: {
        ...draft.values,
        partyCurrency: owedIn,
        paidAmount: plain(amount),
        // As ERPNext: the cost centre asked in "Get Outstanding Invoices" becomes the payment's own.
        ...(costCenter ? { costCenter } : {}),
      },
      lines: { ...draft.lines, references: rows },
    });
    setTaking(false);
  }

  function writeOff(): void {
    const account = (company.writeOffAccount as string | undefined) ?? '';
    if (!account) {
      setWriteOffNote(true);
      return;
    }
    setWriteOffNote(false);
    const difference = amountOf(values.differenceAmount);
    engine.commit({
      ...draft,
      lines: {
        ...draft.lines,
        deductions: [
          ...deductions,
          {
            key: `new-line-write-off-${deductions.length}`,
            values: {
              account,
              costCenter:
                values.costCenter ||
                ((company.costCenter as string | undefined) ?? ''),
              amount: plain(difference),
              description: t('accountingPayment.summary.writeOffText'),
            },
          },
        ],
      },
    });
  }

  const money = (value: string | number): string =>
    formatAmount(
      typeof value === 'number' ? plain(value) : value || '0',
      language,
    );
  const paid = amountOf(values.paidAmount);
  const allocated = amountOf(values.totalAllocatedAmount);
  const unallocated = amountOf(values.unallocatedAmount);
  const difference = amountOf(values.differenceAmount);
  const inWords = paid !== 0 ? moneyInWords(Math.abs(paid), 'VND') : '';
  const sides = sidesOf(kind);
  const moneySide = sides.money[0];
  const partySide = sides.party;

  // The account fields offer only the types that belong on that side (payment_entry.js `set_query`).
  const partyAccountType =
    values.partyType === 'supplier' ? 'payable' : 'receivable';
  const pickQuery: Readonly<Record<string, Readonly<Record<string, string>>>> =
    {
      paidFrom: {
        accountType: kind === 'receive' ? partyAccountType : 'cash,bank',
      },
      paidTo: { accountType: kind === 'pay' ? partyAccountType : 'cash,bank' },
    };
  const notes = frozenNotes(values.postingDate, controls) ?? {};

  const set = (name: string, value: string): void => {
    if (!edit) return;
    const next = { ...values, [name]: value };
    // The party names a record of the type chosen beside it: another type starts it over.
    for (const dependent of byName.values())
      if (dependent.dynamicLink?.typeField === name) next[dependent.name] = '';
    edit({ ...draft, values: next });
  };
  useDimensionDefaults({
    isNew: !status,
    values,
    hasCell: (name) => byName.has(name),
    set,
  });

  const needed = (name: string): boolean => {
    const field = byName.get(name);
    return (
      Boolean(field?.required) ||
      holds(config.mandatory?.[name], { values }) ||
      holds(config.expected?.[name], { values })
    );
  };

  /** One field of the grid: label, star, control, error, hint. `null` while its rule hides it. */
  // The one source of the money reads by the direction: where it comes into, or where it goes out from.
  const ownLabel = (name: string): string | undefined =>
    receipts && name === 'party'
      ? t('sales.payment.party')
      : receipts && name === 'partyBankAccount'
        ? t('sales.payment.partyBank')
        : undefined;
  const sourceLabel = (): string =>
    t(
      values.paymentType === 'pay'
        ? 'sales.payment.sourcePay'
        : 'sales.payment.sourceReceive',
    );
  const cell = (
    name: string,
    options: {
      readonly span?: 1 | 2 | 4;
      readonly trailing?: ReactNode;
      readonly sub?: ReactNode;
      readonly hint?: ReactNode;
      readonly big?: boolean;
      /** A link's closed box shows this many lines of its name at most: 1 in the band (rule 22). */
      readonly clamp?: 1 | 2 | 3;
      readonly always?: boolean;
      readonly clearable?: boolean;
      /** The cell's name when it is not the field's title: a dimension is called by its own name. */
      readonly label?: string;
      /** A problem the form knows that the server's list does not (the rate of a day that has none). */
      readonly error?: string;
    } = {},
  ): ReactElement | null => {
    const field = byName.get(name);
    if (!field) return null;
    if (!options.always && !fieldShown(config, name, values)) return null;
    const label =
      options.label ??
      ownLabel(name) ??
      (name === 'paymentSource' ? sourceLabel() : t(field.title));
    const id = fieldId(idPrefix, name);
    const locked = holds(config.readOnlyWhen?.[name], { values });
    const required = needed(name);
    const error = problems[name] ?? options.error;
    const isMoney = Boolean(PAYMENT_MONEY.money?.includes(name));
    if (field.type === 'boolean')
      return (
        <DocSwitchField
          key={name}
          name={name}
          span={options.span}
          label={label}
          checked={values[name] === 'true'}
          disabled={locked}
          onCheckedChange={(next) => set(name, next ? 'true' : '')}
        />
      );
    const isRate =
      name === 'sourceExchangeRate' || name === 'targetExchangeRate';
    // B17: an amount is in the currency of its own account (`options: paid_from_account_currency`), the company's when it has none.
    const amountCurrency =
      name === 'paidAmount'
        ? values.paidFromAccountCurrency
        : name === 'receivedAmount'
          ? values.paidToAccountCurrency
          : undefined;
    const control = isRate ? (
      <NumberCell
        id={id}
        value={values[name] ?? ''}
        onChange={(next) => set(name, next)}
        unit='number'
        label={label}
        invalid={Boolean(error)}
        readOnly={locked || settings.allowStale === false}
        className='pointer-coarse:h-11'
      />
    ) : name === 'postingDate' ? (
      <DatePicker
        id={id}
        label={label}
        value={values.postingDate ?? ''}
        onChange={(next) => set('postingDate', next)}
        clearable={false}
        lockable
        locked={!unlocked}
        onLockedChange={(isLocked) => {
          setUnlocked(!isLocked);
          // Locked again: the date is today.
          if (isLocked) set('postingDate', today());
        }}
        unlockLabel={t(booksOff ? 'doc.lock.editPlain' : 'doc.lock.edit')}
        relockLabel={t('doc.lock.relock')}
        className={cn(error && 'border-destructive ring-3 ring-destructive/20')}
      />
    ) : name === 'paymentSource' ? (
      <PaymentSourceControl
        id={id}
        label={label}
        value={values.paymentSource ?? ''}
        onChange={(next) => set(name, next)}
        disabled={locked}
      />
    ) : name === 'partyCurrency' ? (
      <CurrencyField
        id={id}
        label={label}
        value={values.partyCurrency || COMPANY_CURRENCY}
        onChange={(next) => set(name, next)}
        invalid={Boolean(error)}
        describedBy={error ? `${id}-error` : undefined}
        // The documents already listed say the currency.
        disabled={locked || references.length > 0}
      />
    ) : (
      <div
        className={cn(
          'min-w-0 [&>*]:max-w-full',
          options.big &&
            '[&_input]:text-[18px] [&_input]:leading-7 [&_input]:font-bold',
        )}
      >
        <DocControl
          field={field}
          id={id}
          label={label}
          value={values[name] ?? ''}
          onChange={(next) => set(name, next)}
          head={values}
          refs={refs}
          invalid={Boolean(error)}
          describedBy={error ? `${id}-error` : undefined}
          disabled={locked}
          clearable={options.clearable ?? !required}
          money={isMoney}
          pickQuery={pickQuery[name]}
          autoFocus={autoFocus === name}
          {...(options.clamp ? { clamp: options.clamp } : {})}
          className='w-full min-w-0'
        />
      </div>
    );
    return (
      <DocField
        key={name}
        name={name}
        label={label}
        required={required}
        error={error}
        hint={name === 'postingDate' ? notes.postingDate : options.hint}
        sub={options.sub}
        span={options.span}
        trailing={options.trailing}
        htmlFor={id}
      >
        <DocCurrencyProvider currency={amountCurrency}>
          {control}
        </DocCurrencyProvider>
      </DocField>
    );
  };

  /** B17: the rate of one account's currency to the company's, labelled "1 USD = ? VND" (`transaction.js` `set_dynamic_labels`). */
  const rateCell = (
    name: 'sourceExchangeRate' | 'targetExchangeRate',
    currency: string | undefined,
    side: 'source' | 'target',
  ): ReactElement | null =>
    cell(name, {
      span: 2,
      sub: t('accounting.invoiceFx.rateSub', {
        from: currency,
        to: COMPANY_CURRENCY,
      }),
      hint: side === 'source' ? sourceRateDate : targetRateDate,
      error: engine.rateMissing.includes(side)
        ? t('docs.errors.ACCOUNTING_FX_RATE_MISSING')
        : undefined,
    });

  // ---- Reading: the same facts as text --------------------------------------------------------------------------------
  const text = (name: string): ReactNode =>
    readValue(byName.get(name), values[name] ?? '', refs, t);
  const dateText = (value: string | undefined): string => {
    const match = /^(\d{4})-(\d{2})-(\d{2})/u.exec(value ?? '');
    return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
  };
  const partyText =
    values.partyName ||
    (values.partyType && values.party
      ? (refs?.[values.partyType]?.[values.party]?.name ?? '')
      : '');
  const label = (name: string): string => {
    // The one source of the money reads by the direction: where it comes into, or where it goes out from.
    if (name === 'paymentSource')
      return t(
        values.paymentType === 'pay'
          ? 'sales.payment.sourcePay'
          : 'sales.payment.sourceReceive',
      );
    const own = ownLabel(name);
    if (own) return own;
    const field = byName.get(name);
    return field ? t(field.title) : name;
  };
  const exchangeDifference = references.reduce(
    (sum, row) => sum + amountOf(row.values.exchangeGainLoss),
    0,
  );

  // ---- Errors of a refused save -----------------------------------------------------------------------------------------
  const failedIn = (names: readonly string[]): boolean =>
    names.some((name) => Boolean(problems[name]));
  const deductionTotal = deductions.reduce(
    (sum, row) => sum + amountOf(row.values.amount),
    0,
  );
  void deductionTotal;
  const taxTotal = amountOf(values.totalTaxesAndCharges);

  // ---- The lines of the tab: the allocation, then the tax and deduction sections (always open, rule 24) --------------------
  const allocationSection = transfer ? null : (
    <div data-slot='doc-section' className='grid min-w-0 gap-2.5'>
      {editing ? (
        <div className='flex min-h-8 flex-wrap items-center gap-2'>
          {!party ? (
            // Its own line when the room is short: the hint is never squeezed beside the button, the button never cut (rule 22).
            <p className='min-w-48 flex-1 text-[13px] text-muted-foreground'>
              {t(
                receipts
                  ? 'sales.payment.takeNeedsParty'
                  : 'accountingPayment.takeNeedsParty',
              )}
            </p>
          ) : null}
          <Button
            type='button'
            variant='secondary'
            size='sm'
            disabled={!party}
            onClick={() => setTaking(true)}
            className='ml-auto pointer-coarse:h-11'
          >
            <ListChecks data-icon='inline-start' />
            {t('accountingPayment.take')}
          </Button>
        </div>
      ) : null}
      {references.length > 0 || editing ? (
        <div data-slot='payment-allocation' className='min-w-0'>
          <ReferencesTable
            rows={references}
            onChange={
              edit
                ? (next) =>
                    edit({
                      ...draft,
                      lines: { ...draft.lines, references: next },
                    })
                : undefined
            }
            fields={lineFields('references')}
            head={values}
            refs={refs}
            numbers={numbers}
            returns={facts.returns}
            problems={subset(problems, 'lines.references.')}
            language={language}
            idPrefix={idPrefix}
            openControl={openRow}
          />
        </div>
      ) : null}
      {editing && party && references.length === 0 ? (
        <p
          data-slot='no-allocation'
          className='text-[13px] text-muted-foreground'
        >
          {t('accountingPayment.noAllocation')}
        </p>
      ) : null}
    </div>
  );

  // With Kế toán off there is no tax account or write-off account to name: a customer's money is the amount and its documents.
  const taxesSection =
    !booksOff && ((editing && values.partyType) || taxes.length > 0) ? (
      <DocSection
        key='taxes'
        title={t('accountingPayment.taxesTitle')}
        count={taxes.length}
      >
        {/* ERPNext puts the template right above the taxes table (payment_entry.json, "taxes_section"): it is how the rows are
            filled, so it stands with them, not in the money group. */}
        {editing && values.partyType ? (
          <div className='mb-3 grid max-w-md gap-3'>
            {cell('salesTaxesAndChargesTemplate')}
            {cell('purchaseTaxesAndChargesTemplate')}
          </div>
        ) : null}
        <TaxesTable
          rows={taxes}
          onChange={
            edit
              ? (next) =>
                  edit({ ...draft, lines: { ...draft.lines, taxes: next } })
              : undefined
          }
          newRow={() => ({
            key: `new-line-tax-${taxes.length}-${Date.now()}`,
            values: { chargeType: 'onPaidAmount', addDeductTax: 'add' },
          })}
          fields={lineFields('taxes')}
          head={values}
          refs={refs}
          problems={subset(problems, 'lines.taxes.')}
          language={language}
          idPrefix={idPrefix}
        />
      </DocSection>
    ) : null;

  const deductionsSection =
    !booksOff && (editing || deductions.length > 0) ? (
      <DocSection
        key='deductions'
        title={t('accountingPayment.deductionsTitle')}
        count={deductions.length}
      >
        <div className='grid gap-3' data-slot='payment-deductions'>
          <DeductionsTable
            rows={deductions}
            onChange={
              edit
                ? (next) => {
                    // A new row starts with the company's bank charges account and cost centre (the usual deduction is the
                    // bank's fee), so the person types the amount and nothing else.
                    const had = new Set(deductions.map((row) => row.key));
                    const charges =
                      (company.bankChargesAccount as string | undefined) ?? '';
                    const centre =
                      values.costCenter ||
                      ((company.costCenter as string | undefined) ?? '');
                    edit({
                      ...draft,
                      lines: {
                        ...draft.lines,
                        deductions: next.map((row) =>
                          had.has(row.key) || row.values.account
                            ? row
                            : {
                                ...row,
                                values: {
                                  ...row.values,
                                  account: charges,
                                  costCenter: row.values.costCenter || centre,
                                },
                              },
                        ),
                      },
                    });
                  }
                : undefined
            }
            newRow={() => ({
              key: `new-line-deduction-${deductions.length}-${Date.now()}`,
              values: {},
            })}
            fields={lineFields('deductions')}
            head={values}
            refs={refs}
            problems={subset(problems, 'lines.deductions.')}
            language={language}
            idPrefix={idPrefix}
          />
          {editing && difference !== 0 ? (
            <div
              role='status'
              data-slot='difference-note'
              className='flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-destructive'
            >
              <span className='flex min-w-0 flex-1 items-start gap-1.5'>
                <CircleAlert aria-hidden className='mt-0.5 size-3.5 shrink-0' />
                {t('accountingPayment.summary.differenceNote', {
                  amount: money(Math.abs(difference)),
                })}
              </span>
              <Button
                type='button'
                variant='secondary'
                size='sm'
                onClick={writeOff}
                className='pointer-coarse:h-11'
              >
                <Eraser aria-hidden />
                {t('accountingPayment.summary.writeOff')}
              </Button>
            </div>
          ) : null}
          {writeOffNote ? (
            <p role='alert' className='text-[13px] text-destructive'>
              {t('accountingPayment.summary.noWriteOffAccount')}{' '}
              <Link
                to='/accounting/settings'
                className='font-medium underline underline-offset-4'
              >
                {t('accountingPayment.summary.openSettings')}
              </Link>
            </p>
          ) : null}
        </div>
      </DocSection>
    ) : null;

  const gainLoss =
    !editing && status === 'approved' && saved ? (
      <GainLossBlock
        number={saved.number}
        pending={
          references.filter(
            (row) => amountOf(row.values.exchangeGainLoss) !== 0,
          ).length
        }
      />
    ) : null;

  // ---- The property column: "Tiền" and "Phân bổ" first (the summary), then "Tài khoản", "Kế toán", "Khác" (rules 10-18) ---------
  // B17: an amount of a foreign currency carries its code, and the company's amount stands under it (`base_paid_amount`).
  const fromCurrency = values.paidFromAccountCurrency || COMPANY_CURRENCY;
  const foreignPaid = fromCurrency !== COMPANY_CURRENCY;
  const totalLabel = t(`accountingPayment.labels.paidAmount.${kind}`);
  const inCode = (value: string): string =>
    foreignPaid ? `${value} ${fromCurrency}` : value;
  const showReceived =
    transfer &&
    Boolean(values.receivedAmount) &&
    amountOf(values.receivedAmount) !== paid;
  // The amounts after tax are drawn only when the tax moved them: equal to the amount paid they would print it a second time.
  const afterTax = [
    taxTotal !== 0 && amountOf(values.paidAmountAfterTax) !== paid
      ? (['paidAmountAfterTax', values.paidAmountAfterTax] as const)
      : null,
    taxTotal !== 0 &&
    amountOf(values.receivedAmountAfterTax) !== 0 &&
    amountOf(values.receivedAmountAfterTax) !== paid
      ? (['receivedAmountAfterTax', values.receivedAmountAfterTax] as const)
      : null,
  ].filter((item) => item !== null);
  // While the form is being filled the group holds only figures that already exist: before any amount it is not drawn (no bare heading).
  const moneyHasFigures =
    !editing ||
    (foreignPaid && paid !== 0) ||
    showReceived ||
    exchangeDifference !== 0 ||
    taxTotal !== 0 ||
    afterTax.length > 0 ||
    inWords !== '';
  const moneyGroup = (
    <PropertyGroup
      title={t('accountingPayment.groupMoney')}
      empty={!moneyHasFigures || (!editing && paid === 0 && taxes.length === 0)}
    >
      {!editing ? (
        <FigureRow
          big
          name='paidAmount'
          label={totalLabel}
          value={inCode(money(paid))}
        />
      ) : null}
      {foreignPaid && paid !== 0 ? (
        <FigureRow
          name='basePaid'
          // "Paid" is the debt cleared on a receipt: the words follow the kind, not the field's one title.
          label={t(`accounting.payFx.baseAmount.${kind}`)}
          value={`${money(values.basePaidAmount ?? '')} ${COMPANY_CURRENCY}`}
        />
      ) : null}
      {showReceived ? (
        <FigureRow
          name='receivedAmount'
          label={label('receivedAmount')}
          value={money(values.receivedAmount ?? '')}
        />
      ) : null}
      {!editing
        ? (
            [
              ['sourceExchangeRate', values.paidFromAccountCurrency],
              ['targetExchangeRate', values.paidToAccountCurrency],
            ] as const
          )
            .filter(
              ([name, code]) =>
                Boolean(code) &&
                code !== COMPANY_CURRENCY &&
                Boolean(values[name]),
            )
            .map(([name, code]) => (
              <ReadRow key={name} name={name} label={label(name)}>
                {`1 ${code} = ${formatAmount(values[name] ?? '', language)} ${COMPANY_CURRENCY}`}
              </ReadRow>
            ))
        : null}
      {exchangeDifference !== 0 ? (
        <FigureRow
          name='exchangeGainLoss'
          label={t('accounting.payFx.journals')}
          value={money(exchangeDifference)}
          tone={exchangeDifference < 0 ? 'danger' : 'ok'}
        />
      ) : null}
      {taxTotal !== 0 ? (
        <FigureRow
          name='totalTaxesAndCharges'
          label={label('totalTaxesAndCharges')}
          value={money(values.totalTaxesAndCharges ?? '')}
        />
      ) : null}
      {afterTax.map(([name, value]) => (
        <FigureRow
          key={name}
          name={name}
          label={label(name)}
          value={money(value ?? '')}
        />
      ))}
      {inWords ? (
        <p
          data-slot='in-words'
          className='text-[12px] leading-5 text-muted-foreground'
        >
          {t('accountingPayment.inWords', { words: inWords })}
        </p>
      ) : null}
    </PropertyGroup>
  );

  // "Phân bổ": one bar and "Đủ" when everything is placed (rule 17: the amount is not printed a second time), else what is placed
  // and what is not.
  const fullyAllocated = paid > 0 && allocated > 0 && unallocated === 0;
  const allocationGroup = (
    <PropertyGroup
      title={t('accountingPayment.groupAllocation')}
      empty={
        transfer ||
        (!editing && !references.length && difference === 0) ||
        paid === 0
      }
    >
      {references.length > 0 ? (
        <div
          role='progressbar'
          aria-label={t('accountingPayment.summary.allocated')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(Math.min(1, allocated / paid) * 100)}
          className='h-1.5 overflow-hidden rounded-full bg-muted'
        >
          <div
            className={cn(
              'h-full rounded-full',
              fullyAllocated ? 'bg-bar-ok' : 'bg-bar-partial',
            )}
            style={{
              width: `${Math.min(1, Math.max(0, allocated / paid)) * 100}%`,
            }}
          />
        </div>
      ) : null}
      {fullyAllocated ? (
        <FigureRow
          name='allocated'
          label={t('accountingPayment.summary.allocatedShort')}
          value={t('accountingPayment.summary.full')}
          tone='ok'
        />
      ) : (
        <>
          <FigureRow
            name='allocated'
            label={t('accountingPayment.summary.allocated')}
            value={money(allocated)}
          />
          {unallocated > 0 ? (
            <FigureRow
              name='unallocated'
              label={t('accountingPayment.summary.unallocated')}
              value={money(unallocated)}
              tone='warning'
            />
          ) : null}
        </>
      )}
      {unallocated > 0 ? (
        <p className='text-[12px] leading-5 text-muted-foreground'>
          {t(
            values.partyType === 'supplier'
              ? 'accountingPayment.summary.advanceSupplier'
              : 'accountingPayment.summary.advanceCustomer',
          )}
        </p>
      ) : null}
      {difference !== 0 ? (
        <>
          <FigureRow
            big
            name='difference'
            label={t('accountingPayment.summary.difference')}
            value={money(difference)}
            tone='danger'
          />
          <p className='text-[12px] leading-5 text-destructive'>
            {t('accountingPayment.summary.differenceShort')}
          </p>
        </>
      ) : null}
    </PropertyGroup>
  );

  const totals = (
    <div id='doc-totals' data-slot='doc-totals'>
      {moneyGroup}
      {allocationGroup}
    </div>
  );

  // "Tài khoản": the accounts, the bank's own paper and the cost centre.
  const chequeText = values.chequeNo
    ? values.chequeDate
      ? t('accountingPayment.view.bankRef', {
          no: values.chequeNo,
          date: dateText(values.chequeDate),
        })
      : values.chequeNo
    : '';
  const readRows = (names: readonly string[]): ReactNode =>
    names.map((name) => {
      const shownText =
        text(name) || (values[name] ? String(values[name]) : '');
      return shownText ? (
        <ReadRow key={name} name={name} label={label(name)}>
          {shownText}
        </ReadRow>
      ) : null;
    });
  // The sentence the server makes from the band's own fields ("Thu VND 800.000 từ …"): one read row of "Khác", whole (rule 38).
  const autoRemark =
    values.customRemarks !== 'true' && values.remarks ? (
      <ReadRow
        key='autoRemark'
        name='autoRemark'
        label={t('accountingPayment.autoRemark')}
      >
        {values.remarks}
      </ReadRow>
    ) : null;
  const accountsGroup = editing ? (
    <PropertyGroup
      key='accounts'
      title={t(
        booksOff
          ? 'sales.payment.groupMoney'
          : 'accountingPayment.groupAccounts',
      )}
      forceOpen={failedIn([
        ...(partySide ? [partySide] : []),
        'bankAccount',
        'partyBankAccount',
      ])}
    >
      {partySide ? cell(partySide, { always: true }) : null}
      {transfer || !foreignInUse
        ? null
        : cell('partyCurrency', { always: true })}
      {/* Kế toán off: one choice of where the money goes; the server finds the accounts. */}
      {booksOff ? cell('paymentSource', { always: true }) : null}
      {booksOff ? null : cell('modeOfPayment')}
      {cell('costCenter')}
      {transfer || booksOff ? null : cell('bankAccount')}
      {cell('partyBankAccount')}
      {transfer ? cell('paidFromBankAccount') : null}
      {transfer ? cell('paidToBankAccount') : null}
      {cell('chequeNo', { always: true })}
      {cell('chequeDate', { always: true })}
      {/* An advance's expected date feeds the books' maturity split (TT99 B01): not a seller's field while Kế toán is off. */}
      {booksOff ? null : cell('expectedDeliveryDate')}
      {readRows(['bank', 'bankAccountNo'])}
    </PropertyGroup>
  ) : (
    <PropertyGroup
      key='accounts'
      title={t(
        booksOff
          ? 'sales.payment.groupMoney'
          : 'accountingPayment.groupAccounts',
      )}
    >
      {booksOff && values.paymentSource ? (
        <ReadRow name='paymentSource' label={label('paymentSource')}>
          {values.paymentSource === 'cash'
            ? t('sales.payment.cash')
            : values.bankAccount
              ? text('bankAccount')
              : ''}
        </ReadRow>
      ) : null}
      {transfer
        ? readRows([
            'paidFrom',
            'paidTo',
            'paidFromBankAccount',
            'paidToBankAccount',
          ])
        : readRows(
            [partySide, moneySide, 'bankAccount', 'partyBankAccount'].filter(
              (name): name is string => Boolean(name),
            ),
          )}
      {/* Frappe's `allow_on_submit`: the cost centre of an approved payment is still an input (a dashed box while empty). */}
      {allow ? (
        <AllowRow name='costCenter' read={() => text('costCenter')} />
      ) : (
        readRows(['costCenter'])
      )}
      {chequeText ? (
        <ReadRow
          name='chequeNo'
          label={t('accountingPayment.columns.chequeNo')}
        >
          {chequeText}
        </ReadRow>
      ) : null}
      {readRows(['bank', 'bankAccountNo'])}
    </PropertyGroup>
  );

  // "Kế toán": the switches that change the booking, the dimensions and the project, each by its own name.
  const showProject =
    Boolean(byName.get('project')) && (dimensionsOn || Boolean(values.project));
  const dimensionNames = [
    ...dimensions.map((item) => item.fieldname),
    ...(showProject ? ['project'] : []),
  ];
  const switchesOn = ACCOUNTING_SWITCHES.filter(
    (name) => values[name] === 'true',
  );
  const accountingGroup = editing ? (
    <PropertyGroup
      key='accounting'
      title={t('accountingPayment.accountingTitle')}
      forceOpen={failedIn(dimensionNames)}
    >
      {dimensions.map((item) =>
        cell(item.fieldname, { label: item.label, always: true }),
      )}
      {showProject ? cell('project', { always: true }) : null}
      {ACCOUNTING_SWITCHES.map((name) => cell(name, { always: true }))}
    </PropertyGroup>
  ) : (
    <PropertyGroup
      key='accounting'
      title={t('accountingPayment.accountingTitle')}
      empty={!switchesOn.length && !dimensionNames.some((name) => values[name])}
    >
      <DimensionsRead
        values={values}
        voucherType={PAYMENT_TYPE}
        projectName={refs?.project?.[values.project ?? '']?.name}
        render={(items) => (
          <>
            {items.map((item) => (
              <ReadRow key={item.key} name={item.key} label={item.label}>
                {item.value}
              </ReadRow>
            ))}
          </>
        )}
      />
      {switchesOn.map((name) => (
        <ReadRow key={name} name={name} label={label(name)}>
          {t('accountingPayment.view.yes')}
        </ReadRow>
      ))}
    </PropertyGroup>
  );

  // "Khác": the remark (a draft; an approved payment says it in the purpose line under the code) and the fields of an approved
  // payment that may still be typed.
  const otherGroup = editing ? (
    <PropertyGroup
      key='other'
      title={t('accountingPayment.groupOther')}
      forceOpen={failedIn(['remarks'])}
    >
      {cell('customRemarks', { always: true })}
      {/* The remark is the system's own while "Diễn giải tự nhập" is off: a read row "Diễn giải tự động", read whole (rule 38,
          the sentence is not under the code), so no input is drawn that looks editable and is not (rule 32). */}
      {values.customRemarks === 'true' ? (
        <div className='[&>[data-slot=doc-field]]:grid-cols-1!'>
          {cell('remarks', { always: true })}
        </div>
      ) : (
        autoRemark
      )}
    </PropertyGroup>
  ) : (
    <PropertyGroup
      key='other'
      title={t('accountingPayment.groupOther')}
      empty={
        !allow?.canUpdate && values.customRemarks !== 'true' && !values.remarks
      }
    >
      {/* Only a person who may change it gets the input: the party's name is already on the facts line (rule 17). */}
      {allow?.canUpdate ? (
        <AllowRow name='partyName' read={() => partyText} />
      ) : null}
      {values.customRemarks === 'true' ? (
        <ReadRow name='customRemarks' label={label('customRemarks')}>
          {t('accountingPayment.view.yes')}
        </ReadRow>
      ) : (
        autoRemark
      )}
    </PropertyGroup>
  );

  const after = (
    <>
      {accountsGroup}
      {booksOff ? null : accountingGroup}
      {otherGroup}
    </>
  );

  // ---- The errors of a refused save, as links ---------------------------------------------------------------------------
  const errors: DocError[] = Object.entries(problems).map(([path, message]) => {
    const line = /^lines\.(references|deductions|taxes)\.(\d+)\.(.+)$/u.exec(
      path,
    );
    if (line) {
      const rows = draft.lines[line[1]] ?? [];
      const row = rows[Number(line[2])];
      const name = lineFields(line[1]).find((item) => item.name === line[3]);
      const wherever =
        line[1] === 'references'
          ? numbers[row?.values.referenceName ?? '']
          : `${Number(line[2]) + 1}`;
      return {
        field: row?.key ?? path,
        label: `${wherever ? `${wherever}, ` : ''}${name ? t(name.title) : line[3]}: ${message}`,
        reveal: () => {
          if (row && line[3] === 'paymentTerm') openRow.set(row.key);
        },
      };
    }
    return {
      field: path,
      label: `${byName.has(path) ? label(path) : path}: ${message}`,
      reveal: () => undefined,
    };
  });
  const refusalText = engine.refusal
    ? t(`accountingPayment.calcRefusal.${engine.refusal.code}`, {
        defaultValue: t('accountingPayment.calcRefusal.default'),
        row: engine.refusal.row === null ? '' : engine.refusal.row + 1,
      })
    : undefined;

  const strip = (
    <>
      {refusalText ? (
        <Alert variant='destructive' data-slot='calc-refusal' className='mb-4'>
          <CircleAlert />
          <AlertTitle>{refusalText}</AlertTitle>
        </Alert>
      ) : null}
      {editing ? <DocErrorStrip errors={errors} /> : null}
    </>
  );

  // ---- The head ----------------------------------------------------------------------------------------------------------
  const partyToggle =
    editing && !transfer && !receipts ? (
      <span className='-my-1.5 block'>
        <DocKindPicker
          label={label('partyType')}
          value={values.partyType === 'supplier' ? 'supplier' : 'customer'}
          options={[
            {
              value: 'customer',
              label: t('accountingPayment.partyKinds.customer'),
            },
            // A supplier is paid on Mua hàng's own payment screen while Kế toán is off.
            ...(booksOff
              ? []
              : [
                  {
                    value: 'supplier',
                    label: t('accountingPayment.partyKinds.supplier'),
                  },
                ]),
          ]}
          onChange={(next) => set('partyType', next)}
        />
      </span>
    ) : undefined;

  // The required row stands above the tabs (record-layout.md, design 4c): who, when, how much. The accounts of a transfer are
  // required too, so they stand here; everything else is in the property column.
  const top = editing ? (
    <div data-slot='payment-fields' className={BAND_FRAME}>
      {/* The type is a select of the band's first row (ERPNext's `payment_type`, rule 37), not a strip of its own. As many
          fields stand in a row as the band's width fits, each at least 12rem and a party or account 16rem (rule 38). */}
      <div className={BAND_ROW}>
        {receipts
          ? null
          : cell('paymentType', { span: 2, always: true, clearable: false })}
        {transfer ? (
          <>
            {cell('paidFrom', { span: 2, clamp: 1 })}
            {cell('paidTo', { span: 2, clamp: 1 })}
            {cell('postingDate', { span: 2 })}
            {cell('paidAmount', { span: 2, big: true })}
            {rateCell(
              'sourceExchangeRate',
              values.paidFromAccountCurrency,
              'source',
            )}
            {rateCell(
              'targetExchangeRate',
              values.paidToAccountCurrency,
              'target',
            )}
            {cell('receivedAmount', { span: 2, big: true })}
          </>
        ) : (
          <>
            {cell('party', { span: 2, trailing: partyToggle, clamp: 1 })}
            {cell('postingDate', { span: 2 })}
            {moneySide
              ? cell(moneySide, { span: 2, always: true, clamp: 1 })
              : null}
            {cell('paidAmount', { span: 2, big: true })}
            {rateCell(
              'sourceExchangeRate',
              values.paidFromAccountCurrency,
              'source',
            )}
            {rateCell(
              'targetExchangeRate',
              values.paidToAccountCurrency,
              'target',
            )}
          </>
        )}
      </div>
    </div>
  ) : (
    <div data-slot='payment-fields' className='min-w-0'>
      <DocView
        facts
        cancelled={
          status === 'cancelled'
            ? t('accountingPayment.view.cancelled')
            : undefined
        }
        meta={[
          ...(transfer
            ? []
            : [
                {
                  key: 'party',
                  label: label('party'),
                  value: partyText,
                  strong: true,
                },
              ]),
          {
            key: 'date',
            label: label('postingDate'),
            value: dateText(values.postingDate),
          },
          {
            key: 'mode',
            label: label('modeOfPayment'),
            value: text('modeOfPayment'),
          },
        ]}
      />
    </div>
  );

  const lines = (
    <>
      {allocationSection}
      {taxesSection}
      {deductionsSection}
      {gainLoss}
    </>
  );

  const barNode = bar ? (
    <DocBar
      shortcuts={!bar.pageSaves}
      edited={bar.edited}
      errors={errors.length}
      onNextError={() => {
        const first = errors[0];
        if (first) focusDocField(first.field, first.reveal);
      }}
      onDiscard={bar.onDiscard}
      busy={bar.busy}
      figures={
        unallocated > 0 && !transfer ? (
          <span className='grid'>
            <span className='text-xs text-muted-foreground'>
              {t('accountingPayment.summary.unallocated')}
            </span>
            <span className='text-lg leading-6 font-bold tabular-nums'>
              {money(unallocated)}
            </span>
          </span>
        ) : undefined
      }
      total={{
        label: totalLabel,
        value: money(paid),
        onClick: () =>
          document
            .getElementById('doc-totals')
            ?.scrollIntoView?.({ behavior: 'smooth', block: 'center' }),
      }}
      primary={{
        label: bar.label ?? t('accountingPayment.save'),
        shortcut: 'Ctrl S',
        onSelect: bar.onSave,
      }}
    />
  ) : undefined;

  // The head's one-line summary of the band while it is scrolled away (rule 38): the band's main values, no labels, no code or
  // state (the head has them). A transfer names both accounts, a payment its party and the one account of the money side.
  const accountName = (name: string): string => {
    const known = refs?.[byName.get(name)?.catalog ?? '']?.[values[name] ?? ''];
    return known
      ? `${known.number ? `${known.number} ` : ''}${known.name}`
      : '';
  };
  // The type is not in it: the head already says it next to the status chip (rule 17).
  const summary = [
    transfer ? '' : partyText,
    dateText(values.postingDate),
    ...(transfer
      ? [accountName('paidFrom'), accountName('paidTo')]
      : [moneySide ? accountName(moneySide) : '']),
    paid
      ? `${money(paid)} ${values.paidFromAccountCurrency || COMPANY_CURRENCY}`
      : '',
  ].filter(Boolean);

  return (
    <>
      <DocumentFrame
        placement='page'
        summary={summary}
        strip={strip}
        top={top}
        lines={lines}
        totals={totals}
        after={after}
        bar={barNode ?? <AllowUpdateBar />}
      />
      {taking ? (
        <OutstandingDialog
          open
          partyType={values.partyType ?? ''}
          party={values.party ?? ''}
          partyName={partyText || (values.partyName ?? '')}
          paymentType={kind}
          amount={paid}
          onClose={() => setTaking(false)}
          onTake={take}
        />
      ) : null}
    </>
  );
}

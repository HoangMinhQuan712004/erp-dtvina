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
  DocFold,
  DocGrid,
  DocKindPicker,
  DocMeta,
  DocSection,
  DocSwitchField,
  DocTotals,
  DocView,
  DocumentFrame,
  focusDocField,
  type DocError,
  type DocMetaItem,
  type DocTotalLine,
} from '#components/document-form';
import { DatePicker } from '#components/date-picker';
import type {
  CatalogRefs,
  DescribedField,
  DocumentTypeDescription,
} from '#components/document-list';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';

import {
  AllowCells,
  AllowUpdateBar,
} from '#components/accounting-document/allow-on-submit';
import { useAllowOnSubmit } from '#components/accounting-document/allow-on-submit-context';
import { allowMeta } from '#components/accounting-document/allow-on-submit-meta';
import { useAccountingControls } from '#components/accounting-document/frozen-controls';
import { frozenNotes } from '#components/accounting-document/frozen-notes';
import { holds } from '../../catalogs/conditions.js';
import {
  fieldShown,
  formatAmount,
  type CatalogDraft,
} from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { today } from '../invoices/draft.js';
import { allocateOldestFirst, amountOf, plain, referenceRow } from './calc.js';
import { DocCurrencyProvider } from '#hooks/doc-currency';
import { COMPANY_CURRENCY } from '#hooks/use-currencies';
import { NumberCell } from '../invoices/number-cell.js';
import { DocControl } from './doc-control.js';
import { GainLossBlock } from './gain-loss-block.js';
import { readValue } from './read-value.js';
import { describeFor } from './describe.js';
import { usePaymentEngine, usePaymentSettings, sidesOf } from './engine.js';
import { checkConfig, PAYMENT_MONEY, PAYMENT_TYPE } from './kinds.js';
import { DimensionsFold } from '../dimensions/dimensions-fold.js';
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
import { totalsShown } from './totals-shown.js';
import { PAYMENT_KINDS } from './kinds.js';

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
  const { active: dimensions } = useDimensions();
  const allow = useAllowOnSubmit();
  const language = i18n.language;
  const { settings, company } = usePaymentSettings();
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
  const [openRow, setOpenRow] = useState<string | null>(null);
  // "Cho sửa ngày hạch toán": the date starts as today and is locked until the padlock is opened; a saved draft on another day
  // starts open.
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
      void recordOf(type, id).then((found) => {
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
    engine.commit({
      ...draft,
      values: {
        ...draft.values,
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
  const cell = (
    name: string,
    options: {
      readonly span?: 1 | 2 | 4;
      readonly trailing?: ReactNode;
      readonly sub?: ReactNode;
      readonly big?: boolean;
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
    const label = options.label ?? t(field.title);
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
        unlockLabel={t('doc.lock.edit')}
        relockLabel={t('doc.lock.relock')}
        className={cn(error && 'border-destructive ring-3 ring-destructive/20')}
      />
    ) : (
      <div
        className={cn(
          'min-w-0 [&>*]:max-w-full',
          options.big &&
            '[&_input]:text-[18px] [&_input]:leading-7 [&_input]:font-bold [&_[data-slot=input-group]]:h-11',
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
        hint={name === 'postingDate' ? notes.postingDate : undefined}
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
    const field = byName.get(name);
    return field ? t(field.title) : name;
  };

  // B17, reading: a foreign currency voucher says the rate it was booked at ("1 USD = 26.000 VND"); the company's currency says nothing.
  const rateMeta: DocMetaItem[] = (
    [
      ['sourceExchangeRate', values.paidFromAccountCurrency],
      ['targetExchangeRate', values.paidToAccountCurrency],
    ] as const
  )
    .filter(
      ([name, code]) =>
        Boolean(code) && code !== COMPANY_CURRENCY && Boolean(values[name]),
    )
    .map(([name, code]) => ({
      key: name,
      label: label(name),
      value: `1 ${code} = ${formatAmount(values[name] ?? '', language)} ${COMPANY_CURRENCY}`,
    }));
  const baseMeta: DocMetaItem[] = transfer
    ? [
        {
          key: 'paidFrom',
          label: label('paidFrom'),
          value: text('paidFrom'),
          span: 2,
        },
        {
          key: 'paidTo',
          label: label('paidTo'),
          value: text('paidTo'),
          span: 2,
        },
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
        {
          key: 'bankRef',
          label: t('accountingPayment.columns.chequeNo'),
          value: values.chequeNo
            ? values.chequeDate
              ? t('accountingPayment.view.bankRef', {
                  no: values.chequeNo,
                  date: dateText(values.chequeDate),
                })
              : values.chequeNo
            : '',
        },
        { key: 'cc', label: label('costCenter'), value: text('costCenter') },
      ]
    : [
        {
          key: 'party',
          label: label('party'),
          value: partyText,
          span: 2,
          strong: true,
        },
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
        {
          key: 'money',
          label: label(moneySide ?? 'paidTo'),
          value: moneySide ? text(moneySide) : '',
          span: 2,
        },
        {
          key: 'bankRef',
          label: t('accountingPayment.columns.chequeNo'),
          value: values.chequeNo
            ? values.chequeDate
              ? t('accountingPayment.view.bankRef', {
                  no: values.chequeNo,
                  date: dateText(values.chequeDate),
                })
              : values.chequeNo
            : '',
          span: 2,
        },
        { key: 'cc', label: label('costCenter'), value: text('costCenter') },
      ];
  // On an approved payment the editable fields are inputs in the meta (Frappe's `allow_on_submit`): the cost centre's
  // read-only cell gives way to its input.
  const meta: DocMetaItem[] = allowMeta(
    [...baseMeta, ...rateMeta].filter((item) => !(allow && item.key === 'cc')),
    allow,
  );

  // ---- The folds -------------------------------------------------------------------------------------------------------
  const failedIn = (names: readonly string[]): boolean =>
    names.some((name) => Boolean(problems[name]));
  const rowFailed = (line: string): boolean =>
    Object.keys(problems).some((path) => path.startsWith(`lines.${line}.`));
  const deductionTotal = deductions.reduce(
    (sum, row) => sum + amountOf(row.values.amount),
    0,
  );
  const taxTotal = amountOf(values.totalTaxesAndCharges);
  const numberOf = (name: string): string => {
    const known =
      refs?.[name === 'paidFrom' || name === 'paidTo' ? 'account' : name];
    const id = values[name];
    return id ? (known?.[id]?.number ?? '') : '';
  };
  const accountingSummary = [
    partySide && numberOf(partySide)
      ? `${t(kind === 'receive' ? 'accountingPayment.fold.receivable' : 'accountingPayment.fold.payable')} ${numberOf(partySide)}`
      : '',
    moneySide && numberOf(moneySide)
      ? t('accountingPayment.fold.moneyAccount', {
          number: numberOf(moneySide),
        })
      : '',
  ]
    .filter(Boolean)
    .join(', ');
  const failedAccounting = failedIn([
    ...(partySide ? [partySide] : []),
    'bankAccount',
    'partyBankAccount',
  ]);

  const readOnlyMeta = (names: readonly string[]): DocMetaItem[] =>
    names.map((name) => ({
      key: name,
      label: label(name),
      value: text(name) || (values[name] ? String(values[name]) : ''),
    }));

  const deductionsFold = (
    <DocFold
      key='deductions'
      view={!editing}
      empty={deductions.length === 0}
      title={t('accountingPayment.deductionsTitle')}
      summary={
        deductions.length
          ? t('accountingPayment.fold.rows', {
              count: deductions.length,
              amount: money(deductionTotal),
            })
          : t('accountingPayment.fold.none')
      }
      defaultOpen={deductions.length > 0}
      forceOpen={rowFailed('deductions') || (editing && difference !== 0)}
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
        {!editing && allow
          ? deductions.map((row, index) => (
              <div key={row.key} className='grid gap-1.5'>
                <p className='text-xs font-medium text-muted-foreground'>
                  {t('accountingPayment.allowOnSubmit.deduction', {
                    row: index + 1,
                  })}
                </p>
                <AllowCells
                  table='deductions'
                  row={{ id: row.key, values: row.values }}
                  labels={() => label('costCenter')}
                />
              </div>
            ))
          : null}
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
    </DocFold>
  );

  const taxesFold = values.partyType ? (
    <DocFold
      key='taxes'
      view={!editing}
      empty={taxes.length === 0}
      title={t('accountingPayment.taxesTitle')}
      summary={
        taxes.length
          ? t('accountingPayment.fold.rows', {
              count: taxes.length,
              amount: money(taxTotal),
            })
          : t('accountingPayment.fold.none')
      }
      defaultOpen={taxes.length > 0}
      forceOpen={
        rowFailed('taxes') ||
        failedIn([
          'salesTaxesAndChargesTemplate',
          'purchaseTaxesAndChargesTemplate',
        ])
      }
    >
      <div className='grid gap-3'>
        {editing ? (
          <DocGrid>
            {cell('salesTaxesAndChargesTemplate', { span: 2 })}
            {cell('purchaseTaxesAndChargesTemplate', { span: 2 })}
          </DocGrid>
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
        {amountOf(values.paidAmountAfterTax) !== 0 ||
        amountOf(values.receivedAmountAfterTax) !== 0 ? (
          <DocMeta
            items={[
              {
                key: 'tax',
                label: label('totalTaxesAndCharges'),
                value: money(values.totalTaxesAndCharges ?? ''),
              },
              {
                key: 'paidAfter',
                label: label('paidAmountAfterTax'),
                value: money(values.paidAmountAfterTax ?? ''),
              },
              {
                key: 'receivedAfter',
                label: label('receivedAmountAfterTax'),
                value: money(values.receivedAmountAfterTax ?? ''),
              },
            ]}
          />
        ) : null}
      </div>
    </DocFold>
  ) : null;

  const accountingFold = (
    <DocFold
      key='accounting'
      view={!editing}
      empty={
        !accountingSummary &&
        !values.bank &&
        !ACCOUNTING_SWITCHES.some((name) => values[name] === 'true')
      }
      title={t('accountingPayment.accountingTitle')}
      summary={accountingSummary}
      defaultOpen={failedAccounting}
      forceOpen={failedAccounting}
    >
      {editing ? (
        <div className='grid gap-3.5'>
          <DocGrid>
            {partySide ? cell(partySide, { span: 2, always: true }) : null}
            {transfer ? null : cell('bankAccount', { span: 2 })}
            {cell('partyBankAccount', { span: 2 })}
            {transfer ? cell('paidFromBankAccount', { span: 2 }) : null}
            {transfer ? cell('paidToBankAccount', { span: 2 }) : null}
            {ACCOUNTING_SWITCHES.map((name) =>
              cell(name, { span: 2, always: true }),
            )}
          </DocGrid>
          {values.bank || values.bankAccountNo ? (
            <DocMeta items={readOnlyMeta(['bank', 'bankAccountNo'])} />
          ) : null}
        </div>
      ) : (
        <DocMeta
          items={[
            ...(partySide
              ? [
                  {
                    key: partySide,
                    label: label(partySide),
                    value: text(partySide),
                    span: 2 as const,
                  },
                ]
              : []),
            ...readOnlyMeta(['bank', 'bankAccountNo']),
            ...ACCOUNTING_SWITCHES.filter(
              (name) => values[name] === 'true',
            ).map((name) => ({
              key: name,
              label: label(name),
              value: t('accountingPayment.view.yes'),
            })),
          ]}
        />
      )}
    </DocFold>
  );

  const remarksFold = (
    <DocFold
      key='remarks'
      view={!editing}
      empty={!values.remarks && !inWords}
      title={t('accountingPayment.remarksTitle')}
      summary={
        values.customRemarks === 'true'
          ? t('accountingPayment.fold.custom')
          : t('accountingPayment.fold.auto')
      }
      defaultOpen={values.customRemarks === 'true'}
      forceOpen={failedIn(['remarks'])}
    >
      {editing ? (
        <div className='grid gap-3.5'>
          <DocGrid>
            {cell('customRemarks', { span: 4, always: true })}
            {cell('remarks', { span: 4, always: true })}
          </DocGrid>
          {inWords ? (
            <p
              data-slot='in-words'
              className='text-[13px] text-muted-foreground'
            >
              {t('accountingPayment.inWords', { words: inWords })}
            </p>
          ) : null}
        </div>
      ) : (
        <p className='text-sm whitespace-pre-line'>{values.remarks}</p>
      )}
    </DocFold>
  );

  // ---- The lines: the allocation ----------------------------------------------------------------------------------------
  const allocationSection = transfer ? undefined : (
    <DocSection
      title={t('accountingPayment.allocationTitle')}
      count={references.length}
      action={
        editing ? (
          <Button
            type='button'
            variant='secondary'
            size='sm'
            disabled={!party}
            onClick={() => setTaking(true)}
            className='pointer-coarse:h-11'
          >
            <ListChecks data-icon='inline-start' />
            {t('accountingPayment.take')}
          </Button>
        ) : undefined
      }
    >
      {editing && !party ? (
        <p className='text-[13px] text-muted-foreground'>
          {t('accountingPayment.takeNeedsParty')}
        </p>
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
            openRowId={openRow}
            onOpenRowChange={setOpenRow}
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
    </DocSection>
  );

  // ---- The totals --------------------------------------------------------------------------------------------------------
  const shown = totalsShown({ transfer, paid, allocated, difference });
  const totalLines: DocTotalLine[] = [
    ...(transfer
      ? values.receivedAmount && amountOf(values.receivedAmount) !== paid
        ? [
            {
              key: 'received',
              label: label('receivedAmount'),
              value: money(values.receivedAmount),
            },
          ]
        : []
      : [
          ...(shown.allocated
            ? [
                {
                  key: 'allocated',
                  label: t('accountingPayment.summary.allocated'),
                  value: money(allocated),
                },
              ]
            : []),
          ...(unallocated > 0
            ? [
                {
                  key: 'unallocated',
                  label: (
                    <span className='grid'>
                      {t('accountingPayment.summary.unallocated')}
                      <span className='text-xs font-normal text-muted-foreground'>
                        {t(
                          values.partyType === 'supplier'
                            ? 'accountingPayment.summary.advanceSupplier'
                            : 'accountingPayment.summary.advanceCustomer',
                        )}
                      </span>
                    </span>
                  ),
                  value: money(unallocated),
                  tone: 'warning' as const,
                },
              ]
            : []),
        ]),
    ...(shown.difference
      ? [
          {
            key: 'difference',
            label: (
              <span className='grid font-bold'>
                {t('accountingPayment.summary.difference')}
                <span className='text-xs font-normal'>
                  {t('accountingPayment.summary.differenceShort')}
                </span>
              </span>
            ),
            value: money(difference),
            tone: 'danger' as const,
          },
        ]
      : []),
  ];
  // B17: an amount of a foreign currency carries its code, and the company's amount stands under it (`base_paid_amount`).
  const fromCurrency = values.paidFromAccountCurrency || COMPANY_CURRENCY;
  const foreignPaid = fromCurrency !== COMPANY_CURRENCY;
  if (foreignPaid && paid !== 0)
    totalLines.unshift({
      key: 'basePaid',
      // "Paid" is the debt cleared on a receipt: the words follow the kind, not the field's one title.
      label: t(`accounting.payFx.baseAmount.${kind}`),
      value: `${money(values.basePaidAmount ?? '')} ${COMPANY_CURRENCY}`,
    });
  const totalLabel = t(`accountingPayment.labels.paidAmount.${kind}`);
  const totals = (
    <DocTotals
      label={totalLabel}
      total={foreignPaid ? `${money(paid)} ${fromCurrency}` : money(paid)}
      tone={editing && difference !== 0 ? 'danger' : undefined}
      lines={totalLines}
      words={inWords || undefined}
    />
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
          if (row && line[3] === 'paymentTerm') setOpenRow(row.key);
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
  const kindPicker = editing ? (
    <DocKindPicker
      label={label('paymentType')}
      value={kind}
      options={PAYMENT_KINDS.map((value) => ({
        value,
        label: t(`accountingPayment.kinds.${value}`),
      }))}
      onChange={(next) => set('paymentType', next)}
    />
  ) : null;
  const partyToggle =
    editing && !transfer ? (
      <DocKindPicker
        label={label('partyType')}
        value={values.partyType === 'supplier' ? 'supplier' : 'customer'}
        options={[
          {
            value: 'customer',
            label: t('accountingPayment.partyKinds.customer'),
          },
          {
            value: 'supplier',
            label: t('accountingPayment.partyKinds.supplier'),
          },
        ]}
        onChange={(next) => set('partyType', next)}
      />
    ) : undefined;

  const top = editing ? (
    <div data-slot='payment-fields' className='grid min-w-0 gap-[18px]'>
      {kindPicker}
      <DocGrid>
        {transfer ? (
          <>
            {cell('paidFrom', { span: 2 })}
            {cell('paidTo', { span: 2 })}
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
            {cell('postingDate', { span: 2 })}
            {cell('modeOfPayment', { span: 2 })}
            {cell('costCenter', { span: 2 })}
            {cell('chequeNo', { always: true, span: 2 })}
            {cell('chequeDate', { always: true, span: 2 })}
          </>
        ) : (
          <>
            {cell('party', { span: 2, trailing: partyToggle })}
            {cell('postingDate', { span: 2 })}
            {moneySide ? cell(moneySide, { span: 2, always: true }) : null}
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
            {cell('modeOfPayment', { span: 2 })}
            {cell('costCenter', { span: 2 })}
            {cell('chequeNo', { always: true, span: 2 })}
            {cell('chequeDate', { always: true, span: 2 })}
          </>
        )}
      </DocGrid>
    </div>
  ) : (
    <div data-slot='payment-fields' className='min-w-0'>
      <DocView
        cancelled={
          status === 'cancelled'
            ? t('accountingPayment.view.cancelled')
            : undefined
        }
        meta={meta}
        afterApproval={
          <>
            {status === 'approved' && saved ? (
              <GainLossBlock
                number={saved.number}
                pending={
                  references.filter(
                    (row) => amountOf(row.values.exchangeGainLoss) !== 0,
                  ).length
                }
              />
            ) : null}
          </>
        }
      />
    </div>
  );

  const after = (
    <>
      {deductionsFold}
      {taxesFold}
      {accountingFold}
      {editing ? (
        <DimensionsFold
          dimensions={dimensions}
          hasProject={Boolean(byName.get('project'))}
          values={values}
          cell={(name, extra) => cell(name, { ...extra, always: true })}
          failed={(names) => names.some((name) => problems[name])}
        />
      ) : (
        <DimensionsRead
          values={values}
          voucherType={PAYMENT_TYPE}
          projectName={refs?.project?.[values.project ?? '']?.name}
        />
      )}
      {remarksFold}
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

  return (
    <>
      <DocumentFrame
        strip={strip}
        top={top}
        lines={allocationSection}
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

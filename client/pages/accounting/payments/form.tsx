import { moneyInWords } from '@erp2/accounting-calc';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert, Eraser, Info, ListChecks } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import type {
  CatalogRefs,
  DocumentTypeDescription,
} from '#components/document-list';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { TouchSwitch } from '#components/touch-switch';

import { CatalogFields } from '../../catalogs/fields.js';
import {
  formatAmount,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { LinesEditor } from '../../catalogs/lines-editor.js';
import type { CatalogConfig } from '../../catalogs/config.js';
import { today } from '../invoices/draft.js';
import { useAccountingControls } from '#components/accounting-document/frozen-controls';
import { frozenNotes } from '#components/accounting-document/frozen-notes';
import { allocateOldestFirst, amountOf, plain, referenceRow } from './calc.js';
import { usePaymentEngine, usePaymentSettings } from './engine.js';
import { Fold, Group } from './layout.js';
import {
  DEDUCTION_RULES,
  DEDUCTIONS_SPEC,
  PAYMENT_HEAD,
  PAYMENT_MONEY,
  PAYMENT_MORE,
  PAYMENT_PARTY,
  PAYMENT_REMARKS,
  PAYMENT_TAX_BLOCK,
  PAYMENT_TYPE,
  REFERENCE_RULES,
  REFERENCES_SPEC,
  TAX_RULES,
  taxesSpec,
} from './kinds.js';
import { describeFor } from './describe.js';
import {
  OutstandingDialog,
  type TakenDocuments,
} from './outstanding-dialog.js';

/**
 * The payment entry's form (docs/design/accounting-ui.md 6): the kind, who pays or is paid, the money, the allocation, the
 * deductions, the taxes and the words. It is the catalog form over one draft, as the invoice's is, with the engine
 * (`engine.ts`) between the person and the draft: every change works the figures out again.
 */

const MODULE = { module: 'accounting' } as const;

const placeOf = (config: CatalogConfig) => ({
  module: 'accounting' as const,
  key: config.key,
  name: 'accountingPaymentEntries',
  path: '/payment-entries',
});

const subset = (
  problems: Readonly<Record<string, string>>,
  prefix: string,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(problems).filter(([path]) => path.startsWith(prefix)),
  );

/** The three figures under the allocation: what was paid in, what is still free, and what is still wrong. */
export function AllocationSummary({
  values,
  language,
  canWriteOff,
  onWriteOff,
}: {
  readonly values: Readonly<Record<string, string>>;
  readonly language: string;
  readonly canWriteOff?: boolean;
  readonly onWriteOff?: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const difference = amountOf(values.differenceAmount);
  const unallocated = amountOf(values.unallocatedAmount);
  const money = (value: string | number) =>
    formatAmount(
      typeof value === 'number' ? plain(value) : value || '0',
      language,
    );
  return (
    <div data-slot='payment-allocation-summary' className='flex flex-col gap-2'>
      <dl className='ml-auto grid w-full max-w-sm grid-cols-[1fr_auto] gap-x-6 gap-y-1 rounded-lg border bg-muted/40 px-3 py-2.5 text-sm'>
        <dt className='text-muted-foreground'>
          {t('accountingPayment.summary.paid')}
        </dt>
        <dd data-total='paid' className='text-right tabular-nums'>
          {money(values.paidAmount ?? '')}
        </dd>
        <dt className='text-muted-foreground'>
          {t('accountingPayment.summary.allocated')}
        </dt>
        <dd data-total='allocated' className='text-right tabular-nums'>
          {money(values.totalAllocatedAmount ?? '')}
        </dd>
        <dt className='text-muted-foreground'>
          {t('accountingPayment.summary.unallocated')}
        </dt>
        <dd data-total='unallocated' className='text-right tabular-nums'>
          {money(unallocated)}
        </dd>
        <dt
          className={cn(
            'font-semibold',
            difference !== 0 && 'text-destructive',
          )}
        >
          {t('accountingPayment.summary.difference')}
        </dt>
        <dd
          data-total='difference'
          className={cn(
            'text-right font-semibold tabular-nums',
            difference !== 0 && 'text-destructive',
          )}
        >
          {money(difference)}
        </dd>
      </dl>
      {unallocated > 0 ? (
        <p
          data-slot='advance-note'
          className='ml-auto flex max-w-sm items-start gap-1.5 text-right text-[13px] text-muted-foreground'
        >
          <Info aria-hidden className='mt-0.5 size-3.5 shrink-0' />
          {t(
            values.partyType === 'supplier'
              ? 'accountingPayment.summary.advanceSupplier'
              : 'accountingPayment.summary.advanceCustomer',
            { amount: money(unallocated) },
          )}
        </p>
      ) : null}
      {difference !== 0 ? (
        <div
          role='status'
          data-slot='difference-note'
          className='ml-auto flex max-w-sm flex-col items-end gap-1.5 text-right text-[13px] text-destructive'
        >
          <span className='flex items-start gap-1.5'>
            <CircleAlert aria-hidden className='mt-0.5 size-3.5 shrink-0' />
            {t('accountingPayment.summary.differenceNote', {
              amount: money(Math.abs(difference)),
            })}
          </span>
          {onWriteOff ? (
            <Button
              type='button'
              variant='outline'
              size='sm'
              disabled={!canWriteOff}
              onClick={onWriteOff}
              className='pointer-coarse:min-h-11'
            >
              <Eraser aria-hidden />
              {t('accountingPayment.summary.writeOff')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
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
  /** The saved payment, for the figures only the server works out. */
  readonly saved?: Readonly<Record<string, unknown>>;
}

export function PaymentFields({
  description: described,
  draft,
  onChange,
  problems = {},
  refs,
  idPrefix,
  autoFocus,
  saved,
}: PaymentFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const { settings, company } = usePaymentSettings();
  const engine = usePaymentEngine({ draft, onChange, settings, company });
  const edit = onChange ? engine.change : undefined;
  const values = draft.values;
  const kind = values.paymentType || 'receive';
  const description = useMemo(
    () => describeFor(described, kind, t),
    [described, kind, t],
  );
  const referencesLine = description.lines.find(
    (line) => line.key === 'references',
  );
  const deductionsLine = description.lines.find(
    (line) => line.key === 'deductions',
  );
  const taxesLine = description.lines.find((line) => line.key === 'taxes');
  const controls = useAccountingControls();
  const party = Boolean(values.partyType && values.party);
  const transfer = kind === 'internalTransfer';
  const [taking, setTaking] = useState(false);
  const [writeOffNote, setWriteOffNote] = useState<'noAccount'>();

  // "Cho sửa ngày hạch toán": the date starts as today and is locked until the person turns this on (as the invoice's is); a
  // saved draft on another day starts with it on.
  const [unlocked, setUnlocked] = useState(
    () => Boolean(values.postingDate) && values.postingDate !== today(),
  );
  const head: CatalogConfig =
    onChange && !unlocked
      ? { ...PAYMENT_HEAD, readOnlyWhen: { postingDate: {} } }
      : PAYMENT_HEAD;

  // The number each allocation row shows in place of its id.
  const [numbers, setNumbers] = useState<Readonly<Record<string, string>>>({});
  const wanted = (draft.lines.references ?? [])
    .map((row) => `${row.values.referenceDoctype}:${row.values.referenceName}`)
    .filter((key) => !key.endsWith(':') && !(key.split(':')[1] in numbers))
    .join(',');
  const recordOf = engine.record;
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    for (const key of new Set(wanted.split(','))) {
      const [type, id] = key.split(':');
      void recordOf(type, id).then((found) => {
        if (!live) return;
        const number = typeof found?.number === 'string' ? found.number : '';
        setNumbers((held) => ({ ...held, [id]: number }));
      });
    }
    return () => {
      live = false;
    };
  }, [wanted, recordOf]);

  const withNumbers = (rows: readonly LineDraft[]): LineDraft[] =>
    rows.map((row) => ({
      ...row,
      values: {
        ...row.values,
        documentNumber: numbers[row.values.referenceName ?? ''] ?? '',
      },
    }));
  const withoutNumbers = (rows: readonly LineDraft[]): LineDraft[] =>
    rows.map((row) => {
      const { documentNumber: _unused, ...rest } = row.values;
      void _unused;
      return { ...row, values: rest };
    });

  function take({ documents, spread }: TakenDocuments): void {
    const paid = amountOf(values.paidAmount);
    const owed = documents.reduce((sum, item) => sum + item.outstanding, 0);
    // With no amount typed yet the payment is what the documents owe.
    const amount = paid > 0 ? paid : Math.abs(owed);
    const share = spread
      ? allocateOldestFirst(documents, amount)
      : new Map(documents.map((item) => [item.id, 0] as const));
    const rows = documents.map((item, index) =>
      referenceRow(
        item,
        share.get(item.id) ?? 0,
        kind,
        `new-line-taken-${item.id}-${index}`,
      ),
    );
    engine.commit({
      ...draft,
      values: { ...draft.values, paidAmount: plain(amount) },
      lines: { ...draft.lines, references: rows },
    });
    setTaking(false);
  }

  function writeOff(): void {
    const account = (company.writeOffAccount as string | undefined) ?? '';
    if (!account) {
      setWriteOffNote('noAccount');
      return;
    }
    setWriteOffNote(undefined);
    const difference = amountOf(values.differenceAmount);
    const row: LineDraft = {
      key: `new-line-write-off-${(draft.lines.deductions ?? []).length}`,
      values: {
        account,
        costCenter:
          values.costCenter ||
          ((company.costCenter as string | undefined) ?? ''),
        amount: plain(difference),
        description: t('accountingPayment.summary.writeOffText'),
      },
    };
    engine.commit({
      ...draft,
      lines: {
        ...draft.lines,
        deductions: [...(draft.lines.deductions ?? []), row],
      },
    });
  }

  const hasDeductions = (draft.lines.deductions ?? []).length > 0;
  const hasTaxes = (draft.lines.taxes ?? []).length > 0;
  const failed = (config: CatalogConfig): boolean =>
    config.form
      .flatMap((group) => group.rows.flat())
      .some((name) => Boolean(problems[name]));
  const bankTyped =
    values.paidFromAccountType === 'bank' ||
    values.paidToAccountType === 'bank';

  const refusalText = engine.refusal
    ? t(`accountingPayment.calcRefusal.${engine.refusal.code}`, {
        defaultValue: t('accountingPayment.calcRefusal.default'),
        row: engine.refusal.row === null ? '' : engine.refusal.row + 1,
      })
    : undefined;

  const printed = amountOf(values.paidAmount);
  const inWords = printed !== 0 ? moneyInWords(Math.abs(printed), 'VND') : '';
  const readOnlyShown = (['bank', 'bankAccountNo'] as const).filter(
    (name) => values[name],
  );

  // The account fields offer only the types that belong on that side (payment_entry.js `set_query`): the money side is cash or bank,
  // the party's side is a receivable account for a customer and a payable one for a supplier.
  const partyAccountType =
    values.partyType === 'supplier' ? 'payable' : 'receivable';
  const pickQuery = {
    paidFrom: {
      accountType:
        kind === 'receive' ? partyAccountType : 'cash,bank',
    },
    paidTo: {
      accountType:
        kind === 'pay' ? partyAccountType : 'cash,bank',
    },
  };
  const fields = (
    config: CatalogConfig,
    id: string,
    focus?: string,
  ): ReactElement => (
    <CatalogFields
      place={placeOf(config)}
      config={config}
      description={description}
      draft={draft}
      onChange={edit}
      problems={problems}
      refs={refs}
      mode='edit'
      idPrefix={`${idPrefix}-${id}`}
      autoFocus={focus}
      pickQuery={pickQuery}
      notes={frozenNotes(values.postingDate, controls)}
    />
  );

  return (
    <div data-slot='payment-fields' className='flex min-w-0 flex-col gap-5'>
      {refusalText ? (
        <Alert variant='destructive' data-slot='calc-refusal'>
          <CircleAlert />
          <AlertTitle>{refusalText}</AlertTitle>
        </Alert>
      ) : null}

      {fields(head, 'head', autoFocus)}
      {onChange ? (
        <div className='-mt-2 flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1'>
          <TouchSwitch
            id={`${idPrefix}-date-switch`}
            ariaLabel={t('accountingPayment.dateSwitch')}
            checked={unlocked}
            onCheckedChange={(next) => {
              setUnlocked(next);
              // Locked again: the date is today (as the invoice's is).
              if (!next && edit)
                edit({
                  ...draft,
                  values: { ...draft.values, postingDate: today() },
                });
            }}
            label={t('accountingPayment.dateSwitch')}
          />
          <span className='text-[13px] text-muted-foreground'>
            {t('accountingPayment.dateSwitchHint')}
          </span>
        </div>
      ) : null}

      {transfer ? null : (
        <Group
          slot='payment-party'
          title={t(
            kind === 'pay'
              ? 'accountingPayment.partyTitle.pay'
              : 'accountingPayment.partyTitle.receive',
          )}
          hint={onChange ? t(`accountingPayment.partyHint.${kind}`) : undefined}
        >
          {fields(PAYMENT_PARTY, 'party')}
        </Group>
      )}

      <Group
        slot='payment-money'
        title={t(`accountingPayment.moneyTitle.${kind}`)}
        hint={onChange ? t(`accountingPayment.moneyHint.${kind}`) : undefined}
      >
        {fields(PAYMENT_MONEY, 'money')}
        {bankTyped ? (
          <p
            data-slot='bank-note'
            className='-mt-2 flex items-start gap-1.5 text-[13px] text-muted-foreground'
          >
            <Info aria-hidden className='mt-0.5 size-3.5 shrink-0' />
            {t('accountingPayment.bankNote')}
          </p>
        ) : null}
        {readOnlyShown.length ? (
          <dl className='grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2'>
            {readOnlyShown.map((name) => (
              <div key={name} className='flex min-w-0 flex-col'>
                <dt className='text-[13px] text-muted-foreground'>
                  {t(`accountingPayment.shown.${name}`)}
                </dt>
                <dd className='break-words whitespace-pre-line'>
                  {values[name]}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
      </Group>

      {transfer ? null : (
        <Group
          slot='payment-allocation'
          title={t('accountingPayment.allocationTitle')}
          hint={
            onChange ? t(`accountingPayment.allocationHint.${kind}`) : undefined
          }
          action={
            onChange ? (
              <Button
                type='button'
                variant='outline'
                disabled={!party}
                onClick={() => setTaking(true)}
                className='pointer-coarse:min-h-11'
              >
                <ListChecks aria-hidden />
                {t('accountingPayment.take')}
              </Button>
            ) : undefined
          }
        >
          {referencesLine ? (
            <LinesEditor
              spec={REFERENCES_SPEC}
              place={MODULE}
              catalog={PAYMENT_TYPE}
              line={referencesLine}
              rows={withNumbers(draft.lines.references ?? [])}
              onChange={
                edit
                  ? (next) =>
                      edit({
                        ...draft,
                        lines: {
                          ...draft.lines,
                          references: withoutNumbers(next),
                        },
                      })
                  : undefined
              }
              problems={subset(problems, 'lines.references.')}
              refs={refs}
              rules={REFERENCE_RULES}
              parent={values}
            />
          ) : null}
          {onChange && !party ? (
            <p className='text-[13px] text-muted-foreground'>
              {t('accountingPayment.takeNeedsParty')}
            </p>
          ) : null}
          {(draft.lines.references ?? []).length === 0 && party ? (
            <p
              data-slot='no-allocation'
              className='text-[13px] text-muted-foreground'
            >
              {t('accountingPayment.noAllocation')}
            </p>
          ) : null}
          <AllocationSummary
            values={values}
            language={i18n.language}
            canWriteOff={Boolean(onChange)}
            onWriteOff={onChange ? writeOff : undefined}
          />
          {writeOffNote ? (
            <p role='alert' className='text-right text-[13px] text-destructive'>
              {t('accountingPayment.summary.noWriteOffAccount')}{' '}
              <Link
                to='/accounting/settings'
                className='font-medium underline underline-offset-4'
              >
                {t('accountingPayment.summary.openSettings')}
              </Link>
            </p>
          ) : null}
        </Group>
      )}

      {transfer ? (
        <div className='flex flex-col gap-1.5'>
          <AllocationSummary
            values={values}
            language={i18n.language}
            canWriteOff={false}
          />
        </div>
      ) : null}

      <Fold
        slot='payment-deductions'
        title={t('accountingPayment.deductionsTitle')}
        hint={t(
          `accountingPayment.deductionsHint.${kind === 'internalTransfer' ? 'transfer' : 'party'}`,
        )}
        open={
          hasDeductions ||
          Boolean(
            subset(problems, 'lines.deductions.')[
              Object.keys(problems).find((p) =>
                p.startsWith('lines.deductions.'),
              ) ?? ''
            ],
          )
        }
      >
        {deductionsLine ? (
          <LinesEditor
            spec={DEDUCTIONS_SPEC}
            place={MODULE}
            catalog={PAYMENT_TYPE}
            line={deductionsLine}
            rows={draft.lines.deductions ?? []}
            onChange={
              edit
                ? (next) => {
                    // A new row starts with the company's bank charges account and cost centre (the usual deduction is the
                    // bank's fee), so the person types the amount and nothing else.
                    const had = new Set(
                      (draft.lines.deductions ?? []).map((row) => row.key),
                    );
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
            problems={subset(problems, 'lines.deductions.')}
            refs={refs}
            rules={DEDUCTION_RULES}
            parent={values}
          />
        ) : null}
      </Fold>

      {values.partyType ? (
        <Fold
          slot='payment-taxes'
          title={t('accountingPayment.taxesTitle')}
          hint={t('accountingPayment.taxesHint')}
          open={
            hasTaxes ||
            failed(PAYMENT_TAX_BLOCK) ||
            Object.keys(problems).some((path) =>
              path.startsWith('lines.taxes.'),
            )
          }
        >
          {fields(PAYMENT_TAX_BLOCK, 'tax')}
          {taxesLine ? (
            <LinesEditor
              spec={taxesSpec()}
              place={MODULE}
              catalog={PAYMENT_TYPE}
              line={taxesLine}
              rows={draft.lines.taxes ?? []}
              onChange={
                edit
                  ? (next) =>
                      edit({ ...draft, lines: { ...draft.lines, taxes: next } })
                  : undefined
              }
              problems={subset(problems, 'lines.taxes.')}
              refs={refs}
              rules={TAX_RULES}
              parent={values}
            />
          ) : null}
        </Fold>
      ) : null}

      <Group
        slot='payment-remarks'
        title={t('accountingPayment.remarksTitle')}
        hint={onChange ? t('accountingPayment.remarksHint') : undefined}
      >
        {fields(PAYMENT_REMARKS, 'remarks')}
        {inWords ? (
          <p data-slot='in-words' className='text-[13px] text-muted-foreground'>
            {t('accountingPayment.inWords', { words: inWords })}
          </p>
        ) : null}
        {saved?.title ? null : null}
      </Group>

      {fields(PAYMENT_MORE, 'more')}

      {taking ? (
        <OutstandingDialog
          open
          partyType={values.partyType ?? ''}
          party={values.party ?? ''}
          partyName={values.partyName ?? ''}
          paymentType={kind}
          hasAmount={amountOf(values.paidAmount) > 0}
          onClose={() => setTaking(false)}
          onTake={take}
        />
      ) : null}
    </div>
  );
}

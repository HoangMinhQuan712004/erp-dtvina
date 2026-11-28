import { useTranslation } from '@nocobase/i18n/client';
import { ChevronDown } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { cn } from 'cn';

import type {
  CatalogRefs,
  DocumentTypeDescription,
} from '#components/document-list';
import { useListData } from '#hooks/use-list-data';

import { useAccountingControls } from '#components/accounting-document/frozen-controls';
import { frozenNotes } from '#components/accounting-document/frozen-notes';
import { CatalogFields } from '../../catalogs/fields.js';
import type { CatalogDraft } from '../../catalogs/form-model.js';
import { LinesEditor } from '../../catalogs/lines-editor.js';
import type { CatalogPlace } from '../../catalogs/modules.js';
import {
  DEFAULT_ACCOUNT_BY_TYPE,
  JOURNAL_BILL,
  JOURNAL_HEAD,
  JOURNAL_KEY,
  JOURNAL_LINE_RULES,
  JOURNAL_REMARK,
} from './config.js';
import { JournalFillBar } from './fill-bar.js';
import { JOURNAL_LINES_SPEC, totalsOf } from './lines-spec.js';

/** The module's tone and where a link goes: the journal entry is an accounting document. */
const JOURNAL_PLACE: Pick<CatalogPlace, 'module'> = {
  module: 'accounting',
};

const BILL_FIELDS = ['billNo', 'billDate', 'dueDate'] as const;

/** The default cash and bank accounts of the company; the person may not read the company, then there are none. */
function useCompanyAccounts(): Record<string, string> {
  const read = useListData<{ data: Record<string, string | null> }>(
    'accounting/company',
  );
  const company = read.data?.data;
  const result: Record<string, string> = {};
  if (company)
    for (const key of Object.values(DEFAULT_ACCOUNT_BY_TYPE)) {
      const value = company[key];
      if (value) result[key] = value;
    }
  return result;
}

function useMoney(): (value: number) => string {
  const { i18n } = useTranslation();
  const format = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 6,
  });
  return (value) => format.format(value);
}

/** Total debit, total credit and their difference, always on screen under the lines (accounting-ui.md 7.1). */
export function JournalTotals({
  rows,
  error,
}: {
  readonly rows: CatalogDraft['lines'][string];
  /** The server's refusal of the balance, shown with the figures it is about. */
  readonly error?: string;
}): ReactElement {
  const { t } = useTranslation();
  const money = useMoney();
  const totals = totalsOf(rows);
  const level = totals.difference === 0;
  const cell = (label: string, value: string, bad = false) => (
    <div className='flex min-w-0 flex-col'>
      <dt className='text-[13px] leading-5 text-muted-foreground'>{label}</dt>
      <dd
        className={cn(
          'text-sm font-medium break-words tabular-nums',
          bad && 'text-destructive',
        )}
      >
        {value}
      </dd>
    </div>
  );
  return (
    <div className='flex flex-col gap-1.5'>
      <dl
        data-slot='journal-totals'
        data-level={level ? 'true' : 'false'}
        className='grid grid-cols-3 gap-3 rounded-lg border bg-muted/40 px-3 py-2'
      >
        {cell(t('accountingDocument.lines.totalDebit'), money(totals.debit))}
        {cell(t('accountingDocument.lines.totalCredit'), money(totals.credit))}
        {cell(
          t('accountingDocument.lines.difference'),
          money(totals.difference),
          !level,
        )}
      </dl>
      {error ? (
        <p
          role='alert'
          data-field='difference'
          aria-invalid='true'
          className='text-[13px] text-destructive'
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

export interface JournalFieldsProps {
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  /** Left out, the entry reads only. */
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems?: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  readonly autoFocus?: string;
  readonly recordId?: string;
}

/**
 * The journal entry's form: the head, the lines with their totals, the bill fields folded away, then the remarks
 * (docs/design/accounting-ui.md 7.1). It is the catalog form three times over one draft, with the line table between.
 */
export function JournalFields({
  description,
  draft,
  onChange,
  problems = {},
  refs,
  idPrefix,
  autoFocus,
  recordId,
}: JournalFieldsProps): ReactElement {
  const { t } = useTranslation();
  const accounts = useCompanyAccounts();
  const controls = useAccountingControls();
  const line = description.lines.find((item) => item.key === 'accounts');
  const rows = draft.lines.accounts ?? [];
  const billFilled = BILL_FIELDS.some((name) => draft.values[name]);
  const billFailed = BILL_FIELDS.some((name) => problems[name]);
  const [billOpen, setBillOpen] = useState(false);
  const showBill = billOpen || billFilled || billFailed;

  /** What a change of the type of entry does to the rest: the opening flag, and the company's account on a bank entry. */
  function change(next: CatalogDraft): void {
    if (!onChange) return;
    const before = draft.values.voucherType;
    const now = next.values.voucherType;
    if (now === before) return onChange(next);
    const values: Record<string, string> = { ...next.values };
    if (now === 'openingEntry') values.isOpening = 'true';
    else if (before === 'openingEntry') values.isOpening = 'false';
    let lines = next.lines;
    const key = now ? DEFAULT_ACCOUNT_BY_TYPE[now] : undefined;
    const account = key ? accounts[key] : undefined;
    if (
      account &&
      (next.lines.accounts ?? []).every((row) =>
        Object.values(row.values).every((value) => !value.trim()),
      )
    )
      lines = {
        ...lines,
        accounts: [
          {
            key: `new-line-default-${now}`,
            values: {
              account,
              accountType: now === 'bankEntry' ? 'bank' : 'cash',
              reportType: 'balanceSheet',
            },
          },
        ],
      };
    onChange({ values, lines });
  }

  return (
    <div data-slot='journal-fields' className='flex min-w-0 flex-col gap-5'>
      <CatalogFields
        place={{
          module: 'accounting',
          key: JOURNAL_HEAD.key,
          name: 'accountingJournalEntries',
          path: '/journal-entries',
        }}
        config={JOURNAL_HEAD}
        description={description}
        draft={draft}
        onChange={onChange ? change : undefined}
        problems={problems}
        refs={refs}
        mode='edit'
        idPrefix={`${idPrefix}-head`}
        autoFocus={autoFocus}
        recordId={recordId}
        notes={frozenNotes(draft.values.postingDate, controls)}
      />
      {line ? (
        <section
          data-slot='journal-lines'
          className='flex min-w-0 flex-col gap-3'
        >
          {onChange ? (
            <JournalFillBar
              voucherType={draft.values.voucherType ?? ''}
              writeOffBasedOn={draft.values.writeOffBasedOn ?? ''}
              writeOffAmount={draft.values.writeOffAmount ?? ''}
              rows={rows}
              onRows={(next) =>
                onChange({
                  ...draft,
                  lines: { ...draft.lines, accounts: next },
                })
              }
            />
          ) : null}
          <LinesEditor
            spec={JOURNAL_LINES_SPEC}
            place={JOURNAL_PLACE}
            catalog={JOURNAL_KEY}
            line={line}
            rows={rows}
            onChange={
              onChange
                ? (next) =>
                    onChange({
                      ...draft,
                      lines: { ...draft.lines, accounts: next },
                    })
                : undefined
            }
            problems={Object.fromEntries(
              Object.entries(problems).filter(([path]) =>
                path.startsWith('lines.accounts.'),
              ),
            )}
            refs={refs}
            rules={JOURNAL_LINE_RULES}
            parent={draft.values}
          />
          <JournalTotals rows={rows} error={problems.difference} />
        </section>
      ) : null}
      <section
        data-slot='journal-bill'
        className='flex min-w-0 flex-col gap-3 border-t pt-5'
      >
        <button
          type='button'
          aria-expanded={showBill}
          onClick={() => setBillOpen(!showBill)}
          className='flex min-h-9 cursor-pointer items-center gap-2 self-start text-[13px] font-semibold pointer-coarse:min-h-11'
        >
          <ChevronDown
            aria-hidden
            className={cn(
              'size-4 transition-transform',
              !showBill && '-rotate-90',
            )}
          />
          {t('accountingDocument.lines.billSection')}
        </button>
        {showBill ? (
          <CatalogFields
            place={{
              module: 'accounting',
              key: JOURNAL_BILL.key,
              name: 'accountingJournalEntries',
              path: '/journal-entries',
            }}
            config={JOURNAL_BILL}
            description={description}
            draft={draft}
            onChange={onChange}
            problems={problems}
            refs={refs}
            mode='edit'
            idPrefix={`${idPrefix}-bill`}
          />
        ) : null}
      </section>
      <div className='border-t pt-5'>
        <CatalogFields
          place={{
            module: 'accounting',
            key: JOURNAL_REMARK.key,
            name: 'accountingJournalEntries',
            path: '/journal-entries',
          }}
          config={JOURNAL_REMARK}
          description={description}
          draft={draft}
          onChange={onChange}
          problems={problems}
          refs={refs}
          mode='edit'
          idPrefix={`${idPrefix}-remark`}
        />
      </div>
    </div>
  );
}

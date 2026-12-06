import {
  allowCellDetails,
  AllowUpdateBar,
} from '#components/accounting-document/allow-on-submit';
import { useAllowOnSubmit } from '#components/accounting-document/allow-on-submit-context';
import { AllowRow } from '#components/accounting-document/allow-row';
import { moneyInWords } from '@erp2/accounting-calc';
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Plus, Zap } from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import { useAccountingControls } from '#components/accounting-document/frozen-controls';
import { frozenNotes } from '#components/accounting-document/frozen-notes';
import { DatePicker } from '#components/date-picker';
import {
  FigureRow,
  PropertyGroup,
  ReadRow,
} from '#components/record-frame/groups';
import {
  DocBar,
  DocErrorStrip,
  DocField,
  DocKindPicker,
  DocLines,
  DocSection,
  DocSwitchField,
  DocView,
  DocumentFrame,
  focusDocField,
  type DocDetail,
  type DocError,
  type DocLineColumn,
  type DocMetaItem,
  useOpenRowControl,
} from '#components/document-form';
import type {
  CatalogRefs,
  DescribedField,
  DocumentTypeDescription,
} from '#components/document-list';
import { Button } from '#components/ui/button';
import { DocCurrencyProvider } from '#hooks/doc-currency';
import { COMPANY_CURRENCY } from '#hooks/use-currencies';
import { useRateLocked } from '#hooks/use-rate-lock';
import { useLatest } from '#hooks/use-latest';
import { useListData } from '#hooks/use-list-data';
import { NumberCell } from '../invoices/number-cell.js';

import { holds } from '../../catalogs/conditions.js';
import {
  fieldShown,
  formatAmount,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { DocControl } from '../payments/doc-control.js';
import { readValue } from '../payments/read-value.js';
import { DimensionValueName } from '../dimensions/dimension-value-name.js';
import { useDimensions } from '../dimensions/use-dimensions.js';
import { today } from '../invoices/draft.js';
import { useLinkTitles, useReferenceTitles } from '../line-title.js';
import {
  DEFAULT_ACCOUNT_BY_TYPE,
  JOURNAL_HEAD,
  JOURNAL_KEY,
  JOURNAL_LINE_RULES,
} from './config.js';
import { useJournalFill } from './fill-bar.js';
import { useTemplateFill } from './template-fill.js';
import {
  asksOutstanding,
  REFERENCE_CHOICES,
  withOutstanding,
  withReferenceType,
  type ReferenceOutstanding,
} from './reference-fill.js';
import { ReferencePicker } from './reference-picker.js';
import {
  amountOf,
  JOURNAL_LINES_SPEC,
  startOf,
  totalsOf,
} from './lines-spec.js';
import { MAIN_KINDS } from './placement.js';

/**
 * The journal entry on the shared document frame (docs/design/accounting-ui.md, "Làm lại 2", job D): the kind picker and one
 * grid of fields at the head, the table of accounts with its Nợ and Có, the balance block in the right column (a strip under
 * the lines when the pane is narrower), and the rarely used fields in one fold. The same component draws the entry in view (no
 * `onChange`): meta, the lines, the balance, "Sửa sau khi duyệt" in place. Every stage-1 field of so-va-thanh-toan.md 4.1 and
 * 4.2 has a place in `placement.ts`; a test counts them.
 */

const PARTY_OF: Readonly<Record<string, string>> = {
  receivable: 'customer',
  payable: 'supplier',
};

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

export interface JournalBarProps {
  /** "Lưu nháp" */
  readonly onSave: () => void;
  readonly busy?: boolean;
  readonly edited: number;
  readonly onDiscard?: () => void;
  /** The page already binds Ctrl S (a record page does). */
  readonly pageSaves?: boolean;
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
  /** The save bar at the foot (a form only). */
  readonly bar?: JournalBarProps;
  /** The record's status: a cancelled one says so at the head of the view. */
  readonly status?: string;
  /** "Nhập nhanh" (a new entry only). */
  readonly onQuick?: () => void;
  /** What stands under the head of the view (the entries this one reverses or is reversed by). */
  readonly related?: readonly DocMetaItem[];
}

export function JournalFields({
  description,
  draft,
  onChange,
  problems = {},
  refs,
  idPrefix,
  autoFocus,
  bar,
  status,
  onQuick,
  related,
}: JournalFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const { active: dimensions, enabled: dimensionsOn } = useDimensions();
  const allow = useAllowOnSubmit();
  const api = useApiClient();
  const rateLocked = useRateLocked();
  const language = i18n.language;
  const accounts = useCompanyAccounts();
  const controls = useAccountingControls();
  const editing = Boolean(onChange);
  const values = draft.values;
  const rows = useMemo(() => draft.lines.accounts ?? [], [draft.lines]);
  const kind = values.voucherType || 'journalEntry';
  const [otherOpen, setOtherOpen] = useState(
    () => !(MAIN_KINDS as readonly string[]).includes(kind),
  );
  const pickerValue =
    otherOpen || !(MAIN_KINDS as readonly string[]).includes(kind)
      ? 'other'
      : kind;
  // Held outside the form: choosing a line or moving the panel does not draw the form (doc-lines.tsx, `OpenRowControl`).
  const openRow = useOpenRowControl();
  // The newest draft, for the one answer that arrives after the render that asked (the account the person picked).
  const latestRef = useRef(draft);
  useEffect(() => {
    latestRef.current = draft;
  });
  // A row that was not drawn again (`cellDeps` below) answers a click with the handlers of an older render: they read the
  // draft the last change made, whatever the render they were made in.
  const draftNow = useLatest(draft);
  // The row whose party cell opens by itself once the account has told what it is for.
  const [partyRow, setPartyRow] = useState<string | null>(null);

  const byName = useMemo(
    () => new Map(description.fields.map((field) => [field.name, field])),
    [description],
  );
  const lineFields = useMemo(
    () =>
      description.lines.find((line) => line.key === 'accounts')?.fields ?? [],
    [description],
  );
  const lineField = (name: string): DescribedField | undefined =>
    lineFields.find((field) => field.name === name);
  // ERPNext's User Remark and Remark are named for what they hold here: the box the user types is "Diễn giải", the one the
  // server writes until "Diễn giải tự nhập" is on is "Diễn giải tự động" (owner's coordinator, wave 4a).
  const titleOf = (name: string, title: string): string =>
    name === 'userRemark'
      ? t('accountingJournal.userRemarkLabel')
      : name === 'remark'
        ? t('accountingJournal.remarkLabel')
        : t(title);
  const label = (name: string): string => {
    const field = byName.get(name);
    return field ? titleOf(name, field.title) : name;
  };
  const lineLabel = (name: string): string => {
    const field = lineField(name);
    return field ? t(field.title) : name;
  };
  const notes = frozenNotes(values.postingDate, controls) ?? {};
  const money = (value: number | string): string =>
    formatAmount(String(value || 0), language);

  // ---- Changes ---------------------------------------------------------------------------------------------------------
  /** What a change of the type of entry does to the rest: the opening flag, and the company's account on a bank entry. */
  const commit = (next: CatalogDraft): void => {
    if (!onChange) return;
    const before = draftNow().values.voucherType;
    const now = next.values.voucherType;
    if (now === before) return onChange(next);
    const nextValues: Record<string, string> = { ...next.values };
    if (now === 'openingEntry') nextValues.isOpening = 'true';
    else if (before === 'openingEntry') nextValues.isOpening = '';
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
    onChange({ values: nextValues, lines });
  };

  const set = (name: string, value: string): void =>
    commit({
      ...draftNow(),
      values: { ...draftNow().values, [name]: value },
    });
  const setRows = (next: readonly LineDraft[], from = draftNow()): void =>
    commit({ ...from, lines: { ...from.lines, accounts: next } });
  const patchRow = (
    key: string,
    change: (
      values: Readonly<Record<string, string>>,
    ) => Record<string, string>,
    from = draftNow(),
  ): void =>
    setRows(
      (from.lines.accounts ?? []).map((row) =>
        row.key === key ? { ...row, values: change(row.values) } : row,
      ),
      from,
    );

  /** A line is a debit or a credit, never both: typing one side empties the other (journal_entry.py). */
  const setCell = (row: LineDraft, name: string, value: string): void =>
    patchRow(row.key, (held) => {
      const next =
        name === 'referenceType'
          ? withReferenceType(held, value)
          : { ...held, [name]: value };
      return JOURNAL_LINES_SPEC.afterChange?.(name, next, { index: 0 }) ?? next;
    });

  /**
   * Choosing the voucher a line refers to (`journal_entry.js`, `reference_name`): when the line does not yet hold the amount the
   * voucher would put there, the amount it still owes, the side, the party and the due date are read and written in.
   */
  const pickReference = (row: LineDraft, id: string): void => {
    setCell(row, 'referenceName', id);
    const held = row.values;
    if (!id || !asksOutstanding({ ...held, referenceName: id })) return;
    const query: Record<string, string> = {
      type: held.referenceType ?? '',
      id,
    };
    if (held.account) query.account = held.account;
    if (held.party) query.party = held.party;
    api
      .request<{ data: ReferenceOutstanding | null }>({
        path: 'accounting/journalEntries/referenceOutstanding',
        query,
      })
      .then(({ data }) => {
        if (!data) return;
        const newest = latestRef.current;
        const found = (newest.lines.accounts ?? []).find(
          (item) => item.key === row.key,
        );
        if (found?.values.referenceName !== id) return;
        patchRow(row.key, (now) => withOutstanding(now, data), newest);
      })
      .catch(() => undefined);
  };

  /** The rows whose rate the day has none of (`ACCOUNTING_FX_RATE_MISSING`), by key. */
  const [rateMissing, setRateMissing] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const fillRate = (key: string, code: string, account: string): void => {
    void api
      .request<{ data: { rate: number | string } }>({
        path: 'accounting/exchangeRate',
        query: {
          from: code,
          to: COMPANY_CURRENCY,
          date: latestRef.current.values.postingDate ?? today(),
          forType: JOURNAL_KEY,
        },
      })
      .then((got) => Number(got.data.rate) || 0)
      .catch(() => 0)
      .then((rate) => {
        const newest = latestRef.current;
        const found = (newest.lines.accounts ?? []).find(
          (item) => item.key === key,
        );
        if (found?.values.account !== account) return;
        setRateMissing((held) => {
          const next = new Set(held);
          if (rate) next.delete(key);
          else next.add(key);
          return next;
        });
        patchRow(
          key,
          (held) => ({ ...held, exchangeRate: rate ? String(rate) : '' }),
          newest,
        );
      });
  };

  /** What the account is for decides who the line is about, and whether it needs a cost centre. */
  const pickAccount = (row: LineDraft, id: string): void => {
    if (!id) {
      patchRow(row.key, (held) => ({
        ...held,
        account: '',
        accountType: '',
        reportType: '',
        partyType: '',
        party: '',
      }));
      return;
    }
    setCell(row, 'account', id);
    api
      .request<{ data: Record<string, unknown> }>({
        path: `documents/account/records/${encodeURIComponent(id)}`,
      })
      .then((answer) => {
        const newest = latestRef.current;
        const found = (newest.lines.accounts ?? []).find(
          (item) => item.key === row.key,
        );
        if (found?.values.account !== id) return;
        const apply = JOURNAL_LINES_SPEC.fetchOnPick?.account?.apply;
        if (!apply) return;
        patchRow(row.key, (held) => apply(answer.data, { ...held }), newest);
        // B17 (`journal_entry.js` `set_exchange_rate`): an account in another currency takes the rate of the entry's day; the person may
        // type over it. A day with no rate leaves the cell empty and the cell says so.
        const code =
          typeof answer.data.accountCurrency === 'string'
            ? answer.data.accountCurrency
            : '';
        if (code && code !== COMPANY_CURRENCY) void fillRate(row.key, code, id);
        const type =
          typeof answer.data.accountType === 'string'
            ? answer.data.accountType
            : '';
        if (PARTY_OF[type]) setPartyRow(row.key);
      })
      .catch(() => undefined);
  };

  // The party cell of a receivable or payable account opens by itself: that is the next thing the line needs.
  useEffect(() => {
    if (!partyRow) return;
    const handle = requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>(
          `[data-doc-row="${CSS.escape(partyRow)}"] [data-journal-party] button, [data-doc-row="${CSS.escape(partyRow)}"] [data-journal-party] input`,
        )
        ?.click();
      setPartyRow(null);
    });
    return () => cancelAnimationFrame(handle);
  }, [partyRow, rows]);

  const addRow = (start: Record<string, string> = {}): string => {
    const key = `new-line-${Date.now()}-${rows.length}`;
    setRows([...rows, { key, values: start }]);
    return key;
  };

  /** "Thêm dòng cân": a line that carries the difference on the side that is short, the cursor in its account. */
  const balance = (): void => {
    // As journal_entry.py get_balance does: the difference goes on the last line that has no amount yet (its account is
    // kept), and a line is added only when there is none.
    const blank = [...rows]
      .reverse()
      .find(
        (row) =>
          amountOf(row.values.debitInAccountCurrency) === 0 &&
          amountOf(row.values.creditInAccountCurrency) === 0,
      );
    const start = startOf(rows);
    let key: string;
    if (blank) {
      key = blank.key;
      patchRow(key, (held) => ({
        ...held,
        debitInAccountCurrency: '',
        creditInAccountCurrency: '',
        ...start,
      }));
    } else key = addRow(start);
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>(
            `[data-doc-row="${CSS.escape(key)}"] [role="combobox"], [data-doc-row="${CSS.escape(key)}"] button`,
          )
          ?.focus(),
      ),
    );
  };

  const needed = (name: string): boolean => {
    const field = byName.get(name);
    return (
      Boolean(field?.required) ||
      holds(JOURNAL_HEAD.mandatory?.[name], { values })
    );
  };

  /** One field of the grid: label, star, control, error. `null` while its rule hides it. */
  const cell = (
    name: string,
    options: {
      readonly span?: 1 | 2 | 4;
      readonly always?: boolean;
      readonly money?: boolean;
    } = {},
  ): ReactElement | null => {
    const field = byName.get(name);
    if (!field) return null;
    if (!options.always && !fieldShown(JOURNAL_HEAD, name, values)) return null;
    const text = titleOf(name, field.title);
    const id = fieldId(idPrefix, name);
    const locked = holds(
      name === 'remark'
        ? { field: 'customRemark', filled: false }
        : JOURNAL_HEAD.readOnlyWhen?.[name],
      { values },
    );
    const required = needed(name);
    const error = problems[name];
    if (field.type === 'boolean')
      return (
        <DocSwitchField
          key={name}
          name={name}
          span={options.span}
          label={text}
          checked={values[name] === 'true'}
          disabled={locked}
          onCheckedChange={(next) => set(name, next ? 'true' : '')}
        />
      );
    const control =
      name === 'postingDate' ? (
        <DatePicker
          id={id}
          label={text}
          value={values.postingDate ?? ''}
          onChange={(next) => set('postingDate', next)}
          clearable={false}
          // ERPNext's journal entry has no set_posting_time: posting_date is an ordinary editable Date (journal_entry.json), so no padlock.
          className={cn(
            error && 'border-destructive ring-3 ring-destructive/20',
          )}
        />
      ) : (
        <div className='min-w-0 [&>*]:max-w-full'>
          <DocControl
            docType={JOURNAL_KEY}
            field={field}
            id={id}
            label={text}
            value={values[name] ?? ''}
            onChange={(next) => set(name, next)}
            head={values}
            refs={refs}
            invalid={Boolean(error)}
            describedBy={error ? `${id}-error` : undefined}
            disabled={locked}
            clearable={!required}
            money={options.money}
            autoFocus={autoFocus === name}
            className='w-full min-w-0'
          />
        </div>
      );
    return (
      <DocField
        key={name}
        name={name}
        label={text}
        required={required}
        error={error}
        hint={name === 'postingDate' ? notes.postingDate : undefined}
        span={options.span}
        htmlFor={id}
      >
        {control}
      </DocField>
    );
  };

  // ---- The lines ---------------------------------------------------------------------------------------------------------
  const { debit, credit } = totalsOf(rows, !editing);
  const fill = useJournalFill({
    voucherType: kind,
    writeOffBasedOn: values.writeOffBasedOn ?? '',
    writeOffAmount: values.writeOffAmount ?? '',
    onRows: setRows,
  });
  // "Từ mẫu": a template's kind, flag and rows, over what the entry holds (taken at once, as ERPNext does).
  const template = useTemplateFill({ draft, onApply: commit });
  const [column, setColumn] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!column || typeof ResizeObserver === 'undefined') return;
    const measure = (): void => setWidth(column.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(column);
    return () => observer.disconnect();
  }, [column]);
  // Beside the balance column the table has 20rem less than the pane: a table that cannot fit is drawn as cards.
  const layout: 'table' | 'card' =
    width === 0 || width >= 700 ? 'table' : 'card';

  // A saved entry no line of which names a party (cash and bank lines) reads without that column at all.
  const showParty =
    editing ||
    rows.some((row) => Boolean(row.values.party && row.values.partyType));
  const columns = useMemo<readonly DocLineColumn[]>(
    () => [
      {
        key: 'account',
        header: t('accountingJournal.columns.account'),
        role: 'name',
        width: 'minmax(13rem,2fr)',
      },
      ...(showParty
        ? [
            {
              key: 'party',
              header: t('accountingJournal.columns.party'),
              role: 'text' as const,
              width: 'minmax(8rem,1fr)',
              // In a card the party has a row of its own, and only on a line whose account takes one.
              card: 'full' as const,
            },
          ]
        : []),
      {
        key: 'debit',
        header: t('accountingJournal.columns.debit'),
        role: 'rate',
        width: editing ? '9rem' : 'minmax(7.5rem,max-content)',
        card: 'pair',
      },
      {
        key: 'credit',
        header: t('accountingJournal.columns.credit'),
        role: 'rate',
        width: editing ? '9rem' : 'minmax(7.5rem,max-content)',
        card: 'pair',
      },
    ],
    [t, editing, showParty],
  );

  // The panel's head names a line by its account; an account picked on a draft is not in the entry's answer, so it is read.
  const accountTitle = useLinkTitles(
    refs,
    rows.map((row) => ({
      field: lineField('account'),
      value: row.values.account,
    })),
  );
  // The reference of a line is stored as an id; the sub-line and the panel say its number ("TS-2026-00168 Máy tiện").
  const referenceTitle = useReferenceTitles(
    rows.map((row) => ({
      type: row.values.referenceType,
      value: row.values.referenceName,
    })),
  );
  const accountName = (row: LineDraft): string => {
    const id = row.values.account;
    if (!id) return '';
    const known = refs?.account?.[id];
    return known?.name ?? '';
  };
  /** "33882 Tài khoản tạm đầu kỳ": each account the server names in `againstAccount` with its number, when the page knows it. */
  const againstText = (text: string): string =>
    text
      .split(', ')
      .filter(Boolean)
      .map((part) => {
        const known = Object.values(refs?.account ?? {}).find(
          (item) => item.name === part,
        );
        return known?.number ? `${known.number} ${part}` : part;
      })
      .join(', ');
  const accountNumber = (row: LineDraft): string => {
    const id = row.values.account;
    return id ? (refs?.account?.[id]?.number ?? '') : '';
  };
  // The answer of a journal names its accounts but not its parties: a party of a saved line is read by its own record, once.
  const [partyNames, setPartyNames] = useState<
    Readonly<Record<string, string>>
  >({});
  const wanted = useMemo(
    () =>
      editing
        ? []
        : [
            ...new Set(
              rows.flatMap((row) => {
                const type = row.values.partyType;
                const id = row.values.party;
                return type && id && !refs?.[type]?.[id]?.name
                  ? [`${type}:${id}`]
                  : [];
              }),
            ),
          ],
    [editing, rows, refs],
  );
  useEffect(() => {
    const missing = wanted.filter((key) => partyNames[key] === undefined);
    if (!missing.length) return;
    let live = true;
    void Promise.all(
      missing.map(async (key) => {
        const [type, id] = key.split(':') as [string, string];
        const name = await api
          .request<{ data: { name?: unknown } }>({
            path: `documents/${type}/records/${encodeURIComponent(id)}`,
          })
          .then((got) =>
            typeof got.data.name === 'string' ? got.data.name : '',
          )
          .catch(() => '');
        return [key, name] as const;
      }),
    ).then((found) => {
      if (live)
        setPartyNames((now) => ({ ...now, ...Object.fromEntries(found) }));
    });
    return () => {
      live = false;
    };
  }, [api, wanted, partyNames]);
  const partyName = (row: LineDraft): string => {
    const type = row.values.partyType;
    const id = row.values.party;
    return type && id
      ? (refs?.[type]?.[id]?.name ?? partyNames[`${type}:${id}`] ?? '')
      : '';
  };
  const takesParty = (row: LineDraft): boolean =>
    holds(JOURNAL_LINE_RULES.depends?.party, { values: row.values }, true);
  const lineNeeded = (row: LineDraft, name: string): boolean =>
    Boolean(lineField(name)?.required) ||
    holds(JOURNAL_LINE_RULES.mandatory?.[name], {
      values: row.values,
      parent: values,
    });

  const rowErrors: Record<string, string> = {};
  rows.forEach((row, index) => {
    const prefix = `lines.accounts.${index}.`;
    const text = Object.entries(problems)
      .filter(([path]) => path.startsWith(prefix))
      .map(([path, message]) => {
        const name = path.slice(prefix.length);
        return lineField(name) ? `${lineLabel(name)}: ${message}` : message;
      })
      .join(' ');
    if (text) rowErrors[row.key] = text;
  });

  const renderCell = (
    row: LineDraft,
    column: DocLineColumn,
    index: number,
    layoutNow: 'table' | 'card',
  ): ReactNode => {
    const v = row.values;
    const bare = layoutNow === 'table';
    const invalid = (name: string): boolean =>
      Boolean(problems[`lines.accounts.${index}.${name}`]);
    if (column.key === 'account') {
      const field = lineField('account');
      if (!editing || !field)
        return (
          <span className='min-w-0 break-words'>
            {accountNumber(row) ? (
              <b className='font-semibold tabular-nums'>
                {accountNumber(row)}{' '}
              </b>
            ) : null}
            <span className='font-semibold'>{accountName(row) || '…'}</span>
          </span>
        );
      return (
        <DocControl
          docType={JOURNAL_KEY}
          field={field}
          line='accounts'
          id={fieldId(idPrefix, `accounts-${index}-account`)}
          label={`${t('accountingJournal.columns.account')} ${index + 1}`}
          value={v.account ?? ''}
          onChange={(next) => pickAccount(row, next)}
          head={v}
          refs={refs}
          invalid={invalid('account')}
          clearable={false}
          bare={bare}
        />
      );
    }
    if (column.key === 'party') {
      if (!takesParty(row))
        return layoutNow === 'card' ? null : (
          <span className='text-[13px] font-normal text-muted-foreground'>
            {editing ? t('accountingJournal.partyNone') : ''}
          </span>
        );
      const field = lineField('party');
      if (!editing || !field)
        return (
          <span className='w-full min-w-0 text-left break-words'>
            {partyName(row)}
          </span>
        );
      return (
        <div data-journal-party className='w-full min-w-0'>
          <DocControl
            docType={JOURNAL_KEY}
            field={field}
            line='accounts'
            id={fieldId(idPrefix, `accounts-${index}-party`)}
            label={`${t('accountingJournal.columns.party')} ${index + 1}`}
            value={v.party ?? ''}
            onChange={(next) => setCell(row, 'party', next)}
            head={v}
            refs={refs}
            invalid={invalid('party')}
            bare={bare}
          />
        </div>
      );
    }
    const name =
      column.key === 'debit'
        ? 'debitInAccountCurrency'
        : 'creditInAccountCurrency';
    const header = t(`accountingJournal.columns.${column.key}`);
    if (!editing) {
      // A line the server made in the company's currency only (the exchange gain or loss) holds its amount in `debit` / `credit`.
      const shown =
        amountOf(v[name]) !== 0
          ? v[name]
          : v[column.key === 'debit' ? 'debit' : 'credit'];
      // A card that is read draws no Nợ or Có for a line that has nothing on that side (an empty field is not drawn); the wide table
      // keeps its empty cell.
      if (layoutNow === 'card' && amountOf(shown) === 0) return null;
      return (
        <span className='font-semibold tabular-nums'>
          {amountOf(shown) === 0 ? '' : money(shown ?? '')}
        </span>
      );
    }
    const field = lineField(name);
    if (!field) return null;
    return (
      <div data-part={name} className='w-full min-w-0'>
        <DocCurrencyProvider currency={foreignCode(row)}>
          <DocControl
            docType={JOURNAL_KEY}
            field={field}
            line='accounts'
            id={fieldId(idPrefix, `accounts-${index}-${name}`)}
            label={`${header} ${index + 1}`}
            value={v[name] ?? ''}
            onChange={(next) => setCell(row, name, next)}
            head={v}
            invalid={invalid(name)}
            money
          />
        </DocCurrencyProvider>
      </div>
    );
  };

  /** The code of a line's currency when it is not the company's: the amount boxes name it, the rate cell shows. */
  const foreignCode = (row: LineDraft): string | undefined =>
    row.values.accountCurrency &&
    row.values.accountCurrency !== COMPANY_CURRENCY
      ? row.values.accountCurrency
      : undefined;

  /** What a line has besides its columns (`doc-line-details.tsx` picks the sub-line, the panel or nothing). */
  const details = (row: LineDraft, index: number): DocDetail[] => {
    const v = row.values;
    const found: DocDetail[] = [];
    const readOnly = (name: string, text: ReactNode): void => {
      if (!text) return;
      found.push({
        key: name,
        label:
          name === 'againstAccount'
            ? t('accountingJournal.againstShort')
            : lineLabel(name),
        kind: 'info',
        value: text,
      });
    };
    const typed = (name: string, span?: 1 | 2 | 4): ReactElement | null => {
      const field = lineField(name);
      if (!field) return null;
      if (!holds(JOURNAL_LINE_RULES.depends?.[name], { values: v }, true))
        return null;
      const id = fieldId(idPrefix, `accounts-${index}-${name}`);
      const locked = holds(JOURNAL_LINE_RULES.readOnly?.[name], { values: v });
      const error = problems[`lines.accounts.${index}.${name}`];
      if (name === 'referenceName')
        return (
          <DocField
            key={name}
            label={t(field.title)}
            required={lineNeeded(row, name)}
            error={error}
            span={span}
            htmlFor={id}
          >
            <ReferencePicker
              id={id}
              label={t(field.title)}
              type={v.referenceType ?? ''}
              account={v.account ?? ''}
              party={v.party ?? ''}
              costCenter={v.costCenter ?? ''}
              value={v.referenceName ?? ''}
              invalid={Boolean(error)}
              describedBy={error ? `${id}-error` : undefined}
              onChange={(next) => pickReference(row, next)}
            />
          </DocField>
        );
      // Orders are not made yet: a line cannot name one, so the list of types leaves them out.
      const shown =
        name === 'referenceType' && field.options
          ? {
              ...field,
              options: field.options.filter((option) =>
                REFERENCE_CHOICES.includes(option.value),
              ),
            }
          : field;
      return (
        <DocField
          key={name}
          label={t(field.title)}
          required={lineNeeded(row, name)}
          error={error}
          span={span}
          htmlFor={id}
        >
          <DocControl
            docType={JOURNAL_KEY}
            field={shown}
            line='accounts'
            id={id}
            label={t(field.title)}
            value={v[name] ?? ''}
            onChange={(next) => setCell(row, name, next)}
            head={v}
            refs={refs}
            invalid={Boolean(error)}
            disabled={locked}
            clearable={!lineNeeded(row, name)}
          />
        </DocField>
      );
    };
    const dateText = (value: string | undefined): string => {
      const match = /^(\d{4})-(\d{2})-(\d{2})/u.exec(value ?? '');
      return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
    };
    const read = (name: string): ReactNode =>
      readValue(lineField(name), v[name] ?? '', refs, t);
    const code = foreignCode(row);
    if (editing) {
      const rateId = fieldId(idPrefix, `accounts-${index}-exchangeRate`);
      const rateNode: ReactElement | null = code ? (
        <DocField
          key='exchangeRate'
          label={lineLabel('exchangeRate')}
          sub={t('accounting.invoiceFx.rateSub', {
            from: code,
            to: COMPANY_CURRENCY,
          })}
          error={
            problems[`lines.accounts.${index}.exchangeRate`] ??
            (rateMissing.has(row.key)
              ? t('docs.errors.ACCOUNTING_FX_RATE_MISSING')
              : undefined)
          }
          htmlFor={rateId}
        >
          <NumberCell
            id={rateId}
            value={v.exchangeRate ?? ''}
            onChange={(next) => setCell(row, 'exchangeRate', next)}
            unit='number'
            label={lineLabel('exchangeRate')}
            invalid={Boolean(problems[`lines.accounts.${index}.exchangeRate`])}
            readOnly={rateLocked}
            className='pointer-coarse:h-11'
          />
        </DocField>
      ) : null;
      if (rateNode)
        found.push({
          key: 'exchangeRate',
          label: lineLabel('exchangeRate'),
          kind: 'edit',
          node: rateNode,
        });
      const add = (name: string, span?: 1 | 2 | 4): void => {
        const node = typed(name, span);
        if (node)
          found.push({
            key: name,
            label: lineField(name) ? t(lineField(name)!.title) : name,
            kind: 'edit',
            node,
          });
      };
      add('partyType');
      add('costCenter');
      for (const item of dimensions) add(item.fieldname);
      // The project follows the company's setting for the dimensions beside it; a line that holds one still shows it.
      if (dimensionsOn || v.project) add('project');
      add('bankAccount');
      add('referenceType');
      add('referenceName');
      add('referenceDueDate');
      add('isAdvance');
      add('userRemark', 2);
      readOnly('accountType', v.accountType ? String(v.accountType) : '');
      readOnly('againstAccount', againstText(v.againstAccount ?? ''));
      return found;
    }
    const pairs: [string, ReactNode][] = [
      ['partyType', takesParty(row) ? read('partyType') : ''],
      ['costCenter', read('costCenter')],
      ...dimensions.map((item): [string, ReactNode] => [
        item.fieldname,
        <DimensionValueName
          key={item.fieldname}
          fieldname={item.fieldname}
          voucherType={JOURNAL_KEY}
          value={v[item.fieldname] ?? ''}
        />,
      ]),
      ['project', read('project')],
      ['bankAccount', read('bankAccount')],
      ['referenceType', read('referenceType')],
      ['referenceName', referenceTitle(v.referenceType, v.referenceName)],
      ['referenceDueDate', dateText(v.referenceDueDate)],
      ['isAdvance', v.isAdvance === 'yes' ? read('isAdvance') : ''],
      ['userRemark', v.userRemark ?? ''],
      ['againstAccount', againstText(v.againstAccount ?? '')],
    ];
    if (code && amountOf(v.exchangeRate))
      pairs.unshift([
        'exchangeRate',
        `1 ${code} = ${money(v.exchangeRate ?? '')} ${COMPANY_CURRENCY}`,
      ]);
    // On an approved entry the line's cost centre is an input (`journal_entry_account.cost_center` is `allow_on_submit`):
    // a person who may change the entry gets it in the panel; one who may not reads it as text.
    const editable = allow?.spec.lines.accounts?.some(
      (item) => item.key === 'costCenter',
    );
    for (const [name, text] of pairs)
      if (!(editable && name === 'costCenter')) readOnly(name, text);
    if (editable)
      found.push(
        ...allowCellDetails(
          allow,
          'accounts',
          { id: row.key, values: row.values },
          lineLabel,
          read,
        ),
      );
    return found;
  };

  const kindOptions = (
    description.fields.find((field) => field.name === 'voucherType')?.options ??
    []
  ).filter(
    (option) => !(MAIN_KINDS as readonly string[]).includes(option.value),
  );

  // ---- The head ----------------------------------------------------------------------------------------------------------
  const allKinds = (
    description.fields.find((field) => field.name === 'voucherType')?.options ??
    []
  ).map((option) => ({ ...option }));
  const picker = editing ? (
    <div className='grid min-w-0 gap-2.5'>
      {/* From 40rem of pane the five main kinds are a segmented control and the rest sit under "Khác"; under it all
          eighteen are one select (as ERPNext's `voucher_type`), because the control is wider than a phone. */}
      <div
        data-slot='journal-kind-select'
        className='max-w-sm @min-[40rem]/doc:hidden'
      >
        <DocControl
          docType={JOURNAL_KEY}
          field={{
            ...(byName.get('voucherType') as DescribedField),
            options: allKinds,
          }}
          id={fieldId(idPrefix, 'voucherType-select')}
          label={label('voucherType')}
          value={kind}
          onChange={(next) => next && set('voucherType', next)}
          head={values}
          clearable={false}
        />
      </div>
      <div className='hidden @min-[40rem]/doc:grid'>
        <DocKindPicker
          label={label('voucherType')}
          value={pickerValue}
          options={[
            ...MAIN_KINDS.map((value) => ({
              value: value,
              label: t(`accountingJournal.kinds.${value}`),
            })),
            { value: 'other', label: t('accountingJournal.kindsOther') },
          ]}
          onChange={(next) => {
            if (next === 'other') setOtherOpen(true);
            else {
              setOtherOpen(false);
              set('voucherType', next);
            }
          }}
        />
      </div>
      {pickerValue === 'other' ? (
        <div className='hidden max-w-sm @min-[40rem]/doc:block'>
          <DocControl
            docType={JOURNAL_KEY}
            field={{
              ...(byName.get('voucherType') as DescribedField),
              options: kindOptions,
            }}
            id={fieldId(idPrefix, 'voucherType')}
            label={t('accountingJournal.kindsOtherLabel')}
            value={(MAIN_KINDS as readonly string[]).includes(kind) ? '' : kind}
            onChange={(next) => next && set('voucherType', next)}
            head={values}
            clearable={false}
          />
        </div>
      ) : null}
    </div>
  ) : null;

  const bank = kind === 'bankEntry';
  const chequeHeld = Boolean(
    values.chequeNo ||
    values.chequeDate ||
    problems.chequeNo ||
    problems.chequeDate,
  );
  // The required row of a draft (record-layout.md, 4c.2: a required field is never in anything folded): the kind, the posting
  // date, and the entry's one sentence of purpose ("Diễn giải", the entry's main content) in a wide box under them.
  const top = editing ? (
    <div
      data-slot='journal-fields'
      className='grid min-w-0 gap-3'
    >
      <div data-slot='required-row' className='grid min-w-0 gap-3'>
        {picker}
        <div className='flex flex-wrap items-start gap-x-4 gap-y-3 [&>*]:min-w-0 [&_label]:whitespace-nowrap'>
          <div className='w-full @min-[30rem]/doc:w-44'>
            {cell('postingDate')}
          </div>
          <div className='w-full @min-[40rem]/doc:max-w-[40rem] @min-[40rem]/doc:min-w-[16rem] @min-[40rem]/doc:flex-1 @min-[40rem]/doc:basis-[16rem]'>
            {cell('userRemark', { always: true })}
          </div>
        </div>
      </div>
    </div>
  ) : (
    <div data-slot='journal-fields' className='min-w-0'>
      <DocView
        facts
        cancelled={
          status === 'cancelled'
            ? t('accountingJournal.view.cancelled')
            : undefined
        }
        meta={[...viewMeta(), ...(related ?? [])]}
      />
    </div>
  );

  /** One fact of the entry, as text. */
  function text(name: string): ReactNode {
    return readValue(byName.get(name), values[name] ?? '', refs, t);
  }
  function dateText(value: string | undefined): string {
    const match = /^(\d{4})-(\d{2})-(\d{2})/u.exec(value ?? '');
    return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
  }
  /** The facts line of the entry in view (rule 3): the kind and the day. The rest stands in the property column. */
  function viewMeta(): DocMetaItem[] {
    return [
      {
        key: 'kind',
        label: label('voucherType'),
        value: text('voucherType'),
        strong: true,
      },
      {
        key: 'date',
        label: label('postingDate'),
        value: dateText(values.postingDate),
      },
    ];
  }

  // ---- The property column (rules 10-16, 24): titled groups, no fold. A field ERPNext lets a person change after approval
  // (`allow_on_submit`) stands in its group as a dashed box while empty (`AllowRow`); every other fact is a plain row.
  const allowKeys = new Set((allow?.spec.head ?? []).map((item) => item.key));
  /** A switch that is off says nothing in a view (rule 18). */
  const readItem = (name: string): DocMetaItem | undefined => {
    const raw = values[name];
    if (!raw || raw === 'false' || allowKeys.has(name)) return undefined;
    return {
      key: name,
      label: label(name),
      value:
        raw === 'true'
          ? t('accountingJournal.view.yes')
          : name.endsWith('Date')
            ? dateText(raw)
            : (text(name) ?? raw),
      span: name === 'userRemark' || name === 'remark' ? (4 as const) : undefined,
    };
  };
  const rowsOf = (names: readonly string[]): ReactNode =>
    names.map((name) => {
      const item = readItem(name);
      return item ? (
        <ReadRow
          key={name}
          name={name}
          label={item.label}
          long={item.span === 4}
        >
          {item.value}
        </ReadRow>
      ) : null;
    });
  const allowRows = (): ReactNode =>
    (allow?.spec.head ?? []).map((item) => (
      <AllowRow key={item.key} name={item.key} read={() => text(item.key)} />
    ));
  const ACCOUNTING_FIELDS = [
    'modeOfPayment',
    'chequeNo',
    'chequeDate',
    'writeOffBasedOn',
    'writeOffAmount',
  ] as const;
  const OTHER_FIELDS = [
    'billNo',
    'billDate',
    'dueDate',
    'isOpening',
    'isSystemGenerated',
  ] as const;
  const accountingShown = (name: string): boolean =>
    (name === 'chequeNo' || name === 'chequeDate'
      ? bank || chequeHeld || Boolean(values[name])
      : true) && fieldShown(JOURNAL_HEAD, name, values);
  const accountingGroup = (
    <PropertyGroup
      key='accounting'
      title={t('accountingJournal.groupAccounting')}
      empty={
        editing
          ? !ACCOUNTING_FIELDS.some(accountingShown)
          : !ACCOUNTING_FIELDS.some((name) => readItem(name))
      }
    >
      {editing
        ? ACCOUNTING_FIELDS.filter(accountingShown).map((name) =>
            cell(name, { always: true, money: name === 'writeOffAmount' }),
          )
        : rowsOf(ACCOUNTING_FIELDS)}
    </PropertyGroup>
  );
  const otherGroup = (
    <PropertyGroup
      key='other'
      title={t('accountingJournal.groupOther')}
      empty={
        !editing &&
        !allow &&
        !OTHER_FIELDS.some((name) => readItem(name)) &&
        !(values.customRemark === 'true' && values.remark)
      }
    >
      {editing ? (
        <>
          {cell('payToRecdFrom', { always: true })}
          {cell('customRemark', { always: true })}
          {/* The remark is written by the server until "Diễn giải tự nhập" is on; a locked box drawn like an input
              broke rule 32, so it reads as a locked row until the owner of the entry may type it. */}
          {values.customRemark === 'true'
            ? cell('remark', { always: true })
            : rowsOf(['remark'])}
          {cell('billNo', { always: true })}
          {cell('billDate', { always: true })}
          {cell('dueDate', { always: true })}
          {cell('isOpening', { always: true })}
          {/* The view names the reversed entry as a link in the facts line, so only a draft reads it here (rule 17). */}
          {values.reversalOf || values.isSystemGenerated === 'true'
            ? rowsOf(['reversalOf', 'isSystemGenerated'])
            : null}
        </>
      ) : (
        <>
          {rowsOf(['remark'])}
          {rowsOf(OTHER_FIELDS)}
          {allowRows()}
        </>
      )}
    </PropertyGroup>
  );
  const groups = (
    <>
      {accountingGroup}
      {otherGroup}
    </>
  );

  // ---- The lines section ---------------------------------------------------------------------------------------------------
  const linesSection = (
    <DocSection
      title={t('accountingJournal.linesTitle')}
      count={rows.length}
      action={
        editing ? (
          <>
            {template.button}
            {fill.button}
            {onQuick ? (
              <Button
                type='button'
                variant='secondary'
                size='sm'
                data-action='journal-quick'
                onClick={onQuick}
                className='pointer-coarse:h-11'
              >
                <Zap data-icon='inline-start' />
                {t('accountingDocument.journal.quick.menu')}
              </Button>
            ) : null}
          </>
        ) : undefined
      }
    >
      <div ref={setColumn} data-slot='journal-lines' className='min-w-0'>
        <DocLines<LineDraft & { readonly id: string }>
          mode={editing ? 'edit' : 'view'}
          rows={rows.map((row) => ({ ...row, id: row.key }))}
          columns={columns}
          layout={editing ? layout : undefined}
          renderCell={(row, column, index, shape) =>
            renderCell(row, column, index, shape)
          }
          renderDetails={(row, index) => details(row, index)}
          onDiscardRow={(row) => allow?.discardRow('accounts', row.id)}
          detailsLocked={Boolean(allow) && !allow?.canUpdate}
          // Everything the cells and the strip read besides the row, so adding a line, or typing in the head, does not
          // redraw the old rows. JOURNAL_LINE_RULES has no `parent` condition, so the head's values are not among them.
          cellDeps={[
            t,
            language,
            lineFields,
            refs,
            referenceTitle,
            partyNames,
            dimensions,
            dimensionsOn,
            rateLocked,
            rateMissing,
            allow,
            idPrefix,
            editing,
          ]}
          addLabel={editing ? t('accountingJournal.addLine') : undefined}
          onAdd={editing ? () => addRow(startOf(rows)) : undefined}
          onRemove={
            editing
              ? (row) => setRows(rows.filter((item) => item.key !== row.id))
              : undefined
          }
          rowErrors={rowErrors}
          openControl={openRow}
          rowLabel={(row, index) =>
            accountName(row) ||
            t('accountingJournal.rowLabel', { number: index + 1 })
          }
          rowTitle={(row) =>
            accountTitle(lineField('account'), row.values.account)
          }
        />
      </div>
    </DocSection>
  );

  // ---- The balance ---------------------------------------------------------------------------------------------------------
  const words =
    debit !== 0 && debit === credit
      ? moneyInWords(Math.abs(debit), 'VND')
      : undefined;
  // "Tiền" (rules 10, 11, 17): the one place the two sides and their gap stand. Balanced it says "Cân" in green; unbalanced the gap
  // is red with its amount (the figure ERPNext's `difference` field holds); "Thêm dòng cân" is the same action as before.
  const gapNow = Math.round((debit - credit) * 1e6) / 1e6;
  const sums = debit !== 0 || credit !== 0;
  const totals = (
    <div id='doc-totals' data-slot='doc-totals'>
      <PropertyGroup title={t('accountingJournal.groupMoney')}>
        <FigureRow
          name='debit'
          label={t('doc.balance.debit')}
          value={money(debit)}
        />
        <FigureRow
          name='credit'
          label={t('doc.balance.credit')}
          value={money(credit)}
        />
        {sums ? (
          <FigureRow
            big
            name='difference'
            label={t('doc.balance.difference')}
            value={gapNow === 0 ? t('doc.balance.balanced') : money(Math.abs(gapNow))}
            tone={gapNow === 0 ? 'ok' : 'danger'}
          />
        ) : null}
        {sums && gapNow !== 0 ? (
          <p className='text-[12px] leading-5 text-muted-foreground'>
            {t(gapNow > 0 ? 'doc.balance.debitOver' : 'doc.balance.creditOver')}{' '}
            {t('doc.balance.mustBalance')}
          </p>
        ) : null}
        {problems.difference ? (
          <p
            role='alert'
            data-field='difference'
            aria-invalid='true'
            className='text-[13px] leading-5 text-destructive'
          >
            {problems.difference}
          </p>
        ) : null}
        {editing && sums && gapNow !== 0 ? (
          <Button
            type='button'
            variant='secondary'
            size='sm'
            data-action='add-balancing-line'
            className='justify-self-start pointer-coarse:h-11'
            onClick={balance}
          >
            <Plus data-icon='inline-start' />
            {t('doc.balance.add', { amount: money(Math.abs(gapNow)) })}
          </Button>
        ) : null}
        {words ?? (!editing ? values.totalAmountInWords : undefined) ? (
          <p
            data-slot='doc-totals-words'
            className='text-[12px] leading-5 text-muted-foreground'
          >
            {t('doc.totals.words', {
              words: words ?? values.totalAmountInWords,
            })}
          </p>
        ) : null}
      </PropertyGroup>
    </div>
  );

  // ---- The errors of a refused save, as links ------------------------------------------------------------------------------------
  const errors: DocError[] = Object.entries(problems).map(([path, message]) => {
    const line = /^lines\.accounts\.(\d+)\.(.+)$/u.exec(path);
    if (line) {
      const row = rows[Number(line[1])];
      return {
        field: row?.key ?? path,
        label: t('accountingJournal.errors.rows', {
          row: Number(line[1]) + 1,
          field: lineField(line[2]) ? lineLabel(line[2]) : line[2],
          message,
        }),
        reveal: () => {
          if (
            row &&
            ![
              'account',
              'party',
              'debitInAccountCurrency',
              'creditInAccountCurrency',
            ].includes(line[2])
          )
            openRow.set(row.key);
        },
      };
    }
    return {
      field: path,
      label: `${byName.has(path) ? label(path) : t('doc.balance.difference')}: ${message}`,
      reveal: () => {
        if (
          ['userRemark', 'remark', 'billNo', 'billDate', 'dueDate'].includes(
            path,
          )
        )
          return;
      },
    };
  });
  const strip = editing ? <DocErrorStrip errors={errors} /> : null;

  const difference = Math.round((debit - credit) * 1e6) / 1e6;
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
      total={
        rows.length > 0
          ? {
              label:
                difference === 0
                  ? t('doc.balance.both')
                  : t('doc.balance.difference'),
              value: money(difference === 0 ? debit : Math.abs(difference)),
              onClick: () =>
                document
                  .getElementById('doc-totals')
                  ?.scrollIntoView?.({ behavior: 'smooth', block: 'center' }),
            }
          : undefined
      }
      primary={{
        label: t('accountingJournal.save'),
        shortcut: 'Ctrl S',
        onSelect: bar.onSave,
      }}
    />
  ) : undefined;

  return (
    <DocumentFrame
      strip={strip}
      top={top}
      lines={linesSection}
      totals={totals}
      totalsWide
      placement='page'
      after={groups}
      bar={barNode ?? <AllowUpdateBar />}
    />
  );
}

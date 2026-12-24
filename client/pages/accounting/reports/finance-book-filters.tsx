import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useState } from 'react';

import { useFeatureOff } from '#lib/features';

import {
  FilterChip,
  type ReportFilter,
} from '#components/accounting-report/filter-bar';
import {
  SelectField,
  SwitchFilter,
} from '#components/accounting-report/filters';

/**
 * The finance book filter of the accounting reports (B17; `general_ledger.js`, `trial_balance.js`, `financial_statements.js`,
 * `accounts_receivable.js`, `day_book.js`, `customer_ledger_summary.js`): the book a report reads, and "Gồm bút toán sổ mặc định"
 * (`include_default_book_entries`, on unless it is turned off). A book picked while the switch is on is refused by the server with
 * `ACCOUNTING_REPORT_FINANCE_BOOK_DEFAULT`, which the screen shows at the filter (`FinanceBookNotice`).
 */
export interface FinanceBookFilters {
  /** The id of the book, or empty for every entry. */
  readonly financeBook: string;
  /** On unless the URL says `includeDefaultBookEntries=0` (ERPNext's checkbox starts ticked). */
  readonly includeDefaultBookEntries: boolean;
}

export const NO_FINANCE_BOOK: FinanceBookFilters = {
  financeBook: '',
  includeDefaultBookEntries: true,
};

export function readFinanceBook(params: URLSearchParams): FinanceBookFilters {
  return {
    financeBook: params.get('financeBook') ?? '',
    includeDefaultBookEntries: params.get('includeDefaultBookEntries') !== '0',
  };
}

/**
 * The request's parameters: the book when one is picked, and the switch only when it is off (the server's default is on). A switch is
 * sent with the book only, as it means nothing without one.
 */
export function financeBookQuery(
  filters: FinanceBookFilters,
): Record<string, string> {
  if (!filters.financeBook) return {};
  return {
    financeBook: filters.financeBook,
    ...(filters.includeDefaultBookEntries
      ? {}
      : { includeDefaultBookEntries: 'false' }),
  };
}

/** Writes the two to a URL: the book as it is, the switch only when off. */
export function writeFinanceBook(
  params: URLSearchParams,
  patch: Partial<FinanceBookFilters>,
): void {
  if ('financeBook' in patch) {
    if (patch.financeBook) params.set('financeBook', patch.financeBook);
    else {
      params.delete('financeBook');
      params.delete('includeDefaultBookEntries');
    }
  }
  if ('includeDefaultBookEntries' in patch) {
    if (patch.includeDefaultBookEntries)
      params.delete('includeDefaultBookEntries');
    else params.set('includeDefaultBookEntries', '0');
  }
}

/** The names a screen's `update` must treat as a finance book setting (not as a plain string filter). */
export const FINANCE_BOOK_NAMES = [
  'financeBook',
  'includeDefaultBookEntries',
] as const;

interface Book {
  readonly id: string;
  readonly name: string;
}

/** The books of the catalog, read once for the panel's choice. */
function useBooks(): readonly Book[] {
  const api = useApiClient();
  const [books, setBooks] = useState<readonly Book[]>([]);
  // The books are Kế toán's: with it off the catalog is closed (404), so nothing is asked.
  const booksOff = useFeatureOff('accounting');
  useEffect(() => {
    if (booksOff) return undefined;
    let live = true;
    void api
      .request<{ data: { items: readonly Record<string, unknown>[] } }>({
        path: 'documents/financeBook/records?limit=200',
      })
      .then((answer) => {
        if (live)
          setBooks(
            answer.data.items.map((row) => ({
              id: String(row.id),
              name: typeof row.name === 'string' ? row.name : '',
            })),
          );
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, booksOff]);
  return books;
}

/**
 * The rows of the Filter panel for the finance book: the book (a choice among the catalog's), and the switch for the entries of the
 * default book. The book is a chip on the applied line while it is on; the switch is a chip only when it is turned off. Nothing shows
 * while the catalog has no book at all (there is nothing to choose, and ERPNext's field is then empty too).
 */
export function useFinanceBookFilters(
  filters: FinanceBookFilters,
  onChange: (patch: Partial<FinanceBookFilters>) => void,
  error?: string,
  /** The aging and the party summary read one book only (`partyLedger` flavour): there is no default book switch for them. */
  withDefaultSwitch = true,
): ReportFilter[] {
  const { t } = useTranslation();
  const books = useBooks();
  if (!books.length && !filters.financeBook) return [];
  const name = books.find((book) => book.id === filters.financeBook)?.name;
  const label = t('accountingReports.filters.financeBook');
  return [
    {
      key: 'financeBook',
      label,
      hint: error,
      control: (
        <SelectField
          search
          label={label}
          // The id of a book is never drawn: the choice reads empty until the catalog has answered with its name.
          value={name === undefined ? '' : filters.financeBook}
          options={[
            { value: '', label: t('accountingReports.filters.allBooks') },
            ...books.map((book) => ({ value: book.id, label: book.name })),
          ]}
          onChange={(financeBook) => onChange({ financeBook })}
        />
      ),
      on: Boolean(filters.financeBook),
      chips: (
        <FilterChip
          label={label}
          text={name ?? ''}
          onRemove={() => onChange({ financeBook: '' })}
        />
      ),
    },
    ...(!withDefaultSwitch
      ? []
      : [
          {
            key: 'includeDefaultBookEntries',
            kind: 'switch' as const,
            label: t('accountingReports.filters.includeDefaultBook'),
            control: (
              <SwitchFilter
                label={t('accountingReports.filters.includeDefaultBook')}
                checked={filters.includeDefaultBookEntries}
                onChange={(includeDefaultBookEntries) =>
                  onChange({ includeDefaultBookEntries })
                }
              />
            ),
            on:
              Boolean(filters.financeBook) &&
              !filters.includeDefaultBookEntries,
            chips: (
              <FilterChip
                label=''
                text={t('accountingReports.filters.defaultBookOff')}
                onRemove={() => onChange({ includeDefaultBookEntries: true })}
              />
            ),
          },
        ]),
  ];
}

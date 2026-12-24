import { useTranslation } from '@nocobase/i18n/client';
import { BookOpenTextIcon } from 'lucide-react';
import { useCallback, useMemo, type ReactElement } from 'react';
import { Outlet } from 'react-router';

import {
  PickChip,
  PickField,
  SelectField,
} from '#components/accounting-report/filters';
import {
  FilterChip,
  type ReportFilter,
} from '#components/accounting-report/filter-bar';
import { useReportExport } from '#components/accounting-report/report-hooks';
import {
  ReportPage,
  ReportState,
} from '#components/accounting-report/report-frame';
import { ReportToolbar } from '#components/accounting-report/report-toolbar';
import { usePeriodPresets } from '#components/data-table';
import { DateRangeField } from '#components/date-range-panel';
import { useCurrencies } from '#hooks/use-currencies';
import { usePageSearchParams } from '#hooks/use-page-search';

import { thisMonth } from '../audit/audit-model.js';
import { PARTY_SOURCE } from '../reports/model.js';
import { usePagedReport } from '../reports/use-report.js';
import { FxBookTable } from './table.js';
import type { FxBookAnswer, FxBookKind } from './model.js';

const PARTY_TYPES = ['customer', 'supplier'] as const;
type PartyType = (typeof PARTY_TYPES)[number];

/** The filters and the book shown, on the URL. A change of a filter goes back to the first book. */
function useFxScreen() {
  const [params, setParams] = usePageSearchParams();
  const search = params.toString();
  const filters = useMemo(() => {
    const read = new URLSearchParams(search);
    const month = thisMonth();
    const partyType = PARTY_TYPES.find(
      (type) => type === read.get('partyType'),
    );
    return {
      from: read.get('from') || month.from,
      to: read.get('to') || month.to,
      partyType,
      party: partyType ? (read.get('party') ?? '') : '',
      currency: read.get('currency') ?? '',
      book: Math.max(1, Math.trunc(Number(read.get('book'))) || 1),
    };
  }, [search]);
  const update = useCallback(
    (patch: Readonly<Record<string, string>>) =>
      setParams((current) => {
        const next = new URLSearchParams(current);
        if (!('book' in patch)) next.delete('book');
        for (const [name, value] of Object.entries(patch))
          if (value) next.set(name, value);
          else next.delete(name);
        return next;
      }),
    [setParams],
  );
  const clear = useCallback(
    () => setParams(new URLSearchParams()),
    [setParams],
  );
  return { filters, update, clear };
}

/** The print target of each form (`server/print/fx-book-data.ts`). */
const FX_PRINT: Readonly<
  Record<string, 'tt99.s32dn' | 'tt99.s33dn' | 'tt133.s13dnn' | 'tt133.s14dnn'>
> = {
  'S32-DN': 'tt99.s32dn',
  'S33-DN': 'tt99.s33dn',
  'S13-DNN': 'tt133.s13dnn',
  'S14-DNN': 'tt133.s14dnn',
};

function FxBooksPage({ kind }: { readonly kind: FxBookKind }): ReactElement {
  const { t } = useTranslation();
  const { filters, update, clear } = useFxScreen();
  const presets = usePeriodPresets({ periodGroups: ['past', 'current'] });
  const { list, base } = useCurrencies();
  const title = t(`fxBooks.${kind}.title`);
  const body = useMemo(
    () => ({
      from: filters.from,
      to: filters.to,
      ...(filters.partyType ? { partyType: filters.partyType } : {}),
      ...(filters.party ? { party: filters.party } : {}),
      ...(filters.currency ? { currency: filters.currency } : {}),
    }),
    [filters],
  );
  const query = useMemo(() => ({ ...body, kind }), [body, kind]);
  const read = usePagedReport<FxBookAnswer>(
    'accounting/reports/foreignBooks',
    query,
    filters.book,
  );
  const answer = read.pages[0];
  // "In theo mẫu" in the ⋯ menu beside "In" and "Xuất": the form of the company's circular decides the template (the server names
  // it in the answer, `form.code`).
  const printKey = answer ? FX_PRINT[answer.form.code] : undefined;
  const exporter = useReportExport(
    kind === 'party' ? 'foreignPartyBook' : 'foreignPaymentBook',
    read.status === 'ready' ? body : null,
    title,
    {
      refresh: read.retry,
      ...(printKey
        ? {
            template: {
              title,
              target: {
                kind: 'report' as const,
                report: printKey,
                filters: body,
                fileName: answer?.form.code ?? title,
                title,
              },
            },
          }
        : {}),
    },
  );

  const currencyOptions = [
    { value: 'any', label: t('fxBooks.filters.anyCurrency') },
    ...list
      .filter((currency) => currency.enabled && currency.code !== base)
      .map((currency) => ({ value: currency.code, label: currency.code })),
  ];
  const secondary: ReportFilter[] = [
    {
      key: 'partyType',
      label: t('fxBooks.filters.partyType'),
      control: (
        <SelectField
          label={t('fxBooks.filters.partyType')}
          value={filters.partyType ?? 'any'}
          className='sm:w-full'
          options={[
            { value: 'any', label: t('fxBooks.filters.anyPartyType') },
            ...PARTY_TYPES.map((type) => ({
              value: type,
              label: t(`fxBooks.partyTypes.${type}`),
            })),
          ]}
          onChange={(value) =>
            update({ partyType: value === 'any' ? '' : value, party: '' })
          }
        />
      ),
      on: Boolean(filters.partyType),
      chips: filters.partyType ? (
        <FilterChip
          label={t('fxBooks.filters.partyType')}
          text={t(`fxBooks.partyTypes.${filters.partyType}`)}
          onRemove={() => update({ partyType: '', party: '' })}
        />
      ) : null,
    },
    ...(filters.partyType
      ? [partyFilter(filters.partyType, filters.party)]
      : []),
    {
      key: 'currency',
      label: t('fxBooks.filters.currency'),
      control: (
        <SelectField
          search
          label={t('fxBooks.filters.currency')}
          value={filters.currency || 'any'}
          className='sm:w-full'
          options={currencyOptions}
          onChange={(value) =>
            update({ currency: value === 'any' ? '' : value })
          }
        />
      ),
      on: Boolean(filters.currency),
      chips: (
        <FilterChip
          label={t('fxBooks.filters.currency')}
          text={filters.currency}
          onRemove={() => update({ currency: '' })}
        />
      ),
    },
  ];
  function partyFilter(type: PartyType, party: string): ReportFilter {
    const noun = t(`fxBooks.partyTypes.${type}`);
    return {
      key: 'party',
      label: noun,
      control: (
        <PickField
          label={noun}
          noun={noun}
          source={PARTY_SOURCE[type]}
          value={party}
          onChange={(value) => update({ party: value })}
          icon={BookOpenTextIcon}
          emptyText={t('fxBooks.filters.anyParty')}
          className='sm:w-full'
        />
      ),
      on: Boolean(party),
      chips: party ? (
        <PickChip
          label={noun}
          source={PARTY_SOURCE[type]}
          id={party}
          onRemove={() => update({ party: '' })}
        />
      ) : null,
    };
  }

  const month = thisMonth();
  const books = answer?.books ?? [];
  return (
    <ReportPage
      title={title}
      icon={BookOpenTextIcon}
      exporting={exporter.button}
      filterBar={
        <ReportToolbar
          reportKey={`accounting.reports.foreignBooks.${kind}`}
          main={
            <DateRangeField
              className='w-full sm:w-72 max-sm:[&_button>svg:first-child]:hidden'
              label={t('accountingReports.filters.range')}
              from={filters.from}
              to={filters.to}
              presets={presets}
              onChange={(from, to) => {
                if (from && to) update({ from, to });
              }}
            />
          }
          filters={secondary}
          filtered={
            filters.from !== month.from ||
            filters.to !== month.to ||
            Boolean(filters.partyType || filters.currency)
          }
          onClear={clear}
        />
      }
    >
      <div className='flex min-w-0 flex-col gap-3'>
        <ReportState
          report={read}
          showing={Boolean(answer?.book)}
          empty={read.status === 'ready' && !answer?.book}
          emptyTitle={t('fxBooks.empty')}
        >
          {answer?.book ? (
            <>
              <SelectField
                search
                label={t('fxBooks.filters.book')}
                named
                value={String(Math.min(filters.book, books.length))}
                // A long party name wraps: a phone has no tooltip to show what a cut one hides.
                className='h-auto whitespace-normal data-[size=default]:h-auto data-[size=default]:min-h-9 *:data-[slot=select-value]:line-clamp-none sm:w-fit sm:max-w-full'
                options={books.map((book, at) => ({
                  value: String(at + 1),
                  label: [
                    book.accountNumber,
                    book.partyName,
                    `(${book.currency})`,
                  ]
                    .filter(Boolean)
                    .join(' '),
                }))}
                onChange={(value) => update({ book: value })}
              />
              <FxBookTable
                key={`${answer.book.account}|${answer.book.party}|${answer.book.currency}`}
                book={answer.book}
                discount={answer.form.discount}
              />
            </>
          ) : null}
        </ReportState>
      </div>
      {exporter.dialog}
      <Outlet />
    </ReportPage>
  );
}

export function ForeignPartyBookPage(): ReactElement {
  return <FxBooksPage kind='party' />;
}

export function ForeignPaymentBookPage(): ReactElement {
  return <FxBooksPage kind='payment' />;
}

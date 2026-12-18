import { useTranslation } from '@nocobase/i18n/client';
import { BookText, ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import {
  ReportTable,
  type ReportColumn,
} from '#components/accounting-report/report-table';
import { EmptyState } from '#components/empty-state';
import { PrintButton } from '#components/print/print-button';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { ReportState } from '../../stock/reports/report-bar.js';

import { ReportFrame, ReportPicker, ReportRange } from './frame.js';
import {
  journalTitle,
  type Journal,
  type JournalLine,
  type JournalTotals,
} from './journal-print.js';
import { dayText, figure, today, yearStart, useReportParams } from './model.js';

/**
 * "Nhật ký mua hàng" (S03a3-DN of Thông tư 99, S03a3-DNN of Thông tư 133), open only while Kế toán is on (the route is `/accounting/…`
 * on the server). It shows the book in the columns of the form, a page of 25 lines at a time with "Số trang trước chuyển sang" and
 * "Cộng chuyển sang trang sau"; "In" prints every page on the form of the circular from the server template.
 */
type Row =
  | { readonly id: string; readonly kind: 'line'; readonly line: JournalLine }
  | {
      readonly id: string;
      readonly kind: 'carry';
      readonly label: string;
      readonly sums: JournalTotals;
    };

const DEFAULTS = { from: '', to: '', supplier: '' } as const;

export default function JournalPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const defaults = useMemo(
    () => ({ ...DEFAULTS, from: yearStart(), to: today() }),
    [],
  );
  const { params, set, clear } = useReportParams('journal', defaults);
  const [pageNumber, setPageNumber] = useState(1);
  const query = new URLSearchParams(
    Object.entries({ ...params, page: String(pageNumber) }).filter(
      ([, value]) => value !== '',
    ),
  );
  query.sort();
  const path = `accounting/reports/buyingJournal?${query.toString()}`;
  const read = useListData<{ data: Journal }>(path, {
    keepPreviousData: true,
    scopes: ['documents/purchaseInvoice'],
  });
  const journal = read.data?.data;
  const page = journal?.page ?? null;
  const code = journal?.form.code ?? 'S03a3-DN';
  const pageCount = journal?.pageCount ?? 0;
  const number = useCallback(
    (value: number) => figure(value, language),
    [language],
  );

  const rows = useMemo<Row[]>(() => {
    if (!page) return [];
    const out: Row[] = [];
    if (page.carriedIn)
      out.push({
        id: 'in',
        kind: 'carry',
        label: t('purchasingReports.journal.carriedIn'),
        sums: page.carriedIn,
      });
    for (const line of page.lines)
      out.push({ id: line.id, kind: 'line', line });
    out.push({
      id: 'out',
      kind: 'carry',
      label: t('purchasingReports.journal.carriedOut'),
      sums: page.carriedOut,
    });
    return out;
  }, [page, t]);

  const sum = (row: Row, key: keyof JournalTotals): number | null =>
    row.kind === 'carry'
      ? row.sums[key]
      : key === 'goods'
        ? row.line.goods
        : key === 'materials'
          ? row.line.materials
          : key === 'other'
            ? row.line.otherTotal
            : row.line.payable;
  const money = (
    key: keyof JournalTotals,
    header: string,
  ): ReportColumn<Row> => ({
    key,
    header,
    align: 'end',
    cell: (row) => {
      const value = sum(row, key);
      return value ? (
        <span className={cn(row.kind === 'carry' && 'font-medium')}>
          {number(value)}
        </span>
      ) : (
        ''
      );
    },
    fit: 140,
    min: 110,
  });
  const columns = useMemo<readonly ReportColumn<Row>[]>(
    () => [
      {
        key: 'postingDate',
        header: t('purchasingReports.journal.cols.postingDate'),
        title: true,
        cell: (row) =>
          row.kind === 'line' ? (
            dayText(row.line.postingDate)
          ) : (
            <span className='font-medium'>{row.label}</span>
          ),
        fit: 120,
        min: 100,
      },
      {
        key: 'voucherNumber',
        header: t('purchasingReports.journal.cols.voucherNumber'),
        cell: (row) => (row.kind === 'line' ? row.line.voucherNumber : ''),
        fit: 150,
        min: 120,
      },
      {
        key: 'voucherDate',
        header: t('purchasingReports.journal.cols.voucherDate'),
        cell: (row) =>
          row.kind === 'line' ? dayText(row.line.voucherDate) : '',
        fit: 120,
        min: 100,
      },
      {
        key: 'remarks',
        header: t('purchasingReports.journal.cols.remarks'),
        cell: (row) => (row.kind === 'line' ? row.line.remarks : ''),
        fit: 260,
        min: 180,
      },
      money('goods', t('purchasingReports.journal.cols.goods')),
      money('materials', t('purchasingReports.journal.cols.materials')),
      {
        key: 'otherAccount',
        header: t('purchasingReports.journal.cols.otherAccount'),
        cell: (row) =>
          row.kind === 'line' ? (
            <span className='flex flex-col'>
              {row.line.others.map((other) => (
                <span key={other.account}>{other.account}</span>
              ))}
            </span>
          ) : (
            ''
          ),
        fit: 110,
        min: 90,
      },
      {
        key: 'other',
        header: t('purchasingReports.journal.cols.otherAmount'),
        align: 'end',
        cell: (row) =>
          row.kind === 'line' ? (
            <span className='flex flex-col'>
              {row.line.others.map((other) => (
                <span key={other.account}>{number(other.amount)}</span>
              ))}
            </span>
          ) : sum(row, 'other') ? (
            <span className='font-medium'>
              {number(sum(row, 'other') ?? 0)}
            </span>
          ) : (
            ''
          ),
        fit: 140,
        min: 110,
      },
      money('payable', t('purchasingReports.journal.cols.payable')),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps
    [t, number],
  );

  const title = t('purchasingReports.journal.title');
  const issued = journalTitle(code);
  const filtered = Boolean(params.supplier);

  return (
    <ReportFrame
      report='journal'
      title={title}
      icon={BookText}
      params={params}
      excel={false}
      onRefresh={read.reload}
      actions={
        journal && page ? (
          <PrintButton
            label={t('purchasingReports.journal.print')}
            title={title}
            className='pointer-coarse:min-h-11'
            target={{
              kind: 'report',
              report: code === 'S03a3-DNN' ? 'tt133.s03a3dnn' : 'tt99.s03a3dn',
              filters: Object.fromEntries(
                Object.entries({
                  from: params.from,
                  to: params.to,
                  supplier: params.supplier,
                }).filter(([, value]) => value !== ''),
              ),
              fileName: code,
              title,
            }}
          />
        ) : null
      }
      filters={
        <>
          <ReportRange
            from={params.from}
            to={params.to}
            onChange={(from, to) => {
              setPageNumber(1);
              set({ from, to });
            }}
          />
          <ReportPicker
            kind='supplier'
            value={params.supplier}
            onChange={(supplier) => {
              setPageNumber(1);
              set({ supplier });
            }}
          />
        </>
      }
    >
      <ReportState
        loading={read.loading && !journal}
        error={read.error && !journal ? read.error : null}
        retry={read.reload}
      >
        {journal ? (
          !journal.total.lines ? (
            <EmptyState
              icon={BookText}
              tone='blue'
              {...(filtered
                ? {
                    variant: 'filtered' as const,
                    description: t('purchasingReports.common.emptyFiltered'),
                    onClearFilters: () => {
                      setPageNumber(1);
                      clear();
                    },
                  }
                : {
                    title: t('purchasingReports.journal.emptyTitle'),
                    description: t('purchasingReports.journal.emptyText'),
                  })}
            />
          ) : (
            <>
              <p
                className='text-sm text-muted-foreground'
                data-slot='journal-form'
              >
                {t('purchasingReports.journal.form', {
                  code,
                  circular: issued.issued[0]?.replace(/^\(/u, '') ?? '',
                })}
              </p>
              <ReportTable<Row>
                tableId='purchasing.reports.journal'
                columns={columns}
                rows={rows}
                rowKey={(row, index) => `${row.id}:${index}`}
                hasTotal={false}
                rowData={(row) => ({ line: row.kind })}
              />
              <div className='flex flex-wrap items-center justify-between gap-3 text-sm'>
                <span
                  className='text-muted-foreground'
                  data-slot='journal-total'
                >
                  {t('purchasingReports.journal.whole', {
                    lines: figure(journal.total.lines, language),
                    payable: number(journal.total.payable),
                  })}
                </span>
                <span className='flex items-center gap-2'>
                  <Button
                    type='button'
                    variant='outline'
                    size='icon-sm'
                    disabled={pageNumber <= 1}
                    onClick={() => setPageNumber(pageNumber - 1)}
                    aria-label={t('purchasingReports.journal.previous')}
                    className='pointer-coarse:size-11'
                  >
                    <ChevronLeft aria-hidden />
                  </Button>
                  <span className='tabular-nums' data-slot='journal-page'>
                    {t('purchasingReports.journal.page', {
                      page: pageNumber,
                      count: pageCount,
                    })}
                  </span>
                  <Button
                    type='button'
                    variant='outline'
                    size='icon-sm'
                    disabled={pageNumber >= pageCount}
                    onClick={() => setPageNumber(pageNumber + 1)}
                    aria-label={t('purchasingReports.journal.next')}
                    className='pointer-coarse:size-11'
                  >
                    <ChevronRight aria-hidden />
                  </Button>
                </span>
              </div>
            </>
          )
        ) : (
          <Skeleton className='h-64 w-full' />
        )}
      </ReportState>
    </ReportFrame>
  );
}

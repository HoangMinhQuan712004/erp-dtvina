import { useTranslation } from '@nocobase/i18n/client';
import { AlertTriangleIcon, ScaleIcon } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';

import { useReportFormat } from '#components/accounting-report/format';
import { useReportExport } from '#components/accounting-report/report-hooks';
import {
  ReportPage,
  ReportState,
} from '#components/accounting-report/report-frame';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

import type { TrialResult } from '../reports/model.js';
import { usePagedReport } from '../reports/use-report.js';
import { useFiscalYears } from './use-financial.js';

/**
 * F01-DNN, the trial balance Circular 133/2016 asks a small business to hand the tax office (Phụ lục 2, mục III): the accounts of
 * level 1 with six figures each (opening, movement, closing, debit and credit) and a total. It reads the trial balance of the books
 * (`accounting/reports/trialBalance`) and keeps the rows whose number has three digits; a pair of columns whose debit differs from its
 * credit is marked, so the person sees the books do not balance before the form goes to the tax office.
 */
export function Tt133F01Page(): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const { years, current } = useFiscalYears();
  const [chosen, setChosen] = useState<string | undefined>();
  const year = chosen ?? current?.id;
  const query = useMemo(() => (year ? { fiscalYear: year } : null), [year]);
  const read = usePagedReport<TrialResult>(
    'accounting/reports/trialBalance',
    query,
    1,
  );
  const result = read.pages[0];
  const rows = useMemo(
    () =>
      (result?.rows ?? []).filter((row) => /^\d{3}$/u.test(row.number ?? '')),
    [result],
  );
  const title = t('financial.tt133.f01.title');
  const exporter = useReportExport(
    'trialBalance',
    read.status === 'ready' ? (query ?? {}) : null,
    title,
    {
      refresh: read.retry,
      template: {
        target: {
          kind: 'report',
          report: 'tt133.f01',
          filters: year ? { fromFiscalYear: year } : {},
          fileName: 'tt133-f01',
          title,
        },
        title,
      },
    },
  );
  const figure = (value: number): string => (value ? format.money(value) : '');
  const pairs = [
    ['opening', result?.unbalanced.opening],
    ['period', result?.unbalanced.period],
    ['closing', result?.unbalanced.closing],
  ] as const;
  const head = 'border bg-muted/50 px-2 py-1.5 text-center font-semibold';
  const cell = 'border px-2 py-1 text-right tabular-nums';
  return (
    <ReportPage
      title={title}
      icon={ScaleIcon}
      exporting={exporter.button}
      filterBar={
        <div className='flex flex-wrap items-center gap-2'>
          <span className='text-sm text-muted-foreground'>
            {t('financial.tt133.f01.year')}
          </span>
          <Select
            value={year ?? ''}
            onValueChange={(value) => setChosen(value ?? undefined)}
          >
            <SelectTrigger
              className='w-48'
              aria-label={t('financial.tt133.f01.year')}
            >
              <SelectValue>
                {years.find((item) => item.id === year)?.name ?? ''}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {years.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      }
    >
      <div data-slot='tt133-f01' className='flex min-w-0 flex-col gap-3'>
        {pairs
          .filter(([, flag]) => flag)
          .map(([pair]) => (
            <p
              key={pair}
              role='alert'
              className='flex items-center gap-2 text-sm text-destructive'
            >
              <AlertTriangleIcon className='size-4' aria-hidden />
              {t('financial.tt133.f01.unbalanced', {
                pair: t(`financial.tt133.f01.${pair}`),
              })}
            </p>
          ))}
        <ReportState
          report={read}
          empty={read.status === 'ready' && rows.length === 0}
          emptyTitle={t('financial.tt133.f01.empty')}
          showing={Boolean(result)}
        >
          {result ? (
            <div className='overflow-x-auto'>
              <table className='w-full min-w-[56rem] border-collapse text-sm'>
                <thead>
                  <tr>
                    <th rowSpan={2} className={head}>
                      {t('financial.tt133.f01.number')}
                    </th>
                    <th rowSpan={2} className={head}>
                      {t('financial.tt133.f01.name')}
                    </th>
                    {(['opening', 'period', 'closing'] as const).map(
                      (group) => (
                        <th key={group} colSpan={2} className={head}>
                          {t(`financial.tt133.f01.${group}`)}
                        </th>
                      ),
                    )}
                  </tr>
                  <tr>
                    {[0, 1, 2].flatMap((group) =>
                      (['debit', 'credit'] as const).map((side) => (
                        <th key={`${group}${side}`} className={head}>
                          {t(`financial.tt133.f01.${side}`)}
                        </th>
                      )),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.account}>
                      <td className='border px-2 py-1'>{row.number}</td>
                      <td className='border px-2 py-1'>{row.name}</td>
                      <td className={cell}>{figure(row.openingDebit)}</td>
                      <td className={cell}>{figure(row.openingCredit)}</td>
                      <td className={cell}>{figure(row.debit)}</td>
                      <td className={cell}>{figure(row.credit)}</td>
                      <td className={cell}>{figure(row.closingDebit)}</td>
                      <td className={cell}>{figure(row.closingCredit)}</td>
                    </tr>
                  ))}
                  <tr className='font-semibold'>
                    <td className='border px-2 py-1' />
                    <td className='border px-2 py-1'>
                      {t('financial.tt133.f01.total')}
                    </td>
                    <td className={cell}>
                      {format.money(result.total.openingDebit)}
                    </td>
                    <td className={cell}>
                      {format.money(result.total.openingCredit)}
                    </td>
                    <td className={cell}>{format.money(result.total.debit)}</td>
                    <td className={cell}>
                      {format.money(result.total.credit)}
                    </td>
                    <td className={cell}>
                      {format.money(result.total.closingDebit)}
                    </td>
                    <td className={cell}>
                      {format.money(result.total.closingCredit)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : null}
        </ReportState>
      </div>
      {exporter.dialog}
    </ReportPage>
  );
}

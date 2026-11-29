/* eslint-disable react-refresh/only-export-components -- a helper the tests and the page share */
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo, type ReactElement } from 'react';
import { cn } from 'cn';

import { DataTable } from '#components/data-table';
import type { RecordPageContextValue } from '#components/record-page/context';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { dayText } from '#lib/day-text';

import { formatAmount, type CatalogDraft, type LineDraft } from '../../catalogs/form-model.js';
import { PercentInput } from '../../catalogs/inputs.js';
import { MoneyInput } from '../../catalogs/money-input.js';
import type { ScreenTabContext } from '../doc-screen/types.js';
import {
  amountOf,
  distributionProblems,
  percentOf,
  round2,
  type PeriodRow,
} from './model.js';

const KEY = 'distribution';

const periodsOf = (draft: CatalogDraft): readonly PeriodRow[] =>
  (draft.lines[KEY] ?? []).map((row) => ({
    key: row.key,
    startDate: row.values.startDate ?? '',
    endDate: row.values.endDate ?? '',
    amount: row.values.amount ?? '',
    percent: row.values.percent ?? '',
  }));

/** The problems the periods have against the budget amount, as the message of the cell each is about (`budgetDistributionTotal`). */
export function budgetValidate(draft: CatalogDraft): Record<string, { key: string; values?: object }> {
  if (draft.values.distributeEqually === 'true') return {};
  const rows = periodsOf(draft);
  const found = distributionProblems(rows, draft.values.budgetAmount ?? '');
  if (found.amount !== undefined)
    return {
      budgetDistributionTotal: {
        key: 'accounting.budgetScreen.distribution.mismatchAmount',
        values: { total: found.amount, budget: draft.values.budgetAmount },
      },
    };
  if (found.percent !== undefined)
    return {
      budgetDistributionTotal: {
        key: 'accounting.budgetScreen.distribution.mismatchPercent',
        values: { total: found.percent },
      },
    };
  return {};
}

/**
 * "Kỳ phân bổ": the periods of a budget (budget_distribution.json). The server makes them when the budget is saved: equal ones
 * while "Chia đều theo kỳ" is on. With it off, a draft's amounts and percents can be typed (an amount moves its percent and a percent
 * its amount, as budget.js does) and the periods must add up to the budget amount and to 100 within 0,10; the cell that is wrong is
 * marked. The dates are the server's and no period is added or taken away.
 */
export function DistributionTab({
  page,
  context,
}: {
  readonly page: RecordPageContextValue;
  readonly context: ScreenTabContext;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const draft = context.draftOf(page);
  const rows = useMemo(() => (draft ? periodsOf(draft) : []), [draft]);
  if (!draft) return null;
  const equally = draft.values.distributeEqually === 'true';
  const editable = context.mayEdit(page) && !equally;
  const budget = draft.values.budgetAmount ?? '';
  const found = distributionProblems(rows, budget);
  const serverMessage = page.errors.budgetDistributionTotal;
  const total = {
    amount: rows.reduce((sum, row) => sum + Number(row.amount || 0), 0),
    percent: rows.reduce((sum, row) => sum + Number(row.percent || 0), 0),
  };
  const message =
    serverMessage ||
    (editable && found.amount !== undefined
      ? t('accounting.budgetScreen.distribution.mismatchAmount', {
          total: formatAmount(String(found.amount), i18n.language),
          budget: formatAmount(budget, i18n.language),
        })
      : editable && found.percent !== undefined
        ? t('accounting.budgetScreen.distribution.mismatchPercent', {
            total: formatAmount(String(found.percent), i18n.language),
          })
        : '');
  const amountBad = Boolean(serverMessage) || (editable && found.amount !== undefined);
  const percentBad = !amountBad && editable && found.percent !== undefined;

  if (!rows.length)
    return (
      <div
        data-slot='budget-distribution-empty'
        className='mx-6 grid gap-1 rounded-lg border border-dashed p-6 text-center'
      >
        <p className='text-sm font-medium'>
          {t('accounting.budgetScreen.distribution.emptyTitle')}
        </p>
        <p className='text-sm text-muted-foreground'>
          {t('accounting.budgetScreen.distribution.emptyText')}
        </p>
      </div>
    );

  const setRow = (key: string, patch: Readonly<Record<string, string>>): void => {
    const next: LineDraft[] = (draft.lines[KEY] ?? []).map((row) =>
      row.key === key ? { ...row, values: { ...row.values, ...patch } } : row,
    );
    context.edit(page, { ...draft, lines: { ...draft.lines, [KEY]: next } });
  };

  return (
    <div className='grid min-w-0 gap-3 px-6 pb-4' data-slot='budget-distribution'>
      {editable ? (
        <p className='text-[13px] text-muted-foreground'>
          {t('accounting.budgetScreen.distribution.manualNote')}
        </p>
      ) : context.mayEdit(page) ? (
        <p className='text-[13px] text-muted-foreground'>
          {t('accounting.budgetScreen.distribution.equalNote')}
        </p>
      ) : null}
      {editable ? (
        <Table data-column-lines data-slot='budget-distribution-table'>
          <TableHeader>
            <TableRow>
              <TableHead>{t('accounting.budgetScreen.distribution.start')}</TableHead>
              <TableHead>{t('accounting.budgetScreen.distribution.end')}</TableHead>
              <TableHead className='text-right'>
                {t('accounting.budgetScreen.distribution.amount')}
              </TableHead>
              <TableHead className='text-right'>
                {t('accounting.budgetScreen.distribution.percent')}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, index) => (
              <TableRow key={row.key} data-slot='budget-period'>
                <TableCell className='whitespace-nowrap tabular-nums'>
                  {dayText(row.startDate)}
                </TableCell>
                <TableCell className='whitespace-nowrap tabular-nums'>
                  {dayText(row.endDate)}
                </TableCell>
                <TableCell className='min-w-44'>
                  <MoneyInput
                    id={`budget-period-${index}-amount`}
                    label={`${t('accounting.budgetScreen.distribution.amount')} ${index + 1}`}
                    value={row.amount}
                    invalid={amountBad}
                    suffixClassName='hidden'
                    onChange={(next) =>
                      setRow(row.key, { amount: next, percent: percentOf(next, budget) })
                    }
                  />
                </TableCell>
                <TableCell className='min-w-36'>
                  <PercentInput
                    id={`budget-period-${index}-percent`}
                    label={`${t('accounting.budgetScreen.distribution.percent')} ${index + 1}`}
                    value={row.percent}
                    invalid={percentBad}
                    onChange={(next) =>
                      setRow(row.key, { percent: next, amount: amountOf(next, budget) })
                    }
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow data-line='total'>
              <TableCell colSpan={2} className='font-medium'>
                {t('accounting.budgetScreen.distribution.total')}
              </TableCell>
              <TableCell
                data-slot='budget-period-total'
                className={cn(
                  'text-right font-medium tabular-nums whitespace-nowrap',
                  amountBad && 'text-destructive',
                )}
              >
                {formatAmount(String(round2(total.amount)), i18n.language)}
              </TableCell>
              <TableCell
                className={cn(
                  'text-right font-medium tabular-nums whitespace-nowrap',
                  percentBad && 'text-destructive',
                )}
              >
                {formatAmount(String(round2(total.percent)), i18n.language)}%
              </TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      ) : (
        <ReadTable rows={rows} />
      )}
      {message ? (
        <p
          role='alert'
          data-slot='budget-distribution-error'
          className='text-sm text-destructive'
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}

/** The periods read only: the shared table, with the total as its last line. */
function ReadTable({ rows }: { readonly rows: readonly PeriodRow[] }): ReactElement {
  const { t, i18n } = useTranslation();
  const columns = useMemo<ColumnDef<PeriodRow>[]>(() => {
    const start = t('accounting.budgetScreen.distribution.start');
    const end = t('accounting.budgetScreen.distribution.end');
    const amount = t('accounting.budgetScreen.distribution.amount');
    const percent = t('accounting.budgetScreen.distribution.percent');
    return [
      {
        id: 'startDate',
        accessorFn: (row) => row.startDate,
        header: start,
        meta: { label: start, fitWidth: 130, minWidth: 110 },
        cell: ({ row }) => (
          <span className='tabular-nums whitespace-nowrap'>
            {dayText(row.original.startDate)}
          </span>
        ),
      },
      {
        id: 'endDate',
        accessorFn: (row) => row.endDate,
        header: end,
        meta: { label: end, fitWidth: 130, minWidth: 110 },
        cell: ({ row }) => (
          <span className='tabular-nums whitespace-nowrap'>
            {dayText(row.original.endDate)}
          </span>
        ),
      },
      {
        id: 'amount',
        accessorFn: (row) => Number(row.amount || 0),
        header: amount,
        meta: { label: amount, align: 'end', fitWidth: 160, minWidth: 120 },
        cell: ({ row }) => (
          <span className='tabular-nums whitespace-nowrap'>
            {formatAmount(row.original.amount, i18n.language)}
          </span>
        ),
      },
      {
        id: 'percent',
        accessorFn: (row) => Number(row.percent || 0),
        header: percent,
        meta: { label: percent, align: 'end', fitWidth: 110, minWidth: 90 },
        cell: ({ row }) => (
          <span className='tabular-nums whitespace-nowrap'>
            {formatAmount(row.original.percent, i18n.language)}%
          </span>
        ),
      },
    ];
  }, [t, i18n.language]);
  const sum = (pick: (row: PeriodRow) => string): number =>
    rows.reduce((total, row) => total + Number(pick(row) || 0), 0);
  return (
    <DataTable
      tableId='accounting.budget.periods'
      columns={columns}
      data={rows}
      pagination={false}
      getRowId={(row) => row.key}
      getColumnLabel={(column) => column.columnDef.meta?.label ?? column.id}
      actionsColumnId={null}
      bottomLines={[
        {
          key: 'total',
          tone: 'grand',
          label: t('accounting.budgetScreen.distribution.total'),
          cells: {
            amount: formatAmount(String(round2(sum((row) => row.amount))), i18n.language),
            percent: `${formatAmount(String(round2(sum((row) => row.percent))), i18n.language)}%`,
          },
        },
      ]}
    />
  );
}

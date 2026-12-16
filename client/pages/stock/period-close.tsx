import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { CalendarCheck, Calculator } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { ConfirmDialog } from '#components/overlay';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { useListData } from '#hooks/use-list-data';
import { companyToday } from '#lib/company-day';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import {
  METHOD_KEY,
  isRefusal,
  monthText,
  numberText,
  signedText,
  useStockWrite,
  type PeriodPreview,
  type PeriodView,
} from './data.js';
import { PeriodCloseDialog } from './period-close-dialog.js';
import { PeriodClosingCard } from './period-closing-card.js';

/**
 * Cuối kỳ kho (docs/design/kho-ui.md, mục 7; mock thiet-lap.html ?s=ky, chot, chay): one card for the work of the month end and the
 * months under it. A perpetual company closes the prices of the items valued by the period (the server's `stock/valuation`); a periodic
 * one shows its method only, the carry-over of the period being the next step (K1c).
 */
const SCOPES = ['stock/valuation'] as const;
const NEXT_DAY = (end: string): string => {
  const next = new Date(`${end}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
};

type Shown = 'open' | 'pending' | 'running' | 'closed' | 'failed';

/** A month as the page names it: a month still going is open, an ended month not closed waits for its close. */
function shownOf(row: PeriodView): Shown {
  if (row.status === 'Closed') return 'closed';
  if (row.status === 'Queued' || row.status === 'Running') return 'running';
  if (row.status === 'Failed') return 'failed';
  return row.endDate >= companyToday() ? 'open' : 'pending';
}

const CHIP = {
  open: 'active',
  pending: 'review',
  running: 'draft',
  closed: 'closed',
  failed: 'cancelled',
} as const;

function Money({
  value,
  plus,
}: {
  readonly value: number;
  readonly plus?: boolean;
}): ReactElement {
  const { i18n } = useTranslation();
  return (
    <span
      className={cn(
        'tabular-nums',
        value > 0 && plus && 'text-destructive',
        value < 0 && 'text-(--status-success)',
      )}
    >
      {signedText(value, i18n.language)}
    </span>
  );
}

export function PeriodClosePage(): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const write = useStockWrite();
  const mayClose = useCan({
    resource: { type: 'settings', id: 'stock.valuationPeriods' },
    action: 'update',
  }).can;
  const noAccounting = useFeatureOff('accounting');
  const mayCarry = useCan({
    resource: { type: 'settings', id: 'stock.periodClosing' },
    action: 'read',
  }).can;
  const company = useListData<{ data: { inventoryAccountingMethod: string } }>(
    'accounting/company',
    { remember: true },
  );
  const periods = useListData<{ data: readonly PeriodView[] }>(
    'stock/valuation/periods',
    { scopes: [...SCOPES] },
  );
  const rows = useMemo(() => periods.data?.data ?? [], [periods.data]);
  const periodic = company.data?.data.inventoryAccountingMethod === 'periodic';

  // The month the close works on: the one running, else the oldest ended month not yet closed (months close in order).
  const running = rows.find((row) => shownOf(row) === 'running');
  const target =
    running ??
    [...rows]
      .reverse()
      .find((row) => shownOf(row) === 'pending' || shownOf(row) === 'failed');
  const previewPath =
    target && !periodic
      ? `stock/valuation/periods/${target.period}/preview`
      : '';
  const preview = useListData<{ data: PeriodPreview }>(
    previewPath || 'stock/valuation/periods',
    {
      active: previewPath !== '',
      scopes: [...SCOPES],
    },
  );
  const previewData = previewPath ? preview.data?.data : undefined;

  const draftFilter = target
    ? encodeURIComponent(
        JSON.stringify([
          { field: 'status', op: 'in', value: ['draft'] },
          { field: 'postingDate', op: 'gte', value: target.startDate },
          { field: 'postingDate', op: 'lte', value: target.endDate },
        ]),
      )
    : '';
  const drafts = useListData<{ data: { total: number } }>(
    `documents/stockEntry/records?limit=1&count=true&filter=${draftFilter}`,
    { active: draftFilter !== '' && !periodic },
  );
  const draftCount = draftFilter ? (drafts.data?.data.total ?? 0) : 0;

  // A close runs in the background: read again while one runs.
  const { reload } = periods;
  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(reload, 3000);
    return () => clearInterval(timer);
  }, [running, reload]);

  const [dialog, setDialog] = useState(false);
  const [reopening, setReopening] = useState<PeriodView>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  // Only the newest closed month can be opened again (the next must not be closed).
  const newestClosed = rows.find((row) => row.status === 'Closed');
  const reopen = async (): Promise<void> => {
    if (!reopening) return;
    setBusy(true);
    setProblem(undefined);
    try {
      await write(
        'POST',
        `stock/valuation/periods/${reopening.period}/reopen`,
        {},
        [...SCOPES],
      );
      setReopening(undefined);
    } catch (error) {
      setProblem(
        isRefusal(error) &&
          error.reason &&
          t(`accounting.errors.${error.reason}`, { defaultValue: '' })
          ? t(`accounting.errors.${error.reason}`)
          : t('stockUi.period.reopenFailed'),
      );
    } finally {
      setBusy(false);
    }
  };

  const monthNumber = (period: string): string =>
    monthText(period).split('/')[0].replace(/^0/u, '');
  const year = rows[0]
    ? rows[0].period.slice(0, 4)
    : companyToday().slice(0, 4);
  const chip = (row: PeriodView): ReactElement => {
    const shown = shownOf(row);
    return (
      <StatusBadge status={CHIP[shown]}>
        {t(`stockUi.period.status.${shown}`)}
      </StatusBadge>
    );
  };
  const change = (row: PeriodView): ReactElement => {
    const shown = shownOf(row);
    if (shown === 'open')
      return (
        <span className='text-muted-foreground'>
          {t('stockUi.period.provisional')}
        </span>
      );
    if (shown === 'closed') return <Money value={row.valueChange ?? 0} />;
    if (target && row.period === target.period && previewData)
      return (
        <span>
          <Money value={previewData.delta} />{' '}
          <span className='text-muted-foreground'>
            {t('stockUi.period.expected')}
          </span>
        </span>
      );
    return <span className='text-muted-foreground'>{t('stockUi.unset')}</span>;
  };
  const closer = (row: PeriodView): ReactElement => {
    const shown = shownOf(row);
    if (shown === 'open')
      return (
        <span className='text-muted-foreground'>
          {t('stockUi.period.closableFrom', {
            day: dayText(NEXT_DAY(row.endDate)),
          })}
        </span>
      );
    if (shown === 'closed')
      return (
        <span className='flex flex-wrap items-center gap-x-3'>
          <span>
            {[
              row.closedByName,
              row.closedAt ? dayText(row.closedAt.slice(0, 10)) : undefined,
            ]
              .filter(Boolean)
              .join(', ')}
          </span>
          {mayClose && newestClosed?.period === row.period ? (
            <Button
              variant='link'
              className='h-auto p-0'
              onClick={() => setReopening(row)}
            >
              {t('stockUi.period.reopen')}
            </Button>
          ) : null}
        </span>
      );
    if (shown === 'failed')
      return (
        <span className='text-destructive'>
          {row.errorLog ?? t('stockUi.period.failed')}
        </span>
      );
    return (
      <span className='text-muted-foreground'>
        {t('stockUi.period.notClosed')}
      </span>
    );
  };

  const progress =
    running && running.itemsTotal > 0
      ? Math.min(100, (running.itemsDone / running.itemsTotal) * 100)
      : 0;
  const mix = previewData
    ? Object.entries(previewData.byMethod)
        .map(
          ([method, part]) =>
            `${numberText(part.items, language)} ${t(`stockUi.period.methodShort.${METHOD_KEY[method] ?? method}`, { defaultValue: method })}`,
        )
        .join(', ')
    : '';

  return (
    <PageContainer>
      <PageHeader
        icon={CalendarCheck}
        tone='teal'
        title={t('stockUi.period.title')}
        description={t('stockUi.period.description')}
      />
      <div className='flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4'>
        {noAccounting ? null : (
          <div className='flex flex-wrap gap-x-3 rounded-md border px-3 py-1.5 text-sm'>
            <span className='text-muted-foreground'>
              {t('stockUi.settings.inventoryMethod.label')}
            </span>
            <strong className='font-semibold'>
              {t(
                `stockUi.inventoryMethods.${periodic ? 'periodic' : 'perpetual'}.label`,
              )}
            </strong>
          </div>
        )}
        <p className='text-sm text-muted-foreground'>
          {t(
            periodic
              ? 'stockUi.period.periodicNote'
              : noAccounting
                ? 'stockUi.period.perpetualNotePlain'
                : 'stockUi.period.perpetualNote',
          )}
        </p>
      </div>

      {periodic ? (
        mayCarry ? (
          <PeriodClosingCard today={companyToday()} />
        ) : null
      ) : (
        <section
          className='flex flex-col gap-4 rounded-xl border p-4 sm:p-5'
          aria-label={t('stockUi.period.card')}
        >
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <h2 className='flex items-center gap-2 text-sm font-semibold'>
              <Calculator
                className='size-4 text-muted-foreground'
                aria-hidden
              />
              {t('stockUi.period.card')}
            </h2>
            {target ? (
              <StatusBadge
                status={
                  running
                    ? 'draft'
                    : target.status === 'Failed'
                      ? 'cancelled'
                      : 'review'
                }
              >
                {running
                  ? t('stockUi.period.cardRunning', {
                      month: monthNumber(target.period),
                    })
                  : target.status === 'Failed'
                    ? t('stockUi.period.cardFailed', {
                        month: monthNumber(target.period),
                      })
                    : t('stockUi.period.cardPending', {
                        month: monthNumber(target.period),
                      })}
              </StatusBadge>
            ) : null}
          </div>
          {target && previewData ? (
            <>
              <dl className='grid grid-cols-1 gap-4 sm:grid-cols-3'>
                <div>
                  <dt className='text-xs text-muted-foreground'>
                    {t('stockUi.period.items')}
                  </dt>
                  <dd className='text-xl font-semibold tabular-nums'>
                    {numberText(previewData.itemCount, language)}
                  </dd>
                  {mix ? (
                    <dd className='text-xs text-muted-foreground'>{mix}</dd>
                  ) : null}
                </div>
                <div>
                  <dt className='text-xs text-muted-foreground'>
                    {t('stockUi.period.rows')}
                  </dt>
                  <dd className='text-xl font-semibold tabular-nums'>
                    {numberText(previewData.rowCount, language)}
                  </dd>
                </div>
                <div>
                  <dt className='text-xs text-muted-foreground'>
                    {t('stockUi.period.expectedChange')}
                  </dt>
                  <dd className='text-xl font-semibold'>
                    <Money value={previewData.delta} plus />
                  </dd>
                </div>
              </dl>
              {running ? (
                <div className='flex flex-col gap-2'>
                  <div
                    role='progressbar'
                    aria-valuemin={0}
                    aria-valuemax={running.itemsTotal}
                    aria-valuenow={running.itemsDone}
                    className='h-1.5 overflow-hidden rounded-full bg-muted'
                  >
                    <div
                      className='h-full bg-(--status-success) transition-[width]'
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <p className='text-xs text-muted-foreground'>
                    {t('stockUi.period.progress', {
                      done: numberText(running.itemsDone, language),
                      total: numberText(running.itemsTotal, language),
                    })}
                  </p>
                </div>
              ) : (
                <>
                  <div className='flex flex-wrap items-center gap-3'>
                    {mayClose ? (
                      <Button
                        onClick={() => setDialog(true)}
                        disabled={previewData.itemCount === 0}
                      >
                        <CalendarCheck aria-hidden />
                        {t('stockUi.period.close', {
                          month: monthNumber(target.period),
                        })}
                      </Button>
                    ) : null}
                    <Button variant='ghost' onClick={() => setDialog(true)}>
                      {t('stockUi.period.viewRows', {
                        count: previewData.rowCount,
                      })}
                    </Button>
                  </div>
                  {previewData.blockers.length > 0 ? (
                    <ul className='flex flex-col gap-1 text-sm text-destructive'>
                      {previewData.blockers.map((blocker) => (
                        <li key={blocker.reason}>{blocker.message}</li>
                      ))}
                    </ul>
                  ) : null}
                  <p className='text-xs text-muted-foreground'>
                    {t('stockUi.period.locksNote', {
                      month: monthNumber(target.period),
                    })}
                    {draftCount > 0 ? (
                      <>
                        {' '}
                        {t('stockUi.period.draftsNote', {
                          count: draftCount,
                          month: monthNumber(target.period),
                        })}{' '}
                        <Link
                          className='font-medium text-primary hover:underline'
                          to='/stock/entries?status=draft'
                        >
                          {t('stockUi.period.viewDrafts', {
                            count: draftCount,
                          })}
                        </Link>
                      </>
                    ) : null}
                  </p>
                </>
              )}
            </>
          ) : (
            <p className='text-sm text-muted-foreground'>
              {periods.loading || target
                ? t('stockUi.period.loading')
                : rows.length === 0
                  ? t('stockUi.period.noMonths')
                  : t('stockUi.period.allClosed')}
            </p>
          )}
        </section>
      )}

      {!periodic && rows.length > 0 ? (
        <section className='flex flex-col gap-3'>
          <h2 className='flex items-baseline gap-2 text-sm font-semibold'>
            {t('stockUi.period.months')}
            <span className='font-normal text-muted-foreground'>
              {t('stockUi.period.year', { year })}
            </span>
          </h2>
          <div className='hidden rounded-xl border md:block'>
            <Table
              data-column-lines
              className='[&_tbody_tr]:h-8! [&_td]:py-0! [&_th]:h-[30px] [&_th]:leading-4! pointer-coarse:[&_tbody_tr]:h-11! pointer-coarse:[&_th]:h-11'
            >
              <TableHeader>
                <TableRow>
                  <TableHead>{t('stockUi.period.columns.month')}</TableHead>
                  <TableHead>{t('stockUi.period.columns.status')}</TableHead>
                  <TableHead className='text-right'>
                    {t('stockUi.period.columns.items')}
                  </TableHead>
                  <TableHead className='text-right'>
                    {t('stockUi.period.columns.rows')}
                  </TableHead>
                  <TableHead className='text-right'>
                    {t('stockUi.period.columns.change')}
                  </TableHead>
                  <TableHead>{t('stockUi.period.columns.closedBy')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow
                    key={row.period}
                    data-state={
                      target?.period === row.period ? 'selected' : undefined
                    }
                  >
                    <TableCell className='font-semibold'>
                      {t('stockUi.period.monthName', {
                        month: monthText(row.period),
                      })}
                    </TableCell>
                    <TableCell>{chip(row)}</TableCell>
                    <TableCell className='text-right tabular-nums'>
                      {numberText(row.itemsTotal, language)}
                    </TableCell>
                    <TableCell className='text-right tabular-nums'>
                      {numberText(row.rowsTotal, language)}
                    </TableCell>
                    <TableCell className='text-right'>{change(row)}</TableCell>
                    <TableCell>{closer(row)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <ul className='flex flex-col gap-3 md:hidden'>
            {rows.map((row) => (
              <li
                key={row.period}
                className='flex flex-col gap-2 rounded-xl border p-3 text-sm'
              >
                <div className='flex items-center justify-between gap-3'>
                  <strong className='font-semibold'>
                    {t('stockUi.period.monthName', {
                      month: monthText(row.period),
                    })}
                  </strong>
                  {chip(row)}
                </div>
                <div className='flex items-baseline justify-between gap-3 text-muted-foreground'>
                  <span>
                    {t('stockUi.period.counts', {
                      items: numberText(row.itemsTotal, language),
                      rows: numberText(row.rowsTotal, language),
                    })}
                  </span>
                  <span className='text-foreground'>{change(row)}</span>
                </div>
                <div className='text-xs text-muted-foreground'>
                  {closer(row)}
                </div>
              </li>
            ))}
          </ul>
          <p className='text-xs text-muted-foreground'>
            {t(
              noAccounting
                ? 'stockUi.period.orderPlain'
                : 'stockUi.period.order',
            )}
          </p>
        </section>
      ) : null}

      <PeriodCloseDialog
        open={dialog}
        onClose={() => setDialog(false)}
        preview={previewData}
        drafts={draftCount}
        onDone={() => periods.reload()}
      />
      <ConfirmDialog
        open={reopening !== undefined}
        onClose={() => setReopening(undefined)}
        eyebrow={t('stockUi.period.title')}
        title={t('stockUi.period.reopenTitle', {
          month: reopening ? monthText(reopening.period) : '',
        })}
        description={t('stockUi.period.reopenBody')}
        confirmLabel={t('stockUi.period.reopen')}
        tone='neutral'
        busy={busy}
        error={problem}
        onConfirm={() => void reopen()}
      />
    </PageContainer>
  );
}

export default PeriodClosePage;

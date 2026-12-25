import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  Calculator,
  CalendarCheck,
  Lock,
  Plus,
  RotateCcw,
  TriangleAlert,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { EmptyState } from '#components/empty-state';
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
  numberText,
  periodParts,
  signedText,
  useStockWrite,
  type PeriodKind,
  type PeriodPreview,
  type PeriodView,
} from './data.js';
import { blockerText } from './period-blockers.js';
import { PeriodCloseDialog } from './period-close-dialog.js';
import { PeriodClosingCard } from './period-closing-card.js';
import { DRAFT_ENTRIES_PATH } from './voucher-config.js';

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

/** A signed amount in the ordinary text colour: red is for errors only, so a rise is not painted (owner 18/12/2026). */
function Money({ value }: { readonly value: number }): ReactElement {
  const { i18n } = useTranslation();
  return (
    <span className='tabular-nums'>{signedText(value, i18n.language)}</span>
  );
}

/** The bar of one part of a period: its share of the busiest part, in the muted tone (no status colour). */
function PartBar({ ratio }: { readonly ratio: number }): ReactElement {
  return (
    <div
      className='h-2 min-w-16 overflow-hidden rounded-full bg-muted'
      aria-hidden
    >
      <div
        className='h-full rounded-full bg-muted-foreground/50'
        style={{ width: `${Math.max(2, Math.round(ratio * 100))}%` }}
      />
    </div>
  );
}

function daysBetween(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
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
  const company = useListData<{
    data: {
      inventoryAccountingMethod: string;
      valuationPeriodKind?: PeriodKind;
    };
  }>('accounting/company', { remember: true });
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
  // No ended period waits: the one still going is shown with what is provisional in it and the day it can be closed.
  const going = target
    ? undefined
    : rows.find((row) => shownOf(row) === 'open');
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

  // The period as the sentence names it: "tháng 7", "quý 3", "năm 2026" (and with a capital where it starts the sentence).
  const kind: PeriodKind =
    company.data?.data.valuationPeriodKind ?? rows[0]?.periodKind ?? 'month';
  const names = (period: string): { period: string; periodCap: string } => {
    const parts = periodParts(period);
    return {
      period: t(`stockUi.period.names.${parts.kind}`, { n: parts.n }),
      periodCap: t(`stockUi.period.namesCap.${parts.kind}`, { n: parts.n }),
    };
  };
  const year = rows[0]
    ? rows[0].period.slice(0, 4)
    : companyToday().slice(0, 4);
  const unit = t(`stockUi.period.units.${kind}`);
  const subKind =
    kind === 'quarter' ? 'month' : kind === 'year' ? 'quarter' : undefined;
  const nameYear = (period: string): string => {
    const parts = periodParts(period);
    return t(`stockUi.period.namesYear.${parts.kind}`, {
      n: parts.n,
      year: period.slice(0, 4),
    });
  };
  const shortDay = (day: string): string => dayText(day).slice(0, 5);
  const subName = (label: string): string =>
    label.includes('Q')
      ? t('stockUi.period.namesCap.quarter', { n: label.slice(-1) })
      : t('stockUi.period.namesCap.month', { n: Number(label.slice(5)) });
  /** The parts of a period with a bar each: a month of a quarter, a quarter of a year. */
  const parts = (
    list: readonly { period: string; rows: number; delta?: number }[],
    showDelta: boolean,
    untilNow = false,
  ): ReactElement => {
    // The bar is as long as the change in money when the list shows one (the busiest month changes most), else as long as the issue rows.
    const size = (part: { rows: number; delta?: number }): number =>
      showDelta && part.delta !== undefined ? Math.abs(part.delta) : part.rows;
    const top = Math.max(1, ...list.map(size));
    return (
      <div className='flex flex-col'>
        <div className='grid grid-cols-[6.5rem_1fr_4.5rem] items-center gap-x-3 border-b py-1 text-xs text-muted-foreground sm:grid-cols-[8rem_1fr_6rem_8rem]'>
          <span>{t(`stockUi.period.kinds.${subKind ?? 'month'}`)}</span>
          <span aria-hidden />
          <span className='text-right max-sm:hidden'>
            {t('stockUi.period.sub.rows')}
          </span>
          <span className='text-right'>
            {showDelta ? (
              t('stockUi.period.sub.change')
            ) : (
              <span className='sm:hidden'>{t('stockUi.period.sub.rows')}</span>
            )}
          </span>
        </div>
        {list.map((part, index) => (
          <div
            key={part.period}
            className='grid grid-cols-[6.5rem_1fr_4.5rem] items-center gap-x-3 border-b py-1.5 text-sm last:border-b-0 sm:grid-cols-[8rem_1fr_6rem_8rem]'
          >
            <span className='font-medium'>
              {untilNow && index === list.length - 1
                ? t('stockUi.period.sub.untilNow', {
                    name: subName(part.period),
                  })
                : subName(part.period)}
            </span>
            <PartBar ratio={size(part) / top} />
            <span className='text-right tabular-nums text-muted-foreground max-sm:hidden'>
              {numberText(part.rows, language)}
            </span>
            <span className='text-right tabular-nums'>
              {showDelta && part.delta !== undefined ? (
                <Money value={part.delta} />
              ) : (
                <span className='sm:hidden'>
                  {numberText(part.rows, language)}
                </span>
              )}
            </span>
          </div>
        ))}
      </div>
    );
  };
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
              className='h-auto p-0 max-md:hidden'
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
          <div className='flex shrink-0 flex-wrap gap-x-3 rounded-md border px-3 py-1.5 text-sm whitespace-nowrap'>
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
        <div
          data-slot='period-kind-chip'
          className='flex shrink-0 flex-wrap gap-x-3 rounded-md border px-3 py-1.5 text-sm whitespace-nowrap'
        >
          <Lock
            className='mt-0.5 size-3.5 self-center text-muted-foreground'
            aria-hidden
          />
          <span className='text-muted-foreground'>
            {periodic
              ? t('stockUi.closing.kind')
              : t('stockUi.settings.valuationPeriodKind.label')}
          </span>
          <strong className='font-semibold'>
            {t(`stockUi.period.kinds.${kind}`)}
          </strong>
        </div>
        <p className='text-sm text-muted-foreground'>
          {periodic && kind !== 'month'
            ? t('stockUi.period.periodicKind', { unit })
            : !periodic && kind !== 'month'
              ? t('stockUi.period.modeKind', { unit })
              : t(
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
          <PeriodClosingCard today={companyToday()} kind={kind} />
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
            {going && !target ? (
              <StatusBadge status='draft'>
                {t('stockUi.period.goingChip', names(going.period))}
              </StatusBadge>
            ) : null}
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
                  ? t('stockUi.period.cardRunning', names(target.period))
                  : target.status === 'Failed'
                    ? t('stockUi.period.cardFailed', names(target.period))
                    : t('stockUi.period.cardPending', names(target.period))}
              </StatusBadge>
            ) : null}
          </div>
          {target && previewData ? (
            <>
              <dl className='grid grid-cols-2 gap-4 sm:grid-cols-3'>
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
                  {kind === 'month' ? null : (
                    <dd className='text-xs text-muted-foreground'>
                      {t('stockUi.period.rangeLine', {
                        from: shortDay(target.startDate),
                        to: dayText(target.endDate),
                      })}
                    </dd>
                  )}
                </div>
                <div className='col-span-2 sm:col-span-1'>
                  <dt className='text-xs text-muted-foreground'>
                    {t('stockUi.period.expectedChange')}
                  </dt>
                  <dd className='text-xl font-semibold'>
                    <Money value={previewData.delta} />
                  </dd>
                  {kind === 'month' ? null : (
                    <dd className='text-xs text-muted-foreground'>
                      {t('stockUi.period.dialog.rowsSub')}
                    </dd>
                  )}
                </div>
              </dl>
              {subKind && (previewData.subPeriods?.length ?? 0) > 0 ? (
                <div className='flex flex-col gap-1'>
                  <h3 className='flex flex-wrap items-baseline gap-x-2 text-sm font-semibold'>
                    {t(
                      `stockUi.period.sub.${kind as 'quarter' | 'year'}.title`,
                    )}
                    <span className='text-sm font-normal text-muted-foreground'>
                      {t(
                        `stockUi.period.sub.${kind as 'quarter' | 'year'}.note`,
                      )}
                    </span>
                  </h3>
                  {parts(previewData.subPeriods ?? [], true)}
                </div>
              ) : null}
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
                  <p className='text-xs text-muted-foreground'>
                    {t('stockUi.period.runningLock', {
                      from: shortDay(running.startDate),
                      to: dayText(running.endDate),
                    })}
                  </p>
                </div>
              ) : (
                <>
                  {target.status === 'Failed' ? (
                    <div
                      role='alert'
                      data-slot='period-failed'
                      className='flex gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm'
                    >
                      <TriangleAlert
                        className='mt-0.5 size-4 shrink-0 text-destructive'
                        aria-hidden
                      />
                      <div className='flex flex-col gap-2'>
                        <p>
                          <strong className='font-semibold'>
                            {t('stockUi.period.failedTitle', {
                              ...names(target.period),
                              count: Math.max(1, previewData.itemErrors.length),
                            })}
                          </strong>{' '}
                          {previewData.itemErrors[0]?.message ??
                            target.errorLog ??
                            ''}{' '}
                          {t('stockUi.period.failedTail')}
                        </p>
                        {previewData.itemErrors[0] ? (
                          <div>
                            <Button
                              variant='outline'
                              size='sm'
                              nativeButton={false}
                              render={
                                <Link
                                  to={`/stock/reports/ledger?item=${encodeURIComponent(previewData.itemErrors[0].itemCode)}`}
                                />
                              }
                            >
                              {t('stockUi.period.viewItemLedger')}
                            </Button>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                  <div className='flex flex-wrap items-center gap-3'>
                    {mayClose ? (
                      <Button
                        onClick={() => setDialog(true)}
                        disabled={
                          previewData.itemCount === 0 ||
                          previewData.blockers.length > 0
                        }
                      >
                        {target.status === 'Failed' ? (
                          <RotateCcw aria-hidden />
                        ) : (
                          <CalendarCheck aria-hidden />
                        )}
                        {target.status === 'Failed'
                          ? t('stockUi.period.closeAgain', names(target.period))
                          : t('stockUi.period.close', names(target.period))}
                      </Button>
                    ) : null}
                    <Button variant='ghost' onClick={() => setDialog(true)}>
                      {t('stockUi.period.viewRows', {
                        count: previewData.rowCount,
                      })}
                    </Button>
                  </div>
                  {previewData.blockers.length > 0 ? (
                    <ul className='flex list-disc flex-col gap-1 pl-5 text-sm text-destructive'>
                      {previewData.blockers.map((blocker) => (
                        <li key={blocker.reason}>{blockerText(t, blocker)}</li>
                      ))}
                    </ul>
                  ) : null}
                  <p className='text-xs text-muted-foreground'>
                    {t(
                      kind === 'month'
                        ? 'stockUi.period.locksNote'
                        : 'stockUi.period.locksNoteKind',
                      names(target.period),
                    )}
                    {draftCount > 0 ? (
                      <>
                        {' '}
                        {t('stockUi.period.draftsNote', {
                          count: draftCount,
                          ...names(target.period),
                        })}{' '}
                        <Link
                          className='font-medium text-primary hover:underline'
                          to={DRAFT_ENTRIES_PATH}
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
          ) : going && !target ? (
            <>
              <dl className='grid grid-cols-2 gap-4 sm:grid-cols-3'>
                <div>
                  <dt className='text-xs text-muted-foreground'>
                    {t('stockUi.period.items')}
                  </dt>
                  <dd className='text-xl font-semibold tabular-nums'>
                    {numberText(going.itemsTotal, language)}
                  </dd>
                </div>
                <div>
                  <dt className='text-xs text-muted-foreground'>
                    {t('stockUi.period.rows')}
                  </dt>
                  <dd className='text-xl font-semibold tabular-nums'>
                    {numberText(going.rowsTotal, language)}
                  </dd>
                  <dd className='text-xs text-muted-foreground'>
                    {t('stockUi.period.since', {
                      from: dayText(going.startDate),
                    })}
                  </dd>
                </div>
                <div className='col-span-2 sm:col-span-1'>
                  <dt className='text-xs text-muted-foreground'>
                    {t('stockUi.period.closableLabel')}
                  </dt>
                  <dd className='text-xl font-semibold'>
                    {dayText(NEXT_DAY(going.endDate))}
                  </dd>
                  <dd className='text-xs text-muted-foreground'>
                    {t('stockUi.period.daysLeft', {
                      count: Math.max(
                        0,
                        daysBetween(companyToday(), going.endDate) + 1,
                      ),
                    })}
                  </dd>
                </div>
              </dl>
              {subKind && (going.subRows?.length ?? 0) > 0 ? (
                <div className='flex flex-col gap-1'>
                  <h3 className='text-sm font-semibold'>
                    {t(
                      `stockUi.period.sub.${kind as 'quarter' | 'year'}.rowsTitle`,
                    )}
                  </h3>
                  {parts(going.subRows ?? [], false, true)}
                </div>
              ) : null}
              <p className='rounded-lg border border-(--status-warning)/30 bg-(--status-warning-background) p-3 text-sm'>
                {t('stockUi.period.goingNote', names(going.period))}
              </p>
            </>
          ) : rows.length === 0 && !periods.loading ? (
            <EmptyState
              icon={CalendarCheck}
              tone='teal'
              className='border-0'
              title={t('stockUi.period.emptyTitle')}
              description={t('stockUi.period.emptyText', { unit })}
              action={
                <div className='flex flex-wrap justify-center gap-2'>
                  <Button
                    nativeButton={false}
                    render={<Link to='/stock/entries/new' />}
                  >
                    <Plus aria-hidden />
                    {t('stockUi.period.emptyEntry')}
                  </Button>
                  <Button
                    variant='outline'
                    nativeButton={false}
                    render={<Link to='/settings/general/stock' />}
                  >
                    {t('stockUi.period.emptySettings')}
                  </Button>
                </div>
              }
            />
          ) : (
            <p className='text-sm text-muted-foreground'>
              {periods.loading || target
                ? t('stockUi.period.loading')
                : t('stockUi.period.allClosed')}
            </p>
          )}
        </section>
      )}

      {!periodic && rows.length > 0 ? (
        <section className='flex flex-col gap-3'>
          <h2 className='flex items-baseline gap-2 text-sm font-semibold'>
            {t(`stockUi.period.lists.${kind}`)}
            {kind === 'year' ? null : (
              <span className='font-normal text-muted-foreground'>
                {t('stockUi.period.year', { year })}
              </span>
            )}
          </h2>
          <div className='hidden rounded-xl border md:block'>
            <Table
              data-column-lines
              className={`${kind === 'month' ? '[&_tbody_tr]:h-8!' : '[&_tbody_tr]:h-12!'} [&_td]:py-0! [&_th]:h-[30px] [&_th]:leading-4! ${kind === 'month' ? 'pointer-coarse:[&_tbody_tr]:h-11!' : 'pointer-coarse:[&_tbody_tr]:h-12!'} pointer-coarse:[&_th]:h-11`}
            >
              <TableHeader>
                <TableRow>
                  <TableHead>
                    {t(`stockUi.period.columnsKind.${kind}`)}
                  </TableHead>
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
                    className='data-[state=selected]:bg-accent! data-[state=selected]:[--row-surface:var(--accent)]! hover:bg-accent'
                  >
                    <TableCell>
                      <div className='font-semibold'>
                        {kind === 'month'
                          ? t('stockUi.period.monthName', names(row.period))
                          : nameYear(row.period).replace(/^./u, (c) =>
                              c.toUpperCase(),
                            )}
                      </div>
                      {kind === 'month' ? null : (
                        <div className='text-xs text-muted-foreground'>
                          {t('stockUi.period.rangeLine', {
                            from: shortDay(row.startDate),
                            to: dayText(row.endDate),
                          })}
                        </div>
                      )}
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
                    {kind === 'month'
                      ? t('stockUi.period.monthName', names(row.period))
                      : nameYear(row.period).replace(/^./u, (c) =>
                          c.toUpperCase(),
                        )}
                    {kind === 'month' ? null : (
                      <span className='block text-xs font-normal text-muted-foreground'>
                        {t('stockUi.period.rangeLine', {
                          from: shortDay(row.startDate),
                          to: dayText(row.endDate),
                        })}
                      </span>
                    )}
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
                {mayClose &&
                shownOf(row) === 'closed' &&
                newestClosed?.period === row.period ? (
                  <Button
                    variant='link'
                    className='h-auto self-start p-0 md:hidden'
                    onClick={() => setReopening(row)}
                  >
                    {t('stockUi.period.reopenOf', names(row.period))}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
          <p className='text-xs text-muted-foreground'>
            {kind === 'month'
              ? t(
                  noAccounting
                    ? 'stockUi.period.orderPlain'
                    : 'stockUi.period.order',
                )
              : t(
                  noAccounting
                    ? 'stockUi.period.orderKindPlain'
                    : 'stockUi.period.orderKindAcc',
                  { unit, rule: t(`stockUi.period.reopenRule.${kind}`) },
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
        title={t(
          'stockUi.period.reopenAsk',
          reopening ? { period: nameYear(reopening.period) } : { period: '' },
        )}
        description={
          reopening
            ? kind === 'month'
              ? t('stockUi.period.reopenBody')
              : t('stockUi.period.reopenIntro', {
                  unit,
                  sub: t(`stockUi.period.units.${subKind ?? 'month'}`),
                  from: shortDay(reopening.startDate),
                  to: dayText(reopening.endDate),
                })
            : undefined
        }
        confirmLabel={t(
          'stockUi.period.reopenOf',
          reopening ? names(reopening.period) : { period: '' },
        )}
        tone='neutral'
        busy={busy}
        error={problem}
        onConfirm={() => void reopen()}
      >
        {reopening ? (
          <div className='flex flex-col gap-2 text-sm'>
            <div className='flex justify-between gap-4'>
              <dt className='text-muted-foreground'>
                {t('stockUi.period.reopenRows')}
              </dt>
              <dd className='tabular-nums'>
                {numberText(reopening.rowsTotal, language)}
              </dd>
            </div>
            {noAccounting ? null : (
              <div className='flex justify-between gap-4'>
                <dt className='text-muted-foreground'>
                  {t('stockUi.period.reopenEntries')}
                </dt>
                <dd className='tabular-nums'>
                  <Money value={reopening.valueChange ?? 0} />
                </dd>
              </div>
            )}
            <div className='flex justify-between gap-4'>
              <dt className='text-muted-foreground'>
                {t('stockUi.period.reopenLock')}
              </dt>
              <dd className='tabular-nums'>
                {dayText(
                  new Date(
                    Date.parse(`${reopening.startDate}T00:00:00Z`) - 86_400_000,
                  )
                    .toISOString()
                    .slice(0, 10),
                )}
              </dd>
            </div>
            <p className='text-xs text-muted-foreground'>
              {t('stockUi.period.reopenNote', {
                period: names(reopening.period).period,
                next: (() => {
                  const next = rows.find(
                    (row) => row.startDate === NEXT_DAY(reopening.endDate),
                  );
                  return next ? names(next.period).period : '';
                })(),
              })}
            </p>
          </div>
        ) : null}
      </ConfirmDialog>
    </PageContainer>
  );
}

export default PeriodClosePage;

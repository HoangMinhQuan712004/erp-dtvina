import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Check, ClipboardList } from 'lucide-react';
import { Link } from 'react-router';
import { useEffect, useMemo, useState, type ReactElement } from 'react';

import { ConfirmDialog } from '#components/overlay';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import { isRefusal, numberText, useStockWrite } from './data.js';

/**
 * The "Kết chuyển cuối kỳ" card of a company that counts stock at the end of the period (K1c; TT133 Điều 60, 61, 62 and TT99 khoản 13b).
 * The person picks a period (month, quarter or year that has ended), sees what the closing would work out (opening, receipts, counted
 * closing, issued value, the split by use), then makes the closing voucher, has the figures worked out in the background, may change the
 * split, and posts it. A posted closing is cancelled from here too while the period after it has no closing.
 */
type Kind = 'month' | 'quarter' | 'year';

interface PeriodChoice {
  readonly value: string;
  readonly label: string;
  readonly start: string;
  readonly end: string;
}

interface SplitRow {
  readonly stockAccount: string;
  readonly useAccount: string;
  readonly amount: number;
}

interface Preview {
  readonly framework: string;
  readonly accounts: Readonly<
    Record<string, { readonly number: string; readonly name: string }>
  >;
  readonly totals: {
    readonly openingValue: number;
    readonly receiptValue: number;
    readonly closingValue: number;
    readonly issueValue: number;
  };
  readonly itemCount: number;
  readonly splits: readonly SplitRow[];
  readonly missing: readonly {
    readonly itemCode: string;
    readonly warehouse: string;
  }[];
  readonly missingCount: number;
  readonly pairCount?: number;
  readonly countVouchers?: number;
  readonly warehouses?: { readonly total: number; readonly counted: number };
}

/** What a period has counted and who carried it over (`stock/period-closings/coverage`). */
interface Coverage {
  readonly startDate: string;
  readonly warehouses: { readonly total: number; readonly counted: number };
  readonly countVouchers: number;
  readonly closedByName: string | null;
  readonly closedAt: string | null;
}

interface ClosingRow {
  readonly id: string;
  readonly number?: string | null;
  readonly status: string;
  readonly runStatus?: string | null;
  readonly periodKind: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly errorLog?: string | null;
  readonly totalIssueValue?: number | string | null;
  readonly version?: number;
}

interface ClosingRecord extends ClosingRow {
  readonly lines?: {
    readonly splits?: readonly {
      readonly stockAccount: string;
      readonly useAccount: string;
      readonly amount: number | string;
    }[];
  };
}

/** `2026-Q3` as "Q3/2026", `2026-07` as "07/2026", `2026` as it is. */
function periodLabel(period: string): string {
  if (/^\d{4}-Q\d$/u.test(period))
    return `${period.slice(5)}/${period.slice(0, 4)}`;
  if (/^\d{4}-\d\d$/u.test(period))
    return `${period.slice(5)}/${period.slice(0, 4)}`;
  return period;
}

const pad = (value: number): string => String(value).padStart(2, '0');
const lastDay = (year: number, month: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

/** The periods of a kind that have ended, newest first. */
function periodsOf(kind: Kind, today: string): PeriodChoice[] {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const list: PeriodChoice[] = [];
  if (kind === 'month') {
    for (let at = 0; at < 24; at += 1) {
      const index = year * 12 + (month - 1) - 1 - at;
      const y = Math.floor(index / 12);
      const m = (index % 12) + 1;
      list.push({
        value: `${y}-${pad(m)}`,
        label: `${pad(m)}/${y}`,
        start: `${y}-${pad(m)}-01`,
        end: `${y}-${pad(m)}-${pad(lastDay(y, m))}`,
      });
    }
  } else if (kind === 'quarter') {
    const current = year * 4 + Math.floor((month - 1) / 3);
    for (let at = 1; at <= 12; at += 1) {
      const index = current - at;
      const y = Math.floor(index / 4);
      const q = (index % 4) + 1;
      const endMonth = q * 3;
      list.push({
        value: `${y}-Q${q}`,
        label: `Q${q}/${y}`,
        start: `${y}-${pad(endMonth - 2)}-01`,
        end: `${y}-${pad(endMonth)}-${pad(lastDay(y, endMonth))}`,
      });
    }
  } else {
    for (let at = 1; at <= 5; at += 1) {
      const y = year - at;
      list.push({
        value: String(y),
        label: String(y),
        start: `${y}-01-01`,
        end: `${y}-12-31`,
      });
    }
  }
  return list;
}

/**
 * The period of the closing is the company's, chosen once in Thiết lập kho (Loại công ty, đợt 3): it is not picked here. The periods are the ones
 * of the company's fiscal year that the server lists; a person who may not read that list gets the calendar ones.
 */
export function PeriodClosingCard({
  today,
  kind = 'month',
}: {
  readonly today: string;
  readonly kind?: Kind;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const api = useApiClient();
  const write = useStockWrite();
  const listed = useListData<{
    data: readonly { period: string; startDate: string; endDate: string }[];
  }>('stock/valuation/periods', { scopes: ['stock/valuation'] });
  const choices = useMemo(() => {
    const own = (listed.data?.data ?? [])
      .filter((row) => row.endDate < today)
      .map((row) => ({
        value: row.period,
        label: periodLabel(row.period),
        start: row.startDate,
        end: row.endDate,
      }));
    return own.length > 0 ? own : periodsOf(kind, today);
  }, [listed.data, kind, today]);
  const rowsAll = listed.data?.data ?? [];
  const [coverage, setCoverage] = useState<Record<string, Coverage>>({});
  const coverKey = rowsAll
    .map((row) => `${row.startDate}:${row.endDate}`)
    .join(',');
  const [previewed, setPreview] = useState<{
    readonly key: string;
    readonly value: Preview;
  }>();
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [edited, setEdited] = useState<Record<number, string>>();

  const closings = useListData<{ data: { items: readonly ClosingRow[] } }>(
    'documents/stockPeriodClosing/records?limit=100',
    { scopes: ['documents/stockPeriodClosing', 'stock/period-closings'] },
  );
  const closingOf = (start: string, end: string): ClosingRow | undefined =>
    (closings.data?.data.items ?? []).find(
      (row) =>
        row.status !== 'cancelled' &&
        row.periodKind === kind &&
        String(row.startDate).slice(0, 10) === start &&
        String(row.endDate).slice(0, 10) === end,
    );
  // The period the card works on is not chosen: it is the oldest ended one that is not carried over yet (they go in order).
  const choice =
    [...choices]
      .reverse()
      .find((item) => closingOf(item.start, item.end)?.status !== 'approved') ??
    choices[0];
  const found = choice ? closingOf(choice.start, choice.end) : undefined;
  const record = useListData<{ data: ClosingRecord }>(
    found
      ? `documents/stockPeriodClosing/records/${encodeURIComponent(found.id)}`
      : 'documents/stockPeriodClosing/records',
    {
      active: Boolean(found),
      scopes: ['documents/stockPeriodClosing', 'stock/period-closings'],
    },
  );
  const current = found ? record.data?.data : undefined;
  const runStatus = current?.runStatus ?? found?.runStatus ?? 'Draft';

  // How many warehouses each period has counted, and who carried it over, for the "Các quý" table.
  const settled = found ? `${found.id}:${found.status}:${runStatus}` : 'none';
  useEffect(() => {
    if (coverKey === '') return;
    let live = true;
    void api
      .request<{ data: readonly Coverage[] }>({
        path: 'stock/period-closings/coverage',
        method: 'POST',
        json: {
          periodKind: kind,
          periods: coverKey.split(',').map((range) => {
            const [startDate, endDate] = range.split(':');
            return { startDate, endDate };
          }),
        },
      })
      .then(({ data }) => {
        if (live)
          setCoverage(
            Object.fromEntries(data.map((row) => [row.startDate, row])),
          );
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, kind, coverKey, settled]);

  // The figures the closing would work out, read again when the period changes or a closing is made or posted.
  useEffect(() => {
    if (!choice) return;
    let live = true;
    const key = `${kind}:${choice.start}:${choice.end}:${settled}`;
    void api
      .request<{ data: Preview }>({
        path: 'stock/period-closings/preview',
        method: 'POST',
        json: {
          periodKind: kind,
          startDate: choice.start,
          endDate: choice.end,
        },
      })
      .then(({ data }) => {
        if (live) {
          setPreview({ key, value: data });
          setProblem(undefined);
        }
      })
      .catch((error: unknown) => {
        if (live)
          setProblem(
            isRefusal(error)
              ? error.message
              : t('stockUi.closing.previewFailed'),
          );
      });
    return () => {
      live = false;
    };
  }, [api, kind, choice, settled, t]);
  const preview =
    previewed &&
    choice &&
    previewed.key === `${kind}:${choice.start}:${choice.end}:${settled}`
      ? previewed.value
      : undefined;

  // A closing being worked out is read again until it is done.
  useEffect(() => {
    if (runStatus !== 'Queued' && runStatus !== 'Running') return;
    const timer = window.setInterval(() => {
      closings.reload();
      record.reload();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [runStatus, closings, record]);

  const accountText = (id: string): string => {
    const account = preview?.accounts[id];
    return account ? `${account.number} ${account.name}` : id;
  };
  const splits: readonly SplitRow[] =
    found && current?.lines?.splits
      ? current.lines.splits.map((row) => ({
          stockAccount: row.stockAccount,
          useAccount: row.useAccount,
          amount: Number(row.amount),
        }))
      : (preview?.splits ?? []);

  const act = async (work: () => Promise<unknown>): Promise<void> => {
    setBusy(true);
    setProblem(undefined);
    try {
      await work();
      closings.reload();
      record.reload();
    } catch (error) {
      setProblem(
        isRefusal(error) ? error.message : t('stockUi.closing.failed'),
      );
    } finally {
      setBusy(false);
    }
  };
  const make = (): Promise<void> =>
    act(() =>
      write(
        'POST',
        'documents/stockPeriodClosing/records',
        {
          values: {
            periodKind: kind,
            startDate: choice?.start,
            endDate: choice?.end,
          },
        },
        ['documents/stockPeriodClosing', 'stock/period-closings'],
      ),
    );
  const run = (): Promise<void> =>
    act(() =>
      write(
        'POST',
        `stock/period-closings/${encodeURIComponent(found?.id ?? '')}/run`,
        {},
        ['stock/period-closings'],
      ),
    );
  const post = (): Promise<void> =>
    act(() =>
      write(
        'POST',
        `documents/stockPeriodClosing/records/${encodeURIComponent(found?.id ?? '')}/transitions/submit`,
        {},
        ['documents/stockPeriodClosing'],
      ),
    );
  const cancel = (): Promise<void> =>
    act(async () => {
      await write(
        'POST',
        `documents/stockPeriodClosing/records/${encodeURIComponent(found?.id ?? '')}/transitions/cancel`,
        { reason: t('stockUi.closing.cancelReason') },
        ['documents/stockPeriodClosing'],
      );
      setCancelling(false);
    });
  const saveSplits = (): Promise<void> =>
    act(async () => {
      const rows = splits.map((row, index) => ({
        values: {
          stockAccount: row.stockAccount,
          useAccount: row.useAccount,
          amount:
            edited?.[index] !== undefined
              ? Number(edited[index].replace(',', '.'))
              : row.amount,
        },
      }));
      await write(
        'PATCH',
        `documents/stockPeriodClosing/records/${encodeURIComponent(found?.id ?? '')}`,
        { lines: { splits: rows } },
        ['documents/stockPeriodClosing'],
      );
      setEdited(undefined);
    });

  const unit = t(`stockUi.period.units.${kind}`);
  const nameOf = (
    period: string,
  ): { period: string; periodCap: string; yearCap: string } => {
    const label = /^\d{4}-Q\d$/u.test(period)
      ? { kind: 'quarter', n: period.slice(6) }
      : /^\d{4}$/u.test(period)
        ? { kind: 'year', n: period }
        : { kind: 'month', n: String(Number(period.slice(5, 7))) };
    return {
      period: t(`stockUi.period.names.${label.kind}`, { n: label.n }),
      periodCap: t(`stockUi.period.namesCap.${label.kind}`, { n: label.n }),
      yearCap: t(`stockUi.period.namesYear.${label.kind}`, {
        n: label.n,
        year: period.slice(0, 4),
      }).replace(/^./u, (c) => c.toUpperCase()),
    };
  };
  const chip = (): ReactElement => {
    if (!found)
      return (
        <StatusBadge status='review'>
          {choice
            ? t('stockUi.closing.chipNone', nameOf(choice.value))
            : t('stockUi.closing.status.none')}
        </StatusBadge>
      );
    if (found.status === 'approved')
      return (
        <StatusBadge status='closed'>
          {t('stockUi.closing.status.posted')}
        </StatusBadge>
      );
    if (runStatus === 'Queued' || runStatus === 'Running')
      return (
        <StatusBadge status='draft'>
          {t('stockUi.closing.status.running')}
        </StatusBadge>
      );
    if (runStatus === 'Failed')
      return (
        <StatusBadge status='cancelled'>
          {t('stockUi.closing.status.failed')}
        </StatusBadge>
      );
    if (runStatus === 'Completed')
      return (
        <StatusBadge status='review'>
          {t('stockUi.closing.status.ready')}
        </StatusBadge>
      );
    return (
      <StatusBadge status='draft'>
        {t('stockUi.closing.status.draft')}
      </StatusBadge>
    );
  };

  const totals = preview?.totals;
  const posted = found?.status === 'approved';
  const editable = Boolean(found) && !posted && runStatus === 'Completed';
  const money = (value: number): string => numberText(value, language);

  const step = (
    n: number,
    done: boolean,
    title: string,
    body: ReactElement,
  ): ReactElement => (
    <div className='flex flex-col gap-2 border-t pt-3 first:border-t-0 first:pt-0'>
      <div className='flex items-center gap-2 text-sm font-semibold'>
        <span
          className={`flex size-6 items-center justify-center rounded-full text-xs ${done ? 'bg-(--status-success-background) text-(--status-success)' : 'bg-muted text-muted-foreground'}`}
        >
          {done ? <Check className='size-3.5' aria-hidden /> : n}
        </span>
        {title}
      </div>
      <div className='pl-8 text-sm'>{body}</div>
    </div>
  );
  const splitLine = (row: SplitRow): string =>
    `${accountText(row.useAccount)} ${money(row.amount)}`;
  const costNames = choice
    ? nameOf(choice.value)
    : { period: '', periodCap: '', yearCap: '' };
  const yearOfChoice = choice ? choice.value.slice(0, 4) : '';

  return (
    <>
      <section
        className='flex flex-col gap-4 rounded-xl border p-4 sm:p-5'
        aria-label={t('stockUi.closing.card')}
        data-slot='stock-period-closing'
      >
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <h2 className='flex items-center gap-2 text-sm font-semibold'>
            <ClipboardList
              className='size-4 text-muted-foreground'
              aria-hidden
            />
            {t('stockUi.closing.card')}
          </h2>
          {chip()}
        </div>
        {choice ? (
          <p className='-mt-2 text-sm text-muted-foreground'>
            {t('stockUi.closing.periodLine', {
              period: costNames.yearCap,
              from: dayText(choice.start).slice(0, 5),
              to: dayText(choice.end),
            })}
          </p>
        ) : null}

        {problem ? (
          <p className='text-sm text-destructive' role='alert'>
            {problem}
          </p>
        ) : null}
        {found?.errorLog && runStatus === 'Failed' ? (
          <p className='text-sm text-destructive' role='alert'>
            {found.errorLog}
          </p>
        ) : null}

        {preview ? (
          <div className='flex flex-col gap-3'>
            {step(
              1,
              preview.missingCount === 0,
              t('stockUi.closing.step1'),
              preview.missingCount > 0 ? (
                <p
                  className='text-destructive'
                  role='alert'
                  data-slot='stock-closing-missing'
                >
                  {t('stockUi.closing.missing', {
                    count: preview.missingCount,
                  })}
                </p>
              ) : (
                <p>
                  {preview.warehouses
                    ? t('stockUi.closing.counted', {
                        counted: numberText(
                          preview.warehouses.counted,
                          language,
                        ),
                        total: numberText(preview.warehouses.total, language),
                        pairs: numberText(
                          preview.pairCount ?? preview.itemCount,
                          language,
                        ),
                        day: dayText(choice?.end ?? ''),
                      })
                    : t('stockUi.closing.countedItems', {
                        count: numberText(preview.itemCount, language),
                        day: dayText(choice?.end ?? ''),
                      })}{' '}
                  {(preview.countVouchers ?? 0) > 0 ? (
                    <Link
                      className='font-medium text-primary hover:underline'
                      to='/stock/counts'
                    >
                      {t('stockUi.closing.viewCounts', {
                        count: preview.countVouchers,
                      })}
                    </Link>
                  ) : null}
                </p>
              ),
            )}
            {totals
              ? step(
                  2,
                  preview.missingCount === 0,
                  t('stockUi.closing.step2'),
                  <div className='flex flex-col gap-1'>
                    <dl className='flex max-w-[30rem] flex-col gap-2'>
                      {(
                        [
                          'openingValue',
                          'receiptValue',
                          'closingValue',
                          'issueValue',
                        ] as const
                      ).map((key) => (
                        <div
                          key={key}
                          className={`flex justify-between gap-4 ${key === 'issueValue' ? 'text-base font-semibold' : ''}`}
                        >
                          <dt
                            className={
                              key === 'issueValue'
                                ? ''
                                : 'text-muted-foreground'
                            }
                          >
                            {t(`stockUi.closing.totals.${key}`, { unit })}
                          </dt>
                          <dd className='tabular-nums'>{money(totals[key])}</dd>
                        </div>
                      ))}
                    </dl>
                    <Link
                      className='w-fit font-medium text-primary hover:underline'
                      to='/stock/reports/summary?period=month'
                    >
                      {t('stockUi.closing.viewItems', {
                        count: numberText(preview.itemCount, language),
                      })}
                    </Link>
                  </div>,
                )
              : null}
            {splits.length > 0
              ? step(
                  3,
                  posted,
                  t('stockUi.closing.step3'),
                  <div className='flex flex-col gap-2'>
                    <p>
                      {splits.map(splitLine).join(', ')}.{' '}
                      {editable ? (
                        <button
                          type='button'
                          className='font-medium text-primary hover:underline'
                          onClick={() => setEdited(edited ?? {})}
                        >
                          {t('stockUi.closing.editSplits')}
                        </button>
                      ) : null}
                    </p>
                    {edited ? (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>
                              {t('stockUi.closing.stockAccount')}
                            </TableHead>
                            <TableHead>
                              {t('stockUi.closing.useAccount')}
                            </TableHead>
                            <TableHead className='text-right'>
                              {t('stockUi.closing.amount')}
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {splits.map((row, index) => (
                            <TableRow
                              key={`${row.stockAccount}:${row.useAccount}`}
                            >
                              <TableCell>
                                {accountText(row.stockAccount)}
                              </TableCell>
                              <TableCell>
                                {accountText(row.useAccount)}
                              </TableCell>
                              <TableCell className='text-right tabular-nums'>
                                <Input
                                  inputMode='decimal'
                                  aria-label={t('stockUi.closing.amount')}
                                  value={edited[index] ?? String(row.amount)}
                                  onChange={(event) =>
                                    setEdited({
                                      ...edited,
                                      [index]: event.target.value,
                                    })
                                  }
                                  className='ml-auto w-36 text-right tabular-nums pointer-coarse:h-11'
                                />
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    ) : null}
                  </div>,
                )
              : null}
          </div>
        ) : null}

        <div className='flex flex-wrap items-center gap-2'>
          {!found ? (
            <Button
              onClick={() => void make()}
              disabled={busy || !preview || (preview?.itemCount ?? 0) === 0}
            >
              {t('stockUi.closing.make', costNames)}
            </Button>
          ) : null}
          {found &&
          !posted &&
          (runStatus === 'Draft' || runStatus === 'Failed') ? (
            <Button onClick={() => void run()} disabled={busy}>
              {t('stockUi.closing.run')}
            </Button>
          ) : null}
          {editable && edited ? (
            <Button
              variant='outline'
              onClick={() => void saveSplits()}
              disabled={busy}
            >
              {t('stockUi.closing.saveSplits')}
            </Button>
          ) : null}
          {editable && !edited ? (
            <Button onClick={() => void post()} disabled={busy}>
              {t('stockUi.closing.post')}
            </Button>
          ) : null}
          {posted ? (
            <Button
              variant='outline'
              onClick={() => setCancelling(true)}
              disabled={busy}
            >
              {t('stockUi.closing.cancel')}
            </Button>
          ) : null}
          {found?.number ? (
            <span className='text-sm text-muted-foreground'>
              {found.number}
            </span>
          ) : null}
        </div>

        <ConfirmDialog
          open={cancelling}
          onClose={() => setCancelling(false)}
          eyebrow={t('stockUi.closing.card')}
          title={t('stockUi.closing.cancelTitle')}
          description={t('stockUi.closing.cancelBody')}
          confirmLabel={t('stockUi.closing.cancel')}
          tone='danger'
          busy={busy}
          error={problem}
          onConfirm={() => void cancel()}
        />
      </section>
      {choices.length > 0 ? (
        <section className='flex flex-col gap-3'>
          <h2 className='flex items-baseline gap-2 text-sm font-semibold'>
            {t(`stockUi.period.lists.${kind}`)}
            {kind === 'year' ? null : (
              <span className='font-normal text-muted-foreground'>
                {t('stockUi.period.year', {
                  year: yearOfChoice || today.slice(0, 4),
                })}
              </span>
            )}
          </h2>
          <div className='rounded-xl border max-md:hidden'>
            <Table data-column-lines>
              <TableHeader>
                <TableRow>
                  <TableHead>
                    {t(`stockUi.period.columnsKind.${kind}`)}
                  </TableHead>
                  <TableHead>{t('stockUi.period.columns.status')}</TableHead>
                  <TableHead className='text-right'>
                    {t('stockUi.closing.columnCounted')}
                  </TableHead>
                  <TableHead className='text-right'>
                    {t('stockUi.closing.columnIssue')}
                  </TableHead>
                  <TableHead>{t('stockUi.closing.columnBy')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rowsAll.map((row) => {
                  const done = closingOf(row.startDate, row.endDate);
                  const going = row.endDate >= today;
                  return (
                    <TableRow
                      key={row.period}
                      data-state={
                        choice?.value === row.period ? 'selected' : undefined
                      }
                      className='h-12 data-[state=selected]:bg-accent! data-[state=selected]:[--row-surface:var(--accent)]! hover:bg-accent'
                    >
                      <TableCell>
                        <div className='font-semibold'>
                          {nameOf(row.period).yearCap}
                        </div>
                        <div className='text-xs text-muted-foreground'>
                          {t('stockUi.period.rangeLine', {
                            from: dayText(row.startDate).slice(0, 5),
                            to: dayText(row.endDate),
                          })}
                        </div>
                      </TableCell>
                      <TableCell>
                        {done?.status === 'approved' ? (
                          <StatusBadge status='closed'>
                            {t('stockUi.closing.status.posted')}
                          </StatusBadge>
                        ) : going ? (
                          <StatusBadge status='active'>
                            {t('stockUi.period.status.open')}
                          </StatusBadge>
                        ) : (
                          <StatusBadge status='review'>
                            {t('stockUi.closing.status.none')}
                          </StatusBadge>
                        )}
                      </TableCell>
                      <TableCell className='text-right tabular-nums'>
                        {coverage[row.startDate] ? (
                          t('stockUi.closing.countedOf', {
                            counted:
                              coverage[row.startDate]?.warehouses.counted,
                            total: coverage[row.startDate]?.warehouses.total,
                          })
                        ) : (
                          <span className='text-muted-foreground'>
                            {t('stockUi.unset')}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className='text-right tabular-nums'>
                        {done?.totalIssueValue != null ? (
                          money(Number(done.totalIssueValue))
                        ) : choice?.value === row.period && totals ? (
                          money(totals.issueValue)
                        ) : (
                          <span className='text-muted-foreground'>
                            {t('stockUi.closing.notWorked')}
                          </span>
                        )}
                      </TableCell>
                      <TableCell
                        className={
                          done?.status === 'approved'
                            ? ''
                            : 'text-muted-foreground'
                        }
                      >
                        {done?.status === 'approved'
                          ? [
                              coverage[row.startDate]?.closedByName,
                              coverage[row.startDate]?.closedAt
                                ? dayText(
                                    coverage[row.startDate]?.closedAt ?? '',
                                  )
                                : undefined,
                            ]
                              .filter(Boolean)
                              .join(', ')
                          : going
                            ? t('stockUi.closing.carryFrom', {
                                day: dayText(row.endDate),
                              })
                            : t('stockUi.closing.status.none')}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <ul className='flex flex-col gap-3 md:hidden'>
            {rowsAll.map((row) => {
              const done = closingOf(row.startDate, row.endDate);
              const going = row.endDate >= today;
              const cover = coverage[row.startDate];
              const posted = done?.status === 'approved';
              return (
                <li
                  key={row.period}
                  className={`flex flex-col gap-1.5 rounded-xl border p-3 ${choice?.value === row.period ? 'bg-accent' : ''}`}
                >
                  <div className='flex items-start justify-between gap-2'>
                    <div>
                      <div className='font-semibold'>
                        {nameOf(row.period).yearCap}
                      </div>
                      <div className='text-xs text-muted-foreground'>
                        {t('stockUi.period.rangeLine', {
                          from: dayText(row.startDate).slice(0, 5),
                          to: dayText(row.endDate),
                        })}
                      </div>
                    </div>
                    {posted ? (
                      <StatusBadge status='closed'>
                        {t('stockUi.closing.status.posted')}
                      </StatusBadge>
                    ) : going ? (
                      <StatusBadge status='active'>
                        {t('stockUi.period.status.open')}
                      </StatusBadge>
                    ) : (
                      <StatusBadge status='review'>
                        {t('stockUi.closing.status.none')}
                      </StatusBadge>
                    )}
                  </div>
                  <div className='flex items-baseline justify-between gap-2 text-sm tabular-nums'>
                    <span>
                      {cover
                        ? t('stockUi.closing.countedOf', {
                            counted: cover.warehouses.counted,
                            total: cover.warehouses.total,
                          })
                        : t('stockUi.unset')}
                    </span>
                    <span>
                      {done?.totalIssueValue != null
                        ? money(Number(done.totalIssueValue))
                        : choice?.value === row.period && totals
                          ? money(totals.issueValue)
                          : t('stockUi.closing.notWorked')}
                    </span>
                  </div>
                  <div className='text-xs text-muted-foreground'>
                    {posted
                      ? [
                          cover?.closedByName,
                          cover?.closedAt ? dayText(cover.closedAt) : undefined,
                        ]
                          .filter(Boolean)
                          .join(', ')
                      : going
                        ? t('stockUi.closing.carryFrom', {
                            day: dayText(row.endDate),
                          })
                        : t('stockUi.closing.status.none')}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </>
  );
}

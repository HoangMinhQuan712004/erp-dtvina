import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Calculator } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';

import { ConfirmDialog } from '#components/overlay';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '#components/ui/select';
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
  readonly accounts: Readonly<Record<string, { readonly number: string; readonly name: string }>>;
  readonly totals: {
    readonly openingValue: number;
    readonly receiptValue: number;
    readonly closingValue: number;
    readonly issueValue: number;
  };
  readonly itemCount: number;
  readonly splits: readonly SplitRow[];
  readonly missing: readonly { readonly itemCode: string; readonly warehouse: string }[];
  readonly missingCount: number;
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
  readonly lines?: { readonly splits?: readonly { readonly stockAccount: string; readonly useAccount: string; readonly amount: number | string }[] };
}

const pad = (value: number): string => String(value).padStart(2, '0');
const lastDay = (year: number, month: number): number => new Date(Date.UTC(year, month, 0)).getUTCDate();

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
      list.push({ value: `${y}-${pad(m)}`, label: `${pad(m)}/${y}`, start: `${y}-${pad(m)}-01`, end: `${y}-${pad(m)}-${pad(lastDay(y, m))}` });
    }
  } else if (kind === 'quarter') {
    const current = year * 4 + Math.floor((month - 1) / 3);
    for (let at = 1; at <= 12; at += 1) {
      const index = current - at;
      const y = Math.floor(index / 4);
      const q = (index % 4) + 1;
      const endMonth = q * 3;
      list.push({ value: `${y}-Q${q}`, label: `Q${q}/${y}`, start: `${y}-${pad(endMonth - 2)}-01`, end: `${y}-${pad(endMonth)}-${pad(lastDay(y, endMonth))}` });
    }
  } else {
    for (let at = 1; at <= 5; at += 1) {
      const y = year - at;
      list.push({ value: String(y), label: String(y), start: `${y}-01-01`, end: `${y}-12-31` });
    }
  }
  return list;
}

export function PeriodClosingCard({ today }: { readonly today: string }): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const api = useApiClient();
  const write = useStockWrite();
  const [kind, setKind] = useState<Kind>('month');
  const choices = useMemo(() => periodsOf(kind, today), [kind, today]);
  const [chosen, setChosen] = useState<string>('');
  const choice = choices.find((item) => item.value === chosen) ?? choices[0];
  const [previewed, setPreview] = useState<{ readonly key: string; readonly value: Preview }>();
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [edited, setEdited] = useState<Record<number, string>>();

  const closings = useListData<{ data: { items: readonly ClosingRow[] } }>(
    'documents/stockPeriodClosing/records?limit=100',
    { scopes: ['documents/stockPeriodClosing', 'stock/period-closings'] },
  );
  const found = (closings.data?.data.items ?? []).find(
    (row) =>
      row.status !== 'cancelled' &&
      row.periodKind === kind &&
      String(row.startDate).slice(0, 10) === choice?.start &&
      String(row.endDate).slice(0, 10) === choice?.end,
  );
  const record = useListData<{ data: ClosingRecord }>(
    found ? `documents/stockPeriodClosing/records/${encodeURIComponent(found.id)}` : 'documents/stockPeriodClosing/records',
    { active: Boolean(found), scopes: ['documents/stockPeriodClosing', 'stock/period-closings'] },
  );
  const current = found ? record.data?.data : undefined;
  const runStatus = current?.runStatus ?? found?.runStatus ?? 'Draft';

  // The figures the closing would work out, read again when the period changes or a closing is made or posted.
  const settled = found ? `${found.id}:${found.status}:${runStatus}` : 'none';
  useEffect(() => {
    if (!choice) return;
    let live = true;
    const key = `${kind}:${choice.start}:${choice.end}:${settled}`;
    void api
      .request<{ data: Preview }>({
        path: 'stock/period-closings/preview',
        method: 'POST',
        json: { periodKind: kind, startDate: choice.start, endDate: choice.end },
      })
      .then(({ data }) => {
        if (live) {
          setPreview({ key, value: data });
          setProblem(undefined);
        }
      })
      .catch((error: unknown) => {
        if (live) setProblem(isRefusal(error) ? error.message : t('stockUi.closing.previewFailed'));
      });
    return () => {
      live = false;
    };
  }, [api, kind, choice, settled, t]);
  const preview = previewed && choice && previewed.key === `${kind}:${choice.start}:${choice.end}:${settled}` ? previewed.value : undefined;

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
  const splits: readonly SplitRow[] = found && current?.lines?.splits
    ? current.lines.splits.map((row) => ({ stockAccount: row.stockAccount, useAccount: row.useAccount, amount: Number(row.amount) }))
    : (preview?.splits ?? []);

  const act = async (work: () => Promise<unknown>): Promise<void> => {
    setBusy(true);
    setProblem(undefined);
    try {
      await work();
      closings.reload();
      record.reload();
    } catch (error) {
      setProblem(isRefusal(error) ? error.message : t('stockUi.closing.failed'));
    } finally {
      setBusy(false);
    }
  };
  const make = (): Promise<void> =>
    act(() =>
      write('POST', 'documents/stockPeriodClosing/records', {
        values: { periodKind: kind, startDate: choice?.start, endDate: choice?.end },
      }, ['documents/stockPeriodClosing', 'stock/period-closings']),
    );
  const run = (): Promise<void> =>
    act(() => write('POST', `stock/period-closings/${encodeURIComponent(found?.id ?? '')}/run`, {}, ['stock/period-closings']));
  const post = (): Promise<void> =>
    act(() => write('POST', `documents/stockPeriodClosing/records/${encodeURIComponent(found?.id ?? '')}/transitions/submit`, {}, ['documents/stockPeriodClosing']));
  const cancel = (): Promise<void> =>
    act(async () => {
      await write('POST', `documents/stockPeriodClosing/records/${encodeURIComponent(found?.id ?? '')}/transitions/cancel`, { reason: t('stockUi.closing.cancelReason') }, ['documents/stockPeriodClosing']);
      setCancelling(false);
    });
  const saveSplits = (): Promise<void> =>
    act(async () => {
      const rows = splits.map((row, index) => ({
        values: {
          stockAccount: row.stockAccount,
          useAccount: row.useAccount,
          amount: edited?.[index] !== undefined ? Number(edited[index].replace(',', '.')) : row.amount,
        },
      }));
      await write('PATCH', `documents/stockPeriodClosing/records/${encodeURIComponent(found?.id ?? '')}`, { lines: { splits: rows } }, ['documents/stockPeriodClosing']);
      setEdited(undefined);
    });

  const chip = (): ReactElement => {
    if (!found) return <StatusBadge status='review'>{t('stockUi.closing.status.none')}</StatusBadge>;
    if (found.status === 'approved') return <StatusBadge status='closed'>{t('stockUi.closing.status.posted')}</StatusBadge>;
    if (runStatus === 'Queued' || runStatus === 'Running') return <StatusBadge status='draft'>{t('stockUi.closing.status.running')}</StatusBadge>;
    if (runStatus === 'Failed') return <StatusBadge status='cancelled'>{t('stockUi.closing.status.failed')}</StatusBadge>;
    if (runStatus === 'Completed') return <StatusBadge status='review'>{t('stockUi.closing.status.ready')}</StatusBadge>;
    return <StatusBadge status='draft'>{t('stockUi.closing.status.draft')}</StatusBadge>;
  };

  const totals = preview?.totals;
  const posted = found?.status === 'approved';
  const editable = Boolean(found) && !posted && runStatus === 'Completed';
  const money = (value: number): string => numberText(value, language);

  return (
    <section className='flex flex-col gap-4 rounded-xl border p-4 sm:p-5' aria-label={t('stockUi.closing.card')} data-slot='stock-period-closing'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h2 className='flex items-center gap-2 text-sm font-semibold'>
          <Calculator className='size-4 text-muted-foreground' aria-hidden />
          {t('stockUi.closing.card')}
        </h2>
        {chip()}
      </div>

      <div className='flex flex-wrap items-end gap-3'>
        <label className='flex flex-col gap-1 text-sm text-muted-foreground'>
          {t('stockUi.closing.kind')}
          <Select
            value={kind}
            onValueChange={(next) => {
              setKind(String(next) as Kind);
              setChosen('');
              setEdited(undefined);
            }}
            items={(['month', 'quarter', 'year'] as const).map((value) => ({ value, label: t(`stockUi.closing.kinds.${value}`) }))}
          >
            <SelectTrigger className='w-40' aria-label={t('stockUi.closing.kind')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(['month', 'quarter', 'year'] as const).map((value) => (
                <SelectItem key={value} value={value}>{t(`stockUi.closing.kinds.${value}`)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <label className='flex flex-col gap-1 text-sm text-muted-foreground'>
          {t('stockUi.closing.period')}
          <Select
            value={choice?.value ?? ''}
            onValueChange={(next) => {
              setChosen(String(next));
              setEdited(undefined);
            }}
            items={choices.map((item) => ({ value: item.value, label: item.label }))}
          >
            <SelectTrigger className='w-40' aria-label={t('stockUi.closing.period')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {choices.map((item) => (
                <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        {choice ? (
          <p className='pb-2 text-sm text-muted-foreground'>
            {dayText(choice.start)} - {dayText(choice.end)}
          </p>
        ) : null}
      </div>

      <p className='text-sm text-muted-foreground'>
        {t(preview?.framework === 'tt99' ? 'stockUi.closing.ruleTt99' : 'stockUi.closing.ruleTt133')}
      </p>
      <p className='rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground'>{t('stockUi.closing.unregulated')}</p>

      {problem ? <p className='text-sm text-destructive' role='alert'>{problem}</p> : null}
      {found?.errorLog && runStatus === 'Failed' ? <p className='text-sm text-destructive' role='alert'>{found.errorLog}</p> : null}

      {totals ? (
        <dl className='grid grid-cols-2 gap-3 sm:grid-cols-4'>
          {(['openingValue', 'receiptValue', 'closingValue', 'issueValue'] as const).map((key) => (
            <div key={key} className='flex flex-col gap-0.5 rounded-lg border px-3 py-2'>
              <dt className='text-12 text-muted-foreground'>{t(`stockUi.closing.totals.${key}`)}</dt>
              <dd className='text-base font-semibold tabular-nums'>{money(totals[key])}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {preview && preview.missingCount > 0 ? (
        <p className='text-sm text-destructive' role='alert' data-slot='stock-closing-missing'>
          {t('stockUi.closing.missing', { count: preview.missingCount })}
        </p>
      ) : null}

      {splits.length > 0 ? (
        <div className='flex flex-col gap-2'>
          <h3 className='text-sm font-medium'>{t('stockUi.closing.splitTitle')}</h3>
          <p className='text-sm text-muted-foreground'>{t('stockUi.closing.splitHint')}</p>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('stockUi.closing.stockAccount')}</TableHead>
                <TableHead>{t('stockUi.closing.useAccount')}</TableHead>
                <TableHead className='text-right'>{t('stockUi.closing.amount')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {splits.map((row, index) => (
                <TableRow key={`${row.stockAccount}:${row.useAccount}`}>
                  <TableCell>{accountText(row.stockAccount)}</TableCell>
                  <TableCell>{accountText(row.useAccount)}</TableCell>
                  <TableCell className='text-right tabular-nums'>
                    {editable ? (
                      <Input
                        inputMode='decimal'
                        aria-label={t('stockUi.closing.amount')}
                        value={edited?.[index] ?? String(row.amount)}
                        onChange={(event) => setEdited({ ...edited, [index]: event.target.value })}
                        className='ml-auto w-36 text-right tabular-nums pointer-coarse:h-11'
                      />
                    ) : (
                      money(row.amount)
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}

      <div className='flex flex-wrap items-center gap-2'>
        {!found ? (
          <Button onClick={() => void make()} disabled={busy || !preview || (preview?.itemCount ?? 0) === 0}>
            {t('stockUi.closing.make')}
          </Button>
        ) : null}
        {found && !posted && (runStatus === 'Draft' || runStatus === 'Failed') ? (
          <Button onClick={() => void run()} disabled={busy}>{t('stockUi.closing.run')}</Button>
        ) : null}
        {editable && edited ? (
          <Button variant='outline' onClick={() => void saveSplits()} disabled={busy}>{t('stockUi.closing.saveSplits')}</Button>
        ) : null}
        {editable && !edited ? (
          <Button onClick={() => void post()} disabled={busy}>{t('stockUi.closing.post')}</Button>
        ) : null}
        {posted ? (
          <Button variant='outline' onClick={() => setCancelling(true)} disabled={busy}>{t('stockUi.closing.cancel')}</Button>
        ) : null}
        {found?.number ? <span className='text-sm text-muted-foreground'>{found.number}</span> : null}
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
  );
}

import { useApiClient, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  GitCompareArrowsIcon,
  HistoryIcon,
  LockIcon,
  Trash2Icon,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Outlet, useNavigate, useResolvedPath } from 'react-router';

import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { RowActions } from '#components/row-actions';
import { StatusBadge } from '#components/status-badge';
import { ConfirmDialog, TileLead } from '#components/overlay';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { SelectField } from '#components/accounting-report/filters';

import { ReadTable, type ReadColumn } from '../recurring/read-table.js';
import { failureOf } from '../reports/use-report.js';
import { operationKey } from './operation-key.js';
import type { RunReport, RunRow, RunStatus } from './model.js';
import { momentText, useRunPeriod, useRunTitle } from './run-format.js';

const TONES: Readonly<Record<RunStatus, 'neutral' | 'info' | 'success' | 'danger'>> = {
  queued: 'neutral',
  running: 'info',
  done: 'success',
  failed: 'danger',
  cancelled: 'neutral',
};
const RUNS_SCOPE = 'accounting/financial/runs';

/**
 * "Lần chạy báo cáo": the runs of the financial statements the server keeps (ERPNext's "Prepared Report" list): what was
 * run, for which period, whether it is queued, running, done or failed, whether it is locked, and when. A run is opened
 * (a drawer over the list), run again, locked (the accountant in charge's seal: it can no longer be deleted or replaced),
 * unlocked, deleted and compared with another run of the same report.
 */
export function ReportRunsPage(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const here = useResolvedPath('.').pathname;
  const canLock = useCan({
    resource: { type: 'settings', id: 'accounting.settings' },
    action: 'update',
  }).can;
  const [mine, setMine] = useState<'all' | 'mine'>('all');
  const [report, setReport] = useState<'all' | RunReport>('all');
  const read = useListData<{ data: RunRow[] }>(
    `accounting/financial/runs?limit=100${mine === 'mine' ? '&mine=true' : ''}${report === 'all' ? '' : `&report=${report}`}`,
    { scopes: [RUNS_SCOPE] },
  );
  const rows = useMemo(
    () => read.data?.data.filter((row) => row.report !== 'vatReturn'),
    [read.data],
  );
  const waiting = rows?.some(
    (row) => row.status === 'queued' || row.status === 'running',
  );
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => read.reload(), 3000);
    return () => window.clearInterval(timer);
  }, [waiting, read]);

  const title = useRunTitle();
  const period = useRunPeriod();
  const [busy, setBusy] = useState<string | null>(null);
  const [removing, setRemoving] = useState<RunRow | null>(null);
  const [comparing, setComparing] = useState<RunRow | null>(null);

  async function call(
    row: RunRow,
    action: 'lock' | 'unlock' | 'rerun',
  ): Promise<void> {
    setBusy(row.id);
    try {
      await api.request({
        path: `accounting/financial/runs/${row.id}/${action}`,
        method: 'POST',
        json: {},
        headers: { 'Idempotency-Key': operationKey() },
      });
      toaster.show({ type: 'success', title: t(`financial.runs.done.${action}`) });
    } catch (error) {
      const failure = failureOf(error);
      toaster.show({
        type: 'error',
        title: t(`accounting.errors.${failure.reason}`, {
          defaultValue: failure.message || t('financial.runs.failed'),
        }),
      });
    } finally {
      announceDataChange({ scopes: [RUNS_SCOPE] });
      read.reload();
      setBusy(null);
    }
  }

  async function remove(row: RunRow): Promise<void> {
    setBusy(row.id);
    try {
      await api.request({
        path: `accounting/financial/runs/${row.id}`,
        method: 'DELETE',
        headers: { 'Idempotency-Key': operationKey() },
      });
      setRemoving(null);
      toaster.show({ type: 'success', title: t('financial.runs.done.delete') });
    } catch (error) {
      const failure = failureOf(error);
      setRemoving(null);
      toaster.show({
        type: 'error',
        title: t(`accounting.errors.${failure.reason}`, {
          defaultValue: failure.message || t('financial.runs.failed'),
        }),
      });
    } finally {
      announceDataChange({ scopes: [RUNS_SCOPE] });
      read.reload();
      setBusy(null);
    }
  }

  const status = (row: RunRow): ReactElement => (
    <span className='flex flex-wrap items-center gap-1.5'>
      <StatusBadge tone={TONES[row.status]} size='sm'>
        {t(`financial.runs.status.${row.status}`)}
        {row.status === 'running' && row.progress > 0
          ? ` ${Math.round(row.progress)}%`
          : ''}
      </StatusBadge>
      {row.locked ? (
        <StatusBadge tone='warning' size='sm'>
          <LockIcon className='size-3' aria-hidden />
          {t('financial.runs.locked')}
        </StatusBadge>
      ) : null}
    </span>
  );
  const actions = (row: RunRow): ReactElement | null => (
    <RowActions
      label={t('financial.runs.actionsFor', { name: title(row) })}
      actions={[
        row.status === 'done' && {
          key: 'open',
          label: t('financial.runs.open'),
          onClick: () => void navigate(`${here}/${row.id}`),
        },
        row.status === 'done' && {
          key: 'compare',
          label: t('financial.runs.compare'),
          onClick: () => setComparing(row),
        },
        {
          key: 'rerun',
          label: t('financial.runs.rerun'),
          disabled: busy === row.id,
          onClick: () => void call(row, 'rerun'),
        },
        canLock &&
          row.status === 'done' && {
            key: 'lock',
            label: row.locked
              ? t('financial.runs.unlock')
              : t('financial.runs.lock'),
            disabled: busy === row.id,
            onClick: () => void call(row, row.locked ? 'unlock' : 'lock'),
          },
        !row.locked && {
          key: 'delete',
          label: t('financial.runs.delete'),
          destructive: true,
          onClick: () => setRemoving(row),
        },
      ]}
    />
  );

  const columns: readonly ReadColumn<RunRow>[] = [
    {
      id: 'report',
      header: t('financial.runs.column.report'),
      cell: (row) => <span className='font-medium'>{title(row)}</span>,
      fit: 240,
    },
    {
      id: 'period',
      header: t('financial.runs.column.period'),
      cell: (row) => <span className='tabular-nums'>{period(row)}</span>,
      fit: 190,
    },
    {
      id: 'status',
      header: t('financial.runs.column.status'),
      cell: status,
      fit: 170,
    },
    {
      id: 'rows',
      header: t('financial.runs.column.rows'),
      align: 'end',
      cell: (row) => (
        <span className='tabular-nums'>
          {row.rowCount === null ? '' : row.rowCount.toLocaleString('vi-VN')}
        </span>
      ),
      fit: 90,
      autoHide: 2,
    },
    {
      id: 'createdAt',
      header: t('financial.runs.column.createdAt'),
      cell: (row) => <span className='tabular-nums'>{momentText(row.createdAt)}</span>,
      fit: 150,
    },
    {
      id: 'actions',
      header: t('financial.runs.column.actions'),
      align: 'end',
      cell: actions,
      fit: 64,
    },
  ];

  return (
    <PageContainer data-slot='report-runs-page'>
      <PageHeader
        compact
        inlineActions
        title={t('financial.runs.title')}
        description={t('financial.runs.description')}
        icon={HistoryIcon}
        tone='green'
      />
      <div className='flex flex-wrap gap-2'>
        <SelectField
          label={t('financial.runs.filter.who')}
          value={mine}
          onChange={(value) => setMine(value === 'mine' ? 'mine' : 'all')}
          options={[
            { value: 'all', label: t('financial.runs.filter.all') },
            { value: 'mine', label: t('financial.runs.filter.mine') },
          ]}
        />
        <SelectField
          label={t('financial.runs.filter.report')}
          value={report}
          onChange={(value) => setReport((value || 'all') as 'all' | RunReport)}
          options={[
            { value: 'all', label: t('financial.runs.filter.anyReport') },
            ...(['balanceSheet', 'profitAndLoss', 'cashFlow', 'financialStatement'] as const).map(
              (key) => ({
                value: key,
                label:
                  key === 'financialStatement'
                    ? t('financial.runs.filter.tt99')
                    : t(`financial.${key}.title`),
              }),
            ),
          ]}
        />
      </div>
      <ReadTable
        tableId='accounting.reports.runs'
        rows={rows}
        columns={columns}
        rowId={(row) => row.id}
        loading={read.loading}
        card={(row) => (
          <>
            <span className='flex items-start justify-between gap-2'>
              <span className='font-medium'>{title(row)}</span>
              {actions(row)}
            </span>
            <span className='tabular-nums text-muted-foreground'>{period(row)}</span>
            {status(row)}
            <span className='tabular-nums text-muted-foreground'>
              {momentText(row.createdAt)}
            </span>
          </>
        )}
        empty={{
          icon: HistoryIcon,
          title: t('financial.runs.emptyTitle'),
          text: t('financial.runs.emptyText'),
        }}
      />
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        lead={<TileLead icon={Trash2Icon} tone='rose' />}
        title={t('financial.runs.deleteTitle')}
        description={t('financial.runs.deleteText', {
          name: removing ? title(removing) : '',
        })}
        confirmLabel={t('financial.runs.delete')}
        busy={busy !== null && busy === removing?.id}
        onConfirm={() => removing && void remove(removing)}
      />
      {comparing ? (
        <CompareDialog
          run={comparing}
          runs={(rows ?? []).filter(
            (row) =>
              row.id !== comparing.id &&
              row.report === comparing.report &&
              row.status === 'done',
          )}
          title={title}
          period={period}
          onClose={() => setComparing(null)}
        />
      ) : null}
      <Outlet />
    </PageContainer>
  );
}

interface Difference {
  readonly code: string;
  readonly label: string;
  readonly column: string;
  readonly was: number | null;
  readonly now: number | null;
}

/**
 * "So sánh": the figures that differ between this run (the newer one chosen on the left) and another of the same report: the
 * code and name of the line, the column and the two amounts. Equal runs say so in one sentence.
 */
function CompareDialog({
  run,
  runs,
  title,
  period,
  onClose,
}: {
  readonly run: RunRow;
  readonly runs: readonly RunRow[];
  readonly title: (row: RunRow) => string;
  readonly period: (row: RunRow) => string;
  readonly onClose: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const [other, setOther] = useState('');
  const [state, setState] = useState<{
    status: 'idle' | 'loading' | 'ready' | 'error';
    differences: readonly Difference[];
  }>({ status: 'idle', differences: [] });
  const number = new Intl.NumberFormat(i18n.language);
  const choose = (id: string): void => {
    setOther(id);
    if (!id) return;
    setState({ status: 'loading', differences: [] });
    api
      .request<{ data: { differences: Difference[] } }>({
        path: `accounting/financial/runs/${run.id}/compare/${id}`,
        method: 'GET',
      })
      .then(({ data }) =>
        setState({ status: 'ready', differences: data.differences }),
      )
      .catch(() => setState({ status: 'error', differences: [] }));
  };
  return (
    <ConfirmDialog
      open
      informational
      size='lg'
      onClose={onClose}
      lead={<TileLead icon={GitCompareArrowsIcon} tone='green' />}
      title={t('financial.runs.compareTitle')}
      description={t('financial.runs.compareText', {
        name: title(run),
        time: momentText(run.createdAt),
      })}
      confirmLabel={t('financial.runs.close')}
      onConfirm={onClose}
    >
      <div className='flex flex-col gap-3'>
        {runs.length === 0 ? (
          <p className='text-sm text-muted-foreground'>
            {t('financial.runs.compareNone')}
          </p>
        ) : (
          <SelectField
            label={t('financial.runs.compareWith')}
            value={other}
            onChange={choose}
            options={runs.map((row) => ({
              value: row.id,
              label: `${momentText(row.createdAt)}, ${period(row)}`,
            }))}
          />
        )}
        {state.status === 'loading' ? (
          <p className='text-sm text-muted-foreground'>
            {t('financial.runs.comparing')}
          </p>
        ) : null}
        {state.status === 'error' ? (
          <p className='text-sm text-destructive'>{t('financial.runs.compareFailed')}</p>
        ) : null}
        {state.status === 'ready' && state.differences.length === 0 ? (
          <p className='text-sm'>{t('financial.runs.same')}</p>
        ) : null}
        {state.status === 'ready' && state.differences.length > 0 ? (
          <div className='max-h-[50vh] overflow-auto rounded-md border'>
            <table className='w-full border-collapse text-sm'>
              <thead>
                <tr className='bg-muted/50 text-left'>
                  <th className='border-r p-2 font-medium'>{t('financial.runs.diff.line')}</th>
                  <th className='border-r p-2 text-right font-medium'>{t('financial.runs.diff.was')}</th>
                  <th className='p-2 text-right font-medium'>{t('financial.runs.diff.now')}</th>
                </tr>
              </thead>
              <tbody>
                {state.differences.map((row, index) => (
                  <tr key={`${row.code}${row.column}${index}`} className='border-t'>
                    <td className='border-r p-2'>
                      {row.code && !/^[0-9a-f-]{32,}$/iu.test(row.code) ? `${row.code} ` : ''}
                      {row.label}
                    </td>
                    <td className='border-r p-2 text-right tabular-nums whitespace-nowrap'>
                      {row.was === null ? '' : number.format(row.was)}
                    </td>
                    <td className='p-2 text-right tabular-nums whitespace-nowrap'>
                      {row.now === null ? '' : number.format(row.now)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </ConfirmDialog>
  );
}

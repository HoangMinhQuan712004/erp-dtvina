import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { HistoryIcon, Trash2Icon } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Outlet, useNavigate, useResolvedPath } from 'react-router';

import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { RowActions } from '#components/row-actions';
import { StatusBadge } from '#components/status-badge';
import { ConfirmDialog, TileLead } from '#components/overlay';
import { useAccountingFramework } from '#hooks/use-accounting-framework';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { SelectField } from '#components/accounting-report/filters';

import { ReadTable, type ReadColumn } from '../recurring/read-table.js';
import { failureOf } from '../reports/use-report.js';
import { operationKey } from './operation-key.js';
import type { RunReport, RunRow, RunStatus } from './model.js';
import { momentText, useRunPeriod, useRunTitle } from './run-format.js';

const TONES: Readonly<
  Record<RunStatus, 'neutral' | 'info' | 'success' | 'danger'>
> = {
  queued: 'neutral',
  running: 'info',
  done: 'success',
  failed: 'danger',
  cancelled: 'neutral',
};
const RUNS_SCOPE = 'accounting/financial/runs';

/**
 * "Lần chạy báo cáo": the prepared reports the server keeps (ERPNext's "Prepared Report" list, `frappe/core/doctype/
 * prepared_report`): what was run, for which period, whether it is queued, running, done or failed, and when. A run is
 * opened (a drawer over the list), rebuilt (`query_report.js` "Rebuild") or deleted. ERPNext has no locking or comparing.
 */
export function ReportRunsPage(): ReactElement {
  const framework = useAccountingFramework();
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const here = useResolvedPath('.').pathname;
  const [mine, setMine] = useState<'all' | 'mine'>('all');
  const [report, setReport] = useState<'all' | RunReport>('all');
  const read = useListData<{ data: RunRow[] }>(
    `accounting/financial/runs?limit=100${mine === 'mine' ? '&mine=true' : ''}${report === 'all' ? '' : `&report=${report}`}`,
    { scopes: [RUNS_SCOPE] },
  );
  const rows = useMemo(() => read.data?.data, [read.data]);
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

  async function rebuild(row: RunRow): Promise<void> {
    setBusy(row.id);
    try {
      await api.request({
        path: `accounting/financial/runs/${row.id}/rerun`,
        method: 'POST',
        json: {},
        headers: { 'Idempotency-Key': operationKey() },
      });
      toaster.show({ type: 'success', title: t('financial.runs.done.rerun') });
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
        {
          key: 'rerun',
          label: t('financial.runs.rerun'),
          disabled: busy === row.id,
          onClick: () => void rebuild(row),
        },
        {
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
      cell: (row) => (
        <span className='tabular-nums'>{momentText(row.createdAt)}</span>
      ),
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
            ...(
              [
                'balanceSheet',
                'profitAndLoss',
                'cashFlow',
                'grossNet',
                'financialStatement',
              ] as const
            ).map((key) => ({
              value: key,
              label:
                key === 'financialStatement'
                  ? t(
                      framework === 'tt133'
                        ? 'financial.tt133.group'
                        : 'financial.runs.filter.tt99',
                    )
                  : t(`financial.${key}.title`),
            })),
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
            <span className='tabular-nums text-muted-foreground'>
              {period(row)}
            </span>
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
      <Outlet />
    </PageContainer>
  );
}

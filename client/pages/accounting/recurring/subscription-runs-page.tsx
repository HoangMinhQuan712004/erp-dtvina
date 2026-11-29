import { createUuid, useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { History, Play } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Spinner } from '#components/ui/spinner';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { ReadTable, type ReadColumn } from './read-table.js';

interface RunRow {
  readonly id: string;
  readonly trigger: string;
  readonly processed: number;
  readonly invoicesMade: number;
  readonly failed: number;
  readonly errorLog: string | null;
  readonly startedAt: string;
}

/** `2026-11-29T18:56:12.066` as "29/11/2026 18:56": the run's own clock, the way every list writes a moment. */
const momentText = (value: string): string =>
  `${dayText(value.slice(0, 10))} ${value.slice(11, 16)}`;

/**
 * "Nhật ký chạy thuê bao" (ERPNext's Process Subscription list): the latest 100 runs of the hourly job and of "Chạy tất cả",
 * how many subscriptions each looked at, how many invoices it made and how many failed. "Chạy tất cả" makes a run now; it
 * needs the right to change subscriptions, and the server checks it again.
 */
export function SubscriptionRunsPage(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const canUpdate = useDocumentCan('subscription', 'update').can;
  const [busy, setBusy] = useState(false);
  const read = useListData<{ data: RunRow[] }>(
    'accounting/subscriptions/runs',
    {
      scopes: ['documents/subscription'],
    },
  );

  async function runAll(): Promise<void> {
    setBusy(true);
    try {
      const { data } = await api.request<{
        data: {
          processed: number;
          invoicesMade: number;
          failed: number;
          busy: number;
        };
      }>({
        path: 'accounting/subscriptions/process',
        method: 'POST',
        json: {},
        headers: { 'Idempotency-Key': `${Date.now()}.${createUuid()}` },
      });
      toaster.show({
        type: data.failed > 0 ? 'error' : 'success',
        title: t('accounting.recurring.runs.done', {
          processed: data.processed,
          invoices: data.invoicesMade,
        }),
        ...(data.failed > 0
          ? {
              description: t('accounting.recurring.runs.doneFailed', {
                count: data.failed,
              }),
            }
          : {}),
      });
    } catch (error) {
      const reason = (error as { reason?: string } | null)?.reason;
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${reason}`, {
          defaultValue: t('accounting.recurring.runs.failed'),
        }),
      });
    } finally {
      announceDataChange({ scopes: ['documents/subscription'] });
      read.reload();
      setBusy(false);
    }
  }

  const how = (row: RunRow): string =>
    t(`accounting.recurring.runs.trigger.${row.trigger}`, {
      defaultValue: row.trigger,
    });
  const result = (row: RunRow): ReactElement =>
    row.failed > 0 ? (
      <StatusBadge tone='danger' size='sm'>
        {t('accounting.recurring.runs.failedCount', { count: row.failed })}
      </StatusBadge>
    ) : (
      <StatusBadge tone='success' size='sm'>
        {t('accounting.recurring.runs.ok')}
      </StatusBadge>
    );
  const columns: readonly ReadColumn<RunRow>[] = [
    {
      id: 'startedAt',
      header: t('accounting.recurring.runs.startedAt'),
      cell: (row) => (
        <span className='tabular-nums'>{momentText(row.startedAt)}</span>
      ),
      fit: 150,
    },
    {
      id: 'trigger',
      header: t('accounting.recurring.runs.how'),
      cell: how,
      fit: 120,
    },
    {
      id: 'processed',
      header: t('accounting.recurring.runs.processed'),
      align: 'end',
      cell: (row) => <span className='tabular-nums'>{row.processed}</span>,
      fit: 110,
    },
    {
      id: 'invoicesMade',
      header: t('accounting.recurring.runs.invoicesMade'),
      align: 'end',
      cell: (row) => <span className='tabular-nums'>{row.invoicesMade}</span>,
      fit: 120,
    },
    {
      id: 'result',
      header: t('accounting.recurring.runs.result'),
      cell: result,
      fit: 120,
    },
    {
      id: 'errorLog',
      header: t('accounting.recurring.runs.error'),
      cell: (row) => (
        <span className='break-words whitespace-pre-wrap text-muted-foreground'>
          {row.errorLog ?? ''}
        </span>
      ),
      fit: 320,
      autoHide: 1,
    },
  ];

  return (
    <PageContainer data-slot='subscription-runs-page'>
      <PageHeader
        compact
        inlineActions
        title={t('accounting.recurring.runs.title')}
        description={t('accounting.recurring.runs.description')}
        icon={History}
        tone='green'
        actions={
          canUpdate ? (
            <Button
              type='button'
              data-action='subscription-run-all'
              aria-busy={busy}
              disabled={busy}
              className='pointer-coarse:min-h-11'
              onClick={() => void runAll()}
            >
              {busy ? (
                <Spinner data-icon='inline-start' aria-hidden />
              ) : (
                <Play data-icon='inline-start' aria-hidden />
              )}
              {t('accounting.recurring.runs.runAll')}
            </Button>
          ) : undefined
        }
      />
      <ReadTable
        tableId='accounting.subscription.runs'
        rows={read.data?.data}
        columns={columns}
        rowId={(row) => row.id}
        loading={read.loading}
        card={(row) => (
          <>
            <span className='flex flex-wrap items-center justify-between gap-2'>
              <span className='font-medium tabular-nums'>
                {momentText(row.startedAt)}
              </span>
              {result(row)}
            </span>
            <span className='text-muted-foreground'>
              {how(row)}
              {', '}
              {t('accounting.recurring.runs.summary', {
                processed: row.processed,
                invoices: row.invoicesMade,
              })}
            </span>
            {row.errorLog ? (
              <span className='break-words whitespace-pre-wrap text-muted-foreground'>
                {row.errorLog}
              </span>
            ) : null}
          </>
        )}
        empty={{
          icon: History,
          title: t('accounting.recurring.runs.emptyTitle'),
          text: t('accounting.recurring.runs.emptyText'),
        }}
      />
    </PageContainer>
  );
}

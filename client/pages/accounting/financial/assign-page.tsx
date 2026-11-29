import { useApiClient, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { ListChecksIcon, TagsIcon } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { Link, useResolvedPath } from 'react-router';

import { useReportFormat } from '#components/accounting-report/format';
import { EmptyState } from '#components/empty-state';
import { ConfirmDialog, TileLead } from '#components/overlay';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';

import { failureOf } from '../reports/use-report.js';
import { operationKey } from './operation-key.js';
import { ledgerQuery, tt99Body, type TemplateResult } from './model.js';
import { useFinancialRead } from './use-financial.js';
import { useFinancialScreen } from './use-financial-screen.js';

interface AssignReport {
  readonly categoriesAdded: number;
  readonly templatesAdded: number;
  readonly assigned: number;
  readonly missing: number;
  readonly kept: number;
}

/**
 * "Gán nhóm theo TT99": the accounts with a balance that have no TT99 group (the statements leave their balance out of every
 * line until they have one), and the one button that fills the gap by account number from the Thông tư 99 chart. It only
 * fills the empty: an account that has a group keeps it, and the groups and templates that are missing are added. The
 * button needs the right to change the accounting settings; the server checks it again.
 */
export function AssignTt99Page(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const format = useReportFormat();
  const here = useResolvedPath('.').pathname;
  const canAssign = useCan({
    resource: { type: 'settings', id: 'accounting.settings' },
    action: 'update',
  }).can;
  const { filters } = useFinancialScreen('template');
  const body = useMemo(() => tt99Body(filters, 'b01'), [filters]);
  const read = useFinancialRead<TemplateResult>('accounting/financial/tt99/b01', {
    filters: body,
  });
  const accounts =
    read.data?.warnings.find(
      (warning) => warning.code === 'ACCOUNTING_REPORT_UNASSIGNED_ACCOUNTS',
    )?.accounts ?? [];
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [report, setReport] = useState<AssignReport | undefined>();
  const ledger = (id: string): string =>
    `${here.replace(/\/[^/]+\/?$/u, '/general-ledger')}?${ledgerQuery({
      accounts: [id],
      from: read.data?.columns[0]?.from ?? '',
      to: read.data?.columns[0]?.to ?? '',
      costCenters: [],
      excludeClosing: false,
      dimensions: {},
    })}`;

  async function assign(): Promise<void> {
    setBusy(true);
    setError(undefined);
    try {
      const { data } = await api.request<{ data: AssignReport }>({
        path: 'accounting/financial/tt99Assign',
        method: 'POST',
        json: {},
        headers: { 'Idempotency-Key': operationKey() },
      });
      setReport(data);
      setAsking(false);
      toaster.show({ type: 'success', title: t('financial.assign.done') });
      read.retry();
    } catch (failure) {
      const known = failureOf(failure);
      setError(
        t(`accounting.errors.${known.reason}`, {
          defaultValue: known.message || t('financial.assign.failed'),
        }),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageContainer data-slot='assign-tt99-page'>
      <PageHeader
        compact
        inlineActions
        title={t('financial.assign.title')}
        description={t('financial.assign.description')}
        icon={TagsIcon}
        tone='green'
        actions={
          canAssign ? (
            <Button
              type='button'
              className='pointer-coarse:min-h-11'
              onClick={() => setAsking(true)}
            >
              <ListChecksIcon data-icon='inline-start' aria-hidden />
              {t('financial.assign.button')}
            </Button>
          ) : undefined
        }
      />
      {report ? (
        <p data-slot='assign-result' className='rounded-md border p-3 text-sm'>
          {t('financial.assign.result', {
            assigned: report.assigned,
            categories: report.categoriesAdded,
            templates: report.templatesAdded,
            kept: report.kept,
          })}
        </p>
      ) : null}
      {read.status === 'loading' && !read.data ? (
        <Skeleton className='h-32 w-full' />
      ) : accounts.length === 0 ? (
        <EmptyState
          icon={ListChecksIcon}
          tone='green'
          title={t('financial.assign.emptyTitle')}
          description={t('financial.assign.emptyText')}
        />
      ) : (
        <ul
          data-slot='unassigned-accounts'
          className='divide-y rounded-lg border'
          aria-label={t('financial.assign.listLabel')}
        >
          {accounts.map((account) => (
            <li
              key={account.id}
              className='flex items-baseline justify-between gap-3 p-3 text-sm'
            >
              <Link
                to={ledger(account.id)}
                className='inline-flex min-h-8 min-w-0 items-center break-words underline underline-offset-4 pointer-coarse:min-h-11'
              >
                {account.number} {account.name}
              </Link>
              <span className='whitespace-nowrap tabular-nums'>
                {format.money(account.amount)}
              </span>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        tone='neutral'
        lead={<TileLead icon={TagsIcon} tone='green' />}
        title={t('financial.assign.confirmTitle')}
        description={t('financial.assign.confirmText')}
        confirmLabel={t('financial.assign.button')}
        pendingLabel={t('financial.assign.running')}
        busy={busy}
        error={error}
        onConfirm={() => void assign()}
      />
    </PageContainer>
  );
}

import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronDown,
  CircleOff,
  RefreshCw,
  Receipt,
  RotateCcw,
  Zap,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { operationKey } from '#lib/server-clock';
import { InvoiceStatusBadge } from '#components/accounting-document/payment-status';
import { ConfirmDialog } from '#components/overlay';
import type {
  RecordPageContextValue,
  RecordSummaryItem,
} from '#components/record-page/context';
import type { RecordPageBundle } from '#components/record-page/model';
import type { RecordTab } from '#components/record-page/record-page';
import { RecordLink } from '#components/record-link';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Spinner } from '#components/ui/spinner';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { dayText } from '#lib/day-text';

import { refusalData } from '#lib/refusal-metadata';
import { formatAmount } from '../../catalogs/form-model.js';
import { useCatalogLinks } from '../../catalogs/links.js';
import { BillingHeatmap } from './billing-heatmap.js';
import { ReadTable, type ReadColumn } from './read-table.js';

const str = (value: unknown): string =>
  typeof value === 'string' ? value : '';

/** One colour for each state of a subscription (`SUBSCRIPTION_STATUSES`). */
// eslint-disable-next-line react-refresh/only-export-components -- shared with the catalog parts, one module per screen.
export const SUBSCRIPTION_TONES: Readonly<
  Record<string, 'neutral' | 'info' | 'success' | 'warning' | 'danger'>
> = {
  trialing: 'info',
  active: 'success',
  gracePeriod: 'warning',
  unpaid: 'danger',
  cancelled: 'neutral',
  completed: 'info',
  refunded: 'warning',
};

/** `2026-12-01` and `2026-12-31` as "01/12/2026 đến 31/12/2026"; a missing end is left out. */
function period(
  from: unknown,
  to: unknown,
  joiner: string,
): string | undefined {
  const start = str(from);
  const end = str(to);
  if (!start) return undefined;
  return end ? `${dayText(start)} ${joiner} ${dayText(end)}` : dayText(start);
}

/** The figures of "Tóm tắt": the state, the period being billed, the next period, the day it was cancelled. */
// eslint-disable-next-line react-refresh/only-export-components -- shared with the catalog parts, one module per screen.
export function useSubscriptionSummary(
  bundle: RecordPageBundle | undefined,
): readonly RecordSummaryItem[] {
  const { t } = useTranslation();
  if (!bundle) return [];
  const record = bundle.record;
  const status = str(record.subscriptionStatus) || 'active';
  const joiner = t('accounting.recurring.subscription.to');
  const current = period(
    record.currentInvoiceStart,
    record.currentInvoiceEnd,
    joiner,
  );
  const next = period(
    record.nextBillingPeriodStart,
    record.nextBillingPeriodEnd,
    joiner,
  );
  const cancelled = str(record.cancelationDate);
  const text = (key: string, value: string): RecordSummaryItem => ({
    label: t(`accounting.subscription.fields.${key}`),
    value: <span className='tabular-nums'>{value}</span>,
    text: value,
  });
  return [
    {
      label: t('accounting.subscription.fields.subscriptionStatus'),
      value: (
        <StatusBadge tone={SUBSCRIPTION_TONES[status] ?? 'neutral'} size='sm'>
          {t(`accounting.subscription.options.subscriptionStatus.${status}`)}
        </StatusBadge>
      ),
      text: t(`accounting.subscription.options.subscriptionStatus.${status}`),
    },
    ...(current
      ? [
          {
            label: t('accounting.recurring.subscription.currentPeriod'),
            value: <span className='tabular-nums'>{current}</span>,
            text: current,
          },
        ]
      : []),
    ...(next && status !== 'cancelled' && status !== 'completed'
      ? [
          {
            label: t('accounting.recurring.subscription.nextPeriod'),
            value: <span className='tabular-nums'>{next}</span>,
            text: next,
          },
        ]
      : []),
    ...(cancelled ? [text('cancelationDate', dayText(cancelled))] : []),
  ];
}

type Action = 'process' | 'forceFetch' | 'cancel' | 'restart';

/**
 * The actions of ERPNext's subscription form (`subscription.js`, group "Actions"): "Lấy cập nhật" (process), "Lấy cập nhật
 * ngay" (force fetch, even when today is not the billing day), "Huỷ thuê bao" and, once cancelled, "Khởi động lại". Cancel
 * and restart ask first, in ERPNext's words. One menu button keeps the head to one line at 390.
 */
export function SubscriptionActions({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [busy, setBusy] = useState<Action>();
  const [asking, setAsking] = useState<'cancel' | 'restart'>();
  const record = page.bundle.record;
  const id = String(record.id);
  const cancelled = str(record.subscriptionStatus) === 'cancelled';
  if (!page.bundle.permissions.update) return null;

  async function run(action: Action): Promise<void> {
    setBusy(action);
    try {
      const { data } = await api.request<{
        data?: { busy?: boolean; invoicesMade?: number };
      }>({
        path: `accounting/subscriptions/${encodeURIComponent(id)}/${action}`,
        method: 'POST',
        json: {},
        headers: { 'Idempotency-Key': operationKey() },
      });
      if (action === 'process' && data?.busy)
        toaster.show({
          type: 'info',
          title: t('accounting.recurring.subscription.busy'),
        });
      else
        toaster.show({
          type: 'success',
          title: t(`accounting.recurring.subscription.done.${action}`, {
            count: data?.invoicesMade ?? 0,
          }),
        });
    } catch (error) {
      const reason = (error as { reason?: string } | null)?.reason;
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${reason}`, { ...refusalData(error),
          defaultValue: t('accounting.recurring.subscription.failed'),
        }),
      });
    } finally {
      announceDataChange({ scopes: ['documents/subscription'] });
      page.reload();
      setAsking(undefined);
      setBusy(undefined);
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type='button'
              variant='outline'
              data-action='subscription-actions'
              aria-busy={busy !== undefined}
              disabled={busy !== undefined}
              className='pointer-coarse:min-h-11'
            />
          }
        >
          {busy ? (
            <Spinner data-icon='inline-start' aria-hidden />
          ) : (
            <Zap data-icon='inline-start' aria-hidden />
          )}
          {t('accounting.recurring.subscription.actions')}
          <ChevronDown data-icon='inline-end' aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align='end' className='min-w-56'>
          {cancelled ? (
            <DropdownMenuItem
              className='pointer-coarse:min-h-11'
              onClick={() => setAsking('restart')}
            >
              <RotateCcw aria-hidden />
              {t('accounting.recurring.subscription.restart')}
            </DropdownMenuItem>
          ) : (
            <>
              <DropdownMenuItem
                className='pointer-coarse:min-h-11'
                onClick={() => void run('process')}
              >
                <RefreshCw aria-hidden />
                {t('accounting.recurring.subscription.process')}
              </DropdownMenuItem>
              <DropdownMenuItem
                className='pointer-coarse:min-h-11'
                onClick={() => void run('forceFetch')}
              >
                <Zap aria-hidden />
                {t('accounting.recurring.subscription.forceFetch')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant='destructive'
                className='pointer-coarse:min-h-11'
                onClick={() => setAsking('cancel')}
              >
                <CircleOff aria-hidden />
                {t('accounting.recurring.subscription.cancel')}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={asking !== undefined}
        onClose={() => setAsking(undefined)}
        tone={asking === 'cancel' ? 'danger' : 'neutral'}
        eyebrow={t('accounting.recurring.subscription.confirmEyebrow')}
        title={t(
          asking === 'restart'
            ? 'accounting.recurring.subscription.restartAsk'
            : 'accounting.recurring.subscription.cancelAsk',
        )}
        description={t(
          asking === 'restart'
            ? 'accounting.recurring.subscription.restartText'
            : 'accounting.recurring.subscription.cancelText',
        )}
        confirmLabel={t(
          asking === 'restart'
            ? 'accounting.recurring.subscription.restart'
            : 'accounting.recurring.subscription.cancel',
        )}
        cancelLabel={t('accounting.recurring.subscription.keep')}
        busy={busy === 'cancel' || busy === 'restart'}
        onConfirm={() => asking && void run(asking)}
      />
    </>
  );
}

interface InvoiceRow {
  readonly id: string;
  readonly number: string | null;
  readonly status: string;
  readonly paymentStatus: string | null;
  readonly postingDate: string;
  readonly dueDate: string | null;
  readonly fromDate: string | null;
  readonly toDate: string | null;
  readonly grandTotal: number | string;
  readonly outstandingAmount: number | string;
  readonly isReturn: boolean;
}

/** "Hoá đơn" (ERPNext's invoice list of a subscription): the invoices it made, by period, with what is still owed. */
function InvoicesTab({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const links = useCatalogLinks('accounting');
  const search = usePageSearch();
  const record = page.bundle.record;
  const typeKey =
    str(record.partyType) === 'supplier' ? 'purchaseInvoice' : 'salesInvoice';
  const read = useListData<{ data: InvoiceRow[] }>(
    `accounting/subscriptions/${encodeURIComponent(String(record.id))}/invoices`,
    { scopes: ['documents/subscription', `documents/${typeKey}`] },
  );
  const rows = read.data?.data;
  const money = (value: number | string): string =>
    formatAmount(String(value ?? 0), i18n.language);
  const joiner = t('accounting.recurring.subscription.to');
  const number = (row: InvoiceRow): ReactElement => {
    const to = links.recordPath(typeKey, row.id);
    const text =
      row.number ?? t('accounting.recurring.subscription.draftInvoice');
    return to ? (
      <RecordLink to={{ pathname: to, search }}>{text}</RecordLink>
    ) : (
      <span>{text}</span>
    );
  };
  const billing = (row: InvoiceRow): string =>
    period(row.fromDate, row.toDate, joiner) ?? '';
  const columns: readonly ReadColumn<InvoiceRow>[] = [
    {
      id: 'number',
      header: t('accounting.recurring.subscription.invoiceNumber'),
      cell: number,
      fit: 150,
    },
    {
      id: 'period',
      header: t('accounting.recurring.subscription.invoicePeriod'),
      cell: (row) => <span className='tabular-nums'>{billing(row)}</span>,
      fit: 230,
    },
    {
      id: 'due',
      header: t('accounting.recurring.subscription.invoiceDue'),
      cell: (row) => (
        <span className='tabular-nums'>
          {row.dueDate ? dayText(row.dueDate) : ''}
        </span>
      ),
      fit: 110,
      autoHide: 2,
    },
    {
      id: 'total',
      header: t('accounting.recurring.subscription.invoiceTotal'),
      align: 'end',
      cell: (row) => (
        <span className='tabular-nums'>{money(row.grandTotal)}</span>
      ),
      fit: 120,
    },
    {
      id: 'outstanding',
      header: t('accounting.recurring.subscription.invoiceOutstanding'),
      align: 'end',
      cell: (row) => (
        <span className='tabular-nums'>{money(row.outstandingAmount)}</span>
      ),
      fit: 120,
      autoHide: 1,
    },
    {
      id: 'status',
      header: t('accounting.recurring.subscription.invoiceStatus'),
      cell: (row) => (
        <InvoiceStatusBadge
          record={row as unknown as Record<string, unknown>}
          size='sm'
        />
      ),
      fit: 140,
    },
  ];
  return (
    <div data-slot='subscription-invoices' className='flex flex-col gap-4'>
      <BillingHeatmap
        subscriptionId={String(record.id)}
        startDate={str(record.startDate)}
        endDate={str(record.endDate)}
        invoiceNumbers={
          new Map((rows ?? []).map((row) => [row.id, row.number]))
        }
      />
      <ReadTable
        tableId='accounting.subscription.invoices'
        rows={rows}
        columns={columns}
        rowId={(row) => row.id}
        loading={read.loading}
        card={(row) => (
          <>
            <span className='flex flex-wrap items-center justify-between gap-2'>
              <span className='font-medium'>{number(row)}</span>
              <InvoiceStatusBadge
                record={row as unknown as Record<string, unknown>}
                size='sm'
              />
            </span>
            <span className='tabular-nums text-muted-foreground'>
              {billing(row)}
            </span>
            <span className='flex flex-wrap justify-between gap-2 tabular-nums'>
              <span>{money(row.grandTotal)}</span>
              <span className='text-muted-foreground'>
                {t('accounting.recurring.subscription.owes', {
                  amount: money(row.outstandingAmount),
                })}
              </span>
            </span>
          </>
        )}
        empty={{
          icon: Receipt,
          title: t('accounting.recurring.subscription.invoicesEmpty'),
          text: t('accounting.recurring.subscription.invoicesEmptyText'),
        }}
      />
    </div>
  );
}

/** The subscription's own tab, between "Thông tin" and "Nhật ký". */
export const SUBSCRIPTION_TABS = (
  t: (key: string) => string,
): readonly RecordTab[] => [
  {
    value: 'invoices',
    label: t('accounting.recurring.subscription.invoicesTab'),
    content: (page) => <InvoicesTab page={page} />,
  },
];

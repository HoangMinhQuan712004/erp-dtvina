import { useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpenText,
  CircleAlert,
  Landmark,
  Link2,
  RefreshCw,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link, Outlet, useNavigate } from 'react-router';
import { cn } from 'cn';

import { CatalogPicker } from '#components/catalog-picker';
import { DataTable } from '#components/data-table';
import { DatePicker } from '#components/date-picker';
import { dayText } from '#lib/day-text';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { PendingButton } from '#components/pending-button';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import { buildListPath, useListData } from '#hooks/use-list-data';
import { usePageSearch, usePageSearchParams } from '#hooks/use-page-search';

import { refusalData } from '#lib/refusal-metadata';
import { useRouteCan } from '../../../routing/document-view-access.js';
import { formatAmount, parseAmount } from '../../catalogs/form-model.js';
import {
  differenceOf,
  flowOf,
  monthStartText,
  sizeOf,
  todayText,
  type BankBalance,
  type BankTransaction,
} from './model.js';
import { useCurrencies } from '../../../hooks/use-currencies.js';
import { BankStatusBadge } from './status.js';
import { refusalReason, useBankCommand } from './use-bank-command.js';
import { VoucherDialog, type VoucherMaking } from './voucher-dialog.js';

export const RECONCILIATION_PATH = '/accounting/bank-reconciliation';
const STORED_ACCOUNT = 'erp2.bankReconciliation.account';
const LIMIT = 200;

const storedAccount = (): string | null => {
  try {
    return window.localStorage.getItem(STORED_ACCOUNT);
  } catch {
    return null;
  }
};
const storeAccount = (id: string): void => {
  try {
    window.localStorage.setItem(STORED_ACCOUNT, id);
  } catch {
    // The choice is only a convenience.
  }
};

/**
 * Đối chiếu ngân hàng (docs/design/accounting-fields/gd2-ngan-hang.md section 4; ERPNext's Bank Reconciliation Tool): the bank
 * account and the days, three figures (the balance the books say the statement should show, the closing balance the statement
 * states, their difference), then the transactions that are not matched. A row opens its drawer with the vouchers that could be
 * its match; ticked rows can have their vouchers made in one go. Nothing is read until a bank account is chosen, and the last one
 * chosen comes back by itself. On a phone each transaction is a card.
 */
export function BankReconciliationPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const toaster = useToaster();
  const command = useBankCommand();
  const navigate = useNavigate();
  const search = usePageSearch();
  const can = useRouteCan({
    resource: { type: 'composite', id: 'doc.bankTransaction' },
    action: 'update',
  }).can;
  const [params, setParams] = usePageSearchParams();
  const today = useMemo(() => todayText(), []);
  const account = params.get('account') ?? '';
  const from = params.get('from') ?? monthStartText(today);
  const to = params.get('to') ?? today;
  const showAll = params.get('all') === '1';

  const change = useCallback(
    (patch: Record<string, string | null>) =>
      setParams((current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(patch))
          if (value) next.set(key, value);
          else next.delete(key);
        return next;
      }),
    [setParams],
  );
  // The last bank account chosen comes back on its own.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || account) return;
    restored.current = true;
    const stored = storedAccount();
    if (stored) change({ account: stored });
  }, [account, change]);

  const money = useCallback(
    (value: number) => formatAmount(String(value), i18n.language),
    [i18n.language],
  );
  // A transaction in a currency other than the company's names it ("1.000 USD"); one in the company's currency reads as before.
  const { base } = useCurrencies();
  const moneyIn = useCallback(
    (value: number, currency: string | null) =>
      currency && currency !== base
        ? `${money(value)} ${currency}`
        : money(value),
    [base, money],
  );

  const listPath = account
    ? buildListPath('accounting/bank/transactions', {
        bankAccount: account,
        fromDate: from,
        toDate: to,
        allTransactions: showAll ? 'true' : 'false',
        limit: LIMIT,
      })
    : '';
  const list = useListData<{
    data: { rows: BankTransaction[]; hasMore: boolean };
  }>(listPath, {
    active: account !== '',
    scopes: ['accounting/bank', 'documents/bankTransaction'],
  });
  const rows = list.data?.data.rows ?? [];
  const balance = useListData<{ data: BankBalance }>(
    account
      ? buildListPath('accounting/bank/balance', {
          bankAccount: account,
          tillDate: to,
        })
      : '',
    { active: account !== '', scopes: ['accounting/bank'] },
  );
  const older = useListData<{
    data: { count: number; oldestDate: string | null };
  }>(
    account
      ? buildListPath('accounting/bank/older-unreconciled', {
          bankAccount: account,
          fromDate: from,
        })
      : '',
    { active: account !== '', scopes: ['accounting/bank'] },
  );

  // The closing balance the statement states, typed here; kept per bank account and day by the server.
  const closing = balance.data?.data.closing.balance;
  const stateKey = `${account}|${to}`;
  const [typed, setTyped] = useState<{ key: string; value: string }>();
  // No saved balance (no date on it) leaves the box empty, so a card never judges a figure nobody has typed (owner, 2026-11-29).
  const saved = balance.data?.data.closing;
  const statement =
    typed?.key === stateKey
      ? typed.value
      : saved?.date
        ? String(saved.balance)
        : '';
  const statementGiven = statement.trim() !== '';
  const setStatement = (value: string): void =>
    setTyped({ key: stateKey, value });
  const statementValue = Number(parseAmount(statement, i18n.language) || 0);
  const books = balance.data?.data.balance ?? 0;
  const difference = differenceOf(statementValue, books);
  const statementChanged =
    statementGiven &&
    (!saved?.date ||
      (closing !== undefined && Math.abs(statementValue - closing) > 0.004));
  const [saving, setSaving] = useState(false);
  const saveStatement = async (): Promise<void> => {
    setSaving(true);
    try {
      const done = await command(
        'accounting/bank/closing-balance',
        {
          bankAccount: account,
          date: to,
          balance: statementValue,
        },
        'PUT',
      );
      if (done !== undefined) {
        toaster.show({
          type: 'success',
          title: t('accountingBank.recon.statementSaved'),
        });
        balance.reload();
      }
    } catch (error) {
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${refusalReason(error)}`, { ...refusalData(error),
          defaultValue: t('accountingBank.recon.statementFailed'),
        }),
      });
    } finally {
      setSaving(false);
    }
  };

  const [making, setMaking] = useState<{
    readonly kind: VoucherMaking;
    readonly rows: readonly BankTransaction[];
  }>();

  const [running, setRunning] = useState<'auto' | 'rules'>();
  const autoReconcile = async (): Promise<void> => {
    setRunning('auto');
    try {
      const done = await command<{ reconciled?: number; hasMore?: boolean }>(
        'accounting/bank/auto-reconcile',
        { bankAccount: account, fromDate: from, toDate: to },
      );
      if (done !== undefined)
        toaster.show({
          type: 'success',
          title: t('accountingBank.recon.autoDone', {
            count: done.reconciled ?? 0,
          }),
        });
    } catch (error) {
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${refusalReason(error)}`, { ...refusalData(error),
          defaultValue: t('accountingBank.recon.autoFailed'),
        }),
      });
    } finally {
      setRunning(undefined);
    }
  };
  const runRules = async (): Promise<void> => {
    setRunning('rules');
    try {
      const done = await command<{ matched?: number; looked?: number }>(
        'accounting/bank/rules/run',
        { force: false },
      );
      if (done !== undefined)
        toaster.show({
          type: 'success',
          title: t('accountingBank.recon.rulesDone', {
            count: done.matched ?? 0,
          }),
        });
    } catch (error) {
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${refusalReason(error)}`, { ...refusalData(error),
          defaultValue: t('accountingBank.recon.rulesFailed'),
        }),
      });
    } finally {
      setRunning(undefined);
    }
  };

  const open = useCallback(
    (row: BankTransaction) =>
      void navigate({
        pathname: `${RECONCILIATION_PATH}/${encodeURIComponent(row.id)}`,
        search,
      }),
    [navigate, search],
  );

  const columns = useMemo<ColumnDef<BankTransaction>[]>(
    () => [
      {
        id: 'date',
        accessorFn: (row) => row.date,
        header: t('accountingBank.recon.columns.date'),
        meta: {
          label: t('accountingBank.recon.columns.date'),
          fitWidth: 110,
          plain: true,
        },
        cell: ({ row }) => (
          <span className='tabular-nums'>{dayText(row.original.date)}</span>
        ),
      },
      {
        id: 'description',
        accessorFn: (row) => row.description ?? '',
        header: t('accountingBank.recon.columns.description'),
        meta: {
          label: t('accountingBank.recon.columns.description'),
          fitWidth: 320,
          minWidth: 180,
          wrap: true,
        },
        cell: ({ row }) => (
          <span className='flex min-w-0 flex-col'>
            <span className='break-words'>
              {row.original.description ?? ''}
            </span>
            {row.original.referenceNumber ? (
              <span className='text-xs text-muted-foreground tabular-nums'>
                {row.original.referenceNumber}
              </span>
            ) : null}
          </span>
        ),
      },
      {
        id: 'withdrawal',
        accessorFn: (row) => row.withdrawal,
        header: t('accountingBank.recon.columns.withdrawal'),
        meta: {
          label: t('accountingBank.recon.columns.withdrawal'),
          align: 'end',
          fitWidth: 130,
        },
        cell: ({ row }) => (
          <span className='tabular-nums'>
            {row.original.withdrawal > 0
              ? moneyIn(row.original.withdrawal, row.original.currency)
              : ''}
          </span>
        ),
      },
      {
        id: 'deposit',
        accessorFn: (row) => row.deposit,
        header: t('accountingBank.recon.columns.deposit'),
        meta: {
          label: t('accountingBank.recon.columns.deposit'),
          align: 'end',
          fitWidth: 130,
        },
        cell: ({ row }) => (
          <span className='tabular-nums'>
            {row.original.deposit > 0
              ? moneyIn(row.original.deposit, row.original.currency)
              : ''}
          </span>
        ),
      },
      {
        id: 'unallocated',
        accessorFn: (row) => row.unallocatedAmount,
        header: t('accountingBank.recon.columns.unallocated'),
        meta: {
          label: t('accountingBank.recon.columns.unallocated'),
          align: 'end',
          fitWidth: 140,
        },
        cell: ({ row }) => (
          <span className='font-medium tabular-nums'>
            {moneyIn(row.original.unallocatedAmount, row.original.currency)}
          </span>
        ),
      },
      {
        id: 'status',
        accessorFn: (row) => row.status,
        header: t('accountingBank.recon.columns.status'),
        meta: {
          label: t('accountingBank.recon.columns.status'),
          plain: true,
          fitWidth: 130,
        },
        cell: ({ row }) => (
          <BankStatusBadge status={row.original.status} size='sm' />
        ),
      },
    ],
    [money, moneyIn, t],
  );

  const card = (row: BankTransaction, select: ReactNode): ReactElement => {
    const flow = flowOf(row);
    const Arrow = flow === 'in' ? ArrowDownLeft : ArrowUpRight;
    return (
      <div
        data-slot='bank-transaction-card'
        onClick={() => open(row)}
        className='flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border bg-card px-3 py-3 text-sm'
      >
        <span onClick={(event) => event.stopPropagation()}>{select}</span>
        <span className='flex min-w-0 flex-1 flex-col gap-1'>
          <span className='flex items-center justify-between gap-2'>
            <span className='text-xs text-muted-foreground tabular-nums'>
              {dayText(row.date)}
            </span>
            <BankStatusBadge status={row.status} size='sm' />
          </span>
          <span className='break-words'>{row.description ?? ''}</span>
          {row.referenceNumber ? (
            <span className='text-xs text-muted-foreground tabular-nums'>
              {row.referenceNumber}
            </span>
          ) : null}
          <span className='flex items-center justify-between gap-2'>
            <span
              className={cn(
                'flex items-center gap-1 font-semibold tabular-nums',
                flow === 'in'
                  ? 'text-(--status-success)'
                  : 'text-(--status-danger)',
              )}
            >
              <Arrow className='size-4' aria-hidden />
              {moneyIn(sizeOf(row), row.currency)}
            </span>
            <span className='text-xs text-muted-foreground tabular-nums'>
              {t('accountingBank.recon.columns.unallocated')}:{' '}
              {moneyIn(row.unallocatedAmount, row.currency)}
            </span>
          </span>
        </span>
      </div>
    );
  };

  const olderCount = older.data?.data.count ?? 0;
  const oldest = older.data?.data.oldestDate ?? null;

  return (
    <PageContainer data-slot='bank-reconciliation-page'>
      <PageHeader
        compact
        inlineActions
        title={t('accountingBank.recon.title')}
        description={t('accountingBank.recon.description')}
        icon={Landmark}
        tone='green'
        actions={
          <>
            <Button
              variant='outline'
              className='pointer-coarse:min-h-11'
              nativeButton={false}
              render={<Link to='/accounting/bank-statements' />}
            >
              <Upload aria-hidden />
              {t('accountingBank.recon.import')}
            </Button>
          </>
        }
      />

      <section
        className='grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]'
        data-slot='bank-recon-params'
        aria-label={t('accountingBank.recon.params')}
      >
        <div className='flex min-w-0 flex-col gap-1.5 sm:col-span-2 lg:col-span-1'>
          <Label htmlFor='bank-recon-account'>
            {t('accountingBank.recon.account')}
          </Label>
          <CatalogPicker
            id='bank-recon-account'
            label={t('accountingBank.recon.account')}
            noun={t('accountingBank.recon.accountNoun')}
            source='documents/bankTransaction/options/bankAccount'
            value={account || null}
            onChange={(id) => {
              if (id) storeAccount(id);
              change({ account: id });
            }}
            icon={BookOpenText}
            tone='green'
            clamp={1}
            emptyText={t('accountingBank.recon.chooseAccount')}
          />
        </div>
        <div className='flex min-w-0 flex-col gap-1.5'>
          <Label htmlFor='bank-recon-from'>
            {t('accountingBank.recon.from')}
          </Label>
          <DatePicker
            id='bank-recon-from'
            label={t('accountingBank.recon.from')}
            value={from}
            onChange={(value) => change({ from: value || null })}
            clearable={false}
          />
        </div>
        <div className='flex min-w-0 flex-col gap-1.5'>
          <Label htmlFor='bank-recon-to'>{t('accountingBank.recon.to')}</Label>
          <DatePicker
            id='bank-recon-to'
            label={t('accountingBank.recon.to')}
            value={to}
            onChange={(value) => change({ to: value || null })}
            clearable={false}
          />
        </div>
        <div className='flex items-end'>
          <Label className='flex min-h-11 items-center gap-2 text-sm font-normal'>
            <Checkbox
              checked={showAll}
              onCheckedChange={(checked) =>
                change({ all: checked === true ? '1' : null })
              }
            />
            {t('accountingBank.recon.showAll')}
          </Label>
        </div>
      </section>

      {account ? (
        <section
          className='grid gap-3 sm:grid-cols-3'
          data-slot='bank-recon-figures'
          aria-label={t('accountingBank.recon.figures')}
        >
          <Figure
            label={t('accountingBank.recon.books')}
            hint={t('accountingBank.recon.booksHint', {
              ledger: money(balance.data?.data.ledgerBalance ?? 0),
            })}
            value={balance.data ? money(books) : '...'}
          />
          <div
            className='flex min-w-0 flex-col gap-1.5 rounded-lg border bg-card p-3'
            data-slot='bank-recon-statement'
          >
            <Label
              htmlFor='bank-recon-statement'
              className='text-xs font-normal text-muted-foreground'
            >
              {t('accountingBank.recon.statement')}
            </Label>
            <div className='flex items-center gap-2'>
              <Input
                id='bank-recon-statement'
                inputMode='decimal'
                autoComplete='off'
                className='min-w-0 text-end text-lg font-semibold tabular-nums'
                value={statement}
                onChange={(event) => setStatement(event.target.value)}
              />
              {statementChanged ? (
                <PendingButton
                  busy={saving}
                  className='pointer-coarse:min-h-11'
                  onClick={() => void saveStatement()}
                >
                  {t('accountingBank.recon.save')}
                </PendingButton>
              ) : null}
            </div>
          </div>
          <Figure
            label={t('accountingBank.recon.difference')}
            hint={t(
              !statementGiven
                ? 'accountingBank.recon.differenceNeedsStatement'
                : difference === 0
                  ? 'accountingBank.recon.differenceZero'
                  : 'accountingBank.recon.differenceHint',
            )}
            value={statementGiven ? money(difference) : ''}
            tone={
              !statementGiven
                ? undefined
                : difference === 0
                  ? 'success'
                  : 'warning'
            }
          />
        </section>
      ) : null}

      {olderCount > 0 && oldest ? (
        <Alert data-slot='bank-recon-older'>
          <CircleAlert />
          <AlertDescription className='flex flex-wrap items-center gap-2'>
            {t('accountingBank.recon.older', {
              count: olderCount,
              date: oldest,
            })}
            <Button
              variant='outline'
              size='sm'
              className='pointer-coarse:min-h-11'
              onClick={() => change({ from: oldest })}
            >
              {t('accountingBank.recon.olderOpen')}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {!account ? (
        <p
          className='rounded-lg border border-dashed px-4 py-10 text-center text-sm text-muted-foreground'
          data-slot='bank-recon-pick'
        >
          {t('accountingBank.recon.pick')}
        </p>
      ) : (
        <DataTable
          tableId='accounting.bankReconciliation'
          columns={columns}
          data={rows}
          pagination={false}
          loading={list.loading}
          getRowId={(row) => row.id}
          getColumnLabel={(column) => column.columnDef.meta?.label ?? column.id}
          actionsColumnId={null}
          onRowClick={(row) => open(row.original)}
          rowKeyboard
          quietSelection
          emptyMessage={t('accountingBank.recon.empty')}
          bulkActions={(selected) =>
            can
              ? [
                  {
                    key: 'payment',
                    label: t('accountingBank.recon.bulk.payment', {
                      count: selected.length,
                    }),
                    icon: Link2,
                    onSelect: () =>
                      setMaking({
                        kind: 'payment',
                        rows: selected.map((row) => row.original),
                      }),
                  },
                  {
                    key: 'journal',
                    label: t('accountingBank.recon.bulk.journal'),
                    menu: true,
                    onSelect: () =>
                      setMaking({
                        kind: 'journal',
                        rows: selected.map((row) => row.original),
                      }),
                  },
                  {
                    key: 'transfer',
                    label: t('accountingBank.recon.bulk.transfer'),
                    menu: true,
                    onSelect: () =>
                      setMaking({
                        kind: 'transfer',
                        rows: selected.map((row) => row.original),
                      }),
                  },
                ]
              : []
          }
          renderCard={(row, parts) => card(row.original, parts.select)}
          toolbar={() => (
            <div className='flex flex-wrap items-center gap-2'>
              {can ? (
                <>
                  <PendingButton
                    variant='outline'
                    className='pointer-coarse:min-h-11'
                    busy={running === 'auto'}
                    disabled={running !== undefined}
                    onClick={() => void autoReconcile()}
                  >
                    <Wand2 aria-hidden />
                    {t('accountingBank.recon.auto')}
                  </PendingButton>
                  <PendingButton
                    variant='outline'
                    className='pointer-coarse:min-h-11'
                    busy={running === 'rules'}
                    disabled={running !== undefined}
                    onClick={() => void runRules()}
                  >
                    {t('accountingBank.recon.rules')}
                  </PendingButton>
                </>
              ) : null}
              <Button
                variant='ghost'
                size='icon'
                className='pointer-coarse:size-11'
                aria-label={t('accountingBank.recon.refresh')}
                onClick={() => {
                  list.reload();
                  balance.reload();
                }}
              >
                <RefreshCw aria-hidden />
              </Button>
              {list.data?.data.hasMore ? (
                <span className='text-xs text-muted-foreground'>
                  {t('accountingBank.recon.cut', { count: LIMIT })}
                </span>
              ) : null}
            </div>
          )}
        />
      )}

      {making ? (
        <VoucherDialog
          kind={making.kind}
          transactions={making.rows}
          onClose={() => setMaking(undefined)}
          onDone={() => {
            setMaking(undefined);
            list.reload();
            balance.reload();
          }}
        />
      ) : null}
      <Outlet />
    </PageContainer>
  );
}

function Figure({
  label,
  hint,
  value,
  tone,
}: {
  readonly label: string;
  readonly hint?: string;
  readonly value: string;
  readonly tone?: 'success' | 'warning';
}): ReactElement {
  return (
    <div
      className='flex min-w-0 flex-col gap-1 rounded-lg border bg-card p-3'
      data-slot='bank-recon-figure'
    >
      <span className='text-xs text-muted-foreground'>{label}</span>
      {value ? (
        <span
          className={cn(
            'text-lg font-semibold tabular-nums',
            tone === 'success' && 'text-(--status-success)',
            tone === 'warning' && 'text-(--status-warning)',
          )}
        >
          {value}
        </span>
      ) : null}
      {hint ? (
        <span className='text-xs text-muted-foreground'>{hint}</span>
      ) : null}
    </div>
  );
}

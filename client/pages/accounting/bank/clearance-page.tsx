import { useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CalendarCheck, CircleAlert, Landmark } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';

import { CatalogPicker } from '#components/catalog-picker';
import { DatePicker } from '#components/date-picker';
import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { PendingButton } from '#components/pending-button';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Checkbox } from '#components/ui/checkbox';
import { Label } from '#components/ui/label';
import { buildListPath, useListData } from '#hooks/use-list-data';
import { usePageSearchParams } from '#hooks/use-page-search';
import { dayText } from '#lib/day-text';

import { refusalData } from '#lib/refusal-metadata';
import { formatAmount } from '../../catalogs/form-model.js';
import { monthStartText, todayText } from './model.js';
import { useLedgerAccount } from './use-ledger-account.js';
import { refusalReason, useBankCommand } from './use-bank-command.js';

interface Entry {
  readonly paymentDocument: string;
  readonly paymentEntry: string;
  readonly number: string | null;
  readonly chequeNumber: string | null;
  readonly postingDate: string;
  readonly amount: number;
  readonly againstAccount: string | null;
  readonly clearanceDate: string | null;
}

/**
 * "Ngày tiền về" (ERPNext's Bank Clearance): the vouchers of a bank ledger account between two days, each with the day the bank
 * cleared it. The dates typed are sent together with Cập nhật; a voucher a bank transaction holds is unreconciled first by the
 * server (it says so when it cannot). Nothing is read until a bank account is chosen.
 */
export function BankClearancePage(): ReactElement {
  const { t, i18n } = useTranslation();
  const toaster = useToaster();
  const command = useBankCommand();
  const [params, setParams] = usePageSearchParams();
  const today = useMemo(() => todayText(), []);
  const account = params.get('account') ?? '';
  const from = params.get('from') ?? monthStartText(today);
  const to = params.get('to') ?? today;
  const included = params.get('all') === '1';
  const change = (patch: Record<string, string | null>): void =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(patch))
        if (value) next.set(key, value);
        else next.delete(key);
      return next;
    });
  const { ledger } = useLedgerAccount(account);
  const list = useListData<{ data: { rows: Entry[]; hasMore: boolean } }>(
    ledger
      ? buildListPath('accounting/bank/clearance', {
          account: ledger,
          fromDate: from,
          toDate: to,
          includeReconciledEntries: included ? 'true' : 'false',
          limit: 200,
        })
      : '',
    { active: Boolean(ledger), scopes: ['accounting/bank'] },
  );
  const rows = list.data?.data.rows ?? [];
  const [edits, setEdits] = useState<Record<string, string | null>>({});
  const keyOf = (row: Entry): string =>
    `${row.paymentDocument}:${row.paymentEntry}`;
  const changed = rows.filter(
    (row) => keyOf(row) in edits && edits[keyOf(row)] !== row.clearanceDate,
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const save = async (): Promise<void> => {
    setBusy(true);
    setProblem(undefined);
    try {
      const done = await command(
        'accounting/bank/clearance',
        {
          account: ledger,
          fromDate: from,
          toDate: to,
          includeReconciledEntries: included,
          rows: changed.map((row) => ({
            paymentDocument: row.paymentDocument,
            paymentEntry: row.paymentEntry,
            clearanceDate: edits[keyOf(row)] ?? null,
          })),
        },
        'PUT',
      );
      if (done !== undefined) {
        toaster.show({
          type: 'success',
          title: t('accountingBank.clearance.saved', { count: changed.length }),
        });
        setEdits({});
        list.reload();
      }
    } catch (error) {
      const reason = refusalReason(error);
      setProblem(
        t(`docs.errors.${reason}`, { ...refusalData(error),
          defaultValue: t(`accountingBank.clearance.errors.${reason}`, {
            defaultValue: t('accountingBank.clearance.errors.generic'),
          }),
        }),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageContainer data-slot='bank-clearance-page'>
      <PageHeader
        compact
        inlineActions
        title={t('accountingBank.clearance.title')}
        description={t('accountingBank.clearance.description')}
        icon={CalendarCheck}
        tone='green'
      />
      <section className='grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]'>
        <div className='flex min-w-0 flex-col gap-1.5 sm:col-span-2 lg:col-span-1'>
          <Label>{t('accountingBank.recon.account')}</Label>
          <CatalogPicker
            label={t('accountingBank.recon.account')}
            noun={t('accountingBank.recon.accountNoun')}
            source='documents/bankTransaction/options/bankAccount'
            value={account || null}
            onChange={(id) => change({ account: id })}
            icon={Landmark}
            tone='green'
            clamp={1}
            emptyText={t('accountingBank.recon.chooseAccount')}
          />
        </div>
        <div className='flex min-w-0 flex-col gap-1.5'>
          <Label>{t('accountingBank.recon.from')}</Label>
          <DatePicker
            label={t('accountingBank.recon.from')}
            value={from}
            onChange={(v) => change({ from: v || null })}
            clearable={false}
          />
        </div>
        <div className='flex min-w-0 flex-col gap-1.5'>
          <Label>{t('accountingBank.recon.to')}</Label>
          <DatePicker
            label={t('accountingBank.recon.to')}
            value={to}
            onChange={(v) => change({ to: v || null })}
            clearable={false}
          />
        </div>
        <div className='flex items-end'>
          <Label className='flex min-h-11 items-center gap-2 text-sm font-normal'>
            <Checkbox
              checked={included}
              onCheckedChange={(c) => change({ all: c === true ? '1' : null })}
            />
            {t('accountingBank.clearance.includeCleared')}
          </Label>
        </div>
      </section>
      {problem ? (
        <Alert variant='destructive'>
          <CircleAlert />
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      ) : null}
      {!account ? (
        <p className='rounded-lg border border-dashed px-4 py-10 text-center text-sm text-muted-foreground'>
          {t('accountingBank.recon.pick')}
        </p>
      ) : list.loading && !list.data ? (
        <Loading />
      ) : rows.length === 0 ? (
        <p className='rounded-lg border border-dashed px-4 py-10 text-center text-sm text-muted-foreground'>
          {t('accountingBank.clearance.empty')}
        </p>
      ) : (
        <ul className='flex flex-col gap-2' data-slot='bank-clearance-list'>
          {rows.map((row) => {
            const key = keyOf(row);
            const value = key in edits ? edits[key] : row.clearanceDate;
            return (
              <li
                key={key}
                className='grid gap-2 rounded-lg border bg-card p-3 text-sm sm:grid-cols-[minmax(0,1fr)_9rem_12rem] sm:items-center'
              >
                <span className='flex min-w-0 flex-col'>
                  <span className='font-medium'>
                    {row.number ?? row.paymentEntry}
                  </span>
                  <span className='text-xs text-muted-foreground'>
                    {t(`accountingBank.report.types.${row.paymentDocument}`, {
                      defaultValue: row.paymentDocument,
                    })}
                    {row.chequeNumber ? `, ${row.chequeNumber}` : ''}
                  </span>
                  <span className='text-xs text-muted-foreground tabular-nums'>
                    {dayText(row.postingDate)}
                  </span>
                </span>
                <span className='font-semibold tabular-nums sm:text-end'>
                  {formatAmount(String(row.amount), i18n.language)}
                </span>
                <DatePicker
                  label={t('accountingBank.clearance.date')}
                  value={value ?? ''}
                  onChange={(next) =>
                    setEdits((current) => ({ ...current, [key]: next || null }))
                  }
                  clearable
                />
              </li>
            );
          })}
        </ul>
      )}
      {changed.length > 0 ? (
        <div className='sticky bottom-0 flex items-center justify-between gap-2 rounded-lg border bg-card p-3'>
          <span className='text-sm'>
            {t('accountingBank.clearance.changed', { count: changed.length })}
          </span>
          <PendingButton
            busy={busy}
            className='pointer-coarse:min-h-11'
            onClick={() => void save()}
          >
            {t('accountingBank.clearance.update')}
          </PendingButton>
        </div>
      ) : null}
    </PageContainer>
  );
}

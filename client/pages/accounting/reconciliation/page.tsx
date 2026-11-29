import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleHelp, RefreshCw, Scale } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import type { CatalogOption } from '#components/catalog-picker';
import { useAccountingControls } from '#components/accounting-document/frozen-controls';
import { QuickTabs, usePhone } from '#components/list-toolbar';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Button } from '#components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { usePageSearchParams } from '#hooks/use-page-search';
import { settleSubmission } from '#hooks/use-submissions';

import { useRouteCan } from '../../../routing/document-view-access.js';
import { formatAmount } from '../../catalogs/form-model.js';
import { PairList, ReconDock } from './dock.js';
import {
  filtersQuery,
  FILTER_KEYS,
  readFilters,
  type ReconFilters,
} from './filters-model.js';
import {
  invoiceKey,
  isReturnSource,
  paymentKey,
  reasonOf,
  todayText,
  type Entries,
  type Pair,
  type PartyType,
  type SidePage,
} from './model.js';
import { ParamsRow } from './params-row.js';
import { PickTable } from './pick-table.js';
import { problemOf, type PairProblem } from './problems.js';
import { useReconColumns } from './use-columns.js';

/**
 * Đối trừ công nợ (docs/design/accounting-ui.md, "Làm lại 3", "Đối trừ công nợ"): the payments of a party that are not yet
 * charged to an invoice, and the invoices it still owes, side by side. One row of parameters, two tables, one block at the
 * bottom. Choosing the party (or changing the account or a condition) reads both tables by itself; the person ticks on
 * both sides, "Ghép" pairs them, the amount of each pair can be changed, "Đối trừ" applies them. One primary button at a
 * time, and what is ticked is counted in one place, the block at the bottom. On a phone the two tables and the pairs are
 * three tabs and the block is one row.
 */

type Tab = 'invoices' | 'payments' | 'pairs';

export function ReconciliationPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const phone = usePhone();
  const can = useRouteCan({
    resource: { type: 'settings', id: 'accounting.reconciliation' },
    action: 'reconcile',
  }).can;

  const [partyType, setPartyType] = useState<PartyType>('customer');
  const [party, setParty] = useState<CatalogOption | null>(null);
  const [account, setAccount] = useState<CatalogOption | null>(null);
  // `default_advance_account`: where the advances booked apart from the party account sit; filled in with the party.
  const [advance, setAdvance] = useState<CatalogOption | null>(null);
  // The conditions live on the URL: a reload, a link and the saved filters keep them.
  const [params, setParams] = usePageSearchParams();
  const search = params.toString();
  const filters = useMemo(
    () => readFilters(new URLSearchParams(search)),
    [search],
  );
  const query = useMemo(() => filtersQuery(filters), [filters]);
  const queryKey = JSON.stringify(query);
  const changeFilters = useCallback(
    (patch: Partial<ReconFilters>) =>
      setParams((current) => {
        const next = new URLSearchParams(current);
        for (const key of FILTER_KEYS) {
          const value = patch[key];
          if (value === undefined) continue;
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      }),
    [setParams],
  );
  const controls = useAccountingControls();
  const [entries, setEntries] = useState<Entries>();
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadFailure, setLoadFailure] = useState<string>();
  const [payPicked, setPayPicked] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [invPicked, setInvPicked] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [pairs, setPairs] = useState<readonly Pair[]>([]);
  const [pairing, setPairing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [notice, setNotice] = useState<{
    tone: 'error' | 'partial';
    text: string;
  }>();
  const [problem, setProblem] = useState<PairProblem>();
  const [tab, setTab] = useState<Tab>('invoices');
  const turnRef = useRef(0);
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const money = (value: number | string) =>
    formatAmount(String(value), i18n.language);

  /** Reads both tables for the party; the answer of a turn that is no longer the latest is dropped. */
  const load = useCallback(
    async (override: Record<string, string> = {}) => {
      if (!party || !account || !advance) return;
      const turn = (turnRef.current += 1);
      setLoading(true);
      setLoadFailure(undefined);
      try {
        const answer = await api.request<{ data: Entries }>({
          path: 'accounting/reconciliation/entries',
          query: {
            partyType,
            party: party.id,
            receivablePayableAccount: account.id,
            defaultAdvanceAccount: advance.id,
            ...(JSON.parse(queryKey) as Record<string, string>),
            ...override,
          },
        });
        if (turn !== turnRef.current) return;
        setEntries(answer.data);
        setVersion((count) => count + 1);
        setPayPicked(new Set());
        setInvPicked(new Set());
        setPairs([]);
        setProblem(undefined);
      } catch (error) {
        if (turn !== turnRef.current) return;
        const { reason } = reasonOf(error);
        setLoadFailure(
          tRef.current(`docs.errors.${reason}`, {
            defaultValue: tRef.current('accountingReconciliation.loadFailed'),
          }),
        );
      } finally {
        if (turn === turnRef.current) setLoading(false);
      }
    },
    [account, advance, api, party, partyType, queryKey],
  );

  // Choosing the party, the account or a condition is fetching the documents: nothing to press, nothing changes in the books.
  useEffect(() => {
    if (!party || !account || !advance) return undefined;
    const timer = setTimeout(() => void load(), 300);
    return () => clearTimeout(timer);
  }, [party, account, advance, load]);

  /** Choosing a party brings its own receivable or payable account in. */
  async function pickParty(id: string | null, option?: CatalogOption) {
    turnRef.current += 1;
    setEntries(undefined);
    setLoading(false);
    setPairs([]);
    setNotice(undefined);
    setLoadFailure(undefined);
    setAdvance(null);
    if (!id) {
      setParty(null);
      return;
    }
    setParty(option ?? { id, code: '', name: '', active: true });
    try {
      const type = partyType === 'supplier' ? 'supplier' : 'customer';
      const found = await api.request<{
        data: { lines?: { accounts?: { account?: string }[] } };
      }>({ path: `documents/${type}/records/${encodeURIComponent(id)}` });
      let own = found.data.lines?.accounts?.[0]?.account;
      if (!own) {
        const company = await api.request<{
          data: Record<string, string | null>;
        }>({ path: 'accounting/company' });
        own =
          company.data[
            partyType === 'customer'
              ? 'defaultReceivableAccount'
              : 'defaultPayableAccount'
          ] ?? undefined;
      }
      if (own) {
        // The picker shows the account by its number and name: read them (the option shape of the account catalog).
        const named = await api
          .request<{ data: CatalogOption[] }>({
            path: 'accounting/options/account',
            query: { ids: own },
          })
          .then((answer) => answer.data[0])
          .catch(() => undefined);
        setAccount(named ?? { id: own, code: '', name: '', active: true });
      }
    } catch {
      // The person picks the account by hand.
    }
    // The advance account the party (or its group, or the company) names (`get_party_account` with `include_advance`).
    try {
      const found = await api.request<{ data: { account: string | null } }>({
        path: 'accounting/reconciliation/advanceAccount',
        query: { partyType, party: id },
      });
      const advanceId = found.data.account;
      if (advanceId) {
        const named = await api
          .request<{ data: CatalogOption[] }>({
            path: 'accounting/options/account',
            query: { ids: advanceId },
          })
          .then((answer) => answer.data[0])
          .catch(() => undefined);
        setAdvance(
          named ?? { id: advanceId, code: '', name: '', active: true },
        );
      }
    } catch {
      // The person picks the account by hand.
    }
  }

  function changePartyType(next: PartyType): void {
    if (next === partyType) return;
    turnRef.current += 1;
    setPartyType(next);
    setParty(null);
    setAccount(null);
    setAdvance(null);
    setEntries(undefined);
    setLoading(false);
    setPairs([]);
    setNotice(undefined);
    setLoadFailure(undefined);
  }

  const payments = useMemo(() => entries?.payments ?? [], [entries]);
  const invoices = useMemo(() => entries?.invoices ?? [], [entries]);
  const pickedPayments = payments.filter((row) =>
    payPicked.has(paymentKey(row)),
  );
  const pickedInvoices = invoices.filter((row) =>
    invPicked.has(invoiceKey(row)),
  );
  const payTotal = pickedPayments.reduce((sum, row) => sum + row.amount, 0);
  const invTotal = pickedInvoices.reduce(
    (sum, row) => sum + row.outstandingAmount,
    0,
  );
  const payByKey = useMemo(
    () => new Map(payments.map((row) => [paymentKey(row), row])),
    [payments],
  );
  const invByKey = useMemo(
    () => new Map(invoices.map((row) => [invoiceKey(row), row])),
    [invoices],
  );

  // As ERPNext's "Allocate": a side with nothing ticked gives every row it has.
  const pairPayments = pickedPayments.length ? pickedPayments : payments;
  const pairInvoices = pickedInvoices.length ? pickedInvoices : invoices;
  const canPair = pairPayments.length > 0 && pairInvoices.length > 0;

  async function pair(): Promise<void> {
    if (!canPair || pairing) return;
    setPairing(true);
    setNotice(undefined);
    setProblem(undefined);
    try {
      const answer = await api.request<{ data: Pair[] }>({
        path: 'accounting/reconciliation/allocate',
        method: 'POST',
        json: { payments: pairPayments, invoices: pairInvoices },
      });
      // A return invoice made a payment: its credit or debit note is posted today unless the person says another day.
      setPairs(
        answer.data.map((row) =>
          isReturnSource(row.referenceType)
            ? { ...row, debitOrCreditNotePostingDate: todayText() }
            : row,
        ),
      );
      setTab('pairs');
    } catch (error) {
      const { reason } = reasonOf(error);
      setNotice({
        tone: 'error',
        text: t(`docs.errors.${reason}`, {
          defaultValue: t('accountingReconciliation.pairFailed'),
        }),
      });
    } finally {
      setPairing(false);
    }
  }

  function setAmount(index: number, value: string): void {
    setProblem(undefined);
    setPairs((held) =>
      held.map((row, at) => {
        if (at !== index) return row;
        const number = Number(value.replace(/[^0-9.]/gu, ''));
        return {
          ...row,
          allocatedAmount: Number.isFinite(number) ? number : 0,
        };
      }),
    );
  }

  function setPairCostCenter(index: number, value: string): void {
    setPairs((held) =>
      held.map((row, at) =>
        at === index ? { ...row, costCenter: value || null } : row,
      ),
    );
  }

  function setNoteDate(index: number, value: string): void {
    setProblem(undefined);
    setPairs((held) =>
      held.map((row, at) =>
        at === index ? { ...row, debitOrCreditNotePostingDate: value } : row,
      ),
    );
  }

  async function apply(): Promise<void> {
    if (!party || !account || !advance || !pairs.length || applying) return;
    const found = problemOf(pairs, payByKey, invByKey, controls);
    if (found) {
      setProblem(found);
      if ('index' in found) {
        if (phone) setTab('pairs');
        const target =
          found.kind === 'over'
            ? `pair-amount-${found.index}`
            : `pair-note-date-${found.index}`;
        setTimeout(() => {
          const element = document.getElementById(target);
          element?.scrollIntoView?.({ block: 'nearest' });
          element?.focus();
        }, 0);
      }
      return;
    }
    const usable = pairs.filter((row) => row.allocatedAmount > 0);
    setApplying(true);
    setNotice(undefined);
    const path = 'accounting/reconciliation/reconcile';
    const body = {
      partyType,
      party: party.id,
      receivablePayableAccount: account.id,
      defaultAdvanceAccount: advance.id,
      allocations: usable.map((row) => ({
        referenceType: row.referenceType,
        referenceName: row.referenceName,
        referenceRow: row.referenceRow ?? null,
        invoiceType: row.invoiceType,
        invoiceNumber: row.invoiceNumber,
        allocatedAmount: row.allocatedAmount,
        unreconciledAmount: row.unreconciledAmount ?? null,
        costCenter: row.costCenter ?? null,
        ...(isReturnSource(row.referenceType)
          ? {
              debitOrCreditNotePostingDate:
                row.debitOrCreditNotePostingDate || todayText(),
            }
          : {}),
      })),
    };
    try {
      const done = await submission.run({ path, body }, (key, signal) =>
        api
          .request<{ data: { allocations: number } }>({
            path,
            method: 'POST',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(({ data }) => data),
      );
      if (!done) return;
      announceDataChange({
        scopes: [
          'documents/paymentEntry',
          'documents/salesInvoice',
          'documents/purchaseInvoice',
          'documents/journalEntry',
          'accounting/reconciliation',
        ],
      });
      toaster.show({
        type: 'success',
        title: t('accountingReconciliation.done', { count: done.allocations }),
      });
      setTab('invoices');
      await load();
    } catch (error) {
      settleSubmission(submission, error);
      const { reason, metadata } = reasonOf(error);
      const text = t(`docs.errors.${reason}`, {
        defaultValue: t('accountingReconciliation.applyFailed'),
      });
      if (metadata?.applied) {
        // Part of the pairs went through before the refusal: say what was and what was not, and read both tables again.
        await load();
        setNotice({
          tone: 'partial',
          text: `${t('accountingReconciliation.partialTitle', { count: metadata.applied })} ${t('accountingReconciliation.partialText', { reason: text })}`,
        });
      } else {
        setNotice({ tone: 'error', text });
      }
    } finally {
      setApplying(false);
    }
  }

  // Ctrl Enter does what the primary button does.
  const primaryRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    primaryRef.current = () => {
      if (!can) return;
      if (pairs.length) void apply();
      else if (canPair) void pair();
    };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        primaryRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const { invoiceColumns, paymentColumns, invoiceCard, paymentCard } =
    useReconColumns(i18n.language);

  /** "Showing 50 of 120": the list was cut to its limit; the person narrows the conditions or lifts the limit (to 500 at most). */
  function cutNote(
    side: 'invoices' | 'payments',
    page: SidePage | undefined,
    shown: number,
  ): ReactNode {
    if (!page || page.total <= shown) return null;
    const total = page.totalCapped
      ? `${money(page.total)}+`
      : money(page.total);
    const key = side === 'invoices' ? 'invoiceLimit' : 'paymentLimit';
    return (
      <p
        data-slot={`${side}-cut`}
        role='status'
        className='flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-muted px-3 py-2 text-[13px]'
      >
        <span className='min-w-0 flex-1 basis-48'>
          {t(`accountingReconciliation.cut.${side}`, { shown, total })}
        </span>
        {page.limit < 500 ? (
          <Button
            type='button'
            variant='secondary'
            size='sm'
            className='pointer-coarse:min-h-11'
            data-action={`raise-${side}`}
            onClick={() => changeFilters({ [key]: '500' })}
          >
            {t('accountingReconciliation.cut.raise')}
          </Button>
        ) : null}
      </p>
    );
  }

  const ready = Boolean(party && account && advance);
  const hasRows = payments.length > 0 || invoices.length > 0;
  const tabs = {
    label: t('accountingReconciliation.tabsLabel'),
    tabs: [
      { value: 'invoices', label: t('accountingReconciliation.tabInvoices') },
      { value: 'payments', label: t('accountingReconciliation.tabPayments') },
      { value: 'pairs', label: t('accountingReconciliation.pairs') },
    ],
    value: tab,
    onChange: (value: string) => setTab(value as Tab),
  };
  const help = (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type='button'
            variant='ghost'
            size='icon'
            className='pointer-coarse:size-11'
            data-slot='report-help'
            aria-label={t('accountingReconciliation.helpLabel')}
            title={t('accountingReconciliation.helpLabel')}
          />
        }
      >
        <CircleHelp aria-hidden />
      </PopoverTrigger>
      <PopoverContent
        align='start'
        data-slot='report-reading'
        className='w-[min(28rem,calc(100vw-2rem))] text-sm'
      >
        <p className='text-muted-foreground'>
          {t('accountingReconciliation.description')}
        </p>
      </PopoverContent>
    </Popover>
  );

  return (
    <PageContainer data-slot='reconciliation-page'>
      <PageHeader
        compact
        inlineActions
        title={t('accountingReconciliation.title')}
        icon={Scale}
        tone='green'
        help={help}
      />

      <ParamsRow
        partyType={partyType}
        onPartyType={changePartyType}
        party={party}
        onParty={(id, option) => void pickParty(id, option)}
        account={account}
        onAccount={(id, option) => {
          setAccount(
            id ? (option ?? { id, code: '', name: '', active: true }) : null,
          );
          setEntries(undefined);
          setPairs([]);
        }}
        advance={advance}
        onAdvance={(id, option) => {
          setAdvance(
            id ? (option ?? { id, code: '', name: '', active: true }) : null,
          );
          setEntries(undefined);
          setPairs([]);
        }}
        filters={filters}
        onFilters={changeFilters}
      />

      {loadFailure ? (
        <div
          role='alert'
          data-slot='load-failure'
          className='flex flex-wrap items-center gap-3 rounded-lg border border-destructive/40 px-3 py-2 text-[13px] text-destructive'
        >
          <span className='min-w-0 flex-1'>{loadFailure}</span>
          <Button
            type='button'
            variant='secondary'
            className='pointer-coarse:min-h-11'
            onClick={() => void load()}
          >
            <RefreshCw aria-hidden />
            {t('accountingReconciliation.retry')}
          </Button>
        </div>
      ) : null}

      {!ready ? (
        <p
          data-slot='entries-idle'
          className='rounded-lg border border-dashed px-3 py-10 text-center text-sm text-muted-foreground'
        >
          {t(`accountingReconciliation.needParty.${partyType}`)}
        </p>
      ) : loading && !entries ? (
        <div className='flex flex-col gap-2' data-slot='entries-loading'>
          <Skeleton className='h-11 w-full' />
          <Skeleton className='h-11 w-full' />
          <Skeleton className='h-11 w-full' />
        </div>
      ) : entries ? (
        <>
          {phone && hasRows ? <QuickTabs tabs={tabs} /> : null}
          {!hasRows ? (
            <p
              data-slot='entries-empty'
              className='rounded-lg border border-dashed px-3 py-10 text-center text-sm text-muted-foreground'
            >
              {t('accountingReconciliation.emptyBoth', {
                party: party?.name ?? '',
              })}
            </p>
          ) : null}
          <div
            hidden={!hasRows}
            className={cn(
              'grid min-w-0 gap-4 md:grid-cols-2',
              loading && 'opacity-60',
            )}
            aria-busy={loading || undefined}
          >
            <div
              className={cn('min-w-0', phone && tab !== 'invoices' && 'hidden')}
            >
              <PickTable
                key={`inv-${version}`}
                slot='invoice-table'
                tableId='accounting.reconciliation.invoices'
                title={t('accountingReconciliation.invoices')}
                empty={t('accountingReconciliation.emptyInvoices', {
                  party: party?.name ?? '',
                })}
                rows={invoices}
                note={cutNote(
                  'invoices',
                  entries.invoicesPage,
                  invoices.length,
                )}
                columns={invoiceColumns}
                rowKey={invoiceKey}
                card={invoiceCard}
                onPick={(rows) => {
                  setInvPicked(new Set(rows.map(invoiceKey)));
                  setPairs([]);
                  setProblem(undefined);
                }}
              />
            </div>
            <div
              className={cn('min-w-0', phone && tab !== 'payments' && 'hidden')}
            >
              <PickTable
                key={`pay-${version}`}
                slot='payment-table'
                tableId='accounting.reconciliation.payments'
                title={t('accountingReconciliation.payments')}
                empty={t('accountingReconciliation.emptyPayments', {
                  party: party?.name ?? '',
                })}
                rows={payments}
                note={cutNote(
                  'payments',
                  entries.paymentsPage,
                  payments.length,
                )}
                columns={paymentColumns}
                rowKey={paymentKey}
                card={paymentCard}
                onPick={(rows) => {
                  setPayPicked(new Set(rows.map(paymentKey)));
                  setPairs([]);
                  setProblem(undefined);
                }}
              />
            </div>
          </div>

          {phone && tab === 'pairs' ? (
            pairs.length ? (
              <PairList
                pairs={pairs}
                payments={payByKey}
                invoices={invByKey}
                controls={controls}
                problem={problem}
                onAmount={setAmount}
                onNoteDate={setNoteDate}
                onCostCenter={setPairCostCenter}
                onRemove={(index) =>
                  setPairs((held) => held.filter((_, at) => at !== index))
                }
                className='rounded-lg border bg-card p-3'
              />
            ) : (
              <p
                data-slot='pairs-empty'
                className='rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground'
              >
                {t('accountingReconciliation.pairsEmpty')}
              </p>
            )
          ) : null}

          {hasRows || notice ? (
            <ReconDock
              can={can}
              invoiceCount={pickedInvoices.length}
              invoiceTotal={invTotal}
              paymentCount={pickedPayments.length}
              paymentTotal={payTotal}
              canPair={canPair}
              pairInvoices={pairInvoices.length}
              pairPayments={pairPayments.length}
              pairs={pairs}
              payments={payByKey}
              invoices={invByKey}
              controls={controls}
              pairing={pairing}
              applying={applying}
              {...(notice ? { notice } : {})}
              {...(problem ? { problem } : {})}
              onPair={() => void pair()}
              onApply={() => void apply()}
              onAmount={setAmount}
              onNoteDate={setNoteDate}
              onCostCenter={setPairCostCenter}
              onRemove={(index) =>
                setPairs((held) => held.filter((_, at) => at !== index))
              }
            />
          ) : null}
        </>
      ) : null}
    </PageContainer>
  );
}

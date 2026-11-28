import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  BookOpenText,
  CircleAlert,
  Link2,
  ListChecks,
  Scale,
  Trash2,
  UserRound,
} from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  useCallback,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import { CatalogPicker, type CatalogOption } from '#components/catalog-picker';
import { DataTable } from '#components/data-table';
import { FrozenDateNote } from '#components/accounting-document/frozen-date';
import { useAccountingControls } from '#components/accounting-document/frozen-controls';
import { DatePicker } from '#components/date-picker';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { settleSubmission } from '#hooks/use-submissions';

import { useRouteCan } from '../../../routing/document-view-access.js';
import { formatAmount } from '../../catalogs/form-model.js';
import { ChoiceField } from '../../catalogs/inputs.js';
import { ReconciliationFilterBar } from './filters.js';
import {
  extraQuery,
  NO_EXTRA,
  type ExtraFilters,
} from './filters-model.js';

/**
 * Đối trừ công nợ (docs/design/accounting-ui.md 7.3): the payments of a party that are not yet charged to an invoice, and the
 * invoices it still owes, side by side. The person ticks on both sides, "Ghép" pairs them, the amount of each pair can be
 * changed, "Đối trừ" applies them. One primary button at a time: Lấy chứng từ, then Ghép, then Đối trừ. On a phone the two
 * tables and the pairs are three tabs and the strip of what is ticked sticks to the bottom.
 */

type PartyType = 'customer' | 'supplier';

interface PaymentRow {
  readonly referenceType: string;
  readonly referenceName: string;
  readonly referenceNumber: string | null;
  readonly referenceRow: string | null;
  readonly postingDate: string | null;
  readonly isAdvance: boolean;
  readonly amount: number;
  readonly costCenter: string | null;
  readonly remarks: string | null;
}

interface InvoiceRow {
  readonly invoiceType: string;
  readonly invoiceNumber: string;
  readonly invoiceLabel: string | null;
  readonly invoiceDate: string | null;
  readonly dueDate: string | null;
  readonly amount: number;
  readonly outstandingAmount: number;
  readonly costCenter: string | null;
}

interface Pair {
  readonly referenceType: string;
  readonly referenceName: string;
  readonly referenceRow?: string | null;
  readonly invoiceType: string;
  readonly invoiceNumber: string;
  readonly allocatedAmount: number;
  readonly unreconciledAmount?: number | null;
  readonly costCenter?: string | null;
  /** Only for a payment that is a return invoice: the day its credit or debit note is posted. */
  readonly debitOrCreditNotePostingDate?: string | null;
}

/** How many matched a side, counted up to 1 000, and what it was cut to. */
interface SidePage {
  readonly total: number;
  readonly totalCapped: boolean;
  readonly limit: number;
}

interface Entries {
  readonly payments: readonly PaymentRow[];
  readonly invoices: readonly InvoiceRow[];
  readonly paymentsPage: SidePage;
  readonly invoicesPage: SidePage;
}

/** A return invoice given as a payment makes a credit or debit note, which has a day of its own. */
const isReturnSource = (type: string): boolean =>
  type === 'salesInvoice' || type === 'purchaseInvoice';

/** Today in the company's calendar, as `YYYY-MM-DD` (the server's default for the note's day). */
const todayText = (): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    new Date(),
  );

const paymentKey = (row: PaymentRow | Pair): string =>
  `${row.referenceType}:${row.referenceName}:${row.referenceRow ?? ''}`;
const invoiceKey = (row: InvoiceRow | Pair): string =>
  `${'invoiceType' in row ? row.invoiceType : ''}:${'invoiceNumber' in row ? row.invoiceNumber : ''}`;

const PARTY_SOURCE: Record<PartyType, string> = {
  customer: 'documents/salesInvoice/options/customer',
  supplier: 'documents/purchaseInvoice/options/supplier',
};

const dateOf = (value: string | null, language: string): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/u.exec(value ?? '');
  if (!match) return '';
  return new Intl.DateTimeFormat(language, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
};

/** A message the server sent with its refusal, if any. */
function reasonOf(error: unknown): {
  readonly reason?: string;
  readonly metadata?: { applied?: number; notes?: unknown[] };
} {
  const reason = (error as { reason?: string } | null)?.reason;
  const metadata = (
    error as {
      payload?: {
        error?: { metadata?: { applied?: number; notes?: unknown[] } };
      };
    } | null
  )?.payload?.error?.metadata;
  return { reason, metadata };
}

/**
 * One of the two lists of what is open for the party, as the shared `DataTable`: the checkbox column and "select this page"
 * are the table's own, the columns sort by their heading, and what is ticked comes back through `onPick`. Under 768px each
 * row is a card with its checkbox, as the lists were before. Not a line editor: nothing in it is typed.
 */
function PickTable<Row>({
  tableId,
  slot,
  title,
  empty,
  rows,
  columns,
  rowKey,
  card,
  onPick,
  note,
}: {
  readonly tableId: string;
  readonly slot: string;
  readonly title: string;
  readonly empty: string;
  readonly rows: readonly Row[];
  readonly columns: ColumnDef<Row>[];
  readonly rowKey: (row: Row) => string;
  readonly card: (row: Row, select: ReactNode, toggle: () => void) => ReactNode;
  readonly onPick: (rows: readonly Row[]) => void;
  /** Said under the heading when the list was cut to its limit. */
  readonly note?: ReactNode;
}): ReactElement {
  const rowData = useCallback(
    () => ({ 'line-slot': slot.replace('-table', '-row') }),
    [slot],
  );
  return (
    <section
      data-slot={slot}
      className='flex min-w-0 flex-col gap-2 rounded-lg border bg-card p-3'
    >
      <h3 className='text-sm font-semibold'>
        {title}{' '}
        <span className='font-normal text-muted-foreground'>
          ({rows.length})
        </span>
      </h3>
      {note}
      {rows.length === 0 ? (
        <p
          data-slot='entries-empty'
          className='rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground'
        >
          {empty}
        </p>
      ) : (
        <DataTable
          tableId={tableId}
          columns={columns}
          data={rows}
          pagination={false}
          getRowId={rowKey}
          getColumnLabel={(column) => column.columnDef.meta?.label ?? column.id}
          actionsColumnId={null}
          bulkActions={() => []}
          onSelectionChange={onPick}
          quietSelection
          // A press anywhere on a row ticks it, as the lists did when each row was a label.
          onRowClick={(row) => row.toggleSelected()}
          rowKeyboard
          rowData={rowData}
          renderCard={(row, parts) =>
            card(row.original, parts.select, () => row.toggleSelected())
          }
        />
      )}
    </section>
  );
}

export function ReconciliationPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const can = useRouteCan({
    resource: { type: 'settings', id: 'accounting.reconciliation' },
    action: 'reconcile',
  }).can;

  const [partyType, setPartyType] = useState<PartyType>('customer');
  const [party, setParty] = useState<CatalogOption | null>(null);
  const [account, setAccount] = useState<CatalogOption | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [extra, setExtra] = useState<ExtraFilters>(NO_EXTRA);
  const controls = useAccountingControls();
  const [entries, setEntries] = useState<Entries>();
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
  const [failure, setFailure] = useState<string>();
  const [partial, setPartial] = useState<{ applied: number; reason: string }>();
  const [tab, setTab] = useState<'invoices' | 'payments' | 'pairs'>('invoices');
  const turnRef = useRef(0);

  const money = (value: number | string) =>
    formatAmount(String(value), i18n.language);

  const load = useCallback(async (override: Record<string, string> = {}) => {
    if (!party || !account) return;
    const turn = (turnRef.current += 1);
    setLoading(true);
    setLoadFailure(undefined);
    const query: Record<string, string> = {
      partyType,
      party: party.id,
      receivablePayableAccount: account.id,
    };
    if (from) {
      query.fromInvoiceDate = from;
      query.fromPaymentDate = from;
    }
    if (to) {
      query.toInvoiceDate = to;
      query.toPaymentDate = to;
    }
    Object.assign(query, extraQuery(extra), override);
    try {
      const answer = await api.request<{ data: Entries }>({
        path: 'accounting/reconciliation/entries',
        query,
      });
      if (turn !== turnRef.current) return;
      setEntries(answer.data);
      setPayPicked(new Set());
      setInvPicked(new Set());
      setPairs([]);
    } catch (error) {
      if (turn !== turnRef.current) return;
      const { reason } = reasonOf(error);
      setLoadFailure(
        t(`docs.errors.${reason}`, {
          defaultValue: t('accountingReconciliation.loadFailed'),
        }),
      );
    } finally {
      if (turn === turnRef.current) setLoading(false);
    }
  }, [account, api, extra, from, party, partyType, t, to]);

  /** Choosing a party brings its own receivable or payable account in. */
  async function pickParty(id: string | null, option?: CatalogOption) {
    turnRef.current += 1;
    setEntries(undefined);
    setPairs([]);
    setPartial(undefined);
    setFailure(undefined);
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
  }

  function changePartyType(next: PartyType): void {
    if (next === partyType) return;
    turnRef.current += 1;
    setPartyType(next);
    setParty(null);
    setAccount(null);
    setEntries(undefined);
    setPairs([]);
    setPartial(undefined);
    setFailure(undefined);
  }

  const payments = entries?.payments ?? [];
  const invoices = entries?.invoices ?? [];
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

  async function pair(): Promise<void> {
    if (!pickedPayments.length || !pickedInvoices.length) return;
    setPairing(true);
    setFailure(undefined);
    try {
      const answer = await api.request<{ data: Pair[] }>({
        path: 'accounting/reconciliation/allocate',
        method: 'POST',
        json: { payments: pickedPayments, invoices: pickedInvoices },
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
      setFailure(
        t(`docs.errors.${reason}`, {
          defaultValue: t('accountingReconciliation.pairFailed'),
        }),
      );
    } finally {
      setPairing(false);
    }
  }

  const payByKey = new Map(payments.map((row) => [paymentKey(row), row]));
  const invByKey = new Map(invoices.map((row) => [invoiceKey(row), row]));

  function setAmount(index: number, value: string): void {
    setPairs((held) =>
      held.map((row, at) => {
        if (at !== index) return row;
        const number = Number(value.replace(/[^0-9.]/gu, ''));
        const payment = payByKey.get(paymentKey(row));
        const invoice = invByKey.get(invoiceKey(row));
        const cap = Math.min(
          payment?.amount ?? Infinity,
          Math.abs(invoice?.outstandingAmount ?? Infinity),
        );
        return {
          ...row,
          allocatedAmount: Number.isFinite(number) ? Math.min(number, cap) : 0,
        };
      }),
    );
  }

  async function apply(): Promise<void> {
    if (!party || !account || !pairs.length || applying) return;
    const usable = pairs.filter((row) => row.allocatedAmount > 0);
    if (!usable.length) return;
    setApplying(true);
    setFailure(undefined);
    setPartial(undefined);
    const path = 'accounting/reconciliation/reconcile';
    const body = {
      partyType,
      party: party.id,
      receivablePayableAccount: account.id,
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
      await load();
    } catch (error) {
      settleSubmission(submission, error);
      const { reason, metadata } = reasonOf(error);
      const text = t(`docs.errors.${reason}`, {
        defaultValue: t('accountingReconciliation.applyFailed'),
      });
      if (metadata?.applied) {
        // Part of the pairs went through before the refusal: say what was and what was not, and read both tables again.
        setPartial({ applied: metadata.applied, reason: text });
        await load();
      } else {
        setFailure(text);
      }
    } finally {
      setApplying(false);
    }
  }

  const invoiceColumns: ColumnDef<InvoiceRow>[] = [
    {
      id: 'document',
      accessorFn: (row) => row.invoiceLabel ?? row.invoiceNumber,
      header: t('accountingReconciliation.columns.document'),
      meta: {
        label: t('accountingReconciliation.columns.document'),
        fitWidth: 160,
        minWidth: 110,
        wrap: true,
      },
      cell: ({ row }) => (
        <span className='font-medium tabular-nums'>
          {row.original.invoiceLabel ?? row.original.invoiceNumber}
        </span>
      ),
    },
    {
      id: 'due',
      accessorFn: (row) => row.dueDate ?? '',
      header: t('accountingReconciliation.columns.due'),
      meta: {
        label: t('accountingReconciliation.columns.due'),
        plain: true,
        autoHide: 1,
        fitWidth: 110,
      },
      cell: ({ row }) => (
        <span className='tabular-nums'>
          {dateOf(row.original.dueDate, i18n.language)}
        </span>
      ),
    },
    {
      id: 'outstanding',
      accessorFn: (row) => row.outstandingAmount,
      header: t('accountingReconciliation.columns.outstanding'),
      meta: {
        label: t('accountingReconciliation.columns.outstanding'),
        align: 'end',
        fitWidth: 140,
        minWidth: 110,
      },
      cell: ({ row }) => (
        <span className='tabular-nums'>{money(row.original.outstandingAmount)}</span>
      ),
    },
  ];
  const paymentColumns: ColumnDef<PaymentRow>[] = [
    {
      id: 'document',
      accessorFn: (row) => row.referenceNumber ?? row.referenceName,
      header: t('accountingReconciliation.columns.document'),
      meta: {
        label: t('accountingReconciliation.columns.document'),
        fitWidth: 190,
        minWidth: 120,
        wrap: true,
      },
      cell: ({ row }) => (
        <span className='flex min-w-0 flex-col'>
          <span className='font-medium tabular-nums'>
            {row.original.referenceNumber ?? row.original.referenceName}
          </span>
          <span className='text-xs text-muted-foreground'>
            {t(`accountingReconciliation.sources.${row.original.referenceType}`, {
              defaultValue: row.original.referenceType,
            })}
            {row.original.isAdvance ? (
              <span className='ml-1.5 rounded-md border px-1.5 text-[11px]'>
                {t('accountingReconciliation.advance')}
              </span>
            ) : null}
          </span>
        </span>
      ),
    },
    {
      id: 'date',
      accessorFn: (row) => row.postingDate ?? '',
      header: t('accountingReconciliation.columns.date'),
      meta: {
        label: t('accountingReconciliation.columns.date'),
        plain: true,
        autoHide: 1,
        fitWidth: 110,
      },
      cell: ({ row }) => (
        <span className='tabular-nums'>
          {dateOf(row.original.postingDate, i18n.language)}
        </span>
      ),
    },
    {
      id: 'unreconciled',
      accessorFn: (row) => row.amount,
      header: t('accountingReconciliation.columns.unreconciled'),
      meta: {
        label: t('accountingReconciliation.columns.unreconciled'),
        align: 'end',
        fitWidth: 140,
        minWidth: 110,
      },
      cell: ({ row }) => (
        <span className='tabular-nums'>{money(row.original.amount)}</span>
      ),
    },
  ];
  // Under 768px a row is a card: the tick, the document and its date, the amount at the right.
  const invoiceCard = (
    row: InvoiceRow,
    select: ReactNode,
    toggle: () => void,
  ): ReactElement => (
    <div
      data-line-slot='invoice-row'
      onClick={toggle}
      className='flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border bg-card px-3 py-2 text-sm'
    >
      {select}
      <span className='flex min-w-0 flex-1 flex-col'>
        <span className='font-medium tabular-nums'>
          {row.invoiceLabel ?? row.invoiceNumber}
        </span>
        <span className='text-xs text-muted-foreground'>
          {dateOf(row.dueDate, i18n.language)}
        </span>
      </span>
      <span className='tabular-nums'>{money(row.outstandingAmount)}</span>
    </div>
  );
  const paymentCard = (
    row: PaymentRow,
    select: ReactNode,
    toggle: () => void,
  ): ReactElement => (
    <div
      data-line-slot='payment-row'
      onClick={toggle}
      className='flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border bg-card px-3 py-2 text-sm'
    >
      {select}
      <span className='flex min-w-0 flex-1 flex-col'>
        <span className='font-medium tabular-nums'>
          {row.referenceNumber ?? row.referenceName}
        </span>
        <span className='text-xs text-muted-foreground'>
          {t(`accountingReconciliation.sources.${row.referenceType}`, {
            defaultValue: row.referenceType,
          })}
          {row.isAdvance ? (
            <span className='ml-1.5 rounded-md border px-1.5 text-[11px]'>
              {t('accountingReconciliation.advance')}
            </span>
          ) : null}
        </span>
        <span className='text-xs text-muted-foreground'>
          {dateOf(row.postingDate, i18n.language)}
        </span>
      </span>
      <span className='tabular-nums'>{money(row.amount)}</span>
    </div>
  );

  /** "Showing 50 of 120": the list was cut to its limit; the person narrows the filters or lifts the limit (to 500 at most). */
  function cutNote(
    side: 'invoices' | 'payments',
    page: SidePage | undefined,
    shown: number,
  ): ReactNode {
    if (!page || page.total <= shown) return null;
    const total = page.totalCapped ? `${money(page.total)}+` : money(page.total);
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
            variant='outline'
            size='sm'
            className='pointer-coarse:min-h-11'
            data-action={`raise-${side}`}
            onClick={() => {
              setExtra((held) => ({ ...held, [key]: '500' }));
              void load({ [key === 'invoiceLimit' ? 'invoiceLimit' : 'paymentLimit']: '500' });
            }}
          >
            {t('accountingReconciliation.cut.raise')}
          </Button>
        ) : null}
      </p>
    );
  }

  const ready = Boolean(party && account);
  const stage: 'fetch' | 'pair' | 'apply' = pairs.length
    ? 'apply'
    : entries
      ? 'pair'
      : 'fetch';
  const canPair = pickedPayments.length > 0 && pickedInvoices.length > 0;
  const tabs = [
    ['invoices', t('accountingReconciliation.invoices'), invoices.length],
    ['payments', t('accountingReconciliation.payments'), payments.length],
    ['pairs', t('accountingReconciliation.pairs'), pairs.length],
  ] as const;

  return (
    <PageContainer data-slot='reconciliation-page'>
      <PageHeader
        title={t('accountingReconciliation.title')}
        description={t('accountingReconciliation.description')}
        icon={Scale}
        tone='green'
      />

      <section
        data-slot='reconciliation-filters'
        className='flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-3 sm:p-4'
      >
        <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
          <div className='flex min-w-0 flex-col gap-1.5'>
            <span className='text-[13px] font-medium'>
              {t('accountingReconciliation.partyType')}
            </span>
            <ChoiceField
              id='recon-party-type'
              label={t('accountingReconciliation.partyType')}
              value={partyType}
              options={(['customer', 'supplier'] as const).map((type) => ({
                value: type,
                label: t(`accountingReconciliation.partyTypes.${type}`),
              }))}
              onChange={(next) => changePartyType(next as PartyType)}
            />
          </div>
          <div className='flex min-w-0 flex-col gap-1.5'>
            <label className='text-[13px] font-medium' htmlFor='recon-party'>
              {t('accountingReconciliation.party')}
            </label>
            <CatalogPicker
              key={partyType}
              id='recon-party'
              label={t('accountingReconciliation.party')}
              noun={t(`accountingReconciliation.partyNoun.${partyType}`)}
              source={PARTY_SOURCE[partyType]}
              value={party?.id ?? null}
              selected={party ?? undefined}
              onChange={(id, option) => void pickParty(id, option)}
              icon={UserRound}
              tone='green'
              clearable
            />
          </div>
          <div className='flex min-w-0 flex-col gap-1.5 lg:col-span-2'>
            <label className='text-[13px] font-medium' htmlFor='recon-account'>
              {t(
                partyType === 'customer'
                  ? 'accountingReconciliation.receivable'
                  : 'accountingReconciliation.payable',
              )}
            </label>
            <CatalogPicker
              key={`${partyType}-account`}
              id='recon-account'
              label={t('accountingReconciliation.account')}
              noun={t('accountingReconciliation.accountNoun')}
              source='accounting/options/account'
              value={account?.id ?? null}
              selected={account ?? undefined}
              onChange={(id, option) => {
                setAccount(
                  id
                    ? (option ?? { id, code: '', name: '', active: true })
                    : null,
                );
                setEntries(undefined);
                setPairs([]);
              }}
              icon={BookOpenText}
              tone='green'
            />
          </div>
        </div>
        <ReconciliationFilterBar
          from={from}
          to={to}
          onFrom={setFrom}
          onTo={setTo}
          extra={extra}
          onExtra={(patch) => setExtra((held) => ({ ...held, ...patch }))}
        />
        <div className='flex flex-wrap items-center gap-3'>
          {can ? (
            <Button
              type='button'
              variant={stage === 'fetch' ? 'default' : 'outline'}
              disabled={!ready || loading}
              onClick={() => void load()}
              className='pointer-coarse:min-h-11'
              data-action='fetch'
            >
              <ListChecks aria-hidden />
              {t('accountingReconciliation.fetch')}
            </Button>
          ) : null}
          {!ready ? (
            <p className='text-[13px] text-muted-foreground'>
              {t('accountingReconciliation.needParty')}
            </p>
          ) : null}
        </div>
        {loadFailure ? (
          <p role='alert' className='text-[13px] text-destructive'>
            {loadFailure}
          </p>
        ) : null}
      </section>

      {partial ? (
        <Alert data-slot='partial-note' variant='destructive'>
          <CircleAlert />
          <AlertTitle>
            {t('accountingReconciliation.partialTitle', {
              count: partial.applied,
            })}
          </AlertTitle>
          <AlertDescription>
            {t('accountingReconciliation.partialText', {
              reason: partial.reason,
            })}
          </AlertDescription>
        </Alert>
      ) : null}
      {failure ? (
        <Alert variant='destructive' data-slot='reconcile-failure'>
          <CircleAlert />
          <AlertTitle>{failure}</AlertTitle>
        </Alert>
      ) : null}

      {loading ? (
        <div className='flex flex-col gap-2'>
          <Skeleton className='h-11 w-full' />
          <Skeleton className='h-11 w-full' />
        </div>
      ) : entries ? (
        <>
          <div
            role='tablist'
            aria-label={t('accountingReconciliation.tabsLabel')}
            className='flex gap-1.5 md:hidden'
          >
            {tabs.map(([key, label, count]) => (
              <Button
                key={key}
                type='button'
                role='tab'
                size='sm'
                aria-selected={tab === key}
                variant={tab === key ? 'secondary' : 'outline'}
                className='h-auto min-h-11 min-w-0 flex-1 px-1.5 py-1.5 leading-tight whitespace-normal'
                onClick={() => setTab(key)}
              >
                {label} ({count})
              </Button>
            ))}
          </div>

          <div className='grid min-w-0 gap-4 md:grid-cols-2'>
            <div
              className={cn('min-w-0', tab !== 'invoices' && 'max-md:hidden')}
            >
              <PickTable
                slot='invoice-table'
                tableId='accounting.reconciliation.invoices'
                title={t('accountingReconciliation.invoices')}
                empty={t('accountingReconciliation.emptyInvoices', {
                  party: party?.name ?? '',
                })}
                rows={invoices}
                note={cutNote('invoices', entries.invoicesPage, invoices.length)}
                columns={invoiceColumns}
                rowKey={invoiceKey}
                card={invoiceCard}
                onPick={(rows) => {
                  setInvPicked(new Set(rows.map(invoiceKey)));
                  setPairs([]);
                }}
              />
            </div>
            <div
              className={cn('min-w-0', tab !== 'payments' && 'max-md:hidden')}
            >
              <PickTable
                slot='payment-table'
                tableId='accounting.reconciliation.payments'
                title={t('accountingReconciliation.payments')}
                empty={t('accountingReconciliation.emptyPayments', {
                  party: party?.name ?? '',
                })}
                rows={payments}
                note={cutNote('payments', entries.paymentsPage, payments.length)}
                columns={paymentColumns}
                rowKey={paymentKey}
                card={paymentCard}
                onPick={(rows) => {
                  setPayPicked(new Set(rows.map(paymentKey)));
                  setPairs([]);
                }}
              />
            </div>
          </div>

          <div
            data-slot='selected-strip'
            className='sticky bottom-0 z-10 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border bg-popover px-3 py-2 text-sm'
          >
            <span>
              {t('accountingReconciliation.selected.invoices')}{' '}
              <b data-total='invoices' className='tabular-nums'>
                {money(invTotal)}
              </b>
            </span>
            <span>
              {t('accountingReconciliation.selected.payments')}{' '}
              <b data-total='payments' className='tabular-nums'>
                {money(payTotal)}
              </b>
            </span>
            <span>
              {t('accountingReconciliation.selected.difference')}{' '}
              <b data-total='difference' className='tabular-nums'>
                {money(invTotal - payTotal)}
              </b>
            </span>
            {can ? (
              <Button
                type='button'
                variant={stage === 'pair' ? 'default' : 'outline'}
                disabled={!canPair || pairing}
                onClick={() => void pair()}
                className='ml-auto pointer-coarse:min-h-11'
                data-action='pair'
              >
                <Link2 aria-hidden />
                {t('accountingReconciliation.pair')}
              </Button>
            ) : null}
          </div>

          {pairs.length ? (
            <section
              data-slot='pair-table'
              className={cn(
                'flex min-w-0 flex-col gap-2 rounded-lg border bg-card p-3',
                tab !== 'pairs' && 'max-md:hidden',
              )}
            >
              <h3 className='text-sm font-semibold'>
                {t('accountingReconciliation.pairs')} ({pairs.length})
              </h3>
              <p className='text-[13px] text-muted-foreground'>
                {t('accountingReconciliation.pairsHint')}
              </p>
              {pairs.map((row, index) => {
                const payment = payByKey.get(paymentKey(row));
                const invoice = invByKey.get(invoiceKey(row));
                return (
                  <div
                    key={`${paymentKey(row)}|${invoiceKey(row)}`}
                    data-slot='pair-row'
                    className='flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border px-3 py-2 text-sm'
                  >
                    <span className='flex min-w-0 flex-1 basis-48 flex-col'>
                      <span className='text-xs text-muted-foreground'>
                        {t('accountingReconciliation.columns.invoice')}
                      </span>
                      <span className='font-medium tabular-nums'>
                        {invoice?.invoiceLabel ?? row.invoiceNumber}
                      </span>
                    </span>
                    <span className='flex min-w-0 flex-1 basis-48 flex-col'>
                      <span className='text-xs text-muted-foreground'>
                        {t('accountingReconciliation.columns.payment')}
                      </span>
                      <span className='font-medium tabular-nums'>
                        {payment?.referenceNumber ?? row.referenceName}
                      </span>
                    </span>
                    <span className='flex flex-col gap-1'>
                      <label
                        htmlFor={`pair-amount-${index}`}
                        className='text-xs text-muted-foreground'
                      >
                        {t('accountingReconciliation.columns.allocated')}
                      </label>
                      <Input
                        id={`pair-amount-${index}`}
                        inputMode='decimal'
                        autoComplete='off'
                        className='w-40 text-right tabular-nums pointer-coarse:h-11'
                        defaultValue={String(row.allocatedAmount)}
                        onBlur={(event) => {
                          setAmount(index, event.target.value);
                          event.target.value = String(
                            Math.min(
                              Number(
                                event.target.value.replace(/[^0-9.]/gu, ''),
                              ) || 0,
                              Math.min(
                                payment?.amount ?? Infinity,
                                Math.abs(
                                  invoice?.outstandingAmount ?? Infinity,
                                ),
                              ),
                            ),
                          );
                        }}
                      />
                    </span>
                    {isReturnSource(row.referenceType) ? (
                      <span
                        data-slot='note-date'
                        className='flex min-w-0 basis-full flex-col gap-1'
                      >
                        <label
                          htmlFor={`pair-note-date-${index}`}
                          className='text-xs text-muted-foreground'
                        >
                          {t('accountingReconciliation.noteDate')}
                        </label>
                        <span className='flex flex-wrap items-center gap-x-3 gap-y-1'>
                          <DatePicker
                            id={`pair-note-date-${index}`}
                            value={row.debitOrCreditNotePostingDate ?? ''}
                            label={t('accountingReconciliation.noteDate')}
                            onChange={(value) =>
                              setPairs((held) =>
                                held.map((item, at) =>
                                  at === index
                                    ? {
                                        ...item,
                                        debitOrCreditNotePostingDate:
                                          value || todayText(),
                                      }
                                    : item,
                                ),
                              )
                            }
                          />
                          <FrozenDateNote
                            posting={row.debitOrCreditNotePostingDate ?? ''}
                            controls={controls}
                          />
                        </span>
                        <span className='text-xs text-muted-foreground'>
                          {t(
                            row.referenceType === 'salesInvoice'
                              ? 'accountingReconciliation.noteHintSales'
                              : 'accountingReconciliation.noteHintPurchase',
                          )}
                        </span>
                      </span>
                    ) : null}
                    <Button
                      type='button'
                      variant='ghost'
                      size='icon'
                      aria-label={t('accountingReconciliation.removePair')}
                      className='pointer-coarse:size-11'
                      onClick={() =>
                        setPairs((held) => held.filter((_, at) => at !== index))
                      }
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                );
              })}
              {can ? (
                <div className='flex justify-end'>
                  <Button
                    type='button'
                    disabled={applying}
                    onClick={() => void apply()}
                    className='pointer-coarse:min-h-11'
                    data-action='apply'
                  >
                    <Scale aria-hidden />
                    {t('accountingReconciliation.apply')}
                  </Button>
                </div>
              ) : null}
            </section>
          ) : null}
        </>
      ) : null}
    </PageContainer>
  );
}

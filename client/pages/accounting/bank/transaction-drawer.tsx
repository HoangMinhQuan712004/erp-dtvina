import { useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookText,
  ChevronDown,
  CircleAlert,
  Handshake,
  Link2,
  Link2Off,
  ReceiptText,
  Wand2,
} from 'lucide-react';
import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { useParams } from 'react-router';
import { cn } from 'cn';

import { Loading } from '#components/loading';
import { PendingButton } from '#components/pending-button';
import { RouteDrawer } from '#components/route-drawer';
import { StatusBadge } from '#components/status-badge';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Label } from '#components/ui/label';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import { refusalData } from '#lib/refusal-metadata';
import { formatAmount } from '../../catalogs/form-model.js';
import {
  flowOf,
  keyOf,
  planAllocation,
  sizeOf,
  VOUCHER_KINDS,
  type MatchedRow,
  type Suggestion,
  type VoucherKind,
} from './model.js';
import { useCurrencies } from '../../../hooks/use-currencies.js';
import { refusalReason, useBankCommand } from './use-bank-command.js';
import { VoucherDialog, type VoucherMaking } from './voucher-dialog.js';
import { BankStatusBadge } from './status.js';

interface TransactionRecord {
  readonly id: string;
  readonly number: string | null;
  readonly date: string;
  readonly deposit: string | number;
  readonly withdrawal: string | number;
  readonly currency: string | null;
  readonly description: string | null;
  readonly transactionType: string | null;
  readonly bankAccount: string;
  readonly allocatedAmount: string | number;
  readonly unallocatedAmount: string | number;
  readonly referenceNumber: string | null;
  readonly partyType: string | null;
  readonly party: string | null;
  readonly bankPartyName: string | null;
  readonly bankTransactionStatus: string;
  readonly matchedTransactionRule: string | null;
  readonly lines?: { readonly paymentEntries?: readonly MatchedRow[] };
}

const num = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

/**
 * One bank transaction of the reconciliation tool, in a drawer over the list (`/accounting/bank-reconciliation/:id`): what it is,
 * what it already holds, and the vouchers that could be its match, best first (`get_linked_payments`). The person ticks one or
 * several, the bar under the list says how much of the transaction they cover and how much is left, and "Ghép" matches them. Or
 * makes the voucher the statement shows from here (receipt or payment, journal entry, internal transfer). A transaction that
 * already holds vouchers lists them with "Bỏ ghép" beside each. On a phone the drawer is the whole screen and the bar sticks to
 * its foot.
 */
export function BankTransactionDrawer(): ReactElement {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const record = useListData<{ data: TransactionRecord }>(
    `documents/bankTransaction/records/${encodeURIComponent(id)}`,
    { scopes: ['documents/bankTransaction', 'accounting/bank'] },
  );
  const txn = record.data?.data;
  return (
    <RouteDrawer
      title={txn?.number ?? t('accountingBank.drawer.title')}
      className='sm:max-w-2xl'
    >
      {record.error ? (
        <Alert variant='destructive'>
          <CircleAlert />
          <AlertDescription>
            {t('accountingBank.drawer.loadFailed')}
          </AlertDescription>
        </Alert>
      ) : txn ? (
        <DrawerBody
          key={`${txn.id}:${String(txn.allocatedAmount)}`}
          txn={txn}
          onChanged={record.reload}
        />
      ) : (
        <Loading />
      )}
    </RouteDrawer>
  );
}

function DrawerBody({
  txn,
  onChanged,
}: {
  readonly txn: TransactionRecord;
  readonly onChanged: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const toaster = useToaster();
  const command = useBankCommand();
  // A transaction in a currency other than the company's names it ("1.000 USD"); one in the company's currency reads as before.
  const { base: companyCurrency } = useCurrencies();
  const unit = txn.currency && txn.currency !== companyCurrency ? ` ${txn.currency}` : '';
  const money = useCallback(
    (value: number) => `${formatAmount(String(value), i18n.language)}${unit}`,
    [i18n.language, unit],
  );
  const row = useMemo(
    () => ({
      id: txn.id,
      deposit: num(txn.deposit),
      withdrawal: num(txn.withdrawal),
      unallocated: num(txn.unallocatedAmount),
      allocated: num(txn.allocatedAmount),
    }),
    [txn],
  );
  const flow = flowOf(row);
  const size = sizeOf(row);
  const matched = txn.lines?.paymentEntries ?? [];
  const open = row.unallocated > 0;
  const [kinds, setKinds] = useState<readonly VoucherKind[]>(VOUCHER_KINDS);
  const [exact, setExact] = useState(false);
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [busy, setBusy] = useState<string>();
  const [problem, setProblem] = useState('');
  const [making, setMaking] = useState<VoucherMaking>();

  const query = `documentTypes=${kinds.join(',')}`;
  const suggestions = useListData<{ data: { rows: Suggestion[] } }>(
    open && kinds.length
      ? `accounting/bank/transactions/${encodeURIComponent(txn.id)}/suggestions?${query}`
      : '',
    {
      active: open && kinds.length > 0,
      scopes: [
        'accounting/bank',
        'documents/paymentEntry',
        'documents/journalEntry',
      ],
    },
  );
  const all = suggestions.data?.data.rows ?? [];
  const list = exact
    ? all.filter((item) => Math.abs(item.paidAmount - row.unallocated) < 0.005)
    : all;
  const pickedVouchers = picked
    .map((key) => list.find((item) => keyOf(item) === key))
    .filter((item): item is Suggestion => item !== undefined);
  const plan = planAllocation(row.unallocated, pickedVouchers);

  const toggle = (voucher: Suggestion): void =>
    setPicked((current) =>
      current.includes(keyOf(voucher))
        ? current.filter((key) => key !== keyOf(voucher))
        : [...current, keyOf(voucher)],
    );

  const run = async (
    label: string,
    work: () => Promise<unknown>,
    done: string,
  ): Promise<void> => {
    setBusy(label);
    setProblem('');
    try {
      const result = await work();
      if (result === undefined) return;
      toaster.show({ type: 'success', title: done });
      setPicked([]);
      onChanged();
    } catch (error) {
      setProblem(
        t(`docs.errors.${refusalReason(error)}`, { ...refusalData(error),
          defaultValue: t('accountingBank.drawer.failed'),
        }),
      );
    } finally {
      setBusy(undefined);
    }
  };

  const base = `accounting/bank/transactions/${encodeURIComponent(txn.id)}`;
  const reconcile = (): Promise<void> =>
    run(
      'reconcile',
      () =>
        command(`${base}/reconcile`, {
          vouchers: pickedVouchers.map((item) => ({
            paymentDocument: item.paymentDocument,
            paymentName: item.id,
          })),
        }),
      t('accountingBank.drawer.reconciled', { count: pickedVouchers.length }),
    );
  const unreconcileAll = (): Promise<void> =>
    run(
      'unreconcile',
      () => command(`${base}/unreconcile`, {}),
      t('accountingBank.drawer.unreconciled'),
    );
  const unreconcileOne = (row: MatchedRow): Promise<void> =>
    run(
      `unreconcile:${row.paymentEntry}`,
      () =>
        command(`${base}/unreconcile-entry`, {
          paymentDocument: row.paymentDocument,
          paymentEntry: row.paymentEntry,
        }),
      t('accountingBank.drawer.unreconciledOne'),
    );
  const byRule = (): Promise<void> =>
    run(
      'rule',
      () => command(`${base}/rule-voucher`, {}),
      t('accountingBank.drawer.ruleDone'),
    );

  const Arrow = flow === 'in' ? ArrowDownLeft : ArrowUpRight;
  return (
    <div
      className='flex min-h-0 flex-1 flex-col gap-4 pb-24 md:pb-0'
      data-slot='bank-transaction-drawer'
    >
      <section
        className='flex flex-col gap-3 rounded-lg border bg-card p-4'
        data-slot='bank-transaction-summary'
      >
        <div className='flex flex-wrap items-start justify-between gap-3'>
          <div className='flex min-w-0 flex-col gap-1'>
            <span className='text-xs text-muted-foreground tabular-nums'>
              {dayText(txn.date)}
              {txn.transactionType ? ` ${txn.transactionType}` : ''}
            </span>
            <span className='break-words font-medium'>
              {txn.description || t('accountingBank.drawer.noDescription')}
            </span>
            {txn.referenceNumber ? (
              <span className='text-xs text-muted-foreground'>
                {t('accountingBank.drawer.reference')}: {txn.referenceNumber}
              </span>
            ) : null}
            {txn.bankPartyName ? (
              <span className='text-xs text-muted-foreground'>
                {t('accountingBank.drawer.bankParty')}: {txn.bankPartyName}
              </span>
            ) : null}
          </div>
          <div className='flex flex-col items-end gap-1'>
            <span
              className={cn(
                'flex items-center gap-1 text-lg font-semibold tabular-nums',
                flow === 'in'
                  ? 'text-(--status-success)'
                  : 'text-(--status-danger)',
              )}
            >
              <Arrow className='size-4' aria-hidden />
              {money(size)}
            </span>
            <BankStatusBadge status={txn.bankTransactionStatus} />
          </div>
        </div>
        <dl className='grid grid-cols-2 gap-x-4 gap-y-1 text-sm'>
          <dt className='text-muted-foreground'>
            {t('accountingBank.drawer.allocated')}
          </dt>
          <dd className='text-end tabular-nums'>{money(row.allocated)}</dd>
          <dt className='text-muted-foreground'>
            {t('accountingBank.drawer.unallocated')}
          </dt>
          <dd className='text-end font-medium tabular-nums'>
            {money(row.unallocated)}
          </dd>
        </dl>
      </section>

      {problem ? (
        <Alert variant='destructive' data-slot='bank-drawer-problem'>
          <CircleAlert />
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      ) : null}

      {matched.length ? (
        <section
          className='flex flex-col gap-2'
          data-slot='bank-matched'
          aria-label={t('accountingBank.drawer.matched')}
        >
          <div className='flex items-center justify-between gap-2'>
            <h3 className='text-sm font-semibold'>
              {t('accountingBank.drawer.matched')} ({matched.length})
            </h3>
            <PendingButton
              variant='outline'
              size='sm'
              className='pointer-coarse:min-h-11'
              busy={busy === 'unreconcile'}
              disabled={busy !== undefined}
              onClick={() => void unreconcileAll()}
            >
              <Link2Off aria-hidden />
              {t('accountingBank.drawer.unreconcileAll')}
            </PendingButton>
          </div>
          <ul className='flex flex-col gap-2'>
            {matched.map((item) => (
              <li
                key={`${item.paymentDocument}:${item.paymentEntry}`}
                className='flex min-h-11 items-center gap-3 rounded-lg border bg-card px-3 py-2 text-sm'
              >
                <span className='flex min-w-0 flex-1 flex-col'>
                  <span className='font-medium'>
                    {t(
                      `accounting.bankTransaction.options.paymentDocument.${item.paymentDocument}`,
                      { defaultValue: item.paymentDocument },
                    )}
                  </span>
                  <span className='flex flex-wrap gap-x-3 text-xs text-muted-foreground tabular-nums'>
                    <span>
                      {item.clearanceDate
                        ? `${t('accountingBank.drawer.clearedOn')} ${dayText(item.clearanceDate)}`
                        : t('accountingBank.drawer.notCleared')}
                    </span>
                    <span>
                      {t(
                        `accounting.bankTransaction.options.reconciliationType.${item.reconciliationType}`,
                        { defaultValue: item.reconciliationType },
                      )}
                    </span>
                  </span>
                </span>
                <span className='tabular-nums'>
                  {money(num(item.allocatedAmount))}
                </span>
                <PendingButton
                  variant='ghost'
                  size='sm'
                  className='pointer-coarse:min-h-11'
                  busy={busy === `unreconcile:${item.paymentEntry}`}
                  disabled={busy !== undefined}
                  onClick={() => void unreconcileOne(item)}
                >
                  {t('accountingBank.drawer.unreconcile')}
                </PendingButton>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {open ? (
        <section
          className='flex min-h-0 flex-col gap-2'
          data-slot='bank-suggestions'
          aria-label={t('accountingBank.drawer.suggestions')}
        >
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <h3 className='text-sm font-semibold'>
              {t('accountingBank.drawer.suggestions')}{' '}
              <span className='font-normal text-muted-foreground'>
                ({list.length})
              </span>
            </h3>
            <Label className='flex min-h-11 items-center gap-2 text-sm font-normal'>
              <Checkbox
                checked={exact}
                onCheckedChange={(checked) => setExact(checked === true)}
              />
              {t('accountingBank.drawer.exactOnly')}
            </Label>
          </div>
          <div
            className='flex flex-wrap gap-2'
            role='group'
            aria-label={t('accountingBank.drawer.kinds')}
          >
            {VOUCHER_KINDS.map((kind) => {
              const on = kinds.includes(kind);
              return (
                <Button
                  key={kind}
                  type='button'
                  variant={on ? 'secondary' : 'outline'}
                  size='sm'
                  aria-pressed={on}
                  className='pointer-coarse:min-h-11'
                  onClick={() =>
                    setKinds((current) =>
                      on
                        ? current.filter((item) => item !== kind)
                        : [...current, kind],
                    )
                  }
                >
                  {t(
                    `accounting.bankTransaction.options.paymentDocument.${kind}`,
                  )}
                </Button>
              );
            })}
          </div>
          {suggestions.loading && !suggestions.data ? (
            <Loading />
          ) : list.length === 0 ? (
            <p
              className='rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground'
              data-slot='bank-suggestions-empty'
            >
              {t('accountingBank.drawer.noSuggestions')}
            </p>
          ) : (
            <ul className='flex flex-col gap-2'>
              {list.map((item) => {
                const key = keyOf(item);
                const on = picked.includes(key);
                const give = plan.rows.find((entry) => entry.key === key);
                return (
                  <li key={key}>
                    <label
                      className={cn(
                        'flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border bg-card px-3 py-2 text-sm',
                        on && 'border-primary bg-accent/40',
                      )}
                      data-slot='bank-suggestion'
                      data-rank={item.rank}
                    >
                      <Checkbox
                        checked={on}
                        onCheckedChange={() => toggle(item)}
                        aria-label={
                          item.number ||
                          t(
                            `accounting.bankTransaction.options.paymentDocument.${item.paymentDocument}`,
                          )
                        }
                      />
                      <span className='flex min-w-0 flex-1 flex-col'>
                        <span className='flex flex-wrap items-center gap-x-2'>
                          <span className='font-medium tabular-nums'>
                            {item.number ||
                              t(
                                `accounting.bankTransaction.options.paymentDocument.${item.paymentDocument}`,
                              )}
                          </span>
                          <span className='text-xs text-muted-foreground'>
                            {t(
                              `accounting.bankTransaction.options.paymentDocument.${item.paymentDocument}`,
                            )}
                          </span>
                          <MatchReasons item={item} txn={txn} />
                        </span>
                        <span className='flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground'>
                          <span className='tabular-nums'>
                            {dayText(item.postingDate ?? '')}
                          </span>
                          {item.partyName ? (
                            <span>{item.partyName}</span>
                          ) : null}
                          {item.referenceNo ? (
                            <span className='tabular-nums'>
                              {t('accountingBank.drawer.reference')}:{' '}
                              {item.referenceNo}
                            </span>
                          ) : null}
                        </span>
                      </span>
                      <span className='flex flex-col items-end'>
                        <span className='tabular-nums'>
                          {money(item.paidAmount)}
                        </span>
                        {on && give && give.amount < item.paidAmount ? (
                          <span className='text-xs text-muted-foreground tabular-nums'>
                            {t('accountingBank.drawer.takes', {
                              amount: money(give.amount),
                            })}
                          </span>
                        ) : null}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : null}

      {open ? (
        <div
          className='sticky bottom-0 -mx-4 mt-auto flex flex-col gap-2 border-t bg-popover px-4 py-3 max-md:fixed max-md:inset-x-0 max-md:z-20 max-md:mx-0'
          data-slot='bank-allocation-bar'
        >
          {/* Nothing picked: the summary above already says what is left to allocate, so the bar adds no "0 chosen, 0" line. */}
          {picked.length > 0 ? (
            <div className='flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm'>
              <span className='flex flex-wrap items-baseline gap-x-3 text-muted-foreground'>
                <span>
                  {t('accountingBank.drawer.picked', { count: picked.length })}
                </span>
                <span className='tabular-nums text-foreground'>
                  {money(plan.allocated)}
                </span>
              </span>
              <span
                className={cn(
                  'tabular-nums',
                  plan.remaining === 0
                    ? 'text-(--status-success)'
                    : 'text-foreground',
                )}
                data-slot='bank-remaining'
              >
                {t('accountingBank.drawer.remaining')}: {money(plan.remaining)}
              </span>
            </div>
          ) : null}
          {plan.over ? (
            <p className='text-xs text-(--status-warning)'>
              {t('accountingBank.drawer.over')}
            </p>
          ) : null}
          <div className='flex flex-wrap items-center gap-2'>
            <PendingButton
              busy={busy === 'reconcile'}
              disabled={picked.length === 0 || busy !== undefined}
              className='pointer-coarse:min-h-11'
              onClick={() => void reconcile()}
            >
              <Link2 aria-hidden />
              {t('accountingBank.drawer.reconcile', { count: picked.length })}
            </PendingButton>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant='outline'
                    className='pointer-coarse:min-h-11'
                    disabled={busy !== undefined}
                  />
                }
              >
                {t('accountingBank.drawer.make')}
                <ChevronDown aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align='end' className='min-w-56'>
                <DropdownMenuItem
                  className='pointer-coarse:min-h-11'
                  onClick={() => setMaking('payment')}
                >
                  <ReceiptText aria-hidden />
                  {t(`accountingBank.drawer.makePayment.${flow}`)}
                </DropdownMenuItem>
                <DropdownMenuItem
                  className='pointer-coarse:min-h-11'
                  onClick={() => setMaking('journal')}
                >
                  <BookText aria-hidden />
                  {t('accountingBank.drawer.makeJournal')}
                </DropdownMenuItem>
                <DropdownMenuItem
                  className='pointer-coarse:min-h-11'
                  onClick={() => setMaking('transfer')}
                >
                  <Handshake aria-hidden />
                  {t('accountingBank.drawer.makeTransfer')}
                </DropdownMenuItem>
                {txn.matchedTransactionRule ? (
                  <DropdownMenuItem
                    className='pointer-coarse:min-h-11'
                    onClick={() => void byRule()}
                  >
                    <Wand2 aria-hidden />
                    {t('accountingBank.drawer.makeByRule')}
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      ) : null}

      {making ? (
        <VoucherDialog
          kind={making}
          transactions={[
            {
              id: txn.id,
              number: txn.number,
              date: txn.date,
              deposit: row.deposit,
              withdrawal: row.withdrawal,
              currency: txn.currency,
              description: txn.description,
              transactionType: txn.transactionType,
              bankAccount: txn.bankAccount,
              allocatedAmount: row.allocated,
              unallocatedAmount: row.unallocated,
              referenceNumber: txn.referenceNumber,
              partyType: txn.partyType,
              party: txn.party,
              status: txn.bankTransactionStatus,
              matchedTransactionRule: txn.matchedTransactionRule,
            },
          ]}
          onClose={() => setMaking(undefined)}
          onDone={() => {
            setMaking(undefined);
            onChanged();
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * Why a voucher is suggested, in words: the criteria the server ranks by (`get_linked_payments`: the same reference, the same
 * amount, the same party), each one drawn only when this voucher meets it, worked out with the server's own comparisons. A row of
 * unexplained dots said nothing (owner, 2026-11-29); a voucher that meets none shows nothing.
 */
function MatchReasons({
  item,
  txn,
}: {
  readonly item: Suggestion;
  readonly txn: TransactionRecord;
}): ReactElement | null {
  const { t } = useTranslation();
  const reasons: string[] = [];
  const reference = (txn.referenceNumber ?? '').trim();
  if (reference && (item.referenceNo ?? '').trim() === reference)
    reasons.push('reference');
  if (Math.abs(item.paidAmount - num(txn.unallocatedAmount)) < 0.005)
    reasons.push('amount');
  if (
    txn.partyType &&
    txn.party &&
    item.partyType === txn.partyType &&
    item.party === txn.party
  )
    reasons.push('party');
  if (!reasons.length) return null;
  return (
    <span
      className='flex flex-wrap items-center gap-1'
      data-slot='bank-match-reasons'
    >
      {reasons.map((reason) => (
        <StatusBadge key={reason} tone='success' size='sm'>
          {t(`accountingBank.drawer.match.${reason}`)}
        </StatusBadge>
      ))}
    </span>
  );
}

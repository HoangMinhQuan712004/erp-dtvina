import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { BookOpenText, CircleAlert, Handshake, UserRound } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';

import { CatalogPicker, type CatalogOption } from '#components/catalog-picker';
import { DatePicker } from '#components/date-picker';
import { DocDialog, DocField } from '#components/document-form';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import { ToggleGroup, ToggleGroupItem } from '#components/ui/toggle-group';

import { refusalData } from '#lib/refusal-metadata';
import { flowOf, sizeOf, type BankTransaction } from './model.js';
import { refusalReason, useBankCommand } from './use-bank-command.js';

/** The vouchers the tool makes from a transaction (`create_payment_entry_bts`, `create_journal_entry_bts`, `create_internal_transfer`). */
export type VoucherMaking = 'payment' | 'journal' | 'transfer';

const PARTY_SOURCE = {
  customer: 'documents/salesInvoice/options/customer',
  supplier: 'documents/purchaseInvoice/options/supplier',
} as const;
type PartyKind = keyof typeof PARTY_SOURCE;

interface Candidate {
  readonly id: string;
  readonly number: string | null;
  readonly bankAccount: string;
  readonly date: string;
}

/**
 * The Create Voucher dialog of ERPNext's Bank Reconciliation Tool (`dialog_manager.js`, `show_create_voucher_dialog`), one for the three
 * kinds: a receipt or payment for a party, a bank entry against another account, and an internal transfer. Filled in from the
 * transaction (its reference, its date, the party the bank statement named), the posting date is today as ERPNext's field defaults to.
 * For several transactions at once (`ids` longer than one) only what the vouchers share is asked: the party and the account, or the
 * account on the other side. The voucher is saved and approved with the person's own rights and matched to the transaction at once;
 * a refusal is said in the dialog and nothing is made.
 */
export function VoucherDialog({
  kind,
  transactions,
  onClose,
  onDone,
}: {
  readonly kind: VoucherMaking;
  readonly transactions: readonly BankTransaction[];
  readonly onClose: () => void;
  readonly onDone: (count: number) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const command = useBankCommand();
  const bulk = transactions.length > 1;
  const first = transactions[0];
  const flow = flowOf(first);
  const [partyType, setPartyType] = useState<PartyKind>(
    first.partyType === 'customer' || first.partyType === 'supplier'
      ? first.partyType
      : flow === 'in'
        ? 'customer'
        : 'supplier',
  );
  const [party, setParty] = useState<CatalogOption | null>(null);
  const [account, setAccount] = useState<CatalogOption | null>(null);
  const [reference, setReference] = useState(
    // As ERPNext's dialog (`dialog_manager.js` `copy_data_to_voucher`): the reference, else the description.
    (first.referenceNumber || first.description || '').slice(0, 140),
  );
  const [referenceDate, setReferenceDate] = useState(first.date);
  const [postingDate, setPostingDate] = useState(first.date);
  const [mode, setMode] = useState<CatalogOption | null>(null);
  const [candidate, setCandidate] = useState<Candidate | null>(null);
  const [mirror, setMirror] = useState(true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  // `search_for_transfer_transaction`: the transaction on another bank account that is the other end of this transfer.
  useEffect(() => {
    if (kind !== 'transfer' || bulk) return undefined;
    let live = true;
    void api
      .request<{ data: Candidate | null }>({
        path: `accounting/bank/transactions/${encodeURIComponent(first.id)}/transfer-candidates`,
      })
      .then(({ data }) => {
        if (live) setCandidate(data);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, bulk, first.id, kind]);

  const needsParty = kind === 'payment';
  // ERPNext's dialog requires the reference number and the reference date for Create Voucher.
  const referenced = bulk || (reference.trim() !== '' && referenceDate !== '');
  const ready =
    referenced &&
    (needsParty
      ? party !== null && (kind !== 'payment' || !bulk || account !== null)
      : account !== null);

  const submit = async (): Promise<void> => {
    setBusy(true);
    setProblem('');
    try {
      let count = 1;
      if (bulk) {
        const ids = transactions.map((row) => row.id);
        if (kind === 'payment') {
          await command('accounting/bank/transactions/bulk-payment', {
            bankTransactions: ids,
            partyType,
            party: party!.id,
            account: account!.id,
            ...(mode ? { modeOfPayment: mode.id } : {}),
          });
        } else if (kind === 'journal') {
          await command('accounting/bank/transactions/bulk-bank-entry', {
            bankTransactions: ids,
            account: account!.id,
          });
        } else {
          await command('accounting/bank/transactions/bulk-transfer', {
            bankTransactions: ids,
            bankAccount: account!.id,
          });
        }
        count = ids.length;
      } else {
        const base = `accounting/bank/transactions/${encodeURIComponent(first.id)}`;
        const common = {
          referenceNumber: reference || null,
          referenceDate: referenceDate || null,
          postingDate: postingDate || null,
        };
        if (kind === 'payment')
          await command(`${base}/payment`, {
            ...common,
            partyType,
            party: party!.id,
            ...(mode ? { modeOfPayment: mode.id } : {}),
          });
        else if (kind === 'journal')
          await command(`${base}/journal`, {
            ...common,
            secondAccount: account!.id,
            ...(party ? { partyType, party: party.id } : {}),
          });
        else
          await command(`${base}/transfer`, {
            postingDate,
            referenceDate,
            referenceNo: reference,
            ...(flow === 'in'
              ? { paidFrom: account!.id }
              : { paidTo: account!.id }),
            ...(candidate && mirror
              ? { mirrorTransactionId: candidate.id }
              : {}),
          });
      }
      toaster.show({
        type: 'success',
        title: t(`accountingBank.voucher.${kind}.done`, { count }),
      });
      onDone(count);
    } catch (error) {
      const reason = refusalReason(error);
      setProblem(
        t(`docs.errors.${reason}`, { ...refusalData(error),
          defaultValue: t('accountingBank.voucher.failed'),
        }),
      );
    } finally {
      setBusy(false);
    }
  };

  const total = transactions.reduce((sum, row) => sum + sizeOf(row), 0);
  return (
    <DocDialog
      open
      onClose={onClose}
      size='md'
      kind={t(
        bulk
          ? 'accountingBank.voucher.kindBulk'
          : 'accountingBank.voucher.kind',
        { number: first.number ?? '', count: transactions.length },
      )}
      title={t(`accountingBank.voucher.${kind}.title.${flow}`)}
      note={t('accountingBank.voucher.note', {
        amount: new Intl.NumberFormat(i18n.language).format(total),
      })}
      busy={busy}
      dirty={false}
      primary={{
        label: t(`accountingBank.voucher.${kind}.submit`),
        onSelect: () => void submit(),
        disabled: !ready || busy,
      }}
    >
      <div className='grid gap-4' data-slot='bank-voucher-dialog'>
        {kind !== 'transfer' && (needsParty || !bulk) ? (
          <>
            <DocField
              name='partyType'
              label={t('accountingBank.voucher.partyType')}
            >
              <ToggleGroup
                value={[partyType]}
                onValueChange={(next) => {
                  const value = next[0] as PartyKind | undefined;
                  if (value && value !== partyType) {
                    setPartyType(value);
                    setParty(null);
                  }
                }}
                variant='outline'
                className='w-full'
              >
                {(['customer', 'supplier'] as const).map((item) => (
                  <ToggleGroupItem
                    key={item}
                    value={item}
                    className='min-h-11 flex-1'
                  >
                    {t(`accountingBank.voucher.partyKind.${item}`)}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </DocField>
            <DocField
              name='party'
              label={t('accountingBank.voucher.party')}
              required={needsParty}
              hint={
                kind === 'journal'
                  ? t('accountingBank.voucher.partyHint')
                  : undefined
              }
            >
              <CatalogPicker
                key={partyType}
                id='bank-voucher-party'
                label={t('accountingBank.voucher.party')}
                noun={t(`accountingBank.voucher.partyNoun.${partyType}`)}
                source={PARTY_SOURCE[partyType]}
                value={party?.id ?? null}
                selected={party ?? undefined}
                onChange={(_id, option) => setParty(option ?? null)}
                icon={UserRound}
                tone='green'
                clearable
                clamp={1}
                emptyText={t(`accountingBank.voucher.chooseParty.${partyType}`)}
              />
            </DocField>
          </>
        ) : null}
        {kind === 'journal' ||
        kind === 'transfer' ||
        (kind === 'payment' && bulk) ? (
          <DocField
            name='account'
            label={t(`accountingBank.voucher.account.${kind}`)}
            required
            hint={t(`accountingBank.voucher.accountHint.${kind}.${flow}`)}
          >
            <CatalogPicker
              id='bank-voucher-account'
              label={t(`accountingBank.voucher.account.${kind}`)}
              noun={t('accountingBank.voucher.accountNoun')}
              source={
                kind === 'transfer' && bulk
                  ? 'documents/bankTransaction/options/bankAccount'
                  : 'accounting/options/account'
              }
              value={account?.id ?? null}
              selected={account ?? undefined}
              onChange={(_id, option) => setAccount(option ?? null)}
              icon={BookOpenText}
              tone='green'
              clamp={1}
              emptyText={t('accountingBank.voucher.chooseAccount')}
            />
          </DocField>
        ) : null}
        {kind === 'transfer' && candidate && !bulk ? (
          <Label
            className='flex min-h-11 items-start gap-2 rounded-lg border bg-muted/40 p-3 text-sm font-normal'
            data-slot='bank-transfer-mirror'
          >
            <Checkbox
              checked={mirror}
              onCheckedChange={(checked) => setMirror(checked === true)}
              className='mt-0.5'
            />
            <span className='flex items-start gap-2'>
              <Handshake className='mt-0.5 size-4 shrink-0' aria-hidden />
              {t('accountingBank.voucher.mirror', {
                number: candidate.number ?? candidate.id,
                date: candidate.date,
              })}
            </span>
          </Label>
        ) : null}
        {!bulk ? (
          <div className='grid gap-4 sm:grid-cols-2'>
            <DocField
              name='referenceNumber'
              required
              label={t('accountingBank.voucher.referenceNumber')}
              htmlFor='bank-voucher-reference'
            >
              <Input
                id='bank-voucher-reference'
                autoComplete='off'
                maxLength={140}
                value={reference}
                onChange={(event) => setReference(event.target.value)}
              />
            </DocField>
            <DocField
              name='referenceDate'
              required
              label={t('accountingBank.voucher.referenceDate')}
              htmlFor='bank-voucher-reference-date'
            >
              <DatePicker
                id='bank-voucher-reference-date'
                label={t('accountingBank.voucher.referenceDate')}
                value={referenceDate}
                onChange={setReferenceDate}
              />
            </DocField>
            <DocField
              name='postingDate'
              required
              label={t('accountingBank.voucher.postingDate')}
              htmlFor='bank-voucher-posting-date'
            >
              <DatePicker
                id='bank-voucher-posting-date'
                label={t('accountingBank.voucher.postingDate')}
                value={postingDate}
                onChange={setPostingDate}
              />
            </DocField>
            {kind === 'payment' ? (
              <DocField
                name='modeOfPayment'
                label={t('accountingBank.voucher.modeOfPayment')}
              >
                <CatalogPicker
                  id='bank-voucher-mode'
                  label={t('accountingBank.voucher.modeOfPayment')}
                  noun={t('accountingBank.voucher.modeNoun')}
                  source='documents/paymentEntry/options/modeOfPayment'
                  value={mode?.id ?? null}
                  selected={mode ?? undefined}
                  onChange={(_id, option) => setMode(option ?? null)}
                  icon={BookOpenText}
                  tone='green'
                  clearable
                  clamp={1}
                />
              </DocField>
            ) : null}
          </div>
        ) : null}
        {problem ? (
          <Alert variant='destructive' data-slot='bank-voucher-problem'>
            <CircleAlert />
            <AlertDescription>{problem}</AlertDescription>
          </Alert>
        ) : null}
      </div>
    </DocDialog>
  );
}

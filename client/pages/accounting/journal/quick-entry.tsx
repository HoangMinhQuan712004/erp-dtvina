import { useApiClient, useSubmission } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Zap } from 'lucide-react';
import { useId, useState, type ReactElement } from 'react';

import { DatePicker } from '#components/date-picker';
import {
  FormDialog,
  FormField,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { fieldErrorsOf } from '#components/record-page/model';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Textarea } from '#components/ui/textarea';
import { useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { CATALOG_ICONS } from '../../catalogs/config.js';
import { LinkPicker } from '../../catalogs/link-picker.js';
import { MoneyInput } from '../../catalogs/money-input.js';
import { catalogModule } from '../../catalogs/modules.js';
import { JOURNAL_KEY } from './config.js';

export interface QuickEntryCreated {
  readonly id: string;
  readonly number?: string;
}

/** The accounts of a profit-and-loss kind: their line needs a cost centre (`JOURNAL_LINE_RULES`). */
const PROFIT_AND_LOSS = new Set(['income', 'expense']);

interface Chosen {
  readonly id: string;
  readonly rootType: string | null;
}

/**
 * "Nhập nhanh" (`journal_entry.js`, `quick_entry`; docs/design/accounting-ui.md 7.1): one date, the account to debit, the account
 * to credit, an amount and a remark make a draft of two lines, which the page then opens. The draft is saved, not posted:
 * the person looks it over and confirms it like any other entry.
 */
export function QuickEntryDialog({
  open,
  postingDate,
  onClose,
  onCreated,
}: {
  readonly open: boolean;
  /** The posting date the form below already holds, the one this box starts with. */
  readonly postingDate: string;
  readonly onClose: () => void;
  readonly onCreated: (created: QuickEntryCreated) => void | Promise<void>;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const submission = useSubmission();
  const id = useId();
  const tone = catalogModule('accounting').tone;
  const company = useListData<{ data: Record<string, string | null> }>(
    'accounting/company',
  ).data?.data;
  const [date, setDate] = useState(postingDate);
  const [debit, setDebit] = useState<Chosen>();
  const [credit, setCredit] = useState<Chosen>();
  const [amount, setAmount] = useState('');
  const [remark, setRemark] = useState('');
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  const dirty = Boolean(debit || credit || amount || remark.trim());

  function check(): Record<string, string> {
    const found: Record<string, string> = {};
    if (!date) found.date = t('accountingDocument.journal.quick.needDate');
    if (!debit) found.debit = t('accountingDocument.journal.quick.needAccount');
    if (!credit)
      found.credit = t('accountingDocument.journal.quick.needAccount');
    if (debit && credit && debit.id === credit.id)
      found.credit = t('accountingDocument.journal.quick.sameAccount');
    if (!(Number(amount) > 0))
      found.amount = t('accountingDocument.journal.quick.needAmount');
    return found;
  }

  async function submit(): Promise<void> {
    if (busy) return;
    setFailure(undefined);
    const found = check();
    setProblems(found);
    if (Object.keys(found).length || !debit || !credit) {
      setTimeout(() =>
        document
          .querySelector<HTMLElement>(
            '[data-slot="quick-entry"] [aria-invalid="true"]',
          )
          ?.focus(),
      );
      return;
    }
    const centre = company?.costCenter ?? '';
    const line = (chosen: Chosen, side: 'debit' | 'credit') => ({
      values: {
        account: chosen.id,
        debitInAccountCurrency: side === 'debit' ? amount : 0,
        creditInAccountCurrency: side === 'credit' ? amount : 0,
        // A profit-and-loss account needs a cost centre; the company's own stands in, as it does when the entry is posted.
        ...(centre && chosen.rootType && PROFIT_AND_LOSS.has(chosen.rootType)
          ? { costCenter: centre }
          : {}),
      },
    });
    const path = `documents/${JOURNAL_KEY}/records`;
    const body = {
      values: {
        voucherType: 'journalEntry',
        postingDate: date,
        ...(remark.trim() ? { customRemark: true, remark: remark.trim() } : {}),
      },
      lines: { accounts: [line(debit, 'debit'), line(credit, 'credit')] },
    };
    setBusy(true);
    try {
      const created = await submission.run({ path, body }, (key, signal) =>
        api
          .request<{ data: QuickEntryCreated }>({
            path,
            method: 'POST',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then((answer) => answer.data),
      );
      if (created) await onCreated(created);
    } catch (error) {
      settleSubmission(submission, error);
      const reason = (error as { reason?: string } | null)?.reason;
      const needsParty = Object.keys(fieldErrorsOf(error)).some((path) =>
        /\.(party|partyType)$/u.test(path),
      );
      setFailure(
        isPendingSubmission(error)
          ? t(PENDING_SUBMISSION_MESSAGE)
          : needsParty
            ? t('accountingDocument.journal.quick.needsParty')
            : t(`docs.errors.${reason}`, {
                defaultValue: t('accountingDocument.journal.quick.failed'),
              }),
      );
    } finally {
      setBusy(false);
    }
  }

  const errors = Object.keys(problems).length;
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      busy={busy}
      dirty={dirty}
      size='sm'
      header={
        <OverlayHeader
          lead={<TileLead icon={Zap} tone={tone} />}
          eyebrow={t('accountingDocument.journal.quick.eyebrow')}
          title={t('accountingDocument.journal.quick.title')}
        />
      }
      footer={
        <OverlayFooter
          errorCount={errors}
          cleanText={t('accountingDocument.journal.quick.note')}
          primary={{
            label: t('accountingDocument.journal.quick.action'),
            busy,
            pendingLabel: t('catalogs.common.adding'),
            onClick: () => void submit(),
          }}
        />
      }
    >
      <div data-slot='quick-entry' className='flex min-w-0 flex-col gap-4'>
        {failure ? (
          <Alert variant='destructive'>
            <AlertTitle>{failure}</AlertTitle>
          </Alert>
        ) : null}
        <FormSection
          description={t('accountingDocument.journal.quick.description')}
        >
          <FormField
            id={`${id}-date`}
            label={t('accountingDocument.journal.quick.date')}
            error={problems.date}
          >
            <DatePicker
              id={`${id}-date`}
              value={date}
              onChange={(next) => {
                setDate(next);
                setProblems(({ date: _drop, ...rest }) => rest);
              }}
              label={t('accountingDocument.journal.quick.date')}
              disabled={busy}
            />
          </FormField>
          <FormField
            id={`${id}-debit`}
            label={t('accountingDocument.journal.quick.debit')}
            hint={t('accountingDocument.journal.quick.debitHint')}
            error={problems.debit}
          >
            <LinkPicker
              target='account'
              id={`${id}-debit`}
              label={t('accountingDocument.journal.quick.debit')}
              noun={t('accountingDocument.journal.quick.accountNoun')}
              source={`documents/${JOURNAL_KEY}/options/accounts.account`}
              noCreate
              value={debit?.id ?? null}
              invalid={Boolean(problems.debit)}
              disabled={busy}
              onChange={(next, option) => {
                setDebit(
                  next
                    ? { id: next, rootType: option?.rootType ?? null }
                    : undefined,
                );
                setProblems(({ debit: _drop, credit: _same, ...rest }) => rest);
              }}
              icon={CATALOG_ICONS.account}
              tone={tone}
            />
          </FormField>
          <FormField
            id={`${id}-credit`}
            label={t('accountingDocument.journal.quick.credit')}
            hint={t('accountingDocument.journal.quick.creditHint')}
            error={problems.credit}
          >
            <LinkPicker
              target='account'
              id={`${id}-credit`}
              label={t('accountingDocument.journal.quick.credit')}
              noun={t('accountingDocument.journal.quick.accountNoun')}
              source={`documents/${JOURNAL_KEY}/options/accounts.account`}
              noCreate
              value={credit?.id ?? null}
              invalid={Boolean(problems.credit)}
              disabled={busy}
              onChange={(next, option) => {
                setCredit(
                  next
                    ? { id: next, rootType: option?.rootType ?? null }
                    : undefined,
                );
                setProblems(({ credit: _drop, ...rest }) => rest);
              }}
              icon={CATALOG_ICONS.account}
              tone={tone}
            />
          </FormField>
          <FormField
            id={`${id}-amount`}
            label={t('accountingDocument.journal.quick.amount')}
            hint={t('accountingDocument.journal.quick.amountHint')}
            error={problems.amount}
          >
            <MoneyInput
              id={`${id}-amount`}
              value={amount}
              invalid={Boolean(problems.amount)}
              describedBy={
                problems.amount ? `${id}-amount-error` : `${id}-amount-hint`
              }
              onChange={(next) => {
                setAmount(next);
                setProblems(({ amount: _drop, ...rest }) => rest);
              }}
            />
          </FormField>
          <FormField
            id={`${id}-remark`}
            label={t('accountingDocument.journal.quick.remark')}
            optional
          >
            <Textarea
              id={`${id}-remark`}
              value={remark}
              rows={2}
              disabled={busy}
              onChange={(event) => setRemark(event.target.value)}
              className='pointer-coarse:min-h-11'
            />
          </FormField>
        </FormSection>
      </div>
    </FormDialog>
  );
}

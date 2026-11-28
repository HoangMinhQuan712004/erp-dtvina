import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Landmark } from 'lucide-react';
import { useId, useMemo, useState, type ReactElement } from 'react';
import { useNavigate } from 'react-router';

import { PickField } from '#components/accounting-report/filters';
import { DatePicker } from '#components/date-picker';
import type { DocumentTypeDescription } from '#components/document-list';
import { DocDialog, DocField, DocGrid } from '#components/document-form';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { createBody } from '../../catalogs/form-model.js';
import { MoneyInput } from '../../catalogs/money-input.js';
import { amountOf, plain, recalculate } from '../payments/calc.js';
import { usePaymentSettings, sidesOf } from '../payments/engine.js';
import { PAYMENT_PATH, PAYMENT_TYPE } from '../payments/kinds.js';
import { usePrefill } from '../payments/prefill.js';
import { today } from './draft.js';
import type { InvoiceKind } from './kinds.js';

/**
 * "Ghi nhận thanh toán" and "Hoàn tiền" as a dialog (docs/design/accounting-ui.md, "Hộp thoại và lớp phủ"): the one question
 * the person has when an approved invoice still owes money is how much, when and into which account; the rest of the payment
 * (the party, the account the debt sits in, the row against this invoice) is the payment the shared prefill builds. Saving makes
 * a draft payment entry, not yet posted; the foot says so, and the toast carries the way to it.
 */
export function PayDialog({
  open,
  kind,
  invoiceId,
  number,
  refund,
  onClose,
}: {
  readonly open: boolean;
  readonly kind: InvoiceKind;
  readonly invoiceId: string;
  readonly number: string;
  /** The invoice is a return (or owes the other way): the money goes back. */
  readonly refund: boolean;
  readonly onClose: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!open) return null;
  return (
    <PayDialogBody
      key={invoiceId}
      kind={kind}
      invoiceId={invoiceId}
      number={number}
      refund={refund}
      onClose={onClose}
      title={t(
        refund
          ? 'accountingInvoice.payDialog.refund'
          : 'accountingInvoice.payDialog.title',
      )}
    />
  );
}

function PayDialogBody({
  kind,
  invoiceId,
  number,
  refund,
  onClose,
  title,
}: {
  readonly kind: InvoiceKind;
  readonly invoiceId: string;
  readonly number: string;
  readonly refund: boolean;
  readonly onClose: () => void;
  readonly title: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const submission = useSubmission();
  const baseId = useId();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${PAYMENT_TYPE}`,
  );
  const description = described.data?.data;
  const { settings, company, ready } = usePaymentSettings();
  const from = useMemo(
    () => ({ type: kind.type, id: invoiceId }),
    [kind.type, invoiceId],
  );
  const prefill = usePrefill({ from, description, settings, company, ready });
  const [typed, setTyped] = useState<{
    date?: string;
    amount?: string;
    account?: string;
  }>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();

  const draft = prefill.draft;
  const paymentType = draft?.values.paymentType ?? (refund ? 'pay' : 'receive');
  const moneySide = sidesOf(paymentType).money[0];
  const date = typed.date ?? draft?.values.postingDate ?? today();
  const owedText = draft?.lines.references?.[0]?.values.outstandingAmount;
  const owed = Math.abs(amountOf(owedText));
  const amount = typed.amount ?? draft?.values.paidAmount ?? '';
  const account =
    typed.account ?? (moneySide ? (draft?.values[moneySide] ?? '') : '');
  const sign = amountOf(owedText) < 0 ? -1 : 1;
  const amountProblem =
    amountOf(amount) <= 0
      ? t('accountingInvoice.payDialog.amountRequired')
      : owed > 0 && amountOf(amount) > owed + 0.0001
        ? t('accountingInvoice.payDialog.tooMuch')
        : undefined;
  const problem =
    amountOf(amount) <= 0
      ? t('accountingInvoice.payDialog.amountRequired')
      : owed > 0 && amountOf(amount) > owed + 0.0001
        ? t('accountingInvoice.payDialog.tooMuch')
        : !account
          ? t('accountingInvoice.payDialog.accountRequired')
          : undefined;
  const [tried, setTried] = useState(false);

  async function submit(): Promise<void> {
    if (!draft || !description || busy) return;
    setTried(true);
    if (problem) return;
    setFailure(undefined);
    const values = {
      ...draft.values,
      postingDate: date,
      paidAmount: plain(amountOf(amount)),
      ...(moneySide ? { [moneySide]: account } : {}),
    };
    const rows = (draft.lines.references ?? []).map((row, index) =>
      index === 0
        ? {
            ...row,
            values: {
              ...row.values,
              allocatedAmount: plain(sign * amountOf(amount)),
            },
          }
        : row,
    );
    const worked = recalculate(
      { values, lines: { ...draft.lines, references: rows } },
      {
        roundingMethod: settings.roundingMethod ?? 'bankers',
        bankChargesAccount: String(company.bankChargesAccount ?? ''),
        costCenter: String(company.costCenter ?? ''),
      },
    ).draft;
    const path = `documents/${PAYMENT_TYPE}/records`;
    const body = createBody(description, worked);
    setBusy(true);
    try {
      const created = await submission.run({ path, body }, (key, signal) =>
        api
          .request<{ data: { id: string; number?: string } }>({
            path,
            method: 'POST',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(({ data }) => data),
      );
      if (!created) return;
      announceDataChange({
        scopes: [`documents/${PAYMENT_TYPE}`, `documents/${kind.type}`],
      });
      toaster.show({
        type: 'success',
        title: t('accountingPayment.created', { number: created.number ?? '' }),
        action: {
          label: t('accountingInvoice.payDialog.open'),
          onClick: () =>
            void navigate(
              `/accounting${PAYMENT_PATH}/${encodeURIComponent(created.id)}`,
            ),
        },
      });
      onClose();
    } catch (error) {
      settleSubmission(submission, error);
      const reason = (error as { reason?: string } | null)?.reason;
      setFailure(
        isPendingSubmission(error)
          ? t(PENDING_SUBMISSION_MESSAGE)
          : t(`docs.errors.${reason}`, {
              defaultValue: t('accountingPayment.createFailed'),
            }),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <DocDialog
      open
      onClose={onClose}
      size='md'
      kind={t(`${kind.copy}.title`)}
      title={title}
      busy={busy}
      dirty={Object.keys(typed).length > 0}
      note={t('accountingInvoice.payDialog.note')}
      primary={{
        label: t(
          refund
            ? 'accountingInvoice.payDialog.saveRefund'
            : 'accountingInvoice.payDialog.save',
        ),
        onSelect: () => void submit(),
        disabled: !draft,
      }}
    >
      <div
        className='grid gap-4 px-4 py-3 sm:px-(--overlay-pad)'
        data-slot='pay-dialog'
      >
        <p className='text-sm text-muted-foreground'>
          {t(
            refund
              ? 'accountingInvoice.payDialog.owedBack'
              : 'accountingInvoice.payDialog.owed',
            {
              number,
              amount: new Intl.NumberFormat(i18n.language, {
                maximumFractionDigits: 6,
              }).format(owed),
            },
          )}
        </p>
        {prefill.failed ? (
          <p role='alert' className='text-sm text-destructive'>
            {t('accountingPayment.prefillFailed')}
          </p>
        ) : null}
        <DocGrid>
          <DocField
            label={t('accountingInvoice.payDialog.amount')}
            required
            span={2}
            htmlFor={`${baseId}-amount`}
            error={tried ? amountProblem : undefined}
          >
            <MoneyInput
              // Focused only once the prefill is in: a box that takes the cursor while empty would keep showing its empty text.
              key={draft ? 'ready' : 'waiting'}
              id={`${baseId}-amount`}
              value={amount}
              onChange={(next) =>
                setTyped((held) => ({ ...held, amount: next }))
              }
              invalid={tried && Boolean(amountProblem)}
              autoFocus={Boolean(draft)}
            />
          </DocField>
          <DocField
            label={t('accountingInvoice.payDialog.date')}
            required
            span={2}
            htmlFor={`${baseId}-date`}
          >
            <DatePicker
              id={`${baseId}-date`}
              label={t('accountingInvoice.payDialog.date')}
              value={date}
              onChange={(next) => setTyped((held) => ({ ...held, date: next }))}
            />
          </DocField>
          <DocField
            label={t(
              paymentType === 'receive'
                ? 'accountingInvoice.payDialog.accountReceive'
                : 'accountingInvoice.payDialog.accountPay',
            )}
            required
            span={4}
            error={tried && !account ? problem : undefined}
          >
            <PickField
              label={t('accountingInvoice.payDialog.accountReceive')}
              noun={t('accountingInvoice.payDialog.account')}
              source='accounting/options/account'
              value={account}
              className='w-full'
              onChange={(next) =>
                setTyped((held) => ({ ...held, account: next }))
              }
              icon={Landmark}
              emptyText={t('accountingPayment.afterApproval.none')}
            />
          </DocField>
        </DocGrid>
        {failure ? (
          <p role='alert' className='text-sm text-destructive'>
            {failure}
          </p>
        ) : null}
      </div>
    </DocDialog>
  );
}

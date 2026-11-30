import { createUuid, useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Mail, ReceiptText } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import {
  DocBar,
  DocErrorStrip,
  DocFold,
  DocGrid,
  DocLines,
  DocSection,
  DocTotals,
  DocumentFrame,
  focusDocField,
  type DocError,
  type DocLineColumn,
} from '#components/document-form';
import { RecordRefLink } from '#components/record-ref-link';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { dayText } from '#lib/day-text';

import { formatAmount, type LineDraft } from '../../catalogs/form-model.js';
import { useDimensions } from '../dimensions/use-dimensions.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { useScreenCells } from '../doc-screen/cells.js';
import { textOf } from '../doc-screen/text.js';
import type { ScreenFieldsProps } from '../doc-screen/types.js';
import { useInvoiceNumbers } from '../dunning/use-invoice-numbers.js';
import {
  canMailRequest,
  canMakePayment,
  REQUEST_KEY,
  REQUEST_LINES,
  REQUEST_PLAN_LINES,
  REQUEST_TONES,
} from './model.js';

/**
 * The form of a payment request in the order of payment_request.json: the type, the date and the mode of payment; the party and
 * the invoice it asks about (both are the invoice's, not typed); the amount; the bank account that receives; the dimensions;
 * the recipient and the message; the schedule rows it asks for. An approved request shows its state, what is still to pay, and
 * what ERPNext offers: "Tạo phiếu chi" (`make_payment_entry`, an Outward request only) and "Gửi lại email" (`resend_payment_email`, an Inward one, one press).
 */
export function PaymentRequestFields(props: ScreenFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const {
    description,
    draft,
    onChange,
    problems,
    idPrefix,
    bar,
    record,
    recordId,
    refs,
  } = props;
  const editing = Boolean(onChange);
  // The type's update right, not the record's: an approved record is no longer editable, but the notice can still be sent and marked.
  const canUpdate = useDocumentCan(REQUEST_KEY, 'update').can;
  const cells = useScreenCells({
    typeKey: REQUEST_KEY,
    description,
    draft,
    onChange,
    problems,
    refs,
    idPrefix,
  });
  const values = draft.values;
  const { enabled: dimensionsOn } = useDimensions();
  const rows = draft.lines[REQUEST_LINES] ?? [];
  const api = useApiClient();
  const toaster = useToaster();
  // `sending_email` of payment_request.js: a second press while one is on its way does nothing.
  const [sending, setSending] = useState(false);

  /** "Resend Payment Email": one press mails the saved subject and message to `emailTo` at once, then says how it went. */
  async function resend(): Promise<void> {
    if (sending || !recordId) return;
    setSending(true);
    try {
      await api.request({
        path: `accounting/paymentRequests/${encodeURIComponent(recordId)}/sendEmail`,
        method: 'POST',
        json: {},
        headers: { 'Idempotency-Key': `${Date.now()}.${createUuid()}` },
      });
      toaster.show({
        type: 'success',
        title: t('accounting.paymentRequestScreen.resent'),
      });
    } catch (error) {
      const reason = (error as { reason?: string } | null)?.reason;
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${reason}`, {
          defaultValue: t('accounting.paymentRequestScreen.resendFailed'),
        }),
      });
    } finally {
      setSending(false);
    }
  }

  const saved = Boolean(recordId);
  const documentStatus = textOf(record?.status, 'draft');
  const requestStatus = textOf(
    record?.paymentRequestStatus ?? values.paymentRequestStatus,
    'draft',
  );
  const outstanding = Number(textOf(record?.outstandingAmount) || '0');
  const type = values.paymentRequestType ?? 'inward';
  const sales = values.referenceDoctype !== 'purchaseInvoice';
  const invoiceType = sales ? 'salesInvoice' : 'purchaseInvoice';
  const invoices = useInvoiceNumbers(invoiceType, [values.referenceName ?? '']);
  const invoiceNumber = invoices[values.referenceName ?? ''];
  const invoicePath = `${sales ? '/sales/sales-invoices' : '/purchasing/purchase-invoices'}/${encodeURIComponent(values.referenceName ?? '')}`;
  const money = (value: string | undefined): string =>
    formatAmount(value ?? '0', i18n.language);
  const canPay = useDocumentCan('paymentEntry', 'create').can;

  const errors: DocError[] = Object.entries(problems).map(
    ([path, message]) => ({
      field: path,
      label: `${
        cells.field(path)
          ? cells.label(path)
          : t('accounting.paymentRequestScreen.lines.paymentReference')
      }: ${message}`,
    }),
  );

  const strip =
    saved && record ? (
      <div
        data-slot='request-state'
        data-status={requestStatus}
        className='flex flex-wrap items-center gap-2'
      >
        <StatusBadge tone={REQUEST_TONES[requestStatus] ?? 'neutral'}>
          {t(
            `accounting.paymentRequest.options.paymentRequestStatus.${requestStatus}`,
            {
              defaultValue: requestStatus,
            },
          )}
        </StatusBadge>
        <span className='flex-1' />
        {canMakePayment(documentStatus, type, requestStatus) &&
        canPay ? (
          <Button
            size='sm'
            className='pointer-coarse:min-h-11'
            data-action='request-payment'
            render={
              <Link
                to={`/accounting/payment-entries/new?fromRequest=${encodeURIComponent(recordId ?? '')}`}
              />
            }
            nativeButton={false}
          >
            <ReceiptText aria-hidden data-icon='inline-start' />
            {t('accounting.paymentRequestScreen.createPaymentOut')}
          </Button>
        ) : null}
        {canMailRequest(documentStatus, type, requestStatus) && canUpdate ? (
          <Button
            size='sm'
            variant='outline'
            className='pointer-coarse:min-h-11'
            disabled={sending}
            onClick={() => void resend()}
            data-action='request-mail'
          >
            <Mail aria-hidden data-icon='inline-start' />
            {t('accounting.paymentRequestScreen.resend')}
          </Button>
        ) : null}
      </div>
    ) : null;

  const columns: DocLineColumn[] = [
    {
      key: 'paymentTerm',
      header: t('accounting.paymentRequestScreen.col.term'),
      role: 'name',
    },
    {
      key: 'dueDate',
      header: t('accounting.paymentRequestScreen.col.due'),
      role: 'text',
      width: '8rem',
    },
    {
      key: 'amount',
      header: t('accounting.paymentRequestScreen.col.amount'),
      role: 'amount',
    },
  ];
  const table = (
    <DocLines<LineDraft & { readonly id: string }>
      mode='view'
      rows={rows.map((row) => ({ ...row, id: row.key }))}
      columns={columns}
      rowLabel={(_row, index) =>
        t('accounting.paymentRequestScreen.row', { row: index + 1 })
      }
      renderCell={(row, column) => {
        const value = row.values;
        if (column.key === 'paymentTerm')
          return (
            <span className='min-w-0 font-medium break-words'>
              {refs?.paymentTerm?.[value.paymentTerm ?? '']?.name ||
                value.description ||
                t('accounting.paymentRequestScreen.noTerm')}
            </span>
          );
        if (column.key === 'dueDate')
          return (
            <span className='tabular-nums'>{dayText(value.dueDate ?? '')}</span>
          );
        return <span className='tabular-nums'>{money(value.amount)}</span>;
      }}
    />
  );

  // `subscription_plans` (ERPNext get_subscription_plans): the plans of the subscription the invoice belongs to, which the
  // server copies in when the request is made from that invoice; the screen only shows them.
  const planRows = draft.lines[REQUEST_PLAN_LINES] ?? [];
  const planColumns: DocLineColumn[] = [
    {
      key: 'plan',
      header: t('accounting.recurring.paymentRequest.plan'),
      role: 'name',
    },
    {
      key: 'qty',
      header: t('accounting.recurring.paymentRequest.qty'),
      role: 'amount',
    },
  ];
  const planTable = planRows.length ? (
    <DocLines<LineDraft & { readonly id: string }>
      mode='view'
      rows={planRows.map((row) => ({ ...row, id: row.key }))}
      columns={planColumns}
      rowLabel={(_row, index) =>
        t('accounting.paymentRequestScreen.row', { row: index + 1 })
      }
      renderCell={(row, column) =>
        column.key === 'plan' ? (
          <span className='min-w-0 font-medium break-words'>
            {refs?.subscriptionPlan?.[row.values.plan ?? '']?.name ||
              t('accounting.recurring.paymentRequest.plan')}
          </span>
        ) : (
          <span className='tabular-nums'>{row.values.qty}</span>
        )
      }
    />
  ) : null;

  const sendOpen = type === 'inward';
  const hasRecipient = Boolean(
    values.emailTo || values.subject || values.message || values.phoneNumber,
  );

  return (
    <DocumentFrame
      strip={editing ? <DocErrorStrip errors={errors} /> : null}
      top={
        <div className='grid min-w-0 gap-5'>
          {strip}
          <DocGrid>
            {cells.head('paymentRequestType', { span: 2 })}
            {cells.head('transactionDate', { span: 1 })}
            {cells.head('modeOfPayment', { span: 1, clearable: true })}
            <div
              data-slot='request-party'
              className='col-span-2 grid min-w-0 content-start gap-1.5 @min-[40rem]/doc:col-span-2'
            >
              <span className='text-[13px] font-medium'>
                {t(
                  values.partyType === 'supplier'
                    ? 'accounting.paymentRequest.options.partyType.supplier'
                    : 'accounting.paymentRequest.options.partyType.customer',
                )}
              </span>
              <p className='min-h-8 text-sm leading-8 break-words'>
                {values.partyName ||
                  refs?.[
                    values.partyType === 'supplier' ? 'supplier' : 'customer'
                  ]?.[values.party ?? '']?.name ||
                  '—'}
              </p>
            </div>
            <div
              data-slot='request-reference'
              className='col-span-2 grid min-w-0 content-start gap-1.5'
            >
              <span className='text-[13px] font-medium'>
                {t(
                  sales
                    ? 'accounting.paymentRequest.options.referenceDoctype.salesInvoice'
                    : 'accounting.paymentRequest.options.referenceDoctype.purchaseInvoice',
                )}
              </span>
              <p className='min-h-8 text-sm leading-8 break-words'>
                {values.referenceName ? (
                  <RecordRefLink
                    to={invoicePath}
                    number={invoiceNumber}
                    fallback={t(
                      sales
                        ? 'accounting.paymentRequest.options.referenceDoctype.salesInvoice'
                        : 'accounting.paymentRequest.options.referenceDoctype.purchaseInvoice',
                    )}
                  />
                ) : null}
              </p>
            </div>
            {/* The totals card below names the amount once (owner rule: each fact once); the field is for typing. */}
            {editing || documentStatus !== 'approved'
              ? cells.head('grandTotal', {
                  span: 2,
                  unit: 'money',
                  required: true,
                  readOnly: saved && documentStatus !== 'draft',
                })
              : null}
            {cells.head('bankAccount', { span: 2 })}
            {cells.head('costCenter', { span: 2 })}
            {dimensionsOn || values.project ? cells.head('project', { span: 2 }) : null}
          </DocGrid>
          {sendOpen ? (
            <DocFold
              title={t('accounting.paymentRequestScreen.recipient')}
              summary={values.emailTo || undefined}
              defaultOpen={hasRecipient}
              view={!editing}
              empty={!hasRecipient}
            >
              <DocGrid>
                {cells.head('emailTo', { span: 2 })}
                {cells.head('phoneNumber', { span: 2 })}
                {cells.head('subject', { span: 4 })}
                {cells.head('message', { span: 4, rows: 4 })}
                {editing ? cells.headSwitch('muteEmail', { span: 4 }) : null}
              </DocGrid>
            </DocFold>
          ) : null}
        </div>
      }
      lines={
        rows.length ? (
          <div className='grid min-w-0 gap-2' data-slot='request-lines'>
            <DocSection
              title={t(
                'accounting.paymentRequestScreen.lines.paymentReference',
              )}
              count={rows.length}
            >
              {table}
            </DocSection>
            {planTable ? (
              <DocSection
                title={t('accounting.recurring.paymentRequest.plans')}
                count={planRows.length}
              >
                {planTable}
              </DocSection>
            ) : null}
          </div>
        ) : undefined
      }
      totals={
        saved && documentStatus === 'approved' ? (
          <DocTotals
            label={t('accounting.paymentRequestScreen.totals.asked')}
            total={`${money(values.grandTotal)} ₫`}
            outstanding={{
              label: t('accounting.paymentRequestScreen.totals.left'),
              value: `${money(String(outstanding))} ₫`,
            }}
            // A bar with nothing paid is an empty strip with no meaning: it shows once something has been paid.
            progress={
              Number(values.grandTotal) > 0 &&
              outstanding < Number(values.grandTotal)
                ? 1 - outstanding / Number(values.grandTotal)
                : undefined
            }
          />
        ) : undefined
      }
      bar={
        bar ? (
          <DocBar
            shortcuts={!bar.pageSaves}
            edited={bar.edited}
            errors={errors.length}
            onNextError={() => {
              const first = errors[0];
              if (first) focusDocField(first.field);
            }}
            onDiscard={bar.onDiscard}
            busy={bar.busy}
            primary={{
              label: t('accounting.paymentRequestScreen.save'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
            menu={
              bar.onSaveApprove
                ? [
                    {
                      key: 'approve',
                      label: t('accounting.paymentRequestScreen.saveApprove'),
                      shortcut: 'Ctrl Shift S',
                      onSelect: bar.onSaveApprove,
                    },
                  ]
                : []
            }
          />
        ) : undefined
      }
    />
  );
}

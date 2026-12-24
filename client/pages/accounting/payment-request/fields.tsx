import { useApiClient, useToaster } from '@nocobase/app-client';
import { refusalData } from '#lib/refusal-metadata';
import { useMoneySide } from '../../../hooks/use-money-side.js';
import { useTranslation } from '@nocobase/i18n/client';
import { Mail, ReceiptText } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { Link, useLocation } from 'react-router';

import { operationKey } from '#lib/server-clock';
import {
  DocLines,
  type DocError,
  type DocLineColumn,
} from '#components/document-form';
import { FigureRow, ReadRow } from '#components/record-frame/groups';
import { RecordRefLink } from '#components/record-ref-link';
import { Button } from '#components/ui/button';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { formatAmount, type LineDraft } from '../../catalogs/form-model.js';
import { useDimensions } from '../dimensions/use-dimensions.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { useScreenCells } from '../doc-screen/cells.js';
import { ScreenFrame } from '../doc-screen/screen-frame.js';
import { textOf } from '../doc-screen/text.js';
import type { ScreenFieldsProps } from '../doc-screen/types.js';
import { useInvoiceNumbers } from '../dunning/use-invoice-numbers.js';
import {
  canMailRequest,
  canMakePayment,
  REQUEST_KEY,
  REQUEST_LINES,
  REQUEST_PLAN_LINES,
  requestModule,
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
  const module = requestModule(useLocation().pathname);
  const booksOff = useFeatureOff('accounting');
  // Mua hàng pays from its own payment screen, which names the request on the payment it writes.
  const invoiceId = String(values.referenceName ?? '');
  const payTo =
    module === 'purchasing'
      ? `/purchasing/payments/new?invoice=${encodeURIComponent(invoiceId)}`
      : `/accounting/payment-entries/new?fromRequest=${encodeURIComponent(recordId ?? '')}`;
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
        headers: { 'Idempotency-Key': operationKey() },
      });
      toaster.show({
        type: 'success',
        title: t('accounting.paymentRequestScreen.resent'),
      });
    } catch (error) {
      const reason = (error as { reason?: string } | null)?.reason;
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${reason}`, { ...refusalData(error),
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
  const canCreatePayment = useDocumentCan('paymentEntry', 'create').can;
  const canCollect = useMoneySide('collect');
  const canSettle = useMoneySide('pay');
  const canPay = canCreatePayment && (sales ? canCollect : canSettle);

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
    saved &&
    record &&
    (requestStatus !== 'draft' || documentStatus !== 'draft') ? (
      <div
        data-slot='request-state'
        data-status={requestStatus}
        className='flex flex-wrap items-center gap-2'
      >
        <span className='flex-1' />
        {canMakePayment(documentStatus, type, requestStatus) && canPay ? (
          <Button
            size='sm'
            className='pointer-coarse:min-h-11'
            data-action='request-payment'
            render={<Link to={payTo} />}
            nativeButton={false}
          >
            <ReceiptText aria-hidden data-icon='inline-start' />
            {t('accounting.paymentRequestScreen.createPaymentOut')}
          </Button>
        ) : null}
        {module === 'accounting' &&
        canMailRequest(documentStatus, type, requestStatus) &&
        canUpdate ? (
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
  const approved = saved && documentStatus === 'approved';
  const group = (key: 'money' | 'accounting' | 'other'): string =>
    t(`doc.screenGroups.${key}`);
  const referenceLabel = t(
    sales
      ? 'accounting.paymentRequest.options.referenceDoctype.salesInvoice'
      : 'accounting.paymentRequest.options.referenceDoctype.purchaseInvoice',
  );

  return (
    <ScreenFrame
      cells={cells}
      editing={editing}
      problems={problems}
      errors={errors}
      saveLabel={t('accounting.paymentRequestScreen.save')}
      bar={bar}
      head={strip}
      // Rule 37: the kind (inward or outward), the day and the amount asked are the required three, in one row. An approved
      // request names the amount once, in the totals card of the column.
      band={[
        ...(module === 'purchasing' ? [] : ['paymentRequestType']),
        'transactionDate',
        ...(editing || !approved
          ? [
              {
                name: 'grandTotal',
                options: {
                  unit: 'money' as const,
                  required: true,
                  readOnly: saved && documentStatus !== 'draft',
                },
              },
            ]
          : []),
      ]}
      groups={[
        {
          key: 'money',
          title: group('money'),
          summary: true,
          filled: approved,
          node: approved ? (
            <>
              <FigureRow
                big
                name='asked'
                label={t('accounting.paymentRequestScreen.totals.asked')}
                value={`${money(values.grandTotal)} ₫`}
              />
              <FigureRow
                name='left'
                label={t('accounting.paymentRequestScreen.totals.left')}
                value={`${money(String(outstanding))} ₫`}
              />
            </>
          ) : null,
        },
        {
          key: 'related',
          title: t('accounting.paymentRequestScreen.related'),
          filled: true,
          node: (
            <>
              <ReadRow
                name='party'
                label={t(
                  values.partyType === 'supplier'
                    ? 'accounting.paymentRequest.options.partyType.supplier'
                    : 'accounting.paymentRequest.options.partyType.customer',
                )}
              >
                {values.partyName ||
                  refs?.[
                    values.partyType === 'supplier' ? 'supplier' : 'customer'
                  ]?.[values.party ?? '']?.name ||
                  '—'}
              </ReadRow>
              {values.referenceName ? (
                <ReadRow name='reference' label={referenceLabel} long>
                  <RecordRefLink
                    to={invoicePath}
                    number={invoiceNumber}
                    fallback={referenceLabel}
                  />
                </ReadRow>
              ) : null}
            </>
          ),
        },
        {
          key: 'accounting',
          // With Kế toán off what is left here is how the money goes.
          title: booksOff
            ? t('purchasingScreens.invoice.pay.title')
            : group('accounting'),
          fields: [
            'bankAccount',
            'costCenter',
            ...(dimensionsOn || values.project ? ['project'] : []),
            { name: 'modeOfPayment', options: { clearable: true } },
          ],
        },
        ...(sendOpen && (editing || hasRecipient)
          ? [
              {
                key: 'recipient',
                title: t('accounting.paymentRequestScreen.recipient'),
                fields: [
                  'emailTo',
                  'phoneNumber',
                  'subject',
                  { name: 'message', options: { rows: 4 } },
                  ...(editing
                    ? [{ name: 'muteEmail', switch: true as const }]
                    : []),
                ],
              },
            ]
          : []),
      ]}
      lines={
        rows.length ? (
          <div className='grid min-w-0 gap-4' data-slot='request-lines'>
            {table}
            {planTable ? (
              <section className='grid gap-2'>
                <h3 className='text-sm font-semibold'>
                  {t('accounting.recurring.paymentRequest.plans')}
                </h3>
                {planTable}
              </section>
            ) : null}
          </div>
        ) : (
          <p
            data-slot='request-no-rows'
            className='rounded-lg border border-dashed px-3 py-4 text-sm text-muted-foreground'
          >
            {t('doc.frame.emptyLines')}
          </p>
        )
      }
    />
  );
}

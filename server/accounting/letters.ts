import type { DatabaseConnection } from '@nocobase/db';

import { interpolate } from '../notification-settings/content.js';
import {
  addressesOf,
  isAddress,
  renderAccountingNotice,
  type AccountingMailer,
} from './accounting-mail.js';
import { AccountingError, type AccountingErrorReason } from './errors.js';
import { dateText, text } from './records.js';

/**
 * Sending the dunning and the payment request by email (B13 follow-up). ERPNext:
 * - the Dunning has no server method for it: the form's Email dialog sends the print format `Dunning Letter` (customer, type,
 *   number, date, `body_text`, the overdue payments, the totals, `closing_text`) to `contact_email`, the person free to change the
 *   addresses, the subject and the message;
 * - the Payment Request: `resend_payment_email` (payment_request.py:692) needs the email permission and a submitted request of the
 *   Inward kind, not Initiated or Paid; `send_email` mails `email_to` with `subject` and `get_message()` (the `message` rendered
 *   with the request and the invoice) and the invoice's print; `make_communication_entry` records it on the invoice.
 * erp2: the same conditions, a plain text message from the notification words (`accounting.notices.*`), the notification log as the
 * record. A letter is sent when a person asks: nothing leaves on approval (ERPNext does that only through a payment gateway, which
 * erp2 does not have).
 */

type Row = Record<string, unknown>;

const refuse = (
  reason: AccountingErrorReason,
  message: string,
  field?: string,
): never => {
  throw new AccountingError(reason, message, field);
};

const idText = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number'
      ? String(value)
      : '';

const money = (value: unknown): string =>
  String(Math.round(Number(value ?? 0) * 100) / 100);

export interface LetterInput {
  /** The addresses typed in the dialog; empty means the default of the document. */
  readonly recipients?: string;
  readonly subject?: string;
  readonly message?: string;
  /** The request's own `Idempotency-Key`: a retry of one request sends once, a second request sends again. */
  readonly key: string;
}

export interface LetterResult {
  readonly queued: string[];
}

/** The addresses of a send: the typed ones (each must look like an address), else the default one; none is refused. */
export function recipientsOf(
  typed: string | undefined,
  fallback: string | null,
): string[] {
  const list = addressesOf(typed?.trim() ? typed : fallback);
  if (!list.length)
    refuse(
      'ACCOUNTING_MAIL_RECIPIENT',
      'There is no address to send to.',
      'recipients',
    );
  const bad = list.find((item) => !isAddress(item));
  if (bad)
    refuse(
      'ACCOUNTING_MAIL_RECIPIENT',
      `${bad} is not an email address.`,
      'recipients',
    );
  return list;
}

const refusalOf = (reason: 'notConfigured' | 'switchedOff'): never =>
  reason === 'notConfigured'
    ? refuse(
        'ACCOUNTING_MAIL_NOT_CONFIGURED',
        'No email channel is configured for notifications.',
      )
    : refuse(
        'ACCOUNTING_MAIL_SWITCHED_OFF',
        'The email of this notice is switched off in System settings › Notifications.',
      );

/** The variables of the dunning letter: the fields of the notice and its overdue payments as a plain list (decision 1 of the coordinator). */
export async function dunningLetterValues(
  tx: DatabaseConnection,
  id: string,
): Promise<{ values: Record<string, string>; contactEmail: string | null; approved: boolean }> {
  const header = await tx.query
    .selectFrom('dunnings')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!header)
    return refuse('ACCOUNTING_DUNNING_MAIL_STATE', 'The dunning does not exist.');
  const rows = await tx.query
    .selectFrom('overduePayments')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
  const ids = [...new Set(rows.map((row) => idText(row.salesInvoice)))].filter(Boolean);
  const numbers = new Map<string, string>();
  if (ids.length)
    for (const invoice of await tx.query
      .selectFrom('salesInvoices')
      .select(['id', 'number'])
      .where('id', 'in', ids)
      .execute<Row>())
      numbers.set(idText(invoice.id), idText(invoice.number));
  let type = idText(header.dunningType);
  if (type) {
    const found = await tx.query
      .selectFrom('dunningTypes')
      .select(['name'])
      .where('id', '=', type)
      .executeTakeFirst<Row>();
    type = idText(found?.name) || type;
  }
  const list = rows
    .map((row) =>
      [
        numbers.get(idText(row.salesInvoice)) ?? idText(row.salesInvoice),
        `L${idText(row.dunningLevel) || '1'}`,
        dateText(row.dueDate) ?? '',
        idText(row.overdueDays),
        money(row.outstanding),
        money(row.interest),
      ].join(' | '),
    )
    .join('\n');
  const values: Record<string, string> = {
    type,
    number: idText(header.number),
    postingDate: dateText(header.postingDate) ?? '',
    customerName: idText(header.customerName),
    addressDisplay: idText(header.addressDisplay),
    bodyText: idText(header.bodyText),
    closingText: idText(header.closingText),
    overduePayments: list,
    totalOutstanding: money(header.totalOutstanding),
    dunningFee: money(header.dunningFee),
    totalInterest: money(header.totalInterest),
    grandTotal: money(header.grandTotal),
  };
  return {
    values,
    contactEmail: text(header.contactEmail),
    approved: header.status === 'approved',
  };
}

/** "Email" of the dunning form. The notice must be approved (a draft is not a letter yet). */
export async function sendDunningLetter(
  deps: { readonly connection: DatabaseConnection; readonly mailer: AccountingMailer },
  id: string,
  input: LetterInput,
): Promise<LetterResult> {
  const letter = await dunningLetterValues(deps.connection, id);
  if (!letter.approved)
    refuse('ACCOUNTING_DUNNING_MAIL_STATE', 'Approve the dunning before sending it.');
  const to = recipientsOf(input.recipients, letter.contactEmail);
  const sent = await deps.mailer.email('dunningLetter', {
    key: `${id}:${input.key}`,
    referenceId: id,
    to,
    values: letter.values,
    ...(input.subject ? { subject: input.subject } : {}),
    ...(input.message ? { message: input.message } : {}),
  });
  if ('refused' in sent) return refusalOf(sent.refused);
  return { queued: sent.queued };
}

/** The request, its mail variables and the address it goes to; refused as `resend_payment_email` does when it cannot be sent. */
async function paymentRequestLetter(
  tx: DatabaseConnection,
  id: string,
): Promise<{ values: Record<string, string>; emailTo: string | null }> {
  const request = await tx.query
    .selectFrom('paymentRequests')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  const state = idText(request?.paymentRequestStatus);
  if (
    !request ||
    request.status !== 'approved' ||
    request.paymentRequestType !== 'inward' ||
    state === 'initiated' ||
    state === 'paid'
  )
    return refuse(
      'ACCOUNTING_PAYREQ_MAIL_STATE',
      "Payment Link couldn't be sent.",
    );
  const table =
    request.referenceDoctype === 'purchaseInvoice'
      ? 'purchaseInvoices'
      : 'salesInvoices';
  const invoice = await tx.query
    .selectFrom(table)
    .select(['number'])
    .where('id', '=', idText(request.referenceName))
    .executeTakeFirst<Row>();
  const values: Record<string, string> = {
    subject: idText(request.subject),
    number: idText(request.number),
    invoiceType: table === 'salesInvoices' ? 'Sales invoice' : 'Purchase invoice',
    invoiceNumber: idText(invoice?.number) || idText(request.referenceName),
    partyName: idText(request.partyName),
    grandTotal: money(request.grandTotal),
  };
  // The saved message is the body, its variables filled (ERPNext renders it with the request and the invoice); none saved, the words of the kind.
  const saved = idText(request.message);
  values.message = interpolate(saved, values);
  values.subject = interpolate(values.subject ?? '', values);
  return { values, emailTo: text(request.emailTo) };
}

/**
 * `get_message` + `send_email` of the payment request: the saved `message` with its `{{name}}` variables filled, to `emailTo`. A request
 * that is not approved, is Outward, or is Initiated or Paid is refused as `resend_payment_email` does ("Payment Link couldn't be sent.").
 */
export async function sendPaymentRequestEmail(
  deps: { readonly connection: DatabaseConnection; readonly mailer: AccountingMailer },
  id: string,
  input: LetterInput,
): Promise<LetterResult> {
  const { values, emailTo } = await paymentRequestLetter(deps.connection, id);
  const to = recipientsOf(input.recipients, emailTo);
  const sent = await deps.mailer.email('paymentRequest', {
    key: `${id}:${input.key}`,
    referenceId: id,
    to,
    values,
    ...(input.subject || values.subject
      ? { subject: input.subject || values.subject }
      : {}),
    ...(input.message || values.message
      ? { message: input.message || values.message }
      : {}),
  });
  if ('refused' in sent) return refusalOf(sent.refused);
  return { queued: sent.queued };
}

export interface LetterPreview {
  /** The addresses the letter would go to (the default of the document); empty when it has none. */
  readonly recipients: string[];
  readonly subject: string;
  readonly message: string;
  /** Why no email can leave now (no channel, or the notice's switch is off); null when one can. */
  readonly refused: 'notConfigured' | 'switchedOff' | null;
}

/** What "Gửi thư" would send, without sending (the preview of the dialog). The words are the ones `email` queues. */
export async function previewDunningLetter(
  deps: { readonly connection: DatabaseConnection; readonly mailer: AccountingMailer },
  id: string,
): Promise<LetterPreview> {
  const letter = await dunningLetterValues(deps.connection, id);
  if (!letter.approved)
    refuse('ACCOUNTING_DUNNING_MAIL_STATE', 'Approve the dunning before sending it.');
  const content = renderAccountingNotice(
    'dunningLetter',
    letter.values,
    await deps.mailer.translator(),
  );
  return {
    recipients: addressesOf(letter.contactEmail),
    subject: content.title,
    message: content.body,
    refused: await deps.mailer.canEmail('dunningLetter'),
  };
}

export async function previewPaymentRequestEmail(
  deps: { readonly connection: DatabaseConnection; readonly mailer: AccountingMailer },
  id: string,
): Promise<LetterPreview> {
  const { values, emailTo } = await paymentRequestLetter(deps.connection, id);
  const content = renderAccountingNotice(
    'paymentRequest',
    values,
    await deps.mailer.translator(),
  );
  return {
    recipients: addressesOf(emailTo),
    subject: values.subject || content.title,
    message: values.message || content.body,
    refused: await deps.mailer.canEmail('paymentRequest'),
  };
}

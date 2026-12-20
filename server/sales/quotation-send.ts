import { createHash } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';

import {
  addressesOf,
  isAddress,
  type AccountingMailer,
} from '../accounting/accounting-mail.js';
import { dateText, flag, text } from '../accounting/records.js';
import type { AuditService } from '../audit/service.js';
import { DocumentError } from '../documents/values.js';
import type { PrintLanguage } from '../print/language.js';
import type { PrintActor, PrintService } from '../print/service.js';
import { QUOTATION } from './documents.js';
import { QUOTATION_SCENARIO } from './quotation-mail.js';
import { refuse, type Row } from './shared.js';

/**
 * A quotation to its customer by email (docs/design/ban-hang-fields/dot-1-bao-gia-va-don.md, mục 10): one PDF from the
 * default print template, sent with the shared mailbox, then a row of the trail. Same road as the request for quotation
 * (`purchasing/rfq-send.ts`); no customer signs in anywhere.
 */

export interface QuotationSendDeps {
  readonly connection: () => DatabaseConnection;
  readonly print: () => PrintService;
  readonly mailer: () => AccountingMailer | undefined;
  readonly disk: () => {
    put(key: string, contents: Uint8Array): Promise<void>;
    exists(key: string): Promise<boolean>;
    getBytes(key: string): Promise<Uint8Array>;
  };
  readonly audit: () => AuditService | undefined;
  /** The application's language, which the file for a customer is printed in. */
  readonly language: () => PrintLanguage;
  /** The words of the letter, in the application's language. */
  readonly letter: (values: {
    number: string;
    company: string;
    customer: string;
  }) => Promise<{ subject: string; body: string }>;
}

/** What may be sent: an open quotation, one a customer has ordered from included. */
const SENDABLE = ['approved', 'active', 'completed'];

async function readHeader(tx: DatabaseConnection, id: string): Promise<Row> {
  const header = await tx.query
    .selectFrom('quotations')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!header)
    throw new DocumentError('DOC_NOT_FOUND', 'The document does not exist.');
  return header;
}

/** Why this quotation is not sent now, or null. */
export function notSendable(header: Row): {
  reason:
    | 'SALES_QUOTATION_NOT_OPEN'
    | 'SALES_QUOTATION_LOST'
    | 'SALES_QUOTATION_EXPIRED';
  message: string;
} | null {
  if (!SENDABLE.includes(String(header.status)))
    return {
      reason: 'SALES_QUOTATION_NOT_OPEN',
      message: 'Only an approved quotation is sent.',
    };
  if (flag(header.isLost))
    return {
      reason: 'SALES_QUOTATION_LOST',
      message: 'The quotation is marked lost.',
    };
  if (flag(header.isExpired))
    return {
      reason: 'SALES_QUOTATION_EXPIRED',
      message: 'The quotation has expired.',
    };
  return null;
}

async function customerOf(tx: DatabaseConnection, header: Row) {
  const customer = await tx.query
    .selectFrom('customers')
    .select(['name', 'email', 'contactName'])
    .where('id', '=', String(header.customer))
    .executeTakeFirst<Row>();
  return {
    name: text(header.customerName) ?? text(customer?.name) ?? '',
    email: text(customer?.email) ?? '',
    contact: text(header.contactPerson) ?? text(customer?.contactName) ?? '',
    contactEmail: text(header.contactEmail) ?? '',
  };
}

/** The email of the person who sends, for the Reply-To: the customer answers the seller, not the shared mailbox. */
async function senderEmail(
  tx: DatabaseConnection,
  userId: string,
): Promise<string | undefined> {
  const row = await tx.query
    .selectFrom('user')
    .select(['email'])
    .where('id', '=', userId)
    .executeTakeFirst<Row>();
  const email = text(row?.email);
  return email && isAddress(email) ? email : undefined;
}

const companyName = async (tx: DatabaseConnection): Promise<string> =>
  text(
    (
      await tx.query
        .selectFrom('companies')
        .select(['companyName'])
        .executeTakeFirst<Row>()
    )?.companyName,
  ) ?? '';

export interface QuotationMailView {
  readonly number: string;
  readonly customer: string;
  readonly contact: string;
  /** The customer's address (more than one when written so); empty when the customer has none. */
  readonly customerEmail: string;
  /** The email of the person to contact, written on the quotation (empty when none); the box ticks it beside the company's. */
  readonly contactEmail: string;
  readonly subject: string;
  readonly message: string;
  /** Why the email cannot go now; the PDF can still be taken. */
  readonly mail: 'notConfigured' | 'switchedOff' | null;
  /** The email Reply-To will carry. */
  readonly replyTo: string | null;
  readonly send: { enabled: boolean; reason: string | null };
}

/** What the send box shows: whom, with which words, and whether the mailbox is ready. */
export async function quotationMailView(
  deps: QuotationSendDeps,
  userId: string,
  id: string,
): Promise<QuotationMailView> {
  const connection = deps.connection();
  const header = await readHeader(connection, id);
  const customer = await customerOf(connection, header);
  const number = text(header.number) ?? '';
  const letter = await deps.letter({
    number,
    company: await companyName(connection),
    customer: customer.name,
  });
  const mailer = deps.mailer();
  const refusal = mailer
    ? await mailer.canSend(QUOTATION_SCENARIO)
    : ('notConfigured' as const);
  const state = notSendable(header);
  return {
    number,
    customer: customer.name,
    contact: customer.contact,
    customerEmail: customer.email,
    contactEmail: customer.contactEmail,
    subject: letter.subject,
    message: letter.body,
    mail: refusal,
    replyTo: (await senderEmail(connection, userId)) ?? null,
    send: { enabled: !state, reason: state?.reason ?? null },
  };
}

/**
 * What the file for a customer may hold: a list of what goes in, not of what is left out, so a field added to the quotation is
 * not sent to a customer by itself. The internal notes, the lost reasons and the sales taxes' accounts stay.
 */
const SENT_FIELDS = [
  'id',
  'number',
  'transactionDate',
  'validTill',
  'customerName',
  'customerAddress',
  'contactPerson',
  'currency',
  'terms',
  'total',
  'netTotal',
  'totalTaxesAndCharges',
  'discountAmount',
  'grandTotal',
  'inWords',
] as const;
const SENT_LINE_FIELDS = [
  'no',
  'itemName',
  'description',
  'qty',
  'uom',
  'rate',
  'amount',
] as const;

/** A field and the forms the print data writes it in (`xText`, `xWords`, the date parts). */
const pick = (
  row: Readonly<Record<string, unknown>>,
  names: readonly string[],
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(row).filter(([key]) =>
      names.some(
        (name) =>
          key === name ||
          (key.startsWith(name) &&
            /^(Text|Words|Raw|Day|Month|Year)$/u.test(key.slice(name.length))),
      ),
    ),
  );

async function render(
  deps: QuotationSendDeps,
  actor: PrintActor,
  id: string,
): Promise<{ bytes: Uint8Array; fileName: string }> {
  const header = await readHeader(deps.connection(), id);
  const rendered = await deps.print().renderRecord(
    actor,
    QUOTATION,
    id,
    (data) => ({
      ...pick(data, SENT_FIELDS),
      items: ((data.items ?? []) as Record<string, unknown>[]).map((line) =>
        pick(line, SENT_LINE_FIELDS),
      ),
    }),
    deps.language(),
  );
  return {
    bytes: rendered.bytes,
    fileName: `${text(header.number) ?? 'BG'}.${rendered.extension}`,
  };
}

/** The PDF of the quotation, to send by hand. */
export async function quotationFile(
  deps: QuotationSendDeps,
  actor: PrintActor,
  id: string,
): Promise<{ bytes: Uint8Array; fileName: string }> {
  const header = await readHeader(deps.connection(), id);
  const state = notSendable(header);
  if (state)
    refuse(state.reason, state.message, undefined, {
      number: text(header.number) ?? '',
    });
  return render(deps, actor, id);
}

const hash = (value: string): string =>
  createHash('sha256').update(value).digest('hex').slice(0, 32);

export interface QuotationSendInput {
  /** Addresses, written by the person or taken from the customer. */
  readonly to: readonly string[];
  readonly subject?: string;
  readonly message?: string;
}

export interface QuotationSendResult {
  readonly sent: string[];
  /** Already sent by this same request. */
  readonly already: string[];
}

/**
 * Emails the quotation to the addresses chosen. `key` is the Idempotency-Key of the person's request: sent again, it emails
 * only the addresses not yet done, with the file already made. Everything is checked before anything leaves.
 */
export async function sendQuotation(
  deps: QuotationSendDeps,
  actor: PrintActor,
  id: string,
  input: QuotationSendInput,
  key: string,
): Promise<QuotationSendResult> {
  const mailer = deps.mailer();
  const refusal = mailer
    ? await mailer.canSend(QUOTATION_SCENARIO)
    : ('notConfigured' as const);
  if (refusal === 'switchedOff')
    refuse('SALES_MAIL_SWITCHED_OFF', 'Email notices are off.');
  if (refusal || !mailer)
    refuse('SALES_MAIL_NOT_CONFIGURED', 'No mail is configured.');
  const connection = deps.connection();
  const header = await readHeader(connection, id);
  const number = text(header.number) ?? '';
  const state = notSendable(header);
  if (state) refuse(state.reason, state.message, undefined, { number });
  const addresses = [
    ...new Set(input.to.flatMap((one) => addressesOf(one))),
  ];
  if (!addresses.length || !addresses.every(isAddress))
    refuse(
      'SALES_QUOTATION_NO_EMAIL',
      'Choose an email address to send to.',
      'to',
    );
  const customer = await customerOf(connection, header);
  const request = hash(key);
  const file = `sales-quotation/${id}/${request}.pdf`;
  let bytes: Uint8Array;
  let fileName = `${number}.pdf`;
  // A retry attaches the file already made, so the message is the same message.
  if (await deps.disk().exists(file)) bytes = await deps.disk().getBytes(file);
  else {
    const rendered = await render(deps, actor, id);
    bytes = rendered.bytes;
    fileName = rendered.fileName;
    await deps.disk().put(file, bytes);
  }
  const letter = await deps.letter({
    number,
    company: await companyName(connection),
    customer: customer.name,
  });
  const replyTo = await senderEmail(connection, actor.userId);
  const sent: string[] = [];
  const already: string[] = [];
  for (const address of addresses) {
    const queued = await mailer.sendFiles(QUOTATION_SCENARIO, {
      key: `${id}:${request}`,
      referenceId: id,
      to: address,
      subject: input.subject?.trim() || letter.subject,
      text: input.message?.trim() || letter.body,
      ...(replyTo ? { replyTo } : {}),
      attachments: [
        {
          filename: fileName,
          contentType: 'application/pdf',
          size: bytes.byteLength,
          file: { key: file },
        },
      ],
    });
    (queued ? sent : already).push(address);
  }
  if (sent.length)
    await deps.audit()?.recordStandalone({
      category: 'data',
      action: 'record.emailSent',
      objectType: QUOTATION,
      objectId: id,
      objectLabel: number,
      // "Đã gửi báo giá cho a@x, b@y": the row reads as one action, not as a field changed from nothing.
      changes: {
        details: {
          what: 'quotation',
          to: sent.join(', '),
          date: dateText(header.transactionDate),
        },
      },
    });
  return { sent, already };
}

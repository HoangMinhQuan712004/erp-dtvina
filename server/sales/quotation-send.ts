import { createHash } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';

import {
  addressesOf,
  filesMessageKey,
  isAddress,
  type AccountingMailer,
} from '../accounting/accounting-mail.js';
import { dateText, flag, text } from '../accounting/records.js';
import type { AuditService } from '../audit/service.js';
import type { DocumentService } from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import type { PrintLanguage } from '../print/language.js';
import type { PrintActor, PrintService } from '../print/service.js';
import { QUOTATION } from './documents.js';
import {
  QUOTATION_SCENARIO,
  quotationLetterValues,
  type QuotationLetterValues,
} from './quotation-mail.js';
import { threadOf } from './mail-thread.js';
import {
  addOutgoingMail,
  conversationRows,
  dropOutgoingMail,
  followMail,
  type MailStatusSource,
} from './quotation-mails.js';
import { refuse, today, type Row } from './shared.js';

/**
 * A quotation to its customer by email (docs/design/ban-hang-fields/dot-1-bao-gia-va-don.md, mục 10): one PDF from the
 * default print template, sent with the shared mailbox, then a row of the trail. Same road as the request for quotation
 * (`purchasing/rfq-send.ts`); no customer signs in anywhere.
 */

export interface QuotationSendDeps {
  /** The company mailbox answers are read from; null when they are not read. */
  readonly inboxAddress?: () => string | null;
  readonly connection: () => DatabaseConnection;
  readonly print: () => PrintService;
  readonly mailer: () => AccountingMailer | undefined;
  readonly disk: () => {
    put(key: string, contents: Uint8Array): Promise<void>;
    exists(key: string): Promise<boolean>;
    getBytes(key: string): Promise<Uint8Array>;
  };
  readonly audit: () => AuditService | undefined;
  /** What the person may see and do: the letter holds no figure they are not sent. */
  readonly documents: () => DocumentService;
  /** What becomes of a queued message; absent, the letter is kept and the sweep finds its end. */
  readonly delivery?: () => MailStatusSource | undefined;
  readonly warn?: (error: unknown) => void;
  /** The application's language, which the file for a customer is printed in. */
  readonly language: () => PrintLanguage;
  /** The words of the letter, in the application's language. */
  readonly letter: (
    values: QuotationLetterValues,
  ) => Promise<{ subject: string; body: string }>;
  /** "Báo giá này thay cho báo giá số …", for the letter of one quoted again. */
  readonly replaces: (number: string) => Promise<string>;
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

/** Whole days past the last day the quotation holds; 0 on that day and before, or when it has none. */
function daysLate(header: Row): number {
  const last = dateText(header.validTill);
  if (!last) return 0;
  return Math.max(0, Math.round((Date.parse(today()) - Date.parse(last)) / 86_400_000));
}

/** Why this quotation is not sent now, or null. */
export function notSendable(header: Row): {
  reason:
    | 'SALES_QUOTATION_NOT_OPEN'
    | 'SALES_QUOTATION_SUPERSEDED'
    | 'SALES_QUOTATION_LOST'
    | 'SALES_QUOTATION_EXPIRED';
  message: string;
} | null {
  if (flag(header.isSuperseded))
    return {
      reason: 'SALES_QUOTATION_SUPERSEDED',
      message: `The quotation is replaced by ${text(header.supersededByNumber) ?? 'a new one'}.`,
    };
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
  // By the day, not only by the flag: the nightly job that sets it may not have run yet. One the customer has already
  // ordered from no longer lapses (its last day cannot be moved any more), so it is still sent.
  if (String(header.status) === 'approved' && (flag(header.isExpired) || daysLate(header) > 0))
    return {
      reason: 'SALES_QUOTATION_EXPIRED',
      message: 'The quotation has expired.',
    };
  return null;
}

async function customerOf(tx: DatabaseConnection, header: Row) {
  const customer = await tx.query
    .selectFrom('customers')
    .select(['name', 'email', 'contactName', 'phone'])
    .where('id', '=', String(header.customer))
    .executeTakeFirst<Row>();
  return {
    name: text(header.customerName) ?? text(customer?.name) ?? '',
    email: text(customer?.email) ?? '',
    contact: text(header.contactPerson) ?? text(customer?.contactName) ?? '',
    contactEmail: text(header.contactEmail) ?? '',
    phone: text(customer?.phone) ?? '',
  };
}

/**
 * The person who sends: their name signs the letter, their email is the Reply-To, so the customer answers the seller and not
 * the shared mailbox.
 */
async function senderOf(
  tx: DatabaseConnection,
  userId: string,
): Promise<{ name: string; email: string | undefined }> {
  const row = await tx.query
    .selectFrom('user')
    .select(['name', 'email'])
    .where('id', '=', userId)
    .executeTakeFirst<Row>();
  const email = text(row?.email);
  return {
    name: text(row?.name) ?? '',
    email: email && isAddress(email) ? email : undefined,
  };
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

/** The letter of one quotation as the person may write it, with the figures of the card that goes with it. */
async function letterOf(
  deps: QuotationSendDeps,
  actor: PrintActor,
  id: string,
  header: Row,
  customer: string,
  sender: string,
) {
  // The record as this person is sent it: a hidden price group leaves no total to write.
  const record = await deps.documents().get(actor, QUOTATION, id);
  const values = quotationLetterValues({
    number: text(header.number) ?? '',
    company: await companyName(deps.connection()),
    customer,
    date: dateText(header.transactionDate),
    validTill: dateText(header.validTill),
    currency: text(header.currency) ?? 'VND',
    total: record.grandTotal,
    tax: record.totalTaxesAndCharges,
    sender,
    language: deps.language(),
  });
  const lines = record.lines as { items?: readonly unknown[] } | undefined;
  const letter = await deps.letter(values);
  const thread = await threadFor(deps, id, header);
  if (thread) {
    // Said right after the greeting; the letter answers in the thread the customer already has.
    const note = await deps.replaces(text(header.supersedesNumber) ?? '');
    letter.body = letter.body.includes('\n\n')
      ? letter.body.replace('\n\n', () => `\n\n${note}\n\n`)
      : `${note}\n\n${letter.body}`;
    if (thread.subject) letter.subject = `Re: ${thread.subject}`;
  }
  return {
    letter,
    thread,
    total: values.total || null,
    items: lines?.items?.length ?? 0,
  };
}

/** The conversation a quotation that replaces another is sent into, when there is one. */
async function threadFor(
  deps: QuotationSendDeps,
  id: string,
  header: Row,
): Promise<ReturnType<typeof threadOf> | null> {
  if (!text(header.supersedes)) return null;
  const rows = await conversationRows(deps.connection(), id);
  return rows.length ? threadOf(rows) : null;
}

export interface QuotationMailView {
  readonly number: string;
  readonly customer: string;
  readonly customerId: string;
  readonly contact: string;
  readonly contactPhone: string;
  /** The customer's address (more than one when written so); empty when the customer has none. */
  readonly customerEmail: string;
  /** The email of the person to contact, written on the quotation (empty when none). */
  readonly contactEmail: string;
  /** Where the customer last wrote from; empty before any answer. */
  readonly answeredFrom: string;
  readonly subject: string;
  readonly message: string;
  /** Why the email cannot go now; the PDF can still be taken. */
  readonly mail: 'notConfigured' | 'switchedOff' | null;
  /** The email Reply-To will carry. */
  readonly replyTo: string | null;
  readonly send: { enabled: boolean; reason: string | null };
  readonly validTill: string | null;
  /** Past its last day: since when and by how many days. */
  readonly expired: { since: string; days: number } | null;
  /** The last day of an approved quotation is still moved by who may edit it. */
  readonly canChangeValidTill: boolean;
  /** Who may edit the customer may keep a new address on it. */
  readonly canSaveEmail: boolean;
  /** The total as the letter writes it; null when the person is not sent prices. */
  readonly total: string | null;
  readonly items: number;
}

/** What the send box shows: whom, with which words, and whether the mailbox is ready. */
export async function quotationMailView(
  deps: QuotationSendDeps,
  actor: PrintActor,
  id: string,
): Promise<QuotationMailView> {
  const connection = deps.connection();
  const header = await readHeader(connection, id);
  const customer = await customerOf(connection, header);
  const sender = await senderOf(connection, actor.userId);
  const { letter, total, items, thread } = await letterOf(
    deps,
    actor,
    id,
    header,
    customer.name,
    sender.name,
  );
  const mailer = deps.mailer();
  const refusal = mailer
    ? await mailer.canSend(QUOTATION_SCENARIO)
    : ('notConfigured' as const);
  const state = notSendable(header);
  const documents = deps.documents();
  const customerId = text(header.customer) ?? '';
  const last = dateText(header.validTill);
  const days = daysLate(header);
  return {
    number: text(header.number) ?? '',
    customer: customer.name,
    customerId,
    contact: customer.contact,
    contactPhone: customer.phone,
    customerEmail: customer.email,
    contactEmail: customer.contactEmail,
    // A customer who wrote back is answered where they wrote from; the profile's addresses stay what they are.
    answeredFrom: text(thread?.answer?.fromAddress) ?? '',
    subject: letter.subject,
    message: letter.body,
    mail: refusal,
    replyTo: sender.email ?? null,
    send: { enabled: !state, reason: state?.reason ?? null },
    validTill: last,
    expired: state?.reason === 'SALES_QUOTATION_EXPIRED' && last && days > 0 ? { since: last, days } : null,
    canChangeValidTill:
      String(header.status) === 'approved' &&
      (await documents.canAct(actor, documents.type(QUOTATION), id, 'update')),
    canSaveEmail:
      customerId !== '' &&
      (await documents.canView(actor, 'customer', customerId)) &&
      (await documents.canAct(actor, documents.type('customer'), customerId, 'update')),
    total,
    items,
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
  // An expired quotation is still read and taken; only sending it is refused.
  const state = notSendable(header);
  if (state && state.reason !== 'SALES_QUOTATION_EXPIRED')
    refuse(state.reason, state.message, undefined, {
      number: text(header.number) ?? '',
      by: text(header.supersededByNumber) ?? '',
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
  if (state) refuse(state.reason, state.message, undefined, { number, by: text(header.supersededByNumber) ?? '' });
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
  const sender = await senderOf(connection, actor.userId);
  const { letter, thread } = await letterOf(deps, actor, id, header, customer.name, sender.name);
  // An email with no real domain is no place to answer to.
  const replyTo =
    sender.email && !/\.(invalid|local)$/iu.test(sender.email)
      ? sender.email
      : undefined;
  // The customer's answer goes to both: the company mailbox the application reads, and the person as before.
  const replyHeader = [...new Set([deps.inboxAddress?.(), replyTo])]
    .filter(Boolean)
    .join(', ');
  const sent: string[] = [];
  const already: string[] = [];
  // One moment for every address of this request: the quotation shows them as one send.
  const createdAt = new Date().toISOString();
  const subject = input.subject?.trim() || letter.subject;
  const body = input.message?.trim() || letter.body;
  for (const address of addresses) {
    const messageKey = `${id}:${request}`;
    const notificationKey = filesMessageKey(QUOTATION_SCENARIO, messageKey, address);
    // Kept before it is queued: a crash between the two leaves a letter the sweep can name, never one nobody saw.
    const kept = await addOutgoingMail(connection, {
      quotationId: id,
      createdAt,
      notificationKey,
      senderId: actor.userId,
      senderName: sender.name,
      toAddress: address,
      toName: customer.contact || null,
      replyTo: replyTo ?? null,
      subject,
      body,
      fileKey: file,
      fileName,
    });
    let queued: boolean;
    try {
      queued = await mailer.sendFiles(QUOTATION_SCENARIO, {
        key: messageKey,
        referenceId: id,
        to: address,
        subject,
        text: body,
        ...(replyHeader ? { replyTo: replyHeader } : {}),
        ...(thread?.inReplyTo ? { inReplyTo: `<${thread.inReplyTo}>` } : {}),
        ...(thread?.references.length
          ? {
              references: thread.references.map((one) => `<${one}>`).join(' '),
            }
          : {}),
        attachments: [
          {
            filename: fileName,
            contentType: 'application/pdf',
            size: bytes.byteLength,
            file: { key: file },
          },
        ],
      });
    } catch (error) {
      if (kept) await dropOutgoingMail(connection, id, kept);
      throw error;
    }
    const source = deps.delivery?.();
    if (queued && source)
      followMail(deps.connection, source, notificationKey, (error) =>
        deps.warn?.(error),
      );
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

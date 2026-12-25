import { createHash } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';

import { filesMessageKey, isAddress } from '../accounting/accounting-mail.js';
import { numberOf } from '../accounting/posting-math.js';
import { flag, text } from '../accounting/records.js';
import { DocumentError } from '../documents/values.js';
import type { PrintActor } from '../print/service.js';
import { QUOTATION } from './documents.js';
import { ownWords } from './mail-text.js';
import { threadOf } from './mail-thread.js';
import { QUOTATION_SCENARIO } from './quotation-mail.js';
import {
  addOutgoingMail,
  attachmentsOf,
  dropOutgoingMail,
  followMail,
  iso,
  mailFile,
  conversationRows,
  type MailAttachment,
  type MailError,
} from './quotation-mails.js';
import type { QuotationSendDeps } from './quotation-send.js';
import { refuse, type Row } from './shared.js';

/**
 * The conversation with the customer of one quotation (`.agents/rules/sales.md`, "Thư với khách"): every letter in the
 * order it happened, the newest one (or the one asked) opened with its words, and the answer the person writes, which
 * leaves from the company mailbox inside the customer's own thread.
 */

export const REPLY_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const REPLY_MAX_BYTES = 20 * 1024 * 1024;
export const REPLY_MAX_FILES = 10;
const LINE = 160;

export interface MailContent {
  readonly id: string;
  readonly subject: string | null;
  readonly body: string | null;
  /** The whole letter of an answer, when `body` cut the earlier one or the signature. */
  readonly full: string | null;
  readonly attachments: readonly {
    readonly index: number;
    readonly name: string;
    readonly size: number;
    readonly kept: boolean;
  }[];
  readonly fileName: string | null;
}

export interface Letter {
  readonly id: string;
  readonly direction: 'out' | 'in';
  /** Ours with the quotation's file, ours in words only, or the customer's. */
  readonly kind: 'quotation' | 'answer' | 'reply';
  readonly status: 'sending' | 'sent' | 'failed' | 'received' | 'auto';
  readonly error: MailError | null;
  readonly at: string;
  readonly address: string;
  readonly name: string | null;
  readonly senderName: string | null;
  readonly replyTo: string | null;
  readonly mine: boolean;
  readonly unread: boolean;
  /** The first words; null for a letter with the quotation's file (`items` says it) and without prices. */
  readonly line: string | null;
  readonly files: number;
  /** Set on a letter of a quotation this one replaced. */
  readonly number?: string;
}

export interface Conversation {
  readonly quotation: {
    readonly id: string;
    readonly number: string;
    readonly customer: string;
    readonly currency: string;
    /** The company's own currency, whose sums are written "đ". */
    readonly base: string;
    readonly total: number | null;
  };
  readonly priced: boolean;
  /** The person asking: their own letters are "Bạn", and the unsent answer they keep is under this name. */
  readonly viewer: string;
  readonly can: {
    readonly reply: boolean;
    readonly order: boolean;
    readonly lose: boolean;
    readonly requote: boolean;
  };
  /** What the quotation asks for, said on the line of a letter that carried it. */
  readonly items: {
    readonly name: string;
    readonly qty: number;
    readonly uom: string;
    readonly rate: number;
    readonly more: number;
  } | null;
  readonly letters: readonly Letter[];
  readonly opened: MailContent | null;
}

/** The words of one letter as a screen draws them. */
export async function mailContent(
  connection: DatabaseConnection,
  row: Row,
): Promise<MailContent> {
  const body = typeof row.body === 'string' ? row.body : null;
  const incoming = row.direction === 'in';
  const own = body !== null && incoming ? ownWords(body) : body;
  const file = await mailFile(connection, row);
  return {
    id: String(row.id),
    subject: text(row.subject) ?? null,
    body: own,
    full: incoming && body !== null && own !== body.trim() ? body : null,
    fileName: file?.name ?? null,
    attachments: attachmentsOf(row).map(({ name, size, key }, index) => ({
      index,
      name,
      size,
      kept: key !== null,
    })),
  };
}

const kindOf = (row: Row): Letter['kind'] =>
  row.direction === 'in' ? 'answer' : text(row.fileKey) ? 'quotation' : 'reply';

const oneLine = (body: string): string =>
  body.replace(/\s+/gu, ' ').trim().slice(0, LINE);

export interface ConversationRights {
  readonly priced: boolean;
  readonly maySend: boolean;
  readonly total: number | null;
}

export async function quotationConversation(
  connection: DatabaseConnection,
  userId: string,
  quotationId: string,
  rights: ConversationRights,
  asked: string | undefined,
): Promise<Conversation> {
  const header = await connection.query
    .selectFrom('quotations')
    .select([
      'number',
      'customerName',
      'currency',
      'status',
      'isLost',
      'isSuperseded',
    ])
    .where('id', '=', quotationId)
    .executeTakeFirst<Row>();
  if (!header)
    throw new DocumentError('DOC_NOT_FOUND', 'The document does not exist.');
  const company = await connection.query
    .selectFrom('companies')
    .select(['defaultCurrency'])
    .executeTakeFirst<Row>();
  const rows = (await conversationRows(connection, quotationId)).reverse();
  // Letters of a replaced quotation say which paper they sent.
  const others = [
    ...new Set(
      rows
        .map((row) => String(row.quotationId))
        .filter((id) => id !== quotationId),
    ),
  ];
  const numbers = new Map(
    others.length
      ? (
          await connection.query
            .selectFrom('quotations')
            .select(['id', 'number'])
            .where('id', 'in', others)
            .execute<Row>()
        ).map((row) => [String(row.id), text(row.number) ?? ''])
      : [],
  );
  const lines = await connection.query
    .selectFrom('quotationItems')
    .select(['itemName', 'qty', 'uom', 'rate', 'orderedQty'])
    .where('documentId', '=', quotationId)
    .orderBy('quotationItems.sort', 'asc')
    .execute<Row>();
  const uom = text(lines[0]?.uom);
  const unit = uom
    ? await connection.query
        .selectFrom('uoms')
        .select(['name'])
        .where('id', '=', uom)
        .executeTakeFirst<Row>()
    : undefined;
  const { priced } = rights;
  const status = String(header.status);
  const open =
    ['approved', 'active'].includes(status) &&
    !flag(header.isLost) &&
    !flag(header.isSuperseded);
  const letters: Letter[] = rows.map((row) => {
    const incoming = row.direction === 'in';
    const kind = kindOf(row);
    const body = text(row.body) ?? '';
    const of = numbers.get(String(row.quotationId));
    return {
      ...(of ? { number: of } : {}),
      id: String(row.id),
      direction: incoming ? 'in' : 'out',
      kind,
      status: String(row.status) as Letter['status'],
      error: (text(row.errorCode) as MailError | null) ?? null,
      at: iso(row.sentAt ?? row.createdAt),
      // Who is not sent prices gets the time and the state alone.
      address: priced
        ? (text(incoming ? row.fromAddress : row.toAddress) ?? '')
        : '',
      name: priced
        ? (text(incoming ? row.fromName : row.toName) ?? null)
        : null,
      senderName: text(row.senderName) ?? null,
      replyTo: priced ? (text(row.replyTo) ?? null) : null,
      mine: !incoming && row.senderId === userId,
      unread: incoming && row.status === 'received' && !row.readAt,
      line:
        priced && kind !== 'quotation'
          ? oneLine(incoming ? ownWords(body) : body)
          : null,
      files: (kind === 'quotation' ? 1 : 0) + attachmentsOf(row).length,
    };
  });
  const shown = rows.find((row) => row.id === asked) ?? rows[rows.length - 1];
  const first = lines[0];
  return {
    quotation: {
      id: quotationId,
      number: text(header.number) ?? '',
      customer: text(header.customerName) ?? '',
      currency: text(header.currency) ?? 'VND',
      total: rights.total,
      base: text(company?.defaultCurrency) ?? 'VND',
    },
    priced,
    viewer: userId,
    can: {
      reply:
        priced &&
        rights.maySend &&
        letters.some((letter) => letter.address !== ''),
      order: open,
      lose:
        status !== 'completed' &&
        open &&
        rights.maySend &&
        lines.every((line) => numberOf(line.orderedQty) === 0),
      requote:
        priced &&
        status === 'approved' &&
        open &&
        rights.maySend &&
        lines.every((line) => numberOf(line.orderedQty) === 0),
    },
    items:
      priced && first
        ? {
            name: text(first.itemName) ?? '',
            qty: numberOf(first.qty),
            uom: text(unit?.name) ?? uom ?? '',
            rate: numberOf(first.rate),
            more: lines.length - 1,
          }
        : null,
    letters,
    opened: priced && shown ? await mailContent(connection, shown) : null,
  };
}

export interface ReplyFile {
  readonly name: string;
  readonly contentType: string;
  readonly bytes: Uint8Array;
}

export interface ReplyDeps extends QuotationSendDeps {
  /** The lines every letter of this person ends with, as the letter of a quotation signs. */
  readonly signature: (senderName: string) => Promise<string>;
}

const safeName = (name: string): string =>
  name
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f/\\]+/gu, '_')
    .slice(-180) || 'file';

const digest = (value: string): string =>
  createHash('sha256').update(value).digest('hex').slice(0, 32);

/**
 * Sends what the person wrote to the address the customer last wrote from, from the company mailbox, inside the same
 * thread. The same text of the same person on the same key leaves once, however often it is pressed.
 */
export async function replyToCustomer(
  deps: ReplyDeps,
  actor: PrintActor,
  quotationId: string,
  input: { readonly text: string; readonly files: readonly ReplyFile[] },
  key: string,
): Promise<{ sent: boolean }> {
  const written = input.text.trim();
  if (!written) refuse('SALES_REPLY_EMPTY', 'Write the answer first.', 'text');
  if (
    input.files.length > REPLY_MAX_FILES ||
    input.files.some((file) => file.bytes.byteLength > REPLY_MAX_FILE_BYTES) ||
    input.files.reduce((sum, file) => sum + file.bytes.byteLength, 0) >
      REPLY_MAX_BYTES
  )
    refuse('SALES_REPLY_FILES_TOO_LARGE', 'The files are too large.', 'files');
  const mailer = deps.mailer();
  const refusal = mailer
    ? await mailer.canSend(QUOTATION_SCENARIO)
    : ('notConfigured' as const);
  if (refusal === 'switchedOff')
    refuse('SALES_MAIL_SWITCHED_OFF', 'Email notices are off.');
  if (refusal || !mailer)
    refuse('SALES_MAIL_NOT_CONFIGURED', 'No mail is configured.');
  const connection = deps.connection();
  const header = await connection.query
    .selectFrom('quotations')
    .select(['number'])
    .where('id', '=', quotationId)
    .executeTakeFirst<Row>();
  if (!header)
    throw new DocumentError('DOC_NOT_FOUND', 'The document does not exist.');
  const thread = threadOf(await conversationRows(connection, quotationId));
  const { answer, lastOut, inReplyTo } = thread;
  const chain = thread.references;
  const to = text(answer?.fromAddress) ?? text(lastOut?.toAddress) ?? '';
  if (!isAddress(to))
    refuse(
      'SALES_QUOTATION_NO_EMAIL',
      'There is no address to answer to.',
      'to',
    );
  const sender = await connection.query
    .selectFrom('user')
    .select(['name', 'email'])
    .where('id', '=', actor.userId)
    .executeTakeFirst<Row>();
  const senderName = text(sender?.name) ?? '';
  const email = text(sender?.email) ?? '';
  const replyTo =
    isAddress(email) && !/\.(invalid|local)$/iu.test(email) ? email : undefined;
  const replyHeader = [...new Set([deps.inboxAddress?.(), replyTo])]
    .filter(Boolean)
    .join(', ');
  const subject = `Re: ${thread.subject || (text(header.number) ?? '')}`;

  const request = digest(
    JSON.stringify([
      actor.userId,
      key,
      written,
      input.files.map((file) => [file.name, file.bytes.byteLength]),
    ]),
  );
  const attachments: MailAttachment[] = [];
  for (const [index, file] of input.files.entries()) {
    const stored = `sales-quotation/${quotationId}/out/${request}/${index}`;
    if (!(await deps.disk().exists(stored)))
      await deps.disk().put(stored, file.bytes);
    attachments.push({
      name: safeName(file.name),
      size: file.bytes.byteLength,
      key: stored,
      contentType: /^[\w.+-]+\/[\w.+-]+$/u.test(file.contentType)
        ? file.contentType
        : 'application/octet-stream',
    });
  }
  const signature = await deps.signature(senderName);
  const body = signature ? `${written}\n\n${signature}` : written;
  const messageKey = `${quotationId}:reply:${request}`;
  const notificationKey = filesMessageKey(QUOTATION_SCENARIO, messageKey, to);
  const kept = await addOutgoingMail(connection, {
    quotationId,
    createdAt: new Date().toISOString(),
    notificationKey,
    senderId: actor.userId,
    senderName,
    toAddress: to,
    toName: text(answer?.fromName) ?? text(lastOut?.toName) ?? null,
    replyTo: replyTo ?? null,
    subject,
    body,
    fileKey: null,
    fileName: null,
    attachments: attachments.length ? JSON.stringify(attachments) : null,
  });
  if (!kept) return { sent: false };
  let queued: boolean;
  try {
    queued = await mailer.sendFiles(QUOTATION_SCENARIO, {
      key: messageKey,
      referenceId: quotationId,
      to,
      subject,
      text: body,
      ...(replyHeader ? { replyTo: replyHeader } : {}),
      ...(inReplyTo ? { inReplyTo: `<${inReplyTo}>` } : {}),
      ...(chain.length
        ? { references: chain.map((id) => `<${id}>`).join(' ') }
        : {}),
      attachments: attachments.map((file) => ({
        filename: file.name,
        contentType: file.contentType ?? 'application/octet-stream',
        size: file.size,
        file: { key: file.key! },
      })),
    });
  } catch (error) {
    await dropOutgoingMail(connection, quotationId, kept);
    throw error;
  }
  const source = deps.delivery?.();
  if (queued && source)
    followMail(deps.connection, source, notificationKey, (error) =>
      deps.warn?.(error),
    );
  if (queued)
    await deps.audit()?.recordStandalone({
      category: 'data',
      action: 'record.emailSent',
      objectType: QUOTATION,
      objectId: quotationId,
      objectLabel: text(header.number) ?? '',
      changes: { details: { what: 'reply', to, mailId: kept } },
    });
  return { sent: queued };
}

import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';

import { text } from '../accounting/records.js';
import { DocumentError } from '../documents/values.js';
import { ownWords } from './mail-text.js';
import type { Row } from './shared.js';

/**
 * The letters of a quotation (`quotationMails`, `.agents/rules/sales.md`, "Thư với khách"): what was sent and what the
 * customer answered. The application keeps them itself; the notification plugin only carries an outgoing one, and its
 * state is taken from `onStatusChanged` (in the process that delivers) with a light sweep for the ones left behind.
 * The quotation holds the state of the newest (`mailState`, `mailAt`, `mailUnread`), written here without touching
 * `updatedAt`, the version or the trail.
 */

export type MailState = 'none' | 'sending' | 'sent' | 'replied' | 'failed';

/** Why a letter did not arrive, in the words the screen translates. */
export type MailError =
  | 'recipient'
  | 'mailboxFull'
  | 'rejected'
  | 'authentication'
  | 'content'
  | 'connection'
  | 'unknown'
  | 'other';

export interface MailListItem {
  readonly id: string;
  readonly direction: 'out' | 'in';
  readonly status: 'sending' | 'sent' | 'failed' | 'received' | 'auto';
  readonly error: MailError | null;
  /** When it left, or when the customer wrote. */
  readonly at: string;
  readonly address: string;
  readonly name: string | null;
  readonly senderName: string | null;
  readonly replyTo: string | null;
  readonly unread: boolean;
  /** The first words of an answer; never for who is not sent prices. */
  readonly preview: string | null;
}

export interface MailAttachment {
  readonly name: string;
  readonly size: number;
  /** Null: too large to keep, "Xem trong email". */
  readonly key: string | null;
  readonly contentType?: string;
}

export const iso = (value: unknown): string =>
  new Date(value instanceof Date ? value : String(value)).toISOString();

const PREVIEW = 120;

export async function quotationMailRows(
  connection: DatabaseConnection,
  quotationId: string,
): Promise<Row[]> {
  return await connection.query
    .selectFrom('quotationMails')
    .selectAll()
    .where('quotationId', '=', quotationId)
    .orderBy('quotationMails.createdAt', 'desc')
    .orderBy('quotationMails.id', 'desc')
    .execute<Row>();
}

/** The quotation and those it replaced ("Báo giá lại"), newest first: one conversation with the customer. */
export async function quotationChain(
  connection: DatabaseConnection,
  quotationId: string,
): Promise<string[]> {
  const chain = [quotationId];
  while (chain.length < 20) {
    const row = await connection.query
      .selectFrom('quotations')
      .select(['supersedes'])
      .where('id', '=', chain[chain.length - 1])
      .executeTakeFirst<Row>();
    const before = text(row?.supersedes);
    if (!before || chain.includes(before)) break;
    chain.push(before);
  }
  return chain;
}

/** The letters of the whole conversation, newest first. */
export async function conversationRows(
  connection: DatabaseConnection,
  quotationId: string,
): Promise<Row[]> {
  return await connection.query
    .selectFrom('quotationMails')
    .selectAll()
    .where('quotationId', 'in', await quotationChain(connection, quotationId))
    .orderBy('quotationMails.createdAt', 'desc')
    .orderBy('quotationMails.id', 'desc')
    .execute<Row>();
}

const listItem = (row: Row, prices: boolean): MailListItem => {
  const incoming = row.direction === 'in';
  const body = ownWords(text(row.body) ?? '')
    .replace(/\s+/gu, ' ')
    .trim();
  return {
    id: String(row.id),
    direction: incoming ? 'in' : 'out',
    status: String(row.status) as MailListItem['status'],
    error: (text(row.errorCode) as MailError | null) ?? null,
    at: iso(row.sentAt ?? row.createdAt),
    // Who may not see prices gets only the time and the state of a letter.
    address: prices
      ? (text(incoming ? row.fromAddress : row.toAddress) ?? '')
      : '',
    name: prices ? text(incoming ? row.fromName : row.toName) : null,
    senderName: prices ? text(row.senderName) : null,
    replyTo: prices ? text(row.replyTo) : null,
    unread: incoming && row.status === 'received' && !row.readAt,
    preview: incoming && prices && body ? body.slice(0, PREVIEW) : null,
  };
};

/** The list the record page carries, without any content. */
export async function listQuotationMails(
  connection: DatabaseConnection,
  quotationId: string,
  prices: boolean,
): Promise<MailListItem[]> {
  return (await conversationRows(connection, quotationId)).map((row) =>
    listItem(row, prices),
  );
}

export async function readQuotationMail(
  connection: DatabaseConnection,
  quotationId: string,
  mailId: string,
): Promise<Row> {
  const row = await connection.query
    .selectFrom('quotationMails')
    .selectAll()
    .where('id', '=', mailId)
    .where('quotationId', 'in', await quotationChain(connection, quotationId))
    .executeTakeFirst<Row>();
  if (!row)
    throw new DocumentError('DOC_NOT_FOUND', 'The mail does not exist.');
  return row;
}

export const attachmentsOf = (row: Row): MailAttachment[] => {
  const stored = text(row.attachments);
  if (!stored) return [];
  try {
    return JSON.parse(stored) as MailAttachment[];
  } catch {
    return [];
  }
};

/**
 * The file of a letter: its own, or for an answer (ours or theirs) that of the letter with the file before it.
 */
export async function mailFile(
  connection: DatabaseConnection,
  row: Row,
): Promise<{ key: string; name: string } | null> {
  let source: Row | undefined = row;
  if (!text(row.fileKey)) {
    const before = await connection.query
      .selectFrom('quotationMails')
      .select(['fileKey', 'fileName'])
      .where('quotationId', '=', String(row.quotationId))
      .where('direction', '=', 'out')
      .where('fileKey', 'is not', null)
      .where('createdAt', '<=', iso(row.createdAt))
      .orderBy('quotationMails.createdAt', 'desc')
      .limit(1)
      .executeTakeFirst<Row>();
    source = before;
  }
  const key = text(source?.fileKey);
  return key ? { key, name: text(source?.fileName) ?? 'document.pdf' } : null;
}

/** The state the quotation shows: an unread answer first, else the newest letter (a send to several is one). */
function stateOf(rows: readonly Row[]): {
  state: MailState;
  at: string | null;
  unread: boolean;
} {
  const real = rows.filter((row) => row.status !== 'auto');
  const unread = real.find((row) => row.direction === 'in' && !row.readAt);
  if (unread)
    return { state: 'replied', at: iso(unread.createdAt), unread: true };
  const newest = real[0];
  if (!newest) return { state: 'none', at: null, unread: false };
  const at = iso(newest.createdAt);
  if (newest.direction === 'in') return { state: 'replied', at, unread: false };
  const batch = real.filter(
    (row) => row.direction === 'out' && iso(row.createdAt) === at,
  );
  const state = batch.some((row) => row.status === 'failed')
    ? 'failed'
    : batch.some((row) => row.status === 'sending')
      ? 'sending'
      : 'sent';
  return { state, at, unread: false };
}

export async function summarizeQuotationMails(
  tx: DatabaseConnection,
  quotationId: string,
): Promise<void> {
  const { state, at, unread } = stateOf(
    await quotationMailRows(tx, quotationId),
  );
  await tx.query
    .updateTable('quotations')
    .set({ mailState: state, mailAt: at, mailUnread: unread })
    .where('id', '=', quotationId)
    .execute();
}

export interface OutgoingMail {
  readonly quotationId: string;
  readonly createdAt: string;
  readonly notificationKey: string;
  readonly senderId: string;
  readonly senderName: string;
  readonly toAddress: string;
  readonly toName: string | null;
  readonly replyTo: string | null;
  readonly subject: string;
  readonly body: string;
  /** The quotation's file; null for an answer in words. */
  readonly fileKey: string | null;
  readonly fileName: string | null;
  /** `MailAttachment[]` as stored. */
  readonly attachments?: string | null;
}

/** Writes the letter about to be queued; a repeat of the same request finds it written. Returns its id when new. */
export async function addOutgoingMail(
  connection: DatabaseConnection,
  mail: OutgoingMail,
): Promise<string | null> {
  return connection.transaction(async (tx) => {
    const held = await tx.query
      .selectFrom('quotationMails')
      .select(['id'])
      .where('notificationKey', '=', mail.notificationKey)
      .executeTakeFirst();
    if (held) return null;
    const id = randomUUID();
    await tx.query
      .insertInto('quotationMails')
      .values({ id, direction: 'out', status: 'sending', ...mail })
      .execute();
    await summarizeQuotationMails(tx, mail.quotationId);
    return id;
  });
}

/** The letter was not queued after all. */
export async function dropOutgoingMail(
  connection: DatabaseConnection,
  quotationId: string,
  id: string,
): Promise<void> {
  await connection.transaction(async (tx) => {
    await tx.query.deleteFrom('quotationMails').where('id', '=', id).execute();
    await summarizeQuotationMails(tx, quotationId);
  });
}

/** What the notification service says of a letter. */
export interface DeliverySnapshot {
  readonly deliveries: readonly {
    readonly id: string;
    readonly status: string;
    readonly error?: { readonly category?: string };
  }[];
}

export interface MailStatusSource {
  getByIdempotencyKey(key: string): Promise<DeliverySnapshot | undefined>;
  onStatusChanged(
    filter: { readonly idempotencyKey: string },
    listener: (event: DeliverySnapshot) => void | Promise<void>,
  ): () => void;
}

const errorOf = (status: string, category: string | undefined): MailError => {
  if (status === 'unknown') return 'unknown';
  switch (category) {
    case 'recipient':
      return 'recipient';
    case 'authentication':
      return 'authentication';
    case 'content':
      return 'content';
    case 'network':
    case 'timeout':
      return 'connection';
    default:
      return 'other';
  }
};

/** Writes the end of a letter once its delivery ended; true when it has. */
export async function settleMail(
  connection: DatabaseConnection,
  key: string,
  snapshot: DeliverySnapshot | undefined,
): Promise<boolean> {
  const delivery = snapshot?.deliveries[0];
  if (!delivery || !['accepted', 'failed', 'unknown'].includes(delivery.status))
    return false;
  const sent = delivery.status === 'accepted';
  // The id the mail server gave the message: what an answer of the customer names.
  const attempt = sent
    ? await connection.query
        .selectFrom('notificationDeliveryAttempts')
        .select(['providerMessageId'])
        .where('deliveryId', '=', delivery.id)
        .where('status', '=', 'accepted')
        .executeTakeFirst<Row>()
    : undefined;
  await connection.transaction(async (tx) => {
    const row = await tx.query
      .selectFrom('quotationMails')
      .select(['id', 'quotationId', 'status'])
      .where('notificationKey', '=', key)
      .executeTakeFirst<Row>();
    if (!row || row.status !== 'sending') return;
    await tx.query
      .updateTable('quotationMails')
      .set({
        status: sent ? 'sent' : 'failed',
        errorCode: sent
          ? null
          : errorOf(delivery.status, delivery.error?.category),
        sentAt: sent ? new Date().toISOString() : null,
        messageId:
          text(attempt?.providerMessageId)?.replace(/^<|>$/gu, '') ?? null,
      })
      .where('id', '=', String(row.id))
      .execute();
    await summarizeQuotationMails(tx, String(row.quotationId));
  });
  return true;
}

/** Follows one letter just queued until its delivery ends, in this process. */
export function followMail(
  connection: () => DatabaseConnection,
  source: MailStatusSource,
  key: string,
  failed: (error: unknown) => void,
): void {
  let done = false;
  const release = source.onStatusChanged(
    { idempotencyKey: key },
    async (event) => {
      if (done) return;
      try {
        if (!(await settleMail(connection(), key, event))) return;
        done = true;
        release();
      } catch (error) {
        failed(error);
      }
    },
  );
}

/** A letter still "sending" after this long was delivered by another process, or before a restart. */
const LEFT_BEHIND_MS = 45_000;

/** The light sweep for the letters nobody heard the end of. */
export async function sweepQuotationMails(
  connection: DatabaseConnection,
  source: MailStatusSource,
  now = Date.now(),
): Promise<void> {
  const rows = await connection.query
    .selectFrom('quotationMails')
    .select(['notificationKey'])
    .where('status', '=', 'sending')
    .where('createdAt', '<', new Date(now - LEFT_BEHIND_MS).toISOString())
    .orderBy('quotationMails.createdAt', 'asc')
    .limit(100)
    .execute<Row>();
  for (const row of rows) {
    const key = text(row.notificationKey);
    if (key)
      await settleMail(connection, key, await source.getByIdempotencyKey(key));
  }
}

/**
 * The first person who reads an answer marks it, and those before it, which the same screen shows; the quotation stops
 * showing it in bold.
 */
export async function markMailRead(
  connection: DatabaseConnection,
  quotationId: string,
  mailId: string,
): Promise<boolean> {
  const row = await readQuotationMail(connection, quotationId, mailId);
  if (row.direction !== 'in') return false;
  // A letter of a replaced quotation is read on that quotation.
  const owner = String(row.quotationId);
  let changed = false;
  await connection.transaction(async (tx) => {
    const marked = await tx.query
      .updateTable('quotationMails')
      .set({ readAt: new Date().toISOString() })
      .where('quotationId', '=', owner)
      .where('direction', '=', 'in')
      .where('readAt', 'is', null)
      .where('createdAt', '<=', iso(row.createdAt))
      .execute();
    changed = !!marked.updatedCount;
    if (changed) await summarizeQuotationMails(tx, owner);
  });
  return changed;
}

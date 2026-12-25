import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';

import {
  isUniqueConstraintViolation,
  type DatabaseConnection,
} from '@nocobase/db';
import {
  ImapFlow,
  type FetchMessageObject,
  type MessageStructureObject,
} from 'imapflow';

import { text } from '../accounting/records.js';
import { channelsOf } from '../approval/notify.js';
import type { NoticeOutbox } from '../approval/outbox.js';
import type { AuditService } from '../audit/service.js';
import type { MailInboxConfig } from '../config/mail-inbox.js';
import { QUOTATION } from './documents.js';
import {
  bareId,
  bounceOf,
  headersOf,
  htmlToText,
  idsIn,
  isAutoReply,
  type Bounce,
} from './mail-text.js';
import {
  iso,
  summarizeQuotationMails,
  type MailAttachment,
} from './quotation-mails.js';
import type { CustomerReplyNotice } from './reply-notify.js';
import type { Row } from './shared.js';

/**
 * Reading the customers' answers from the company mailbox (`.agents/rules/sales.md`, "Thư với khách").
 *
 * - The mailbox is only READ: opened read-only, nothing is marked seen, moved or deleted.
 * - A message that does not belong to a letter we sent is neither stored nor logged, not even its subject or address.
 * - One pass: connect, read the headers of at most {@link MAX_HEADERS} new messages, match them with one query,
 *   download the parts of the matched ones only, close. {@link PASS_MS} at most. Attachments are streamed to the disk.
 * - No letter sent in the last {@link WINDOW_DAYS} days: no connection at all.
 * - One process at a time (a lease on `quotationMailbox`); after a failure the next try waits longer, up to 30 minutes.
 */

export interface InboxAccount {
  readonly host: string;
  readonly port: number;
  readonly secure: boolean;
  readonly user: string;
  readonly password: string;
  /** The address customers answer to. */
  readonly address: string;
}

const ADDRESS_IN = /<([^<>\s]+@[^<>\s]+)>|([^\s<>,;"]+@[^\s<>,;"]+)/u;
const addressIn = (value: unknown): string | null => {
  const found = typeof value === 'string' ? ADDRESS_IN.exec(value) : null;
  return found ? (found[1] ?? found[2] ?? null) : null;
};

/** `smtp.x` is read at `imap.x`; a sender whose server does not say where its mail is read gets no reading. */
function imapHostOf(smtp: unknown): string | null {
  if (typeof smtp !== 'string') return null;
  if (smtp === 'smtp.office365.com' || smtp === 'smtp-mail.outlook.com')
    return 'outlook.office365.com';
  return smtp.startsWith('smtp.') ? `imap.${smtp.slice(5)}` : null;
}

type Section = Readonly<Record<string, unknown>>;
const section = (value: unknown): Section | undefined =>
  value && typeof value === 'object' ? (value as Section) : undefined;

/**
 * The account to read: the `mailInbox` keys, else the SMTP sender of the email channel. Null when reading is off or
 * not enough is known.
 */
export function inboxAccount(
  inbox: MailInboxConfig | undefined,
  channel: unknown,
  mailers: unknown,
): InboxAccount | null {
  if (inbox?.enabled === false) return null;
  const sending = section(channel);
  if (!sending) return null;
  const services = section(mailers);
  const name = sending.mailer ?? services?.default;
  // An older inline channel carries its server settings itself.
  const mailer =
    sending.type === 'email' && typeof name === 'string'
      ? section(services?.[name])
      : sending;
  const auth = section(mailer?.auth);
  const host = inbox?.host ?? imapHostOf(mailer?.host);
  const user = inbox?.user ?? auth?.user;
  const password = inbox?.password ?? auth?.pass;
  if (!host || typeof user !== 'string' || typeof password !== 'string')
    return null;
  const address =
    addressIn(inbox?.address) ?? addressIn(mailer?.from) ?? addressIn(user);
  if (!address) return null;
  const secure = inbox?.secure ?? true;
  return {
    host,
    port: inbox?.port ?? (secure ? 993 : 143),
    secure,
    user,
    password,
    address,
  };
}

/** The account, from the application's configuration. */
export function configuredInbox(config: {
  get<T>(key: string): T | undefined;
}): InboxAccount | null {
  const notification =
    config.get<Parameters<typeof channelsOf>[0]>('notification');
  const channel = channelsOf(notification).email;
  return inboxAccount(
    config.get<MailInboxConfig>('mailInbox'),
    channel ? notification?.channels?.[channel] : undefined,
    config.get('mailers'),
  );
}

export interface InboxDeps {
  readonly connection: () => DatabaseConnection;
  readonly account: () => InboxAccount | null;
  readonly disk: () => {
    putStream(key: string, contents: Readable): Promise<unknown>;
  };
  readonly audit: () => AuditService | undefined;
  readonly outbox: () => NoticeOutbox | undefined;
  readonly warn?: (bindings: object, message: string) => void;
  readonly now?: () => number;
}

export type PassOutcome = 'off' | 'idle' | 'busy' | 'done' | 'error';

const WINDOW_DAYS = 60;
const DAY_MS = 86_400_000;
const PASS_MS = 30_000;
const LEASE_MS = 90_000;
const EVERY_MS = 2 * 60_000;
const MAX_WAIT_MS = 30 * 60_000;
const MAX_HEADERS = 200;
/** Passes that stopped at one message before it is left out. */
const SKIP_AFTER = 4;
const MAX_TEXT_BYTES = 256 * 1024;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_MAIL_BYTES = 20 * 1024 * 1024;
const STATE_ID = 'inbox';
const HEADER_NAMES = [
  'references',
  'in-reply-to',
  'auto-submitted',
  'precedence',
  'x-autoreply',
  'x-autorespond',
  'content-type',
];

interface State {
  readonly uidValidity: string | null;
  readonly lastUid: number;
  readonly failures: number;
  readonly error: string | null;
}

/** What one new message says of itself, before anything of it is downloaded. */
interface Head {
  readonly uid: number;
  readonly messageId: string;
  readonly refs: readonly string[];
  readonly subject: string;
  readonly from: string;
  readonly fromName: string | null;
  readonly date: Date;
  readonly auto: boolean;
  readonly report: boolean;
  readonly structure: MessageStructureObject;
}

/** A letter of ours an incoming message may belong to. */
interface Sent {
  readonly id: string;
  readonly quotationId: string;
  readonly messageId: string | null;
  readonly toAddress: string;
  /** The staff address the answer also goes to, when the letter named one. */
  readonly replyTo: string | null;
  readonly senderId: string | null;
  readonly senderName: string | null;
  readonly number: string;
  readonly ownerId: string | null;
  readonly customerName: string | null;
  readonly status: string;
}

async function stateOfMailbox(connection: DatabaseConnection): Promise<void> {
  const held = await connection.query
    .selectFrom('quotationMailbox')
    .select(['id'])
    .where('id', '=', STATE_ID)
    .executeTakeFirst();
  if (held) return;
  try {
    await connection.query
      .insertInto('quotationMailbox')
      .values({ id: STATE_ID, lastUid: 0, failures: 0 })
      .execute();
  } catch (error) {
    if (!isUniqueConstraintViolation(error)) throw error;
  }
}

/** Takes the lease; null when another process holds it or the wait after a failure is not over. */
async function claim(
  connection: DatabaseConnection,
  now: number,
): Promise<State | null> {
  await stateOfMailbox(connection);
  const at = new Date(now).toISOString();
  const claimed = await connection.query
    .updateTable('quotationMailbox')
    .set({ leaseUntil: new Date(now + LEASE_MS).toISOString() })
    .where('id', '=', STATE_ID)
    .where((eb) =>
      eb.or([eb('leaseUntil', 'is', null), eb('leaseUntil', '<', at)]),
    )
    .where((eb) => eb.or([eb('nextAt', 'is', null), eb('nextAt', '<=', at)]))
    .execute();
  if (!claimed.updatedCount) return null;
  const row = await connection.query
    .selectFrom('quotationMailbox')
    .select(['uidValidity', 'lastUid', 'failures', 'error'])
    .where('id', '=', STATE_ID)
    .executeTakeFirst<Row>();
  return {
    uidValidity: text(row?.uidValidity) ?? null,
    lastUid: Number(row?.lastUid ?? 0),
    failures: Number(row?.failures ?? 0),
    error: text(row?.error) ?? null,
  };
}

const save = (
  connection: DatabaseConnection,
  values: Record<string, unknown>,
) =>
  connection.query
    .updateTable('quotationMailbox')
    .set(values)
    .where('id', '=', STATE_ID)
    .execute();

function headOf(message: FetchMessageObject): Head | null {
  const envelope = message.envelope;
  const structure = message.bodyStructure;
  if (!envelope || !structure) return null;
  const headers = headersOf(message.headers?.toString('utf8') ?? '');
  const from = envelope.from?.[0];
  const address = (from?.address ?? '').toLowerCase();
  const subject = envelope.subject ?? '';
  return {
    uid: message.uid,
    messageId: bareId(envelope.messageId ?? ''),
    refs: [
      ...idsIn(headers.get('in-reply-to') ?? ''),
      ...idsIn(headers.get('references') ?? ''),
    ],
    subject,
    from: address,
    fromName: from?.name || null,
    date: envelope.date ? new Date(envelope.date) : new Date(),
    auto: isAutoReply(headers, subject),
    report:
      /multipart\/report/iu.test(headers.get('content-type') ?? '') ||
      /^(mailer-daemon|postmaster)@/u.test(address),
    structure,
  };
}

const leaves = (node: MessageStructureObject): MessageStructureObject[] =>
  node.childNodes?.length && node.type !== 'message/rfc822'
    ? node.childNodes.flatMap(leaves)
    : [node];
const partOf = (node: MessageStructureObject): string => node.part ?? '1';
const isFile = (node: MessageStructureObject): boolean =>
  node.disposition === 'attachment' ||
  (!node.type.startsWith('text/') &&
    !node.type.startsWith('multipart/') &&
    !node.type.startsWith('message/') &&
    // A picture drawn inside the letter (a logo in a signature) is not a file the customer attached.
    node.disposition !== 'inline');

/** One part as a text, at most {@link MAX_TEXT_BYTES} of it. */
async function partText(
  client: ImapFlow,
  uid: number,
  node: MessageStructureObject,
): Promise<string> {
  const got = await client.download(String(uid), partOf(node), {
    uid: true,
    maxBytes: MAX_TEXT_BYTES,
  });
  if (!got.content) return '';
  const chunks: Buffer[] = [];
  for await (const chunk of got.content) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

async function bodyOf(client: ImapFlow, head: Head): Promise<string> {
  const texts = leaves(head.structure).filter(
    (node) => node.disposition !== 'attachment',
  );
  const plain = texts.find((node) => node.type === 'text/plain');
  if (plain) return (await partText(client, head.uid, plain)).trim();
  const html = texts.find((node) => node.type === 'text/html');
  return html ? htmlToText(await partText(client, head.uid, html)) : '';
}

const safeName = (name: string): string =>
  name
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f/\\]+/gu, '_')
    .slice(-180) || 'file';

/** The customer's files, streamed to the disk; one too large is only named. */
async function filesOf(
  client: ImapFlow,
  deps: InboxDeps,
  head: Head,
  folder: string,
): Promise<MailAttachment[]> {
  const found: MailAttachment[] = [];
  let total = 0;
  for (const node of leaves(head.structure).filter(isFile)) {
    const name = safeName(
      node.dispositionParameters?.filename ?? node.parameters?.name ?? 'file',
    );
    // The size the server says is that of the encoded part: base64 writes 4 bytes for 3, with line ends.
    const size = Math.round(
      (node.size ?? 0) * (node.encoding === 'base64' ? 0.73 : 1),
    );
    const fits = size <= MAX_FILE_BYTES && total + size <= MAX_MAIL_BYTES;
    let key: string | null = null;
    if (fits) {
      const got = await client.download(String(head.uid), partOf(node), {
        uid: true,
      });
      if (got.content) {
        key = `${folder}/${found.length}`;
        await deps.disk().putStream(key, Readable.from(got.content));
        total += size;
      }
    }
    found.push({ name, size, key, contentType: node.type });
  }
  return found;
}

/** The report of a letter that did not arrive: who it was for, why, and the ids it names. */
async function reportOf(
  client: ImapFlow,
  head: Head,
): Promise<{ bounce: Bounce; refs: string[] } | null> {
  const parts = leaves(head.structure);
  const status = parts.find((node) => node.type === 'message/delivery-status');
  if (!status) return null;
  const bounce = bounceOf(await partText(client, head.uid, status));
  if (!bounce) return null;
  // The letter that came back, or its headers, when the report carries it.
  const original = parts.find(
    (node) =>
      node.type === 'message/rfc822' || node.type === 'text/rfc822-headers',
  );
  const id = original
    ? headersOf(
        (await partText(client, head.uid, original)).split(/\r?\n\r?\n/u)[0] ??
          '',
      ).get('message-id')
    : undefined;
  return { bounce, refs: [...head.refs, ...(id ? [bareId(id)] : [])] };
}

/** The letters the new messages may belong to, in one query. */
async function sentLetters(
  connection: DatabaseConnection,
  refs: readonly string[],
  since: string,
): Promise<Sent[]> {
  return (await connection.query
    .selectFrom('quotationMails')
    .innerJoin('quotations', 'quotations.id', 'quotationMails.quotationId')
    .select([
      'quotationMails.id',
      'quotationMails.quotationId',
      'quotationMails.messageId',
      'quotationMails.toAddress',
      'quotationMails.replyTo',
      'quotationMails.senderId',
      'quotationMails.senderName',
      'quotationMails.status',
      'quotations.number',
      'quotations.ownerId',
      'quotations.customerName',
    ])
    .where('quotationMails.direction', '=', 'out')
    .where((eb) =>
      eb.or([
        eb('quotationMails.sentAt', '>=', since),
        ...(refs.length
          ? [eb('quotationMails.messageId', 'in', [...refs])]
          : []),
      ]),
    )
    .orderBy('quotationMails.createdAt', 'desc')
    .execute()) as unknown as Sent[];
}

const names = (subject: string, number: string): boolean => {
  const at = subject.toUpperCase().indexOf(number.toUpperCase());
  return (
    at >= 0 &&
    !/[0-9A-Z]/u.test(subject.toUpperCase()[at + number.length] ?? '')
  );
};

/** The letter an answer answers: by the ids it names, else by the quotation's number from an address that got it. */
function answered(head: Head, letters: readonly Sent[]): Sent | undefined {
  return (
    // The letter it answers first (`In-Reply-To` leads `refs`), else the newest of ours in the thread.
    letters.find((letter) => letter.messageId === head.refs[0]) ??
    letters.find(
      (letter) => !!letter.messageId && head.refs.includes(letter.messageId),
    ) ??
    letters.find(
      (letter) =>
        letter.toAddress.toLowerCase() === head.from &&
        !!letter.number &&
        names(head.subject, letter.number),
    )
  );
}

const noticeOf = (
  letter: Sent,
  event: CustomerReplyNotice['event'],
  mailId: string,
): CustomerReplyNotice => ({
  key: `customer-reply:${event}:${mailId}`,
  event,
  userId: letter.senderId ?? '',
  ownerId: letter.ownerId,
  quotationId: letter.quotationId,
  number: letter.number,
  customer: letter.customerName ?? '',
  mailId,
});

async function keepAnswer(
  client: ImapFlow,
  deps: InboxDeps,
  account: InboxAccount,
  head: Head,
  letter: Sent,
  messageId: string,
): Promise<void> {
  const held = await deps
    .connection()
    .query.selectFrom('quotationMails')
    .select(['id'])
    .where('direction', '=', 'in')
    .where('messageId', '=', messageId)
    .executeTakeFirst();
  if (held) return;
  const id = randomUUID();
  const body = await bodyOf(client, head);
  const files = await filesOf(
    client,
    deps,
    head,
    `sales-quotation/${letter.quotationId}/in/${id}`,
  );
  const now = deps.now?.() ?? Date.now();
  // A wrong clock of the sender never puts an answer in the future.
  const at = new Date(
    Number.isNaN(head.date.getTime())
      ? now
      : Math.min(head.date.getTime(), now),
  ).toISOString();
  try {
    await deps.connection().transaction(async (tx) => {
      await tx.query
        .insertInto('quotationMails')
        .values({
          id,
          quotationId: letter.quotationId,
          direction: 'in',
          status: head.auto ? 'auto' : 'received',
          senderId: letter.senderId,
          senderName: letter.senderName,
          replyTo: letter.replyTo,
          fromAddress: head.from,
          fromName: head.fromName,
          toAddress: account.address,
          subject: head.subject,
          body,
          attachments: files.length ? JSON.stringify(files) : null,
          messageId,
          createdAt: at,
          sentAt: at,
        })
        .execute();
      if (head.auto) return;
      await summarizeQuotationMails(tx, letter.quotationId);
      await deps.audit()?.record(tx, {
        category: 'data',
        action: 'record.emailReceived',
        actor: { type: 'system', name: head.fromName ?? head.from },
        source: 'system',
        objectType: QUOTATION,
        objectId: letter.quotationId,
        objectLabel: letter.number,
        changes: { details: { from: head.fromName ?? head.from, mailId: id } },
      });
      await deps
        .outbox()
        ?.write(tx, 'customerReply', `quotation:${letter.quotationId}`, [
          noticeOf(letter, 'reply', id),
        ]);
    });
  } catch (error) {
    if (!isUniqueConstraintViolation(error)) throw error;
  }
}

async function keepBounce(
  deps: InboxDeps,
  letter: Sent,
  bounce: Bounce,
): Promise<void> {
  await deps.connection().transaction(async (tx) => {
    const row = await tx.query
      .selectFrom('quotationMails')
      .select(['status'])
      .where('id', '=', letter.id)
      .executeTakeFirst<Row>();
    // Only once: a letter already marked stays marked, and nobody is told twice.
    if (row?.status !== 'sent') return;
    await tx.query
      .updateTable('quotationMails')
      .set({ status: 'failed', errorCode: bounce.error })
      .where('id', '=', letter.id)
      .execute();
    await summarizeQuotationMails(tx, letter.quotationId);
    await deps
      .outbox()
      ?.write(tx, 'customerReply', `quotation:${letter.quotationId}`, [
        noticeOf(letter, 'bounce', letter.id),
      ]);
  });
}

/** Reads what arrived since the last pass. */
async function readNew(
  client: ImapFlow,
  deps: InboxDeps,
  account: InboxAccount,
  state: State,
  earliest: Date,
): Promise<void> {
  const box = await client.mailboxOpen('INBOX', { readOnly: true });
  const validity = String(box.uidValidity);
  const known = validity === state.uidValidity;
  const last = known ? state.lastUid : 0;
  if (known && box.uidNext - 1 <= last) return;
  const found = await client.search(
    known ? { uid: `${last + 1}:*` } : { since: earliest },
    { uid: true },
  );
  // `n:*` answers the newest message even when it is older than n.
  const uids = (found || [])
    .filter((uid) => uid > last)
    .sort((a, b) => a - b)
    .slice(0, MAX_HEADERS);
  if (!uids.length) {
    await save(deps.connection(), {
      uidValidity: validity,
      lastUid: Math.max(last, box.uidNext - 1),
    });
    return;
  }
  const messages = await client.fetchAll(
    uids,
    { uid: true, envelope: true, bodyStructure: true, headers: HEADER_NAMES },
    { uid: true },
  );
  const heads = messages
    .map(headOf)
    .filter((head): head is Head => !!head)
    .sort((a, b) => a.uid - b.uid);
  const letters = await sentLetters(
    deps.connection(),
    [...new Set(heads.flatMap((head) => head.refs))],
    earliest.toISOString(),
  );
  const keep = async (head: Head): Promise<void> => {
    if (head.report) {
      const report = await reportOf(client, head);
      const letter =
        report &&
        (letters.find(
          (one) => !!one.messageId && report.refs.includes(one.messageId),
        ) ??
          letters.find(
            (one) =>
              one.status === 'sent' &&
              one.toAddress.toLowerCase() ===
                report.bounce.recipient.toLowerCase(),
          ));
      if (report && letter) await keepBounce(deps, letter, report.bounce);
    } else if (head.from !== account.address.toLowerCase()) {
      const letter = answered(head, letters);
      if (letter)
        await keepAnswer(
          client,
          deps,
          account,
          head,
          letter,
          head.messageId || `${validity}.${head.uid}@inbox`,
        );
    }
  };
  for (const head of heads) {
    try {
      await keep(head);
    } catch (error) {
      // The message the last passes all stopped at is left out, or it would hold back every answer after it.
      if (head !== heads[0] || state.failures < SKIP_AFTER) throw error;
      deps.warn?.({ uid: head.uid }, 'company mailbox: message left out');
    }
    // After each one, so a lost connection resumes where it stopped.
    await save(deps.connection(), {
      uidValidity: validity,
      lastUid: head.uid,
    });
    if (!client.usable) return;
  }
  await save(deps.connection(), {
    uidValidity: validity,
    lastUid: uids[uids.length - 1],
  });
}

/** One pass over the mailbox. */
export async function runInboxPass(deps: InboxDeps): Promise<PassOutcome> {
  const account = deps.account();
  if (!account) return 'off';
  const connection = deps.connection();
  const now = deps.now?.() ?? Date.now();
  const since = new Date(now - WINDOW_DAYS * DAY_MS).toISOString();
  const first = await connection.query
    .selectFrom('quotationMails')
    .select(['sentAt'])
    .where('direction', '=', 'out')
    .where('sentAt', '>=', since)
    .orderBy('quotationMails.sentAt', 'asc')
    .limit(1)
    .executeTakeFirst<Row>();
  if (!first) return 'idle';
  const state = await claim(connection, now);
  if (!state) return 'busy';
  const client = new ImapFlow({
    host: account.host,
    port: account.port,
    secure: account.secure,
    auth: { user: account.user, pass: account.password },
    // Nothing of a message reaches the log.
    logger: false,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: PASS_MS,
  });
  client.on('error', () => undefined);
  const timer = setTimeout(() => client.close(), PASS_MS);
  try {
    await client.connect();
    await readNew(client, deps, account, state, new Date(iso(first.sentAt)));
    if (client.usable) await client.logout();
    await save(connection, {
      failures: 0,
      error: null,
      nextAt: null,
      leaseUntil: null,
      lastRunAt: new Date().toISOString(),
    });
    return 'done';
  } catch (error) {
    const failures = state.failures + 1;
    const wait = Math.min(EVERY_MS * 2 ** failures, MAX_WAIT_MS);
    const password = !!(error as { authenticationFailed?: boolean })
      .authenticationFailed;
    deps.warn?.(
      { error: (error as Error).message, failures },
      'company mailbox not read',
    );
    await save(connection, {
      failures,
      error: password ? 'password' : 'connection',
      nextAt: new Date(now + wait).toISOString(),
      leaseUntil: null,
      lastRunAt: new Date().toISOString(),
    });
    return 'error';
  } finally {
    clearTimeout(timer);
    client.close();
  }
}

import { randomUUID } from 'node:crypto';

import type { UserAdministrationService } from '@nocobase/app-plugin-authentication/server';
import type { AppAuthorization } from '@nocobase/app-plugin-authorization/server';
import {
  executeIdempotentMutation,
  mutationDigest,
  mutationReceiptCollection,
} from '@nocobase/app-server/router';
import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import type { NoticeOutbox } from '../approval/outbox.js';
import type { AuditService } from '../audit/service.js';
import { fromTokens, toTokens } from '../documents/registry.js';
import type {
  DocumentCaller,
  DocumentRecord,
  DocumentService,
} from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import {
  MAX_COMMENT_FILES,
  type CommentFileCounts,
  type CommentFileService,
  type CommentFileView,
} from './comment-files.js';
import {
  recordPath,
  type MentionNotice,
  type MentionNotifier,
} from './notify.js';

/**
 * Comments on a record (record-page.md, "Bình luận"; build-plan.md, phase 11), in `recordComments`. Anyone who may
 * view a record may read and write its comments: a comment is a conversation about what the person already sees, so
 * it needs no action of its own on the role page. Only the author deletes a comment, softly. A person named with @
 * is told after the commit when they may view the record too; nobody else learns that the record exists.
 */
export const COMMENTS_TABLE = 'recordComments';
export const MAX_COMMENT_LENGTH = 4000;
export const MAX_MENTIONS = 20;
export const MAX_COMMENT_PAGE = 50;
/** The @ box checks this many matches per keystroke and offers at most the second number of them. */
export const MENTION_CANDIDATES = 20;
export const MENTION_SUGGESTIONS = 8;
/** At most this many matches are scanned, MENTION_CANDIDATES at a time, until enough people who may view are found. */
export const MENTION_SCAN = 200;
/** "Back to this comment" reads from the newest down to it: at most this many in one answer. */
export const MAX_THROUGH = 1000;
/** The words of a quoted comment shown above its reply. */
const EXCERPT = 120;

export type RecordCommentErrorReason =
  | 'COMMENT_NOT_FOUND'
  | 'NOT_COMMENT_AUTHOR'
  | 'MENTION_NOT_FOUND'
  | 'INVALID_CURSOR'
  | 'EMPTY_COMMENT'
  | 'FILE_NOT_PENDING'
  | 'TOO_MANY_FILES'
  | 'REPLY_NOT_FOUND';

export class RecordCommentError extends Error {
  constructor(
    readonly reason: RecordCommentErrorReason,
    message: string,
    readonly field?: string,
  ) {
    super(message);
    this.name = 'RecordCommentError';
  }
}

export interface RecordComment {
  readonly id: string;
  readonly author: { readonly id: string; readonly name: string };
  readonly body: string;
  readonly mentions: readonly { readonly id: string; readonly name: string }[];
  readonly createdAt: string;
  readonly updatedAt: string;
  /** When the author last changed it ("đã sửa"); null when never. */
  readonly editedAt: string | null;
  /** Written by the caller: the page offers Sửa and Xoá. */
  readonly mine: boolean;
  readonly files: readonly CommentFileView[];
  /** The comment this one answers; `deleted` when it has been deleted since. */
  readonly replyTo: {
    readonly id: string;
    readonly author: string;
    readonly excerpt: string;
    readonly deleted: boolean;
  } | null;
}

/** What a person picker tied to one record answers: who may be chosen, and whether some matches were left out. */
export interface PersonSuggestions {
  readonly people: { id: string; name: string; detail?: string }[];
  readonly hiddenMatches: boolean;
}

export interface RecordCommentPage {
  readonly items: readonly RecordComment[];
  readonly nextCursor: string | null;
  /** The record's comments, its pictures and videos, its other files: the chips of the tab (first page only). */
  readonly counts?: { readonly all: number } & CommentFileCounts;
}

interface CommentRow {
  readonly id: string;
  readonly authorId: string;
  readonly body: string;
  readonly mentions: string | null;
  readonly createdAt: Date | string;
  readonly updatedAt: Date | string;
  readonly editedAt: Date | string | null;
  readonly replyToId: string | null;
}

const COMMENT_COLUMNS = [
  'id',
  'authorId',
  'body',
  'mentions',
  'createdAt',
  'updatedAt',
  'editedAt',
  'replyToId',
] as const;

const iso = (value: Date | string) => new Date(value).toISOString();

function encodeCursor(row: { createdAt: Date | string; id: string }): string {
  return Buffer.from(JSON.stringify([iso(row.createdAt), row.id])).toString(
    'base64url',
  );
}

function decodeCursor(cursor: string): { createdAt: Date; id: string } {
  try {
    const [time, id] = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    ) as unknown[];
    const createdAt = new Date(String(time));
    if (typeof id === 'string' && id && !Number.isNaN(createdAt.getTime()))
      return { createdAt, id };
  } catch {
    // Answered below.
  }
  throw new RecordCommentError(
    'INVALID_CURSOR',
    'The cursor is not one this list gave.',
    'cursor',
  );
}

/** The number of a document, the code of a catalog record: how the audit trail and the notices name it. */
export function recordLabel(record: DocumentRecord): string | undefined {
  for (const name of ['number', 'code'])
    if (typeof record[name] === 'string' && record[name]) return record[name];
  return undefined;
}

export interface RecordCommentDependencies {
  readonly database: DatabaseManager;
  readonly documents: () => DocumentService;
  readonly authz: () => AppAuthorization;
  readonly users: () => UserAdministrationService | undefined;
  readonly audit: () => AuditService | undefined;
  readonly notifier: MentionNotifier;
  /** Scopes operation keys the way the standard writes do (server/providers/submission.ts). */
  readonly appName: string;
  /**
   * Where the mention notices wait for their job, written with the comment (perf-background.md, B1); without it they
   * are sent after the commit.
   */
  readonly outbox?: () => NoticeOutbox | undefined;
  readonly files: () => CommentFileService;
  /** Says a record's comments changed, after the commit, so open pages read them again. */
  readonly changed?: (type: string, recordId: string) => void;
}

/** The text of a stored role title; nothing for a translation key. */
function plainTitle(title: unknown): string | undefined {
  if (typeof title !== 'string') return undefined;
  if (title.startsWith('{')) return undefined;
  if (!title.startsWith('"')) return title || undefined;
  const parsed: unknown = JSON.parse(title);
  return typeof parsed === 'string' && parsed ? parsed : undefined;
}

export class RecordCommentService {
  constructor(private readonly deps: RecordCommentDependencies) {}

  get notifier(): MentionNotifier {
    return this.deps.notifier;
  }

  /** The comments not deleted: one indexed count, for the page's heading. */
  async count(type: string, recordId: string): Promise<number> {
    const row = await this.deps.database
      .connection()
      .query.selectFrom(COMMENTS_TABLE)
      .select((eb) => [eb.fn.countAll().as('count')])
      .where('type', '=', type)
      .where('recordId', '=', recordId)
      .where('deletedAt', 'is', null)
      .executeTakeFirst<{ count: number | string }>();
    return Number(row?.count ?? 0);
  }

  /**
   * The comments not deleted of each record, for the rows of a list: one grouped read for the whole page. Records with
   * none are absent. At most 200 ids (a list page).
   */
  async counts(
    type: string,
    recordIds: readonly string[],
  ): Promise<Record<string, number>> {
    const ids = [...new Set(recordIds)].slice(0, 200);
    if (!ids.length) return {};
    const rows = await this.deps.database
      .connection()
      .query.selectFrom(COMMENTS_TABLE)
      .select((eb) => ['recordId', eb.fn.countAll().as('count')])
      .where('type', '=', type)
      .where('recordId', 'in', ids)
      .where('deletedAt', 'is', null)
      .groupBy('recordId')
      .execute<{ recordId: string; count: number | string }>();
    return Object.fromEntries(
      rows.map((row) => [String(row.recordId), Number(row.count)]),
    );
  }

  /**
   * Newest first, `limit` at a time; pass `nextCursor` back as `cursor`. `through` reads from the newest down to that
   * comment in one answer (going back to a quoted comment or a notice's link). 404 outside the view scope.
   */
  async list(
    caller: DocumentCaller,
    type: string,
    recordId: string,
    input: {
      readonly cursor?: string;
      readonly limit?: number;
      readonly through?: string;
    } = {},
  ): Promise<RecordCommentPage> {
    await this.deps.documents().get(caller, type, recordId);
    const connection = this.deps.database.connection();
    let limit = Math.min(Math.max(input.limit ?? 20, 1), MAX_COMMENT_PAGE);
    if (input.through && !input.cursor) {
      const target = await connection.query
        .selectFrom(COMMENTS_TABLE)
        .select(['createdAt'])
        .where('id', '=', input.through)
        .where('type', '=', type)
        .where('recordId', '=', recordId)
        .executeTakeFirst<{ createdAt: Date | string }>();
      if (target) {
        const newer = await connection.query
          .selectFrom(COMMENTS_TABLE)
          .select((eb) => [eb.fn.countAll().as('n')])
          .where('type', '=', type)
          .where('recordId', '=', recordId)
          .where('deletedAt', 'is', null)
          .where('createdAt', '>=', new Date(target.createdAt))
          .executeTakeFirst<{ n: number | string }>();
        limit = Math.min(Math.max(limit, Number(newer?.n ?? 0)), MAX_THROUGH);
      }
    }
    let query = connection.query
      .selectFrom(COMMENTS_TABLE)
      .select([...COMMENT_COLUMNS])
      .where('type', '=', type)
      .where('recordId', '=', recordId)
      .where('deletedAt', 'is', null)
      .orderBy('createdAt', 'desc')
      .orderBy('id', 'desc')
      .limit(limit + 1);
    if (input.cursor) {
      const after = decodeCursor(input.cursor);
      query = query.where((eb) =>
        eb.or([
          eb('createdAt', '<', after.createdAt),
          eb.and([
            eb('createdAt', '=', after.createdAt),
            eb('id', '<', after.id),
          ]),
        ]),
      );
    }
    const rows = await query.execute<CommentRow>();
    const page = rows.slice(0, limit);
    const items = await this.views(type, recordId, page, caller.userId);
    const counts = input.cursor
      ? undefined
      : {
          all: await this.count(type, recordId),
          ...(await this.deps.files().counts(type, recordId)),
        };
    return {
      items,
      nextCursor:
        rows.length > limit && page.length
          ? encodeCursor(page[page.length - 1])
          : null,
      ...(counts ? { counts } : {}),
    };
  }

  /** The comments of one page: one read each for the names, the files and the quoted comments. */
  private async views(
    type: string,
    recordId: string,
    page: readonly CommentRow[],
    viewerId: string,
  ): Promise<RecordComment[]> {
    const quotedIds = [
      ...new Set(page.flatMap((row) => (row.replyToId ? [row.replyToId] : []))),
    ];
    const quoted = quotedIds.length
      ? await this.deps.database
          .connection()
          .query.selectFrom(COMMENTS_TABLE)
          .select(['id', 'authorId', 'body', 'deletedAt'])
          .where('id', 'in', quotedIds)
          .execute<{
            id: string;
            authorId: string;
            body: string;
            deletedAt: Date | string | null;
          }>()
      : [];
    const names = await this.names([
      ...page.flatMap((row) => [row.authorId, ...fromTokens(row.mentions)]),
      ...quoted.map((row) => row.authorId),
    ]);
    const files = await this.deps.files().ofComments(
      type,
      recordId,
      page.map((row) => row.id),
    );
    // A quoted comment with no words is named by its first file.
    const silent = quoted
      .filter((row) => !row.deletedAt && !row.body)
      .map((row) => row.id);
    const quotedFiles = await this.deps.files().ofComments(type, recordId, silent);
    const quotes = new Map(
      quoted.map((row) => [
        row.id,
        {
          id: row.id,
          author: names.get(row.authorId) ?? '',
          excerpt: row.deletedAt
            ? ''
            : (row.body || quotedFiles.get(row.id)?.[0]?.filename || '')
                .replace(/\s+/gu, ' ')
                .slice(0, EXCERPT),
          deleted: Boolean(row.deletedAt),
        },
      ]),
    );
    return page.map((row) => ({
      ...this.view(row, names, viewerId),
      files: files.get(row.id) ?? [],
      replyTo: row.replyToId ? (quotes.get(row.replyToId) ?? null) : null,
    }));
  }

  /**
   * Writes a comment under the caller's operation key: the comment, the files it takes and its audit row in one
   * transaction with the receipt, so a retried click answers the first comment again (`replayed`) instead of writing a
   * second one. The people named and the person answered are told by notices written with the comment and sent in a job
   * after the commit, only on the first execution.
   */
  async create(
    caller: DocumentCaller,
    type: string,
    recordId: string,
    input: {
      readonly body: string;
      readonly mentions?: readonly string[];
      readonly fileIds?: readonly string[];
      readonly replyToId?: string;
    },
    operationKey: string,
  ): Promise<{ comment: RecordComment; replayed: boolean }> {
    const documents = this.deps.documents();
    // The view scope first (404 and the denied row outside it), then the input, then the write.
    const record = await documents.get(caller, type, recordId);
    const body = input.body.trim();
    const fileIds = [...new Set(input.fileIds ?? [])];
    if (!body && !fileIds.length)
      throw new RecordCommentError(
        'EMPTY_COMMENT',
        'A comment holds words or a file.',
        'body',
      );
    if (fileIds.length > MAX_COMMENT_FILES)
      throw new RecordCommentError(
        'TOO_MANY_FILES',
        `A comment holds at most ${MAX_COMMENT_FILES} files.`,
        'fileIds',
      );
    const mentionIds = [...new Set(input.mentions ?? [])].sort();
    await this.assertPeople(mentionIds);
    const connection = this.deps.database.connection();
    const replyTo = input.replyToId
      ? await connection.query
          .selectFrom(COMMENTS_TABLE)
          .select(['id', 'authorId'])
          .where('id', '=', input.replyToId)
          .where('type', '=', type)
          .where('recordId', '=', recordId)
          .where('deletedAt', 'is', null)
          .executeTakeFirst<{ id: string; authorId: string }>()
      : undefined;
    if (input.replyToId && !replyTo)
      throw new RecordCommentError(
        'REPLY_NOT_FOUND',
        'The comment answered is gone.',
        'replyToId',
      );
    const label = recordLabel(record);
    const principal = `${this.deps.appName}:${caller.userId}`;
    const operation = `recordComments.create:${type}:${recordId}`;
    // Who is told, judged before the transaction: on SQLite it holds the only connection. A retry finds its receipt
    // first (one indexed read) and judges nobody: it tells nobody either.
    const retry = await connection.query
      .selectFrom(mutationReceiptCollection)
      .select(['id'])
      .where('id', '=', mutationDigest([principal, operation, operationKey]))
      .executeTakeFirst();
    const told = retry
      ? undefined
      : await this.mentionTargets(caller, type, recordId, [
          ...new Set([
            ...mentionIds,
            ...(replyTo ? [replyTo.authorId] : []),
          ]),
        ]);
    const author = (await this.names([caller.userId])).get(caller.userId) ?? '';
    const outbox = this.deps.outbox?.();
    const id = randomUUID();
    const result = await executeIdempotentMutation<{ id: string }>({
      connection,
      key: operationKey,
      principal,
      operation,
      input: {
        body,
        mentions: mentionIds,
        files: fileIds,
        replyTo: input.replyToId ?? null,
      },
      // The view scope was checked above, for the first attempt and for a replay alike.
      authorize: () => undefined,
      // A replayed comment is one on the record the caller may still view, written by the caller.
      authorizeReplay: () => undefined,
      execute: async (tx: DatabaseConnection) => {
        const now = new Date();
        await tx.query
          .insertInto(COMMENTS_TABLE)
          .values({
            id,
            type,
            recordId,
            authorId: caller.userId,
            body,
            mentions: mentionIds.length ? toTokens(mentionIds) : null,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
            editedAt: null,
            replyToId: replyTo?.id ?? null,
          })
          .execute();
        if (
          !(await this.deps
            .files()
            .take(tx, caller, type, recordId, id, fileIds))
        )
          throw new RecordCommentError(
            'FILE_NOT_PENDING',
            'A file is no longer waiting to be sent; upload it again.',
            'fileIds',
          );
        // The comment's id, never its text: the audit trail outlives a deleted comment.
        await this.deps.audit()?.record(tx, {
          category: 'data',
          action: 'record.comment',
          objectType: type,
          objectId: recordId,
          ...(label ? { objectLabel: label } : {}),
          changes: {
            details: { commentId: id, mentions: mentionIds.length },
          },
        });
        if (outbox && told)
          await outbox.write(
            tx,
            'comment',
            `comment:${id}`,
            this.mentionNotices(told, type, recordId, label, {
              id,
              author,
              replyToUserId: replyTo?.authorId,
              mentionIds,
            }),
          );
        return { id };
      },
    });
    if (!result.replayed && !outbox && told)
      await this.deps.notifier.deliver(
        this.mentionNotices(told, type, recordId, label, {
          id: result.data.id,
          author,
          replyToUserId: replyTo?.authorId,
          mentionIds,
        }),
      );
    if (!result.replayed) this.deps.changed?.(type, recordId);
    return {
      comment: await this.one(caller, type, recordId, result.data.id),
      replayed: result.replayed,
    };
  }

  /** One comment as the page shows it; 404 when it is gone. */
  private async one(
    caller: DocumentCaller,
    type: string,
    recordId: string,
    commentId: string,
  ): Promise<RecordComment> {
    const row = await this.own(type, recordId, commentId);
    return (await this.views(type, recordId, [row], caller.userId))[0];
  }

  private async own(
    type: string,
    recordId: string,
    commentId: string,
  ): Promise<CommentRow> {
    const row = await this.deps.database
      .connection()
      .query.selectFrom(COMMENTS_TABLE)
      .select([...COMMENT_COLUMNS])
      .where('id', '=', commentId)
      .where('type', '=', type)
      .where('recordId', '=', recordId)
      .where('deletedAt', 'is', null)
      .executeTakeFirst<CommentRow>();
    if (!row)
      throw new RecordCommentError(
        'COMMENT_NOT_FOUND',
        `Comment ${commentId} was not found.`,
      );
    return row;
  }

  private async assertPeople(ids: readonly string[]): Promise<void> {
    const people = await this.people(ids);
    const missing = ids.filter((id) => !people.has(id));
    if (missing.length)
      throw new RecordCommentError(
        'MENTION_NOT_FOUND',
        `No enabled person ${missing.join(', ')}.`,
        'mentions',
      );
  }

  /**
   * Sửa: the author only. The words and the people named change, and files may be taken off (`keepFileIds`); only the
   * people newly named are told. The audit row says the comment was edited, never what it says.
   */
  async edit(
    caller: DocumentCaller,
    type: string,
    recordId: string,
    commentId: string,
    input: {
      readonly body: string;
      readonly mentions?: readonly string[];
      readonly keepFileIds?: readonly string[];
    },
  ): Promise<RecordComment> {
    const record = await this.deps.documents().get(caller, type, recordId);
    const row = await this.own(type, recordId, commentId);
    if (row.authorId !== caller.userId)
      throw new RecordCommentError(
        'NOT_COMMENT_AUTHOR',
        'Only the author changes a comment.',
      );
    const body = input.body.trim();
    const mentionIds = [...new Set(input.mentions ?? [])].sort();
    await this.assertPeople(mentionIds);
    const current =
      (await this.deps.files().ofComments(type, recordId, [commentId])).get(
        commentId,
      ) ?? [];
    const keep = input.keepFileIds
      ? current
          .map((file) => file.id)
          .filter((id) => input.keepFileIds!.includes(id))
      : current.map((file) => file.id);
    if (!body && !keep.length)
      throw new RecordCommentError(
        'EMPTY_COMMENT',
        'A comment holds words or a file.',
        'body',
      );
    const before = new Set(fromTokens(row.mentions));
    const fresh = mentionIds.filter((id) => !before.has(id));
    const told = fresh.length
      ? await this.mentionTargets(caller, type, recordId, fresh)
      : undefined;
    const author = (await this.names([caller.userId])).get(caller.userId) ?? '';
    const label = recordLabel(record);
    const outbox = this.deps.outbox?.();
    const notices = () =>
      this.mentionNotices(told!, type, recordId, label, {
        id: commentId,
        author,
        mentionIds,
      });
    await this.deps.database.connection().transaction(async (tx) => {
      const now = new Date();
      await tx.query
        .updateTable(COMMENTS_TABLE)
        .set({
          body,
          mentions: mentionIds.length ? toTokens(mentionIds) : null,
          updatedAt: now,
          editedAt: now,
        })
        .where('id', '=', commentId)
        .where('deletedAt', 'is', null)
        .execute();
      await this.deps.files().removeOfComment(tx, commentId, keep);
      await this.deps.audit()?.record(tx, {
        category: 'data',
        action: 'record.commentEdit',
        objectType: type,
        objectId: recordId,
        ...(label ? { objectLabel: label } : {}),
        changes: { details: { commentId } },
      });
      if (outbox && told)
        await outbox.write(
          tx,
          'comment',
          // A scope of its own per edit: the first comment's notices are already sent.
          `comment:${commentId}:edit:${now.getTime()}`,
          notices(),
        );
    });
    if (!outbox && told) await this.deps.notifier.deliver(notices());
    this.deps.changed?.(type, recordId);
    return this.one(caller, type, recordId, commentId);
  }

  /** Xoá: the author only (403 otherwise), softly, with the comment's files; the audit row keeps the comment's id. */
  async remove(
    caller: DocumentCaller,
    type: string,
    recordId: string,
    commentId: string,
  ): Promise<void> {
    const record = await this.deps.documents().get(caller, type, recordId);
    const row = await this.own(type, recordId, commentId);
    if (row.authorId !== caller.userId)
      throw new RecordCommentError(
        'NOT_COMMENT_AUTHOR',
        'Only the author deletes a comment.',
      );
    const label = recordLabel(record);
    await this.deps.database.connection().transaction(async (tx) => {
      const now = new Date();
      await tx.query
        .updateTable(COMMENTS_TABLE)
        .set({ deletedAt: now, updatedAt: now })
        .where('id', '=', commentId)
        .where('deletedAt', 'is', null)
        .execute();
      await this.deps.files().removeOfComment(tx, commentId);
      await this.deps.audit()?.record(tx, {
        category: 'data',
        action: 'record.commentDelete',
        objectType: type,
        objectId: recordId,
        ...(label ? { objectLabel: label } : {}),
        changes: { details: { commentId } },
      });
    });
    this.deps.changed?.(type, recordId);
  }

  /**
   * Who a new comment's mentions tell: each person named but the author, when that person may view the record, judged
   * with their own roles and automatic sources (no denied row is written for those who may not). Undefined when
   * nobody is told or no channel is configured.
   */
  private async mentionTargets(
    caller: DocumentCaller,
    type: string,
    recordId: string,
    mentionIds: readonly string[],
  ): Promise<
    { readonly userIds: string[]; readonly typeTitle: string } | undefined
  > {
    const notifier = this.deps.notifier;
    const targets = mentionIds.filter((id) => id !== caller.userId);
    if (!targets.length || !notifier.configured) return undefined;
    const documents = this.deps.documents();
    const recipients: string[] = [];
    for (const id of targets)
      if (await this.mayView(id, type, recordId)) recipients.push(id);
    if (!recipients.length) return undefined;
    return {
      userIds: recipients,
      typeTitle: await notifier.typeTitle(documents.type(type).title, type),
    };
  }

  /**
   * Whether this person may view the record, judged with their own roles and automatic sources and without a denied
   * row. The one rule behind both who a mention notice reaches and who the @ suggestions offer.
   */
  async mayView(
    userId: string,
    type: string,
    recordId: string,
  ): Promise<boolean> {
    const context = await this.contextOf(userId);
    return this.deps
      .documents()
      .canView({ authz: context, userId }, type, recordId);
  }

  /** The person's own authorization context: their roles and automatic sources, as the request middleware adds them. */
  private async contextOf(userId: string) {
    const authz = this.deps.authz();
    const principal = { type: 'user', id: userId } as const;
    return authz.for({
      principal,
      subjects: [
        { type: 'authenticated', id: '*' },
        ...(await authz.subjects.resolveFor(principal)),
      ],
    });
  }

  /**
   * The people the @ box offers on this record: those matching what was typed who may view it (the same check as the
   * notice), at most {@link MENTION_SUGGESTIONS}, scanning the matches in batches of {@link MENTION_CANDIDATES} up to
   * {@link MENTION_SCAN} and stopping when enough are found. `hiddenMatches` says someone matched but was left out because they cannot view the record. The caller
   * must view the record (404 otherwise); the author is offered like anyone else.
   */
  async mentionSuggestions(
    caller: DocumentCaller,
    type: string,
    recordId: string,
    search: string,
  ): Promise<PersonSuggestions> {
    await this.deps.documents().get(caller, type, recordId);
    const found = await this.scan(search, (id) =>
      this.mayView(id, type, recordId),
    );
    return { ...found, people: await this.withDetails(found.people) };
  }

  /** The department and the roles of each person suggested, so two of one name are told apart. */
  private async withDetails(
    people: PersonSuggestions['people'],
  ): Promise<PersonSuggestions['people']> {
    if (!people.length) return people;
    const ids = people.map((person) => person.id);
    const query = this.deps.database.connection().query;
    const [memberships, assignments] = await Promise.all([
      query
        .selectFrom('orgMemberships')
        .select(['userId', 'unitId', 'isPrimary'])
        .where('userId', 'in', ids)
        .execute<{ userId: string; unitId: string; isPrimary: unknown }>(),
      query
        .selectFrom('authorizationPermissionSetAssignments')
        .select(['subjectId', 'permissionSetKey'])
        .where('subjectType', '=', 'user')
        .where('subjectId', 'in', ids)
        .execute<{ subjectId: string; permissionSetKey: string }>(),
    ]);
    const unitIds = [...new Set(memberships.map((row) => row.unitId))];
    const keys = [...new Set(assignments.map((row) => row.permissionSetKey))];
    const [units, sets] = await Promise.all([
      unitIds.length
        ? query
            .selectFrom('orgUnits')
            .select(['id', 'title'])
            .where('id', 'in', unitIds)
            .execute<{ id: string; title: string }>()
        : [],
      keys.length
        ? query
            .selectFrom('authorizationPermissionSets')
            .select(['key', 'title'])
            .where('key', 'in', keys)
            .execute<{ key: string; title: unknown }>()
        : [],
    ]);
    const unitTitles = new Map(units.map((unit) => [unit.id, unit.title]));
    // A role somebody named is plain text; the built-in ones are translation keys and say nothing about a person.
    const roleTitles = new Map(
      sets.map((set) => [set.key, plainTitle(set.title)]),
    );
    return people.map((person) => {
      const unit = memberships
        .filter((row) => row.userId === person.id)
        .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))[0];
      const detail = [
        unit ? unitTitles.get(unit.unitId) : undefined,
        ...assignments
          .filter((row) => row.subjectId === person.id)
          .map((row) => roleTitles.get(row.permissionSetKey)),
      ]
        .filter(Boolean)
        .join(', ');
      return detail ? { ...person, detail } : person;
    });
  }

  /**
   * Whether this person would see the record once they own it: they see it now, or one of their roles views the type
   * (the personal scope then follows the owner). Someone with neither never would, so naming them owner hands the
   * record to a person who cannot open it (owner decision 2026-11-25). A necessary test, not a sufficient one: a role
   * limited to a unit may still not reach the record.
   */
  async mayOwn(
    userId: string,
    type: string,
    recordId: string,
  ): Promise<boolean> {
    if (await this.mayView(userId, type, recordId)) return true;
    const documents = this.deps.documents();
    return (
      (await documents.roleScope(
        { authz: await this.contextOf(userId), userId },
        documents.type(type),
        'view',
      )) !== false
    );
  }

  /**
   * Whether one of this person's roles views the type: the test for naming them owner of many records at once, where
   * judging each record would cost a read per record. Stricter than {@link mayOwn}, which also lets in someone who
   * sees one record through approval or assignment.
   */
  async mayOwnType(userId: string, type: string): Promise<boolean> {
    const documents = this.deps.documents();
    return (
      (await documents.roleScope(
        { authz: await this.contextOf(userId), userId },
        documents.type(type),
        'view',
      )) !== false
    );
  }

  /**
   * The people the bulk new-owner picker offers: matches of `search` for whom {@link mayOwnType} holds. The caller must
   * hold `changeOwner` on the type (403 otherwise).
   */
  async ownerSuggestionsForType(
    caller: DocumentCaller,
    type: string,
    search: string,
  ): Promise<PersonSuggestions> {
    const documents = this.deps.documents();
    if (
      (await documents.roleScope(
        caller,
        documents.type(type),
        'changeOwner',
      )) === false
    )
      throw new DocumentError(
        'ACTION_DENIED',
        `You may not change the owner in ${type}.`,
      );
    return this.scan(search, (id) => this.mayOwnType(id, type));
  }

  /** The people the new-owner picker offers: {@link mentionSuggestions}'s scan with {@link mayOwn}. */
  async ownerSuggestions(
    caller: DocumentCaller,
    type: string,
    recordId: string,
    search: string,
  ): Promise<PersonSuggestions> {
    const record = await this.deps.documents().get(caller, type, recordId);
    const found = await this.scan(search, (id) =>
      this.mayOwn(id, type, recordId),
    );
    // Before anything is typed the directory's first names are arbitrary: lead with the two people the box is most
    // likely for, the current owner and the viewer, when each may own it (a name typed afterwards is a plain search).
    if (search.trim()) return found;
    const likely = [
      ...new Set(
        [
          typeof record.ownerId === 'string' ? record.ownerId : null,
          caller.userId,
        ].filter((id): id is string => Boolean(id)),
      ),
    ];
    const enabled = await this.people(likely);
    const names = await this.names(likely);
    const lead: { id: string; name: string }[] = [];
    for (const id of likely) {
      const name = names.get(id);
      if (enabled.has(id) && name && (await this.mayOwn(id, type, recordId)))
        lead.push({ id, name });
    }
    const first = new Set(lead.map((person) => person.id));
    return {
      people: [
        ...lead,
        ...found.people.filter((person) => !first.has(person.id)),
      ].slice(0, MENTION_SUGGESTIONS),
      hiddenMatches: found.hiddenMatches,
    };
  }

  /** Matches of the typed name, checked in batches until enough pass; `hiddenMatches` when some did not. */
  private async scan(
    search: string,
    allowed: (userId: string) => Promise<boolean>,
  ): Promise<PersonSuggestions> {
    const candidates = await this.deps
      .documents()
      .searchPeople(search.trim(), MENTION_SCAN);
    const people: { id: string; name: string }[] = [];
    let hiddenMatches = false;
    // In batches, so a first page of people who cannot view does not hide those who can; stop once enough are found.
    for (
      let at = 0;
      at < candidates.length && people.length < MENTION_SUGGESTIONS;
      at += MENTION_CANDIDATES
    ) {
      const batch = candidates.slice(at, at + MENTION_CANDIDATES);
      const may = await Promise.all(batch.map((person) => allowed(person.id)));
      batch.forEach((person, index) => {
        if (!may[index]) hiddenMatches = true;
        else if (people.length < MENTION_SUGGESTIONS) people.push(person);
      });
    }
    return { people, hiddenMatches };
  }

  /**
   * The notices of one comment, one per person told: a mention, or "answered you" for the person answered and not also
   * named. Never two for one person.
   */
  private mentionNotices(
    told: { readonly userIds: readonly string[]; readonly typeTitle: string },
    type: string,
    recordId: string,
    label: string | undefined,
    comment: {
      readonly id: string;
      readonly author: string;
      readonly replyToUserId?: string;
      readonly mentionIds: readonly string[];
    },
  ): MentionNotice[] {
    return told.userIds.map((userId) => ({
      key: `comment:${comment.id}:mention:${userId}`,
      userId,
      commentId: comment.id,
      variables: {
        type: told.typeTitle,
        number: label ?? '',
        author: comment.author,
        ...(userId === comment.replyToUserId &&
        !comment.mentionIds.includes(userId)
          ? { reply: true }
          : {}),
      },
      path: recordPath(type, recordId, comment.id),
    }));
  }

  /** Enabled people among `ids`, in one read per hundred. */
  async people(ids: readonly string[]): Promise<Set<string>> {
    const found = new Set<string>();
    const users = this.deps.users();
    if (!users || !ids.length) return found;
    for (let at = 0; at < ids.length; at += 100) {
      const batch = ids.slice(at, at + 100);
      const page = await users.list({
        userIds: batch,
        pageSize: batch.length,
        kind: 'person',
      });
      for (const user of page.items) if (!user.disabledAt) found.add(user.id);
    }
    return found;
  }

  /** Names of people and service accounts, disabled ones too: an old comment keeps its author's name. */
  async names(ids: readonly string[]): Promise<Map<string, string>> {
    const names = new Map<string, string>();
    const users = this.deps.users();
    const unique = [...new Set(ids)];
    if (!users || !unique.length) return names;
    for (let at = 0; at < unique.length; at += 100) {
      const batch = unique.slice(at, at + 100);
      const page = await users.list({
        userIds: batch,
        pageSize: batch.length,
        kind: 'all',
      });
      for (const user of page.items) names.set(user.id, user.name);
    }
    return names;
  }

  private view(
    row: CommentRow,
    names: ReadonlyMap<string, string>,
    viewerId: string,
  ): Omit<RecordComment, 'files' | 'replyTo'> {
    return {
      id: row.id,
      author: { id: row.authorId, name: names.get(row.authorId) ?? '' },
      body: row.body,
      mentions: fromTokens(row.mentions).map((id) => ({
        id,
        name: names.get(id) ?? '',
      })),
      createdAt: iso(row.createdAt),
      updatedAt: iso(row.updatedAt),
      editedAt: row.editedAt ? iso(row.editedAt) : null,
      mine: row.authorId === viewerId,
    };
  }
}

export const recordCommentServiceToken: ServiceToken<RecordCommentService> =
  createServiceToken<RecordCommentService>('erp2.recordComments');

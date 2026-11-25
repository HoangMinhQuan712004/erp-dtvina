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

export type RecordCommentErrorReason =
  | 'COMMENT_NOT_FOUND'
  | 'NOT_COMMENT_AUTHOR'
  | 'MENTION_NOT_FOUND'
  | 'INVALID_CURSOR';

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
  /** Written by the caller: the page offers Xoá. */
  readonly mine: boolean;
}

/** What a person picker tied to one record answers: who may be chosen, and whether some matches were left out. */
export interface PersonSuggestions {
  readonly people: { id: string; name: string }[];
  readonly hiddenMatches: boolean;
}

export interface RecordCommentPage {
  readonly items: readonly RecordComment[];
  readonly nextCursor: string | null;
}

interface CommentRow {
  readonly id: string;
  readonly authorId: string;
  readonly body: string;
  readonly mentions: string | null;
  readonly createdAt: Date | string;
  readonly updatedAt: Date | string;
}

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

  /** Newest first, `limit` at a time; pass `nextCursor` back as `cursor`. 404 outside the view scope. */
  async list(
    caller: DocumentCaller,
    type: string,
    recordId: string,
    input: { readonly cursor?: string; readonly limit?: number } = {},
  ): Promise<RecordCommentPage> {
    await this.deps.documents().get(caller, type, recordId);
    const limit = Math.min(Math.max(input.limit ?? 20, 1), MAX_COMMENT_PAGE);
    let query = this.deps.database
      .connection()
      .query.selectFrom(COMMENTS_TABLE)
      .select(['id', 'authorId', 'body', 'mentions', 'createdAt', 'updatedAt'])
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
    const names = await this.names(
      page.flatMap((row) => [row.authorId, ...fromTokens(row.mentions)]),
    );
    return {
      items: page.map((row) => this.view(row, names, caller.userId)),
      nextCursor:
        rows.length > limit && page.length
          ? encodeCursor(page[page.length - 1])
          : null,
    };
  }

  /**
   * Writes a comment under the caller's operation key: the comment and its audit row in one transaction with the
   * receipt, so a retried click answers the first comment again (`replayed`) instead of writing a second one. The
   * people named are told by notices written with the comment and sent in a job after the commit, only on the first
   * execution.
   */
  async create(
    caller: DocumentCaller,
    type: string,
    recordId: string,
    input: { readonly body: string; readonly mentions?: readonly string[] },
    operationKey: string,
  ): Promise<{ comment: RecordComment; replayed: boolean }> {
    const documents = this.deps.documents();
    // The view scope first (404 and the denied row outside it), then the input, then the write.
    const record = await documents.get(caller, type, recordId);
    const body = input.body.trim();
    const mentionIds = [...new Set(input.mentions ?? [])].sort();
    const people = await this.people(mentionIds);
    const missing = mentionIds.filter((id) => !people.has(id));
    if (missing.length)
      throw new RecordCommentError(
        'MENTION_NOT_FOUND',
        `No enabled person ${missing.join(', ')}.`,
        'mentions',
      );
    // Names come before the transaction: on SQLite it holds the only connection.
    const names = await this.names([caller.userId, ...mentionIds]);
    const label = recordLabel(record);
    const connection = this.deps.database.connection();
    const principal = `${this.deps.appName}:${caller.userId}`;
    const operation = `recordComments.create:${type}:${recordId}`;
    // Who is told, judged before the transaction for the same reason; the notices are written with the comment. A retry
    // finds its receipt first (one indexed read) and judges nobody: it tells nobody either.
    const retry = await connection.query
      .selectFrom(mutationReceiptCollection)
      .select(['id'])
      .where('id', '=', mutationDigest([principal, operation, operationKey]))
      .executeTakeFirst();
    const told = retry
      ? undefined
      : await this.mentionTargets(caller, type, recordId, mentionIds);
    const outbox = this.deps.outbox?.();
    const result = await executeIdempotentMutation<RecordComment>({
      connection,
      key: operationKey,
      principal,
      operation,
      input: { body, mentions: mentionIds },
      // The view scope was checked above, for the first attempt and for a replay alike.
      authorize: () => undefined,
      // A replayed comment is one on the record the caller may still view, written by the caller.
      authorizeReplay: () => undefined,
      execute: async (tx: DatabaseConnection) => {
        const now = new Date();
        const id = randomUUID();
        const row: CommentRow = {
          id,
          authorId: caller.userId,
          body,
          mentions: mentionIds.length ? toTokens(mentionIds) : null,
          createdAt: now,
          updatedAt: now,
        };
        await tx.query
          .insertInto(COMMENTS_TABLE)
          .values({ ...row, type, recordId, deletedAt: null })
          .execute();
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
        const comment = this.view(row, names, caller.userId);
        if (outbox && told)
          await outbox.write(
            tx,
            'comment',
            `comment:${id}`,
            this.mentionNotices(told, type, recordId, label, comment),
          );
        return comment;
      },
    });
    if (!result.replayed && !outbox && told)
      await this.deps.notifier.deliver(
        this.mentionNotices(told, type, recordId, label, result.data),
      );
    return { comment: result.data, replayed: result.replayed };
  }

  /** Xoá: the author only (403 otherwise), softly; the audit row keeps the comment's id. */
  async remove(
    caller: DocumentCaller,
    type: string,
    recordId: string,
    commentId: string,
  ): Promise<void> {
    const record = await this.deps.documents().get(caller, type, recordId);
    const connection = this.deps.database.connection();
    const row = await connection.query
      .selectFrom(COMMENTS_TABLE)
      .select(['id', 'authorId'])
      .where('id', '=', commentId)
      .where('type', '=', type)
      .where('recordId', '=', recordId)
      .where('deletedAt', 'is', null)
      .executeTakeFirst<{ id: string; authorId: string }>();
    if (!row)
      throw new RecordCommentError(
        'COMMENT_NOT_FOUND',
        `Comment ${commentId} was not found.`,
      );
    if (row.authorId !== caller.userId)
      throw new RecordCommentError(
        'NOT_COMMENT_AUTHOR',
        'Only the author deletes a comment.',
      );
    const label = recordLabel(record);
    await connection.transaction(async (tx) => {
      const now = new Date();
      await tx.query
        .updateTable(COMMENTS_TABLE)
        .set({ deletedAt: now, updatedAt: now })
        .where('id', '=', commentId)
        .where('deletedAt', 'is', null)
        .execute();
      await this.deps.audit()?.record(tx, {
        category: 'data',
        action: 'record.commentDelete',
        objectType: type,
        objectId: recordId,
        ...(label ? { objectLabel: label } : {}),
        changes: { details: { commentId } },
      });
    });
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
  private async mayView(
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
    return this.scan(search, (id) => this.mayView(id, type, recordId));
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

  /** The mention notices of one new comment, one per person told. */
  private mentionNotices(
    told: { readonly userIds: readonly string[]; readonly typeTitle: string },
    type: string,
    recordId: string,
    label: string | undefined,
    comment: RecordComment,
  ): MentionNotice[] {
    return told.userIds.map((userId) => ({
      key: `comment:${comment.id}:mention:${userId}`,
      userId,
      commentId: comment.id,
      variables: {
        type: told.typeTitle,
        number: label ?? '',
        author: comment.author.name,
      },
      path: recordPath(type, recordId, comment.id),
    }));
  }

  /** Enabled people among `ids`, in one read per hundred. */
  private async people(ids: readonly string[]): Promise<Set<string>> {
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
  private async names(ids: readonly string[]): Promise<Map<string, string>> {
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
  ): RecordComment {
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
      mine: row.authorId === viewerId,
    };
  }
}

export const recordCommentServiceToken: ServiceToken<RecordCommentService> =
  createServiceToken<RecordCommentService>('erp2.recordComments');

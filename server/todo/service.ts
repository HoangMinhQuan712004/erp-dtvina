import type { InAppStore } from '@nocobase/app-plugin-notification-in-app/server';
import { randomUUID } from 'node:crypto';

import { PAYMENT_TITLE, titleKeyFor } from '../documents/title-key.js';
import type { UserAdministrationService } from '@nocobase/app-plugin-authentication/server';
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
import { viewerTokens } from '../assignment/viewers.js';
import { todayOf } from '../accounting/invoice-build.js';
import type { AuditService } from '../audit/service.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import {
  recordLabel,
  type RecordCommentService,
} from '../record-page/comments.js';
import { recordPath } from '../record-page/notify.js';
import { NOTICE_OUTBOX_TABLE } from '../approval/outbox.js';
import { todoScenarioId,
  NOTE_MAX,
  type TodoNotice,
  type TodoNoticeKind,
  type TodoNotifier,
} from './notify.js';

/**
 * Assign To (frappe/desk/form/assign_to.py, frappe/desk/doctype/todo/todo.py; docs/design/assign-to.md). A ToDo is one record given
 * to one person: `add` makes one for each person named (never a second open one for the same person), `close` is the assignee
 * completing it, `remove` cancels it, and each change tells the assignee (`notify_assignment`), writes the record's audit row and
 * rebuilds the record's `viewerUsers` (Frappe shares the document with a person who could not open it).
 */
export const TODO_TABLE = 'todos';
export const TODO_STATUSES = ['open', 'closed', 'cancelled'] as const;
export type TodoStatus = (typeof TODO_STATUSES)[number];
export const TODO_PRIORITIES = ['high', 'medium', 'low'] as const;
export type TodoPriority = (typeof TODO_PRIORITIES)[number];
/** The people at most one record page shows; `assign_to.get` reads five, a person's own list is paged. */
export const RECORD_TODO_CAP = 50;
export const MAX_TODO_PAGE = 100;
export const MAX_ASSIGNEES = 50;
export const MAX_DESCRIPTION = 5000;

export type TodoErrorReason =
  | 'ASSIGNEE_NOT_FOUND'
  | 'ASSIGNEE_CANNOT_VIEW'
  | 'ONLY_ASSIGNEE_CLOSES'
  | 'TODO_NOT_FOUND'
  | 'INVALID_CURSOR';

export class TodoError extends Error {
  constructor(
    readonly reason: TodoErrorReason,
    message: string,
    readonly field?: string,
  ) {
    super(message);
    this.name = 'TodoError';
  }
}

export interface Person {
  readonly id: string;
  readonly name: string;
}

/** One open ToDo of a record, as the page's "Được giao" block shows it. */
export interface RecordTodo {
  readonly id: string;
  readonly assignee: Person;
  readonly assignedBy: Person | null;
  readonly description: string;
  readonly priority: TodoPriority;
  readonly dueDate: string | null;
  readonly createdAt: string;
  /** The viewer is the assignee: the page offers them Xong. */
  readonly mine: boolean;
}

/** One ToDo of a person's own list, with the record it is about. */
export interface MyTodo extends RecordTodo {
  readonly status: TodoStatus;
  readonly record: {
    readonly type: string;
    readonly typeTitle: string;
    /** The type's title as a locale key, which the client translates in the person's language. */
    readonly titleKey: string;
    readonly id: string;
    readonly number: string | null;
  };
}

export interface AssignInput {
  readonly assignTo: readonly string[];
  readonly description?: string;
  readonly date?: string;
  readonly priority?: TodoPriority;
}

export interface AssignResult {
  readonly assignments: RecordTodo[];
  /** People who already had an open ToDo here: "Already in the following Users ToDo list". */
  readonly alreadyAssigned: Person[];
}

interface TodoRow {
  readonly id: string;
  readonly status: string;
  readonly priority: string;
  readonly dueDate: Date | string | null;
  readonly description: string;
  readonly referenceType: string;
  readonly referenceName: string;
  readonly allocatedTo: string;
  readonly assignedBy: string | null;
  readonly createdAt: Date | string;
  readonly updatedAt: Date | string;
}

const iso = (value: Date | string) => new Date(value).toISOString();
const dayOf = (value: Date | string | null): string | null =>
  value === null || value === undefined
    ? null
    : typeof value === 'string'
      ? value.slice(0, 10)
      : value.toISOString().slice(0, 10);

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
  throw new TodoError(
    'INVALID_CURSOR',
    'The cursor is not one this list gave.',
    'cursor',
  );
}

export interface TodoServiceDependencies {
  /** Types switched off: their tasks are not listed or opened (.agents/rules/features.md). */
  readonly closedTypes?: () => Promise<ReadonlySet<string>>;
  readonly database: DatabaseManager;
  readonly documents: () => DocumentService;
  readonly comments: () => RecordCommentService;
  readonly users: () => UserAdministrationService | undefined;
  readonly audit: () => AuditService | undefined;
  readonly notifier: TodoNotifier;
  readonly appName: string;
  readonly outbox?: () => NoticeOutbox | undefined;
  /** The Inbox itself, for taking back a notice that no longer holds. */
  readonly inbox?: () => InAppStore | undefined;
  readonly today?: () => string;
}

/** What `assign_to.add` is given when another part of the application, not a person at a form, does the assigning. */
export interface InternalAssign {
  readonly type: string;
  readonly recordId: string;
  readonly assignTo: readonly string[];
  readonly description?: string;
  readonly date?: string;
  readonly priority?: TodoPriority;
  /** `assigned_by`: whoever the work is done in the name of (the auto repeat's owner, the team's manager). */
  readonly assignedBy: string;
}

export class TodoService {
  constructor(private readonly deps: TodoServiceDependencies) {}

  get notifier(): TodoNotifier {
    return this.deps.notifier;
  }

  private get connection(): DatabaseConnection {
    return this.deps.database.connection();
  }

  private today(): string {
    return (this.deps.today ?? (() => todayOf()))();
  }

  /** `assign_to.get`: the record's ToDo that are not closed or cancelled, oldest first. One indexed read. */
  async list(
    caller: DocumentCaller,
    type: string,
    recordId: string,
  ): Promise<RecordTodo[]> {
    await this.deps.documents().get(caller, type, recordId);
    return this.openOf(type, recordId, caller.userId);
  }

  /** The open ToDo of a record without a view check: the page bundle, which read the record already. */
  async openOf(
    type: string,
    recordId: string,
    viewerId: string,
  ): Promise<RecordTodo[]> {
    const rows = await this.connection.query
      .selectFrom(TODO_TABLE)
      .selectAll()
      .where('referenceType', '=', type)
      .where('referenceName', '=', recordId)
      .where('status', '=', 'open')
      .orderBy('createdAt', 'asc')
      .orderBy('id', 'asc')
      .limit(RECORD_TODO_CAP)
      .execute<TodoRow>();
    const names = await this.deps
      .comments()
      .names(rows.flatMap((row) => [row.allocatedTo, row.assignedBy ?? '']));
    return rows.map((row) => this.view(row, names, viewerId));
  }

  /**
   * `assign_to.add` for a person at a form: the caller must view the record, each person named must be an enabled user, and a
   * document the person could not open is shared through `viewerUsers` (a catalog record has no such column, so a person who
   * cannot view it is refused). Under the caller's operation key: a retried click answers the first result again.
   */
  async assign(
    caller: DocumentCaller,
    type: string,
    recordId: string,
    input: AssignInput,
    operationKey: string,
  ): Promise<{ result: AssignResult; replayed: boolean }> {
    const record = await this.deps.documents().get(caller, type, recordId);
    const label = recordLabel(record);
    const assignees = [...new Set(input.assignTo)];
    const found = await this.deps.comments().people(assignees);
    const missing = assignees.filter((id) => !found.has(id));
    if (missing.length)
      throw new TodoError(
        'ASSIGNEE_NOT_FOUND',
        `${missing.join(', ')} is not an enabled user.`,
        'assignTo',
      );
    await this.checkAccess(type, recordId, assignees);
    const principal = `${this.deps.appName}:${caller.userId}`;
    const operation = `todos.assign:${type}:${recordId}`;
    const retry = await this.connection.query
      .selectFrom(mutationReceiptCollection)
      .select(['id'])
      .where('id', '=', mutationDigest([principal, operation, operationKey]))
      .executeTakeFirst();
    const notified = retry
      ? new Set<string>()
      : await this.notifiable(assignees, caller.userId);
    const spec = this.specOf(input);
    const typeTitle = await this.typeTitle(type, recordId);
    const names = await this.deps
      .comments()
      .names([...assignees, caller.userId]);
    const authorName = names.get(caller.userId);
    const outbox = this.deps.outbox?.();
    const result = await executeIdempotentMutation<AssignResult>({
      connection: this.connection,
      key: operationKey,
      principal,
      operation,
      input: { assignees: [...assignees].sort(), ...spec },
      authorize: () => undefined,
      authorizeReplay: () => undefined,
      execute: async (tx) => {
        const made = await this.insert(tx, {
          type,
          recordId,
          label,
          assignees,
          spec,
          assignedBy: caller.userId,
          notified,
          typeTitle,
          authorName: authorName ?? '',
          names,
          outbox,
        });
        return made.result;
      },
    });
    if (!result.replayed && !outbox)
      await this.deps.notifier.deliver(
        await this.pendingNotices(result.data, type, recordId, label, {
          typeTitle,
          authorName: authorName ?? '',
          spec,
          notified,
        }),
      );
    // `assign_to.add` answers `get(args)`: the whole list of the record, as it stands now (a replay's receipt holds an older one).
    return {
      result: {
        ...result.data,
        assignments: await this.openOf(type, recordId, caller.userId),
      },
      replayed: result.replayed,
    };
  }

  /**
   * `assign_to.add` called by the application (auto repeat, asset maintenance): no person at a form, so the assigner's view of the
   * record is not asked and the assignees are not checked for being enabled (`validate_assignees` is only for the API), but a person
   * who cannot open a document is shared it all the same. A person with an open ToDo here is left alone. Runs in `tx` when given.
   */
  async assignInternal(
    input: InternalAssign,
    tx?: DatabaseConnection,
  ): Promise<AssignResult> {
    const assignees = [...new Set(input.assignTo)].filter(Boolean);
    if (!assignees.length) return { assignments: [], alreadyAssigned: [] };
    const record = await this.deps.database
      .connection()
      .query.selectFrom(this.collectionOf(input.type))
      .selectAll()
      .where('id', '=', input.recordId)
      .executeTakeFirst<Record<string, unknown>>();
    const label = record ? recordLabel(record) : undefined;
    await this.checkAccess(input.type, input.recordId, assignees);
    const spec = this.specOf(input, label);
    const notified = await this.notifiable(assignees, input.assignedBy);
    const typeTitle = await this.typeTitle(input.type, input.recordId);
    const names = await this.deps
      .comments()
      .names([...assignees, input.assignedBy]);
    const authorName = names.get(input.assignedBy) ?? '';
    const outbox = this.deps.outbox?.();
    const work = (inner: DatabaseConnection) =>
      this.insert(inner, {
        names,
        type: input.type,
        recordId: input.recordId,
        label,
        assignees,
        spec,
        assignedBy: input.assignedBy,
        notified,
        typeTitle,
        authorName,
        outbox,
      });
    const made = tx
      ? await work(tx)
      : await this.connection.transaction((inner) => work(inner));
    if (!outbox)
      await this.deps.notifier.deliver(
        await this.pendingNotices(
          made.result,
          input.type,
          input.recordId,
          label,
          { typeTitle, authorName, spec, notified },
        ),
      );
    return made.result;
  }

  /** `assign_to.close`: only the assignee completes their own ToDo (`Only the assignee can complete this to-do.`). */
  async close(
    caller: DocumentCaller,
    type: string,
    recordId: string,
    assignTo: string,
  ): Promise<RecordTodo[]> {
    if (assignTo !== caller.userId)
      throw new TodoError(
        'ONLY_ASSIGNEE_CLOSES',
        'Only the assignee can complete this to-do.',
      );
    return this.setStatus(caller, type, recordId, assignTo, 'closed');
  }

  /** `assign_to.remove`: cancels the ToDo of one person. Whoever views the record may (`frappe.read_doc`); the form shows the button only to the assignee and to whoever can edit it. */
  async remove(
    caller: DocumentCaller,
    type: string,
    recordId: string,
    assignTo: string,
  ): Promise<RecordTodo[]> {
    return this.setStatus(caller, type, recordId, assignTo, 'cancelled');
  }

  /** `assign_to.remove` called by the application (asset maintenance closing the ToDo of a task nobody holds any more). */
  async removeInternal(
    type: string,
    recordId: string,
    assignTo: string,
    actorId: string,
    tx?: DatabaseConnection,
  ): Promise<void> {
    const lookups = await this.statusLookups(type, recordId, assignTo, actorId);
    const work = (inner: DatabaseConnection) =>
      this.changeStatus(
        inner,
        type,
        recordId,
        assignTo,
        'cancelled',
        actorId,
        lookups,
      );
    const done = tx
      ? await work(tx)
      : await this.connection.transaction((inner) => work(inner));
    if (!this.deps.outbox?.() && done.length)
      await this.deps.notifier.deliver(done);
  }

  private async setStatus(
    caller: DocumentCaller,
    type: string,
    recordId: string,
    assignTo: string,
    status: 'closed' | 'cancelled',
  ): Promise<RecordTodo[]> {
    await this.deps.documents().get(caller, type, recordId);
    const lookups = await this.statusLookups(
      type,
      recordId,
      assignTo,
      caller.userId,
    );
    const notices = await this.connection.transaction((tx) =>
      this.changeStatus(
        tx,
        type,
        recordId,
        assignTo,
        status,
        caller.userId,
        lookups,
      ),
    );
    if (!this.deps.outbox?.() && notices.length)
      await this.deps.notifier.deliver(notices);
    return this.openOf(type, recordId, caller.userId);
  }

  /**
   * What the notices of a status change need from the users service and the registry, read before the transaction opens (the users
   * service has its own connection, so asking it inside the transaction would wait for a second one).
   */
  private async statusLookups(
    type: string,
    recordId: string,
    assignTo: string,
    actorId: string,
  ): Promise<{
    readonly typeTitle: string;
    readonly author: string;
    readonly people: ReadonlySet<string>;
  }> {
    const open = await this.connection.query
      .selectFrom(TODO_TABLE)
      .select(['allocatedTo'])
      .where('referenceType', '=', type)
      .where('referenceName', '=', recordId)
      .where('allocatedTo', '=', assignTo)
      .where('status', '=', 'open')
      .execute<{ allocatedTo: string }>();
    return {
      typeTitle: await this.typeTitle(type, recordId),
      author: (await this.deps.comments().names([actorId])).get(actorId) ?? '',
      people: await this.deps
        .comments()
        .people([...new Set(open.map((row) => row.allocatedTo))]),
    };
  }

  /** `set_status`: the person's open ToDo becomes `status`, the record's viewers follow, the audit row and the notice are written. */
  private async changeStatus(
    tx: DatabaseConnection,
    type: string,
    recordId: string,
    assignTo: string,
    status: 'closed' | 'cancelled',
    _actorId: string,
    lookups: {
      readonly typeTitle: string;
      readonly author: string;
      readonly people: ReadonlySet<string>;
    },
  ): Promise<TodoNotice[]> {
    const rows = await tx.query
      .selectFrom(TODO_TABLE)
      .selectAll()
      .where('referenceType', '=', type)
      .where('referenceName', '=', recordId)
      .where('allocatedTo', '=', assignTo)
      .where('status', '=', 'open')
      .execute<TodoRow>();
    // Nothing open for this person: `set_status` finds no ToDo and changes nothing.
    if (!rows.length) return [];
    const now = new Date();
    await tx.query
      .updateTable(TODO_TABLE)
      .set({ status, updatedAt: now })
      .where(
        'id',
        'in',
        rows.map((row) => row.id),
      )
      .where('status', '=', 'open')
      .execute();
    await this.syncViewers(tx, type, recordId);
    const label = await this.labelOf(tx, type, recordId);
    for (const row of rows)
      await this.deps.audit()?.record(tx, {
        category: 'data',
        action:
          status === 'closed' ? 'record.assignClose' : 'record.assignCancel',
        objectType: type,
        objectId: recordId,
        ...(label ? { objectLabel: label } : {}),
        changes: { details: { todoId: row.id, assignee: row.allocatedTo } },
      });
    const { typeTitle, author } = lookups;
    const notices: TodoNotice[] = [];
    for (const row of rows) {
      // `notify_assignment`: nothing when the assigner is the assignee, or the assignee is disabled.
      if (!row.assignedBy || row.assignedBy === row.allocatedTo) continue;
      if (!lookups.people.has(row.allocatedTo)) continue;
      notices.push(
        this.notice(
          'removed',
          row.id,
          row.allocatedTo,
          {
            type: typeTitle,
            number: label ?? '',
            author,
            note: '',
          },
          type,
          recordId,
        ),
      );
    }
    const outbox = this.deps.outbox?.();
    if (outbox && notices.length)
      await outbox.write(tx, 'todo', `todo:${rows[0].id}`, notices);
    return outbox ? [] : notices;
  }

  /** The person's own list: the ToDo they hold, gave or made, newest first, `status` at a time. `todo.py` `has_permission` without the all-roles reading. */
  async mine(
    caller: DocumentCaller,
    input: {
      readonly status?: TodoStatus;
      readonly cursor?: string;
      readonly limit?: number;
    } = {},
  ): Promise<{ items: MyTodo[]; nextCursor: string | null }> {
    const limit = Math.min(Math.max(input.limit ?? 20, 1), MAX_TODO_PAGE);
    const me = caller.userId;
    let query = this.connection.query
      .selectFrom(TODO_TABLE)
      .selectAll()
      .where((eb) =>
        eb.or([eb('allocatedTo', '=', me), eb('assignedBy', '=', me)]),
      )
      .orderBy('createdAt', 'desc')
      .orderBy('id', 'desc')
      .limit(limit + 1);
    if (input.status) query = query.where('status', '=', input.status);
    const closed = [...((await this.deps.closedTypes?.()) ?? [])];
    if (closed.length)
      query = query.where('referenceType', 'not in', closed);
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
    const rows = await query.execute<TodoRow>();
    const page = rows.slice(0, limit);
    const names = await this.deps
      .comments()
      .names(page.flatMap((row) => [row.allocatedTo, row.assignedBy ?? '']));
    const documents = this.deps.documents();
    const items: MyTodo[] = [];
    // The number of each record, one read per type met; a record the person cannot open keeps only its type.
    const byType = new Map<string, string[]>();
    for (const row of page)
      byType.set(row.referenceType, [
        ...(byType.get(row.referenceType) ?? []),
        row.referenceName,
      ]);
    const numbers = new Map<string, string>();
    for (const [typeKey, ids] of byType) {
      const registered = this.safeCollection(typeKey);
      if (!registered) continue;
      const allowed = await documents.viewable(caller, typeKey, ids);
      const labelled = await this.connection.query
        .selectFrom(registered.collection)
        .select(['id', registered.labelColumn])
        .where('id', 'in', [...allowed])
        .execute<Record<string, unknown>>();
      for (const row of labelled)
        numbers.set(
          `${typeKey}:${String(row.id)}`,
          typeof row[registered.labelColumn] === 'string'
            ? (row[registered.labelColumn] as string)
            : '',
        );
    }
    for (const row of page) {
      const number =
        numbers.get(`${row.referenceType}:${row.referenceName}`) ?? null;
      const typeTitle = await this.typeTitle(
        row.referenceType,
        row.referenceName,
      );
      items.push({
        ...this.view(row, names, caller.userId),
        status: row.status as TodoStatus,
        record: {
          type: row.referenceType,
          typeTitle,
          titleKey: titleKeyFor(this.titleKeyOf(row.referenceType), number),
          id: row.referenceName,
          number,
        },
      });
    }
    return {
      items,
      nextCursor:
        rows.length > limit && page.length
          ? encodeCursor(page[page.length - 1])
          : null,
    };
  }

  /** The people the "Assign To" box offers: enabled people matching the typed name. `get_link_options("User", …, enabled: 1)`. */
  async options(
    caller: DocumentCaller,
    type: string,
    recordId: string,
    search: string,
  ): Promise<Person[]> {
    await this.deps.documents().get(caller, type, recordId);
    const found = await this.deps.documents().searchPeople(search.trim(), 20);
    const catalog = this.deps.documents().type(type).kind === 'catalog';
    if (!catalog) return found;
    // A catalog record cannot be shared: only people who can already open it are offered.
    const may = await Promise.all(
      found.map((person) =>
        this.deps.comments().mayView(person.id, type, recordId),
      ),
    );
    return found.filter((_, index) => may[index]);
  }

  /** `delete_references("ToDo", doctype, name)`: a deleted record takes its ToDo with it, inside the deleting transaction. */
  async removeAllOf(
    tx: DatabaseConnection,
    type: string,
    recordId: string,
  ): Promise<void> {
    await tx.query
      .deleteFrom(TODO_TABLE)
      .where('referenceType', '=', type)
      .where('referenceName', '=', recordId)
      .execute();
  }

  // ---------------------------------------------------------------------------------------------------------------------

  private specOf(
    input: {
      readonly description?: string;
      readonly date?: string;
      readonly priority?: TodoPriority;
    },
    label?: string,
  ) {
    return {
      description: (input.description ?? '').trim(),
      date: input.date || this.today(),
      priority: input.priority ?? 'medium',
      label,
    };
  }

  private async insert(
    tx: DatabaseConnection,
    work: {
      readonly type: string;
      readonly recordId: string;
      readonly label: string | undefined;
      readonly assignees: readonly string[];
      readonly spec: ReturnType<TodoService['specOf']>;
      readonly assignedBy: string;
      readonly notified: ReadonlySet<string>;
      readonly typeTitle: string;
      readonly authorName: string;
      /** Names of the assignees and the assigner, read before the transaction opens (the users service has its own connection). */
      readonly names: ReadonlyMap<string, string>;
      readonly outbox: NoticeOutbox | undefined;
    },
  ): Promise<{ result: AssignResult }> {
    const already: string[] = [];
    const made: TodoRow[] = [];
    const now = new Date();
    for (const assignee of work.assignees) {
      const open = await tx.query
        .selectFrom(TODO_TABLE)
        .select(['id'])
        .where('referenceType', '=', work.type)
        .where('referenceName', '=', work.recordId)
        .where('allocatedTo', '=', assignee)
        .where('status', '=', 'open')
        .executeTakeFirst();
      if (open) {
        already.push(assignee);
        continue;
      }
      // `assign_to._add`: an empty note becomes "Assignment for <type> <name>".
      const description =
        work.spec.description ||
        `Assignment for ${work.type} ${work.label ?? work.recordId}`;
      const row: TodoRow = {
        id: randomUUID(),
        status: 'open',
        priority: work.spec.priority,
        dueDate: work.spec.date,
        description,
        referenceType: work.type,
        referenceName: work.recordId,
        allocatedTo: assignee,
        assignedBy: work.assignedBy,
        createdAt: now,
        updatedAt: now,
      };
      await tx.query
        .insertInto(TODO_TABLE)
        .values({ ...row })
        .execute();
      made.push(row);
      await this.deps.audit()?.record(tx, {
        category: 'data',
        action: 'record.assign',
        objectType: work.type,
        objectId: work.recordId,
        ...(work.label ? { objectLabel: work.label } : {}),
        changes: { details: { todoId: row.id, assignee } },
      });
    }
    if (made.length) await this.syncViewers(tx, work.type, work.recordId);
    const names = work.names;
    const notices = made
      .filter((row) => work.notified.has(row.allocatedTo))
      .map((row) =>
        this.notice(
          'assigned',
          row.id,
          row.allocatedTo,
          {
            type: work.typeTitle,
            number: work.label ?? '',
            author: work.authorName,
            note: row.description.slice(0, NOTE_MAX),
          },
          work.type,
          work.recordId,
        ),
      );
    if (work.outbox && notices.length)
      await work.outbox.write(tx, 'todo', `todo:${made[0].id}`, notices);
    return {
      result: {
        assignments: made.map((row) => this.view(row, names, work.assignedBy)),
        alreadyAssigned: already.map((id) => ({
          id,
          name: names.get(id) ?? '',
        })),
      },
    };
  }

  /** Notices of a new assignment, rebuilt from the result when there is no outbox to carry them. */
  private async pendingNotices(
    result: AssignResult,
    type: string,
    recordId: string,
    label: string | undefined,
    context: {
      readonly typeTitle: string;
      readonly authorName: string;
      readonly spec: { readonly description: string };
      readonly notified: ReadonlySet<string>;
    },
  ): Promise<TodoNotice[]> {
    return result.assignments
      .filter((todo) => context.notified.has(todo.assignee.id))
      .map((todo) =>
        this.notice(
          'assigned',
          todo.id,
          todo.assignee.id,
          {
            type: context.typeTitle,
            number: label ?? '',
            author: context.authorName,
            note: todo.description.slice(0, NOTE_MAX),
          },
          type,
          recordId,
        ),
      );
  }

  private notice(
    kind: TodoNoticeKind,
    todoId: string,
    userId: string,
    variables: TodoNotice['variables'],
    type: string,
    recordId: string,
  ): TodoNotice {
    return {
      key: `todo:${todoId}:${kind}`,
      kind,
      userId,
      todoId,
      variables,
      path: recordPath(type, recordId),
    };
  }

  /**
   * The one notice a person gets when records are handed to them with "Chuyển người phụ trách" (owner, 2026-12-24): who
   * handed them over and how many, leading to the list (`/records/<type>`), or to the record when it is one. Nothing for a
   * person who handed the records to themselves, a disabled one, or when no channel is configured. Written to the notice
   * outbox after the transfer committed; the operation key makes it once for a retried call.
   */
  async announceOwnerMoved(
    caller: DocumentCaller,
    input: {
      readonly type: string;
      readonly to: string;
      /** The records that changed hands (customers). */
      readonly ids: readonly string[];
      readonly operationKey: string;
    },
  ): Promise<void> {
    if (!input.ids.length || input.to === caller.userId) return;
    if (!(await this.notifiable([input.to], caller.userId)).has(input.to))
      return;
    const title = await this.typeTitle(input.type, input.ids[0]);
    const author =
      (await this.deps.comments().names([caller.userId])).get(caller.userId) ??
      '';
    const key = `owner:${input.operationKey}`;
    const notice: TodoNotice = {
      key,
      kind: 'ownerMoved',
      userId: input.to,
      todoId: key,
      variables: {
        type: title.toLocaleLowerCase(),
        number: String(input.ids.length),
        author,
        note: '',
      },
      path:
        input.ids.length === 1
          ? recordPath(input.type, input.ids[0])
          : `/records/${encodeURIComponent(input.type)}`,
    };
    const outbox = this.deps.outbox?.();
    if (!outbox) {
      await this.deps.notifier.deliver([notice]);
      return;
    }
    await this.connection.transaction((tx) =>
      outbox.write(tx, 'todo', key, [notice]),
    );
  }

  /** "<who> đã lập <type> <number> cho bạn": a paper somebody else made that stayed its owner's (#240). Once a record. */
  async announceMadeFor(
    caller: DocumentCaller,
    made: { readonly type: string; readonly id: string; readonly number: string; readonly to: string },
  ): Promise<void> {
    if (!(await this.notifiable([made.to], caller.userId)).has(made.to)) return;
    const title = await this.typeTitle(made.type, made.id);
    const author =
      (await this.deps.comments().names([caller.userId])).get(caller.userId) ??
      '';
    const key = `madeFor:${made.id}`;
    const notice: TodoNotice = {
      key,
      kind: 'madeForYou',
      userId: made.to,
      todoId: key,
      variables: {
        type: title.toLocaleLowerCase(),
        number: made.number,
        author,
        note: '',
      },
      path: recordPath(made.type, made.id),
    };
    const outbox = this.deps.outbox?.();
    if (!outbox) {
      await this.deps.notifier.deliver([notice]);
      return;
    }
    await this.connection.transaction((tx) =>
      outbox.write(tx, 'todo', key, [notice]),
    );
  }

  /**
   * A transfer was taken back: its notice leaves the Inbox of the person who has not opened it; one already read stays
   * and says it was undone. A notice still waiting to be sent is not sent. A push already on a device stays there.
   */
  async retractOwnerMoved(
    notice: string,
    recipients: readonly string[],
  ): Promise<void> {
    const inbox = this.deps.inbox?.();
    const users = [...new Set(recipients)];
    if (!users.length) return;
    await this.connection.query
      .deleteFrom(NOTICE_OUTBOX_TABLE)
      .where('source', '=', 'todo')
      .where('scope', '=', notice)
      .where('status', '!=', 'done')
      .execute();
    if (!inbox) return;
    const sent = await this.connection.query
      .selectFrom('notificationDispatches')
      .select('id')
      .where('sourceType', '=', todoScenarioId('ownerMoved'))
      .where('sourceReferenceId', '=', notice)
      .execute<{ id: string }>();
    if (!sent.length) return;
    const items = await this.connection.query
      .selectFrom('notificationInAppItems')
      .select(['id', 'userId', 'title', 'readAt'])
      .where('userId', 'in', users)
      .where(
        'notificationId',
        'in',
        sent.map((row) => row.id),
      )
      .execute<{
        id: string;
        userId: string;
        title: string | null;
        readAt: string | null;
      }>();
    if (!items.length) return;
    const t = await this.deps.notifier.translator();
    for (const item of items) {
      if (!item.readAt) {
        await inbox.update({
          id: item.id,
          userId: item.userId,
          action: 'delete',
        });
        continue;
      }
      await this.connection.query
        .updateTable('notificationInAppItems')
        .set({
          title: t('todo.notices.ownerUndone.title', {
            title: item.title ?? '',
          }),
        })
        .where('id', '=', item.id)
        .execute();
    }
  }

  /** Who is told of a new assignment: not the assigner themselves, only enabled people, and only when a channel is configured. */
  private async notifiable(
    assignees: readonly string[],
    assignedBy: string,
  ): Promise<Set<string>> {
    if (!this.deps.notifier.configured) return new Set();
    const enabled = await this.deps
      .comments()
      .people(assignees.filter((id) => id !== assignedBy));
    return enabled;
  }

  /**
   * `frappe.has_permission(doc, user=assign_to)` then `add_docshare`: a document is shared through `viewerUsers`, so every person
   * may be assigned; a catalog record has no such column, so the person must already be able to open it.
   */
  private async checkAccess(
    type: string,
    recordId: string,
    assignees: readonly string[],
  ): Promise<void> {
    if (this.deps.documents().type(type).kind === 'document') return;
    for (const id of assignees)
      if (!(await this.deps.comments().mayView(id, type, recordId)))
        throw new TodoError(
          'ASSIGNEE_CANNOT_VIEW',
          `${id} may not view this record.`,
          'assignTo',
        );
  }

  /** The record's `viewerUsers` from its assigned work and open ToDo; a catalog has no such column. */
  private async syncViewers(
    tx: DatabaseConnection,
    type: string,
    recordId: string,
  ): Promise<void> {
    const registered = this.deps.documents().type(type);
    if (registered.kind !== 'document') return;
    const viewers = await viewerTokens(tx, type, recordId);
    const current = await tx.query
      .selectFrom(registered.collection)
      .select(['viewerUsers'])
      .where('id', '=', recordId)
      .executeTakeFirst<{ viewerUsers: unknown }>();
    if (!current || (current.viewerUsers ?? '') === viewers) return;
    await tx.query
      .updateTable(registered.collection)
      .set({ viewerUsers: viewers })
      .where('id', '=', recordId)
      .execute();
  }

  private collectionOf(type: string): string {
    return this.deps.documents().type(type).collection;
  }

  private safeCollection(
    type: string,
  ): { collection: string; labelColumn: string } | undefined {
    try {
      const registered = this.deps.documents().type(type);
      return {
        collection: registered.collection,
        labelColumn: registered.kind === 'document' ? 'number' : 'code',
      };
    } catch {
      return undefined;
    }
  }

  private async labelOf(
    tx: DatabaseConnection,
    type: string,
    recordId: string,
  ): Promise<string | undefined> {
    const found = this.safeCollection(type);
    if (!found) return undefined;
    const row = await tx.query
      .selectFrom(found.collection)
      .select([found.labelColumn])
      .where('id', '=', recordId)
      .executeTakeFirst<Record<string, unknown>>();
    const value = row?.[found.labelColumn];
    return typeof value === 'string' && value ? value : undefined;
  }

  private titleKeyOf(type: string): string {
    try {
      return this.deps.documents().type(type).title;
    } catch {
      return type;
    }
  }

  private async typeTitle(type: string, recordId?: string): Promise<string> {
    try {
      let title = this.deps.documents().type(type).title;
      // A payment is named by its side, read from its number.
      if (title === PAYMENT_TITLE && recordId) {
        const registered = this.safeCollection(type)!;
        const row = await this.connection.query
          .selectFrom(registered.collection)
          .select(['id', registered.labelColumn])
          .where('id', '=', recordId)
          .executeTakeFirst<Record<string, unknown>>();
        const number = row?.[registered.labelColumn];
        title = titleKeyFor(
          title,
          typeof number === 'string' ? number : null,
        );
      }
      return await this.deps.notifier.typeTitle(title, type);
    } catch {
      return type;
    }
  }

  private view(
    row: TodoRow,
    names: ReadonlyMap<string, string>,
    viewerId: string,
  ): RecordTodo {
    return {
      id: row.id,
      assignee: { id: row.allocatedTo, name: names.get(row.allocatedTo) ?? '' },
      assignedBy: row.assignedBy
        ? { id: row.assignedBy, name: names.get(row.assignedBy) ?? '' }
        : null,
      description: row.description,
      priority: row.priority as TodoPriority,
      dueDate: dayOf(row.dueDate),
      createdAt: iso(row.createdAt),
      mine: row.allocatedTo === viewerId,
    };
  }
}

export const todoServiceToken: ServiceToken<TodoService> =
  createServiceToken<TodoService>('erp2.todos');

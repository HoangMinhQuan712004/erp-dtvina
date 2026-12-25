import type { DatabaseConnection } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import type { RecordTodo, TodoService } from '../todo/service.js';
import type { ApprovalService } from '../approval/service.js';
import type { AssignmentService } from '../assignment/service.js';
import {
  AuditCursorError,
  type AuditChanges,
  type AuditEventRow,
  type AuditGroupVisibility,
  type AuditService,
} from '../audit/service.js';
import { COMPUTED_FIELDS, TOTAL_FIELDS } from '../documents/line-changes.js';
import { shownHeader, shownRows } from '../documents/shown-changes.js';
import { isShortEntry } from '../features/short-entry.js';
import {
  describeWork,
  remainingAfter,
  type ActivityWork,
} from './activity-work.js';
import {
  CANCELLABLE_STATUSES,
  EDITABLE_STATUSES,
  FINISHED_STATUSES,
  type DocumentRegistry,
  type DocumentStatus,
  type DocumentType,
} from '../documents/registry.js';
import {
  DocumentError,
  type DocumentCaller,
  type DocumentProcessView,
  type DocumentRecord,
  type DocumentRefs,
  type DocumentService,
  type RelatedDocument,
} from '../documents/service.js';
import type { DocumentTone } from '../documents/tone.js';
import type { OrganizationService } from '../organization/service.js';
import type { RecordCommentService } from './comments.js';

/**
 * The record page's server side (record-page.md; build-plan.md, phase 11): the one call that opens a record with the
 * light blocks of its right column, and its "Hoạt động" read from the audit trail. Everything goes through
 * `DocumentService`, which applies the role scope, the automatic sources and the hidden groups; nothing here reads a
 * document table.
 */

export interface RecordPagePermissions {
  /** Each is the role's grant on this very record and the status allowing it now, so a button shown works. */
  readonly update: boolean;
  readonly delete: boolean;
  readonly duplicate: boolean;
  readonly changeOwner: boolean;
  readonly cancel: boolean;
  /** Frappe's Amend: a cancelled document not yet amended, to a person who may duplicate it. */
  readonly amend: boolean;
  /** Whoever may view a record may comment on it. */
  readonly comment: boolean;
  /** Frappe's `allow_on_submit`: the document is approved, its type allows fields to change after approval and the role may update it. */
  readonly updateAfterApproval: boolean;
}

/** A part of the execution still to be done (record-page.md, "Chứng từ liên quan": "Lập B 60%"). */
export interface PendingWork {
  readonly key: string;
  /** The type the part is done by, its title (a translation key) and tone. */
  readonly type: string;
  readonly typeTitle: string;
  readonly tone: DocumentTone | null;
  /** The part's title, a translation key. */
  readonly title: string;
  readonly percent: number;
  /**
   * Where the part's open work stands when the step is assigned (assignment.md, "Giao diện": "Lập B: đang ở Tổ 1,
   * chờ chia"), at most {@link PENDING_WORK_CAP} items, waiting ones first; empty without assignment.
   */
  readonly work: readonly PendingWorkItem[];
}

/** One open work item of a pending part: the queue it waits in, or the person it was given to. */
export interface PendingWorkItem {
  readonly id: string;
  readonly status: 'queued' | 'assigned';
  readonly queueKind: 'dispatch' | 'pool' | null;
  readonly unit: string | null;
  readonly assignee: string | null;
  readonly dueAt: string | null;
  readonly overdue: boolean;
}

/** The open work items shown under one pending part; the inbox has the rest. */
export const PENDING_WORK_CAP = 5;

export interface RecordPageBundle {
  readonly record: DocumentRecord;
  readonly extras?: Readonly<Record<string, unknown>>;
  readonly refs: DocumentRefs;
  readonly type: {
    readonly key: string;
    readonly kind: 'document' | 'catalog';
    readonly title: string;
    readonly tone: DocumentTone;
    readonly subsystem: string;
    /** Frappe's `queue_in_background`: the page shows the strip of the latest queued submit or cancel. */
    readonly queuesInBackground?: boolean;
  };
  readonly permissions: RecordPagePermissions;
  /** Frappe's `amended_from`, and the amendment of this document if there is one. */
  readonly amendment: {
    readonly from: { readonly id: string; readonly number: string } | null;
    readonly to: { readonly id: string; readonly number: string } | null;
  };
  readonly process: DocumentProcessView | null;
  readonly related: {
    readonly ancestors: readonly RelatedDocument[];
    readonly descendants: readonly RelatedDocument[];
    readonly truncated: boolean;
    readonly pending: readonly PendingWork[];
  };
  readonly approval: {
    readonly taskId: string | null;
    readonly hasRuns: boolean;
  };
  readonly commentCount: number;
  /** The record's open ToDo (Assign To): who it is given to, the note, the priority and the date. */
  readonly assignments: readonly RecordTodo[];
}

/** A field change as the viewer may read it; `hidden` when it is in an information group the viewer lacks. */
export type ActivityField =
  { readonly from: unknown; readonly to: unknown } | 'hidden';

/** A document another one names: the cause of an automatic step, or the record a linked row is on. */
export interface ActivityDocument {
  readonly type: string;
  /** Null, like the number, when the viewer may not open it. */
  readonly id: string | null;
  readonly number: string | null;
  readonly forbidden: boolean;
}

export interface Activity {
  readonly id: string;
  readonly occurredAt: string;
  readonly action: string;
  readonly category: string;
  readonly actor: {
    readonly type: 'user' | 'system';
    readonly id: string | null;
    readonly name: string | null;
  };
  readonly onBehalfOf: {
    readonly id: string;
    readonly name: string | null;
  } | null;
  /** The reason given, such as Huỷ's. */
  readonly reason: string | null;
  readonly changes: {
    readonly fields?: Readonly<Record<string, ActivityField>>;
    readonly rows?: Readonly<Record<string, unknown>>;
    readonly details?: Readonly<Record<string, unknown>>;
  } | null;
  /** The people a change of owner names, by id; the record's own bundle names only its current owner. */
  readonly people?: Readonly<Record<string, string>>;
  /** The catalog records a change names (its old and new customer, template, group), by id. */
  readonly names?: Readonly<Record<string, string>>;
  /** "Hệ thống chuyển … do chứng từ B-001": the document whose step caused this automatic one. */
  readonly cause?: ActivityDocument;
  /** Set on a row about another document that names this one (its cause); absent on the record's own rows. */
  readonly object?: ActivityDocument;
  /** What the step did, when the row is a step of a document. */
  readonly work?: ActivityWork;
}

export interface ActivityPage {
  readonly items: readonly Activity[];
  readonly nextCursor: string | null;
  /** The rows of each chip under the person and dates chosen. */
  readonly counts: Readonly<Record<ActivityKind | 'all', number>>;
  /** Translation keys for what the rows name: the types of other documents, this type's fields and line fields. */
  readonly titles?: ActivityTitles;
}

export interface ActivityTitles {
  readonly types: Readonly<Record<string, string>>;
  readonly fields: Readonly<Record<string, string>>;
  readonly lines: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

export const MAX_ACTIVITY_PAGE = 50;
export const MAX_ACTIVITY_ACTORS = 50;

/** The chips of the Nhật ký: changes to the record, steps of the documents made from it, its own steps. */
export const ACTIVITY_KINDS = ['edit', 'document', 'status'] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

/** A page of a record's activity and the filters of its Nhật ký tab. */
export interface ActivityQuery {
  readonly cursor?: string;
  readonly limit?: number;
  readonly kind?: ActivityKind;
  readonly actorId?: string;
  readonly from?: Date;
  readonly to?: Date;
}

/** Statuses in which unfinished parts are work waiting to be done. */
const WORKING: readonly DocumentStatus[] = ['approved', 'active', 'paused'];

const isStatus = (value: unknown, list: readonly DocumentStatus[]) =>
  typeof value === 'string' && (list as readonly string[]).includes(value);

export interface RecordPageDependencies {
  readonly connection: () => DatabaseConnection;
  readonly documents: () => DocumentService;
  readonly registry: () => DocumentRegistry;
  readonly comments: () => RecordCommentService;
  readonly todos: () => TodoService;
  readonly audit: () => AuditService | undefined;
  readonly approval: () => ApprovalService | undefined;
  /** Phase 11 (finish): the open work below a pending part, when the assignment session's service is registered. */
  readonly work?: () => AssignmentService | undefined;
  readonly organization?: () => OrganizationService | undefined;
  /** Whether a type's submit and cancel go to the submission queue. */
  readonly queuesInBackground?: (typeKey: string) => boolean;
  /** People's names by id, in one read. */
  readonly people?: (
    ids: readonly string[],
  ) => Promise<ReadonlyMap<string, string>>;
}

/** What a type adds to its record page's bundle, so the page asks for nothing more (the letters of a quotation). */
export type BundleExtra = (
  caller: DocumentCaller,
  id: string,
  record: DocumentRecord,
) => Promise<Readonly<Record<string, unknown>>>;

export class RecordPageService {
  private readonly extras = new Map<string, BundleExtra>();

  constructor(private readonly deps: RecordPageDependencies) {}

  useExtra(typeKey: string, extra: BundleExtra): () => void {
    this.extras.set(typeKey, extra);
    return () => this.extras.delete(typeKey);
  }

  /**
   * `GET /documents/:type/records/:id/page`. 404 outside the view scope, exactly as reading the record. The reads do
   * not grow with the chain: the record and its lines, the names, the process, three chain reads and one per type
   * met, one per permission whose scope is conditional, two approval reads and one count.
   */
  async bundle(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
  ): Promise<RecordPageBundle> {
    const documents = this.deps.documents();
    const registry = this.deps.registry();
    const record = await documents.get(caller, typeKey, id);
    const type = documents.type(typeKey);
    const refs = await documents.refsFor(typeKey, [record]);
    const isDocument = type.kind === 'document';
    const process = isDocument
      ? await documents.processView(caller, typeKey, id).catch((error) => {
          if (
            error instanceof DocumentError &&
            error.reason === 'TRANSITION_NOT_FOUND'
          )
            return null;
          throw error;
        })
      : null;
    const related = await documents.related(caller, typeKey, id);
    const amendment = await documents.amendmentOf(typeKey, id);
    const status = record.status;
    const can = (action: string) => documents.canAct(caller, type, id, action);
    const permissions: RecordPagePermissions = {
      update:
        (!isDocument || isStatus(status, EDITABLE_STATUSES)) &&
        !process?.returnedTo &&
        (await can('update')),
      updateAfterApproval:
        isDocument &&
        status === 'approved' &&
        Boolean(type.afterApproval) &&
        (await can('update')),
      // A turned-off catalog record may still be deleted; one in use is refused by the delete itself.
      // A document is deleted as a draft, returned or cancelled (Frappe `delete_doc`); an approved one is cancelled first.
      delete:
        (!isDocument ||
          isStatus(status, EDITABLE_STATUSES) ||
          status === 'cancelled') &&
        (await can('delete')),
      duplicate:
        (await documents.roleScope(caller, type, 'create')) !== false &&
        (await can('duplicate')),
      changeOwner:
        !(isDocument && isStatus(status, FINISHED_STATUSES)) &&
        (await can('changeOwner')),
      cancel:
        isDocument &&
        isStatus(status, CANCELLABLE_STATUSES) &&
        !related.effectiveBelow &&
        (await can('cancel')),
      amend:
        isDocument &&
        status === 'cancelled' &&
        amendment.to === null &&
        (await documents.roleScope(caller, type, 'create')) !== false &&
        (await can('duplicate')),
      comment: true,
    };
    const parts: Omit<PendingWork, 'work'>[] =
      process && isStatus(status, WORKING)
        ? process.progress
            .filter((part) => part.percent < 100)
            .map((part) => {
              const doneBy = registry.get(part.type);
              return {
                key: part.key,
                type: part.type,
                typeTitle: doneBy?.title ?? part.type,
                tone: doneBy ? registry.toneOf(doneBy) : null,
                title: part.title,
                percent: part.percent,
              };
            })
        : [];
    const pending = await this.withWork(typeKey, id, parts);
    const approvalService = isDocument ? this.deps.approval() : undefined;
    const approval = approvalService
      ? await approvalService.documentSummary(caller.userId, typeKey, id)
      : { taskId: null, hasRuns: false };
    const extra = await this.extras.get(typeKey)?.(caller, id, record);
    return {
      ...(extra ? { extras: extra } : {}),
      // What a save is compared with (`documents/content-mark.ts`).
      record: {
        ...record,
        contentMark: await documents.contentMark(typeKey, id),
      },
      refs,
      type: {
        key: type.key,
        kind: type.kind,
        title: type.title,
        tone: registry.toneOf(type),
        subsystem: type.subsystem,
        ...(this.deps.queuesInBackground?.(type.key)
          ? { queuesInBackground: true }
          : {}),
      },
      permissions,
      amendment,
      process,
      related: {
        ancestors: related.ancestors,
        descendants: related.descendants,
        truncated: related.truncated,
        pending,
      },
      approval: { taskId: approval.taskId, hasRuns: approval.hasRuns },
      commentCount: await this.deps.comments().count(typeKey, id),
      assignments: await this.deps.todos().openOf(typeKey, id, caller.userId),
    };
  }

  /**
   * The open work items of each pending part (assignment.md, "Giao diện"). Constant in reads: the items of this
   * source in one indexed read, the organisation snapshot (cached by version) and the assignees' names in one read.
   * Whoever may view the source sees where its work stands, as `GET /api/work/documents/:type/:id` shows it.
   */
  private async withWork(
    typeKey: string,
    id: string,
    parts: readonly Omit<PendingWork, 'work'>[],
  ): Promise<PendingWork[]> {
    const service = parts.length ? this.deps.work?.() : undefined;
    const open = service
      ? (await service.ofSource(typeKey, id)).filter(
          (item) => item.status === 'queued' || item.status === 'assigned',
        )
      : [];
    if (!open.length) return parts.map((part) => ({ ...part, work: [] }));
    // The receiving roles stand in the assignment's snapshot as units of their own.
    const snapshot = await service?.snapshot();
    const assignees = [
      ...new Set(
        open.flatMap((item) => (item.assigneeId ? [item.assigneeId] : [])),
      ),
    ];
    const names = assignees.length
      ? ((await this.deps.people?.(assignees)) ?? new Map<string, string>())
      : new Map<string, string>();
    const now = Date.now();
    const order = { queued: 0, assigned: 1 } as const;
    return parts.map((part) => ({
      ...part,
      work: open
        .filter((item) => item.targetType === part.type)
        .sort(
          (a, b) =>
            order[a.status as 'queued' | 'assigned'] -
            order[b.status as 'queued' | 'assigned'],
        )
        .slice(0, PENDING_WORK_CAP)
        .map((item) => ({
          id: item.id,
          status: item.status as 'queued' | 'assigned',
          queueKind: item.queueKind,
          unit: item.holderUnitId
            ? (snapshot?.units.get(item.holderUnitId)?.title ?? null)
            : null,
          assignee: item.assigneeId
            ? (names.get(item.assigneeId) ?? null)
            : null,
          dueAt: item.dueAt?.toISOString() ?? null,
          overdue: item.dueAt !== null && item.dueAt.getTime() < now,
        })),
    }));
  }

  /**
   * "Nhật ký": the record's audit rows and the rows of other documents that name it (a step of a document made from
   * it, an automatic step it caused), newest first, successful ones only: a refusal is a security matter for the audit
   * page. Comments are not in it: they have their own tab. An automatic step of the record is left out when the step
   * that caused it is listed. Values of information groups the viewer lacks are masked exactly as on the audit page;
   * a row about a document the viewer may not open is left out.
   *
   * The whole trail is read once, light, to filter, count and page it; only the rows of the page are read in full, so
   * the number of queries does not grow with the number of rows.
   */
  async activity(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
    visible: AuditGroupVisibility,
    input: ActivityQuery = {},
  ): Promise<ActivityPage> {
    const documents = this.deps.documents();
    const record = await documents.get(caller, typeKey, id);
    const audit = this.deps.audit();
    if (!audit)
      return {
        items: [],
        nextCursor: null,
        counts: { all: 0, edit: 0, document: 0, status: 0 },
      };
    const trail = await this.trailOf(caller, typeKey, id);
    const matching = trail.rows.filter(
      (row) =>
        (!input.actorId || row.actorId === input.actorId) &&
        (!input.from || new Date(row.occurredAt) >= input.from) &&
        (!input.to || new Date(row.occurredAt) <= input.to),
    );
    const counts = { all: matching.length, edit: 0, document: 0, status: 0 };
    for (const row of matching) {
      const kind = kindOf(row, typeKey, id);
      if (kind) counts[kind] += 1;
    }
    const wanted = input.kind
      ? matching.filter((row) => kindOf(row, typeKey, id) === input.kind)
      : matching;
    // A cursor belongs to the filters it was made under.
    const filters = JSON.stringify([
      input.kind ?? null,
      input.actorId ?? null,
      input.from?.toISOString() ?? null,
      input.to?.toISOString() ?? null,
    ]);
    const after = input.cursor
      ? decodeActivityCursor(input.cursor, filters)
      : undefined;
    const rest = after
      ? wanted.filter(
          (row) =>
            row.occurredAt < after.occurredAt ||
            (row.occurredAt === after.occurredAt && row.id < after.id),
        )
      : wanted;
    const limit = Math.min(Math.max(input.limit ?? 20, 1), MAX_ACTIVITY_PAGE);
    const chosen = rest.slice(0, limit);
    const last = chosen.at(-1);
    const rows = await audit.byIds(
      chosen.map((row) => row.id),
      visible,
    );
    const { reference, open } = trail;
    const own = (row: { objectType: string | null; objectId: string | null }) =>
      row.objectType === typeKey && row.objectId === id;
    const work = await describeWork(
      {
        connection: this.deps.connection,
        registry: this.deps.registry,
        documents: this.deps.documents,
      },
      rows.flatMap((row) =>
        row.objectType &&
        row.objectId &&
        open.has(`${row.objectType}:${row.objectId}`) &&
        !causeOf(row) &&
        (row.action === 'record.transition' || row.action === 'record.cancel')
          ? [{ row: row.id, type: row.objectType, id: row.objectId }]
          : [],
      ),
      visible,
    );
    const remaining = await remainingAfter(
      {
        connection: this.deps.connection,
        registry: this.deps.registry,
        documents: this.deps.documents,
      },
      {
        type: typeKey,
        id,
        ...(record.lines
          ? { lines: record.lines as Readonly<Record<string, unknown>> }
          : {}),
      },
      // Oldest first.
      trail.rows
        .filter((row) => !own(row) && countedStep(row) !== undefined)
        .map((row) => ({
          row: row.id,
          key: `${row.objectType}:${row.objectId}`,
          cancelled: countedStep(row) === 'cancelled',
        }))
        .reverse(),
    );
    const short = await isShortEntry(this.deps.connection());
    const items: Activity[] = rows.map((row) => {
      const cause = causeOf(row);
      const activity = activityOf(row);
      // The sources a record was made from and the record it duplicates, checked like the cause.
      const details = activity.changes?.details;
      const rewritten =
        details && ('sources' in details || 'duplicateOf' in details)
          ? {
              ...activity,
              changes: {
                ...activity.changes,
                details: {
                  ...details,
                  ...(Array.isArray(details.sources)
                    ? {
                        sources: documentsIn(row)
                          .filter((item) => item.kind === 'source')
                          .map((item) => reference(item.type, item.id, null)),
                      }
                    : {}),
                  ...(typeof details.duplicateOf === 'string' && row.objectType
                    ? {
                        duplicateOf: reference(
                          row.objectType,
                          details.duplicateOf,
                          null,
                        ),
                      }
                    : {}),
                },
              },
            }
          : activity;
      const done = work.get(row.id);
      const left = remaining.get(row.id);
      return {
        ...(row.action === 'record.update'
          ? enteredChanges(
              rewritten,
              this.deps.registry().get(row.objectType ?? typeKey),
              short,
            )
          : rewritten),
        ...(cause
          ? { cause: reference(cause.type, cause.id, cause.number) }
          : {}),
        ...(own(row)
          ? {}
          : {
              object: reference(
                row.objectType!,
                row.objectId!,
                row.objectLabel,
              ),
            }),
        ...(done
          ? { work: left === undefined ? done : { ...done, rest: left } }
          : {}),
      };
    });
    // A change of a catalog field holds ids: one read per catalog names them all, old values and line values included.
    const changed: Record<string, unknown>[] = [];
    const lineValues: Record<string, Record<string, unknown>[]> = {};
    for (const item of items) {
      for (const [field, change] of Object.entries(item.changes?.fields ?? {}))
        for (const value of valuesOfChange(change))
          changed.push({ [field]: value });
      for (const [table, found] of Object.entries(lineRows(item))) {
        const list = (lineValues[table] ??= []);
        for (const entry of [...found.added, ...found.removed])
          list.push(entry as Record<string, unknown>);
        for (const entry of found.changed)
          for (const [field, change] of Object.entries(entry.fields ?? {}))
            for (const value of valuesOfChange(change))
              list.push({ [field]: value });
      }
    }
    if (Object.keys(lineValues).length) changed.push({ lines: lineValues });
    const names = await documents.catalogNames(typeKey, changed);
    const withNames = items.map((item) => {
      const used: Record<string, string> = {};
      const note = (value: unknown) => {
        if (typeof value === 'string' && names[value])
          used[value] = names[value];
      };
      for (const change of Object.values(item.changes?.fields ?? {}))
        valuesOfChange(change).forEach(note);
      for (const found of Object.values(lineRows(item))) {
        for (const entry of [...found.added, ...found.removed])
          Object.values(entry as Record<string, unknown>).forEach(note);
        for (const entry of found.changed) {
          note(entry.label);
          for (const change of Object.values(entry.fields ?? {}))
            valuesOfChange(change).forEach(note);
        }
      }
      return Object.keys(used).length ? { ...item, names: used } : item;
    });
    return {
      items: await this.namedOwners(typeKey, withNames),
      titles: this.titlesOf(typeKey, items),
      nextCursor:
        rest.length > limit && last
          ? Buffer.from(
              JSON.stringify([last.occurredAt, last.id, filters]),
            ).toString('base64url')
          : null,
      counts,
    };
  }

  /**
   * The rows the Nhật ký of a record lists, light and newest first, and how to name the documents in them: one read of
   * the trail and one visibility read per type named.
   */
  private async trailOf(caller: DocumentCaller, typeKey: string, id: string) {
    const documents = this.deps.documents();
    const all = await this.deps.audit()!.trail({
      objectType: typeKey,
      objectId: id,
      includeLinked: true,
      results: ['success'],
      withoutActions: COMMENT_ACTIONS,
    });
    const own = (row: { objectType: string | null; objectId: string | null }) =>
      row.objectType === typeKey && row.objectId === id;
    // Every other document named, by type: one visibility read per type, never one per row.
    const named = new Map<string, Set<string>>();
    const name = (type: unknown, recordId: unknown) => {
      if (typeof type !== 'string' || typeof recordId !== 'string') return;
      if (type === typeKey && recordId === id) return;
      if (!named.has(type)) named.set(type, new Set());
      named.get(type)!.add(recordId);
    };
    for (const row of all) {
      if (!own(row)) name(row.objectType, row.objectId);
      const cause = causeOf(row);
      if (cause) name(cause.type, cause.id);
      for (const item of documentsIn(row)) name(item.type, item.id);
    }
    const open = new Set<string>([`${typeKey}:${id}`]);
    // The number of every document named, so a cause stored without one still shows its number, never the id.
    const numbers = new Map<string, string | null>();
    for (const [type, ids] of named) {
      const registered = this.deps.registry().get(type);
      if (!registered) continue;
      for (const [item, number] of await documents.viewableNumbers(
        caller,
        registered,
        [...ids],
      )) {
        open.add(`${type}:${item}`);
        numbers.set(`${type}:${item}`, number);
      }
    }
    const reference = (
      type: string,
      recordId: string,
      number: string | null,
    ): ActivityDocument =>
      open.has(`${type}:${recordId}`)
        ? {
            type,
            id: recordId,
            number: number ?? numbers.get(`${type}:${recordId}`) ?? null,
            forbidden: false,
          }
        : { type, id: null, number: null, forbidden: true };
    const listed = new Set(
      all
        .filter((row) => !own(row))
        .map((row) => `${row.objectType}:${row.objectId}`),
    );
    // "PGH-… giao 1 Bộ, đủ" says it all: the drafting of a document below, once it is confirmed, is not listed.
    const confirmed = new Set(
      all
        .filter((row) => !own(row) && countedStep(row) === 'approved')
        .map((row) => `${row.objectType}:${row.objectId}`),
    );
    const short = await isShortEntry(this.deps.connection());
    const rows = all.filter((row) => {
      if (!own(row)) {
        const key = `${row.objectType}:${row.objectId}`;
        if (!open.has(key)) return false;
        return !(
          confirmed.has(key) &&
          (row.action === 'record.create' ||
            row.action === 'record.update' ||
            (row.action === 'record.transition' &&
              countedStep(row) === undefined))
        );
      }
      if (row.action === 'record.update')
        return saysSomething(row, this.deps.registry().get(typeKey), short);
      // "PGH-… giao 1 Bộ, đủ" says it; "Hệ thống chuyển trạng thái" beside it would say it twice.
      const cause = causeOf(row);
      return !(
        row.action === 'record.transition' &&
        row.actorType === 'system' &&
        cause &&
        listed.has(`${cause.type}:${cause.id}`) &&
        open.has(`${cause.type}:${cause.id}`)
      );
    });
    return { rows, open, reference };
  }

  private titlesOf(
    typeKey: string,
    items: readonly Activity[],
  ): ActivityTitles {
    const registry = this.deps.registry();
    const own = registry.get(typeKey);
    const titled = (
      fields: Readonly<Record<string, { readonly title: string }>>,
    ) =>
      Object.fromEntries(
        Object.entries(fields).map(([name, field]) => [name, field.title]),
      );
    const types: Record<string, string> = own ? { [typeKey]: own.title } : {};
    for (const item of items) {
      const details = item.changes?.details;
      const sources: readonly unknown[] = Array.isArray(details?.sources)
        ? (details.sources as readonly unknown[])
        : [];
      for (const found of [item.object, item.cause, ...sources]) {
        const type = (found as ActivityDocument | undefined)?.type;
        const title = type ? registry.get(type)?.title : undefined;
        if (type && title) types[type] = title;
      }
    }
    return {
      types,
      fields: own ? titled(own.fields) : {},
      lines: Object.fromEntries(
        (own?.lines ?? []).map((line) => [line.key, titled(line.fields)]),
      ),
    };
  }

  /** Each change-of-owner row with the names of its two people: one read for the whole page. */
  private async namedOwners(
    typeKey: string,
    items: readonly Activity[],
  ): Promise<Activity[]> {
    const ids = new Set<string>();
    const owners = (item: Activity): string[] => {
      const change = item.changes?.fields?.ownerId;
      if (
        item.action !== 'record.changeOwner' ||
        !change ||
        change === 'hidden'
      )
        return [];
      return [change.from, change.to].filter(
        (value): value is string => typeof value === 'string' && value !== '',
      );
    };
    for (const item of items) for (const id of owners(item)) ids.add(id);
    if (!ids.size) return [...items];
    const { users } = await this.deps.documents().refsFor(
      typeKey,
      [...ids].map((ownerId) => ({ id: ownerId, ownerId })),
    );
    return items.map((item) => {
      const people = Object.fromEntries(
        owners(item).flatMap((id) => (users[id] ? [[id, users[id]]] : [])),
      );
      return Object.keys(people).length ? { ...item, people } : item;
    });
  }

  /**
   * The people in the record's Nhật ký, for its "Người làm" filter (at most `MAX_ACTIVITY_ACTORS`, by name): those of
   * the rows it lists, so a document the viewer may not open never names its actor here.
   */
  async activityActors(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
  ): Promise<{ id: string; name: string | null }[]> {
    await this.deps.documents().get(caller, typeKey, id);
    if (!this.deps.audit()) return [];
    const found = new Map<string, string | null>();
    for (const row of (await this.trailOf(caller, typeKey, id)).rows)
      if (row.actorType !== 'system' && row.actorId && !found.get(row.actorId))
        found.set(row.actorId, row.actorName);
    return [...found]
      .map(([actorId, name]) => ({ id: actorId, name }))
      .sort((x, y) => (x.name ?? x.id).localeCompare(y.name ?? y.id))
      .slice(0, MAX_ACTIVITY_ACTORS);
  }
}

/** Comments have their own tab. */
const COMMENT_ACTIONS = [
  'record.comment',
  'record.commentEdit',
  'record.commentDelete',
];

const EDIT_ACTIONS: ReadonlySet<string> = new Set([
  'record.update',
  'record.changeOwner',
  'record.attach',
  'record.detach',
]);

function kindOf(
  row: AuditEventRow,
  typeKey: string,
  id: string,
): ActivityKind | undefined {
  if (row.objectType !== typeKey || row.objectId !== id) return 'document';
  if (EDIT_ACTIONS.has(row.action) || row.action.startsWith('record.assign'))
    return 'edit';
  return /^(?:record|approval|work)\./u.test(row.action)
    ? 'status'
    : undefined;
}

/** An approval or cancellation, what counts towards a line being delivered or received. */
function countedStep(
  row: AuditEventRow,
): 'approved' | 'cancelled' | undefined {
  if (row.action === 'record.cancel') return 'cancelled';
  if (row.action !== 'record.transition') return undefined;
  return row.changes?.fields?.status?.to === 'approved'
    ? 'approved'
    : undefined;
}

/**
 * A change without the values the server works out: what the request carried, and one total. A row written before the
 * request's fields were kept loses only the values known to be worked out.
 */
function enteredFields<T>(
  fields: Readonly<Record<string, T>>,
  typed: unknown,
): Record<string, T> {
  const sent = Array.isArray(typed) ? new Set(typed.map(String)) : undefined;
  const total = TOTAL_FIELDS.find((name) => name in fields);
  return Object.fromEntries(
    Object.entries(fields).filter(
      ([name]) =>
        // What the request carried was entered, whatever its name (a catalog's own `amount`).
        name === total || (sent ? sent.has(name) : !COMPUTED_FIELDS.has(name)),
    ),
  );
}

/** Whether a saved change has anything to show: a value, a line, or (older rows) a changed line table. */
function saysSomething(
  row: AuditEventRow,
  type: DocumentType | undefined,
  short: boolean,
): boolean {
  const changes = row.changes;
  if (!changes) return false;
  const { typed, lines, afterApproval } = changes.details ?? {};
  if (shownRows(type, changes.rows, short) || afterApproval) return true;
  if (!typed && Array.isArray(lines) && lines.length) return true;
  return (
    Object.keys(
      shownHeader(type, enteredFields(changes.fields ?? {}, typed), short),
    ).length > 0
  );
}

function enteredChanges(
  activity: Activity,
  type: DocumentType | undefined,
  short: boolean,
): Activity {
  const changes = activity.changes;
  if (!changes) return activity;
  const rows = shownRows(type, changes.rows as AuditChanges['rows'], short);
  const { typed, lines, ...details } = changes.details ?? {};
  const kept = {
    ...details,
    // Only an old row, with no line detail, says which tables changed.
    ...(!typed && !changes.rows && lines ? { lines } : {}),
  };
  return {
    ...activity,
    changes: {
      ...(changes.fields
        ? { fields: shownHeader(type, enteredFields(changes.fields, typed), short) }
        : {}),
      ...(rows ? { rows } : {}),
      ...(Object.keys(kept).length ? { details: kept } : {}),
    },
  };
}

type LineRows = NonNullable<AuditChanges['rows']>;

const lineRows = (item: Activity): LineRows =>
  (item.changes?.rows ?? {}) as LineRows;

function valuesOfChange(change: unknown): string[] {
  if (!change || typeof change !== 'object') return [];
  const { from, to } = change as { from?: unknown; to?: unknown };
  return [from, to].filter(
    (value): value is string => typeof value === 'string' && value !== '',
  );
}

function decodeActivityCursor(
  cursor: string,
  filters: string,
): {
  occurredAt: string;
  id: string;
} {
  try {
    const [occurredAt, id, made] = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    ) as unknown[];
    if (
      typeof occurredAt === 'string' &&
      typeof id === 'string' &&
      made === filters
    )
      return { occurredAt, id };
  } catch {
    // Not ours: refused below.
  }
  throw new AuditCursorError();
}

/** The document whose step caused an automatic one (`changes.details.cause`, server/process/engine.ts). */
function causeOf(
  row: AuditEventRow,
): { type: string; id: string; number: string | null } | undefined {
  const cause = row.changes?.details?.cause;
  if (!cause || typeof cause !== 'object' || Array.isArray(cause))
    return undefined;
  const { type, id, number } = cause as Record<string, unknown>;
  if (typeof type !== 'string' || typeof id !== 'string') return undefined;
  return { type, id, number: typeof number === 'string' ? number : null };
}

/** The documents a row's details name besides its cause: the sources of a creation, the original of a duplicate. */
function documentsIn(
  row: AuditEventRow,
): { kind: 'source' | 'duplicateOf'; type: string; id: string }[] {
  const details = row.changes?.details;
  if (!details) return [];
  const found: { kind: 'source' | 'duplicateOf'; type: string; id: string }[] =
    [];
  if (Array.isArray(details.sources))
    for (const source of details.sources as unknown[]) {
      const { type, id } = (source ?? {}) as Record<string, unknown>;
      if (typeof type === 'string' && typeof id === 'string')
        found.push({ kind: 'source', type, id });
    }
  if (typeof details.duplicateOf === 'string' && row.objectType)
    found.push({
      kind: 'duplicateOf',
      type: row.objectType,
      id: details.duplicateOf,
    });
  return found;
}

/** A masked audit row as the page reads it; the cause leaves `details` for its own, visibility-checked, field. */
function activityOf(row: AuditEventRow): Activity {
  const changes = row.changes;
  let fields: Record<string, ActivityField> | undefined;
  if (changes?.fields) {
    fields = {};
    for (const [field, change] of Object.entries(changes.fields)) {
      const from = change.from as { hidden?: unknown } | null;
      fields[field] =
        from && typeof from === 'object' && 'hidden' in from
          ? 'hidden'
          : { from: change.from, to: change.to };
    }
  }
  let details: Record<string, unknown> | undefined;
  if (changes?.details) {
    const { cause: _cause, ...rest } = changes.details;
    if (Object.keys(rest).length) details = rest;
  }
  return {
    id: row.id,
    occurredAt: row.occurredAt,
    action: row.action,
    category: row.category,
    actor: {
      type: row.actorType,
      id: row.actorType === 'system' ? null : row.actorId,
      name: row.actorType === 'system' ? null : row.actorName,
    },
    onBehalfOf: row.onBehalfOfId
      ? { id: row.onBehalfOfId, name: row.onBehalfOfName }
      : null,
    reason: row.reason,
    changes:
      fields || details || changes?.rows
        ? {
            ...(fields ? { fields } : {}),
            ...(changes?.rows ? { rows: changes.rows } : {}),
            ...(details ? { details } : {}),
          }
        : null,
  };
}

export const recordPageServiceToken: ServiceToken<RecordPageService> =
  createServiceToken<RecordPageService>('erp2.recordPage');

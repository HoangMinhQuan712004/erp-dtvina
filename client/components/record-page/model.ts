import { ApiClientError } from '@nocobase/app-client';

import {
  DOCUMENT_STATUSES,
  type DocumentStatus,
} from '#components/document-status';
import type { CatalogRefs, DocumentRecord } from '#components/document-list';
import type { Tone } from '#components/tone';

/**
 * The record page as the browser reads it (docs/design/record-page.md, .agents/rules/record-page.md). One call,
 * `GET /api/documents/:type/records/:id/page`, returns the record with every light block of the side column; the
 * comments and the activity read separately, a page at a time, so the record shows before them.
 */

export interface PersonRef {
  readonly id: string;
  readonly name: string;
  /** Department and roles, told only by the "@" suggestions. */
  readonly detail?: string;
}

/** A chain neighbour: the caller may view it, or only learns that it exists ("Không có quyền xem"). */
export interface RelatedItem {
  readonly type: string;
  /** A translation key in the application namespace. */
  readonly typeTitle: string;
  readonly tone: Tone | null;
  /** 1 for a direct neighbour, more for one further along the chain. */
  readonly depth?: number;
  readonly id: string | null;
  readonly number: string | null;
  readonly status: string | null;
  /** `YYYY-MM-DD`. */
  readonly date?: string | null;
  /** Decimal total; not sent to someone who does not see the price. */
  readonly amount?: string | null;
  readonly forbidden: boolean;
}

/** Work below this document not finished yet, such as "Lập B 60%". */
export interface PendingWork {
  readonly key: string;
  readonly type: string;
  readonly typeTitle?: string;
  /** A translation key or plain text. */
  readonly title: string;
  readonly percent: number;
  readonly creatable?: boolean;
  /** Where the part's open work stands when the step is assigned ("Lập B: đang ở Tổ 1, chờ chia"); empty without. */
  readonly work?: readonly PendingWorkItem[];
}

/**
 * A stable key for each chain neighbour: its id, or, for one the viewer may not open (no id), its type and its place
 * among the hidden ones of that type.
 */
export function relatedKeys(
  items: readonly RelatedItem[],
): ReadonlyMap<RelatedItem, string> {
  const keys = new Map<RelatedItem, string>();
  const hidden = new Map<string, number>();
  for (const item of items) {
    if (item.id) keys.set(item, item.id);
    else {
      const seen = hidden.get(item.type) ?? 0;
      hidden.set(item.type, seen + 1);
      keys.set(item, `forbidden:${item.type}:${seen}`);
    }
  }
  return keys;
}

/** One open work item of a pending part, as the page bundle sends it. */
export interface PendingWorkItem {
  readonly id: string;
  readonly status: 'queued' | 'assigned';
  readonly queueKind: 'dispatch' | 'pool' | null;
  /** The title of the unit whose queue holds it, or that gave it. */
  readonly unit: string | null;
  readonly assignee: string | null;
  readonly dueAt: string | null;
  readonly overdue: boolean;
}

/** The translation key and values of the sentence for one open work item ("đang ở Tổ 1, chờ chia"). */
export function pendingWorkSentence(item: PendingWorkItem): {
  readonly key: string;
  readonly values: Readonly<Record<string, string>>;
} {
  if (item.status === 'assigned')
    return item.assignee
      ? { key: 'recordPage.work.assigned', values: { name: item.assignee } }
      : { key: 'recordPage.work.assignedSomeone', values: {} };
  const wait = item.queueKind === 'pool' ? 'claim' : 'dispatch';
  return item.unit
    ? { key: `recordPage.work.queued.${wait}`, values: { unit: item.unit } }
    : { key: `recordPage.work.queuedNoUnit.${wait}`, values: {} };
}

export interface ProcessTransition {
  readonly name: string;
  readonly title?: string;
  readonly to?: readonly string[];
  readonly action?: string;
  readonly permitted: boolean;
  readonly allowed: boolean;
  readonly blockers: readonly {
    readonly code: string;
    readonly message: string;
  }[];
}

export interface RecordProcess {
  readonly status: string;
  readonly version: number;
  readonly submitLabel?: 'submit' | 'confirm';
  /** The type has an execution part (active, paused, completed, closed); left out by an older server, it is assumed. */
  readonly hasExecution?: boolean;
  /** A returned document this person may not edit or send: who it waits for. */
  readonly returnedTo?: { readonly name: string | null } | null;
  readonly transitions: readonly ProcessTransition[];
  readonly history?: readonly {
    readonly id: string;
    readonly transition: string;
    readonly from: string | null;
    readonly to: string;
    readonly at: string;
  }[];
  readonly progress?: readonly {
    readonly key: string;
    readonly type: string;
    readonly title: string;
    readonly percent: number;
    readonly creatable?: boolean;
    readonly mine?: boolean;
  }[];
}

export interface RecordPermissions {
  readonly update: boolean;
  readonly delete: boolean;
  readonly duplicate: boolean;
  readonly changeOwner: boolean;
  readonly cancel: boolean;
  /** Frappe's Amend: a cancelled document not yet amended. */
  readonly amend?: boolean;
  readonly comment: boolean;
  /** The document is approved, its type allows fields to change after approval and the role may update it. */
  readonly updateAfterApproval?: boolean;
}

export interface RecordPageBundle {
  readonly record: DocumentRecord;
  /** What the record's type adds (the letters of a quotation). */
  readonly extras?: Readonly<Record<string, unknown>>;
  readonly refs?: {
    readonly users?: Readonly<Record<string, string>>;
    readonly units?: Readonly<Record<string, string>>;
    /** The catalog records the record and its lines name. */
    readonly catalogs?: CatalogRefs;
  };
  readonly type: {
    readonly key: string;
    readonly kind: 'document' | 'catalog';
    readonly title: string;
    readonly tone: Tone;
    readonly subsystem?: string;
    /** The page shows the strip of the latest queued submit or cancel (`queue_in_background`). */
    readonly queuesInBackground?: boolean;
  };
  readonly permissions: RecordPermissions;
  /** Frappe's `amended_from` and the document that amends this one. */
  readonly amendment?: {
    readonly from: { readonly id: string; readonly number: string } | null;
    readonly to: { readonly id: string; readonly number: string } | null;
  };
  readonly process: RecordProcess | null;
  readonly related: {
    readonly ancestors: readonly RelatedItem[];
    readonly descendants: readonly RelatedItem[];
    /** The chain was cut at the server's limit: more documents exist than listed. */
    readonly truncated?: boolean;
    readonly pending: readonly PendingWork[];
  };
  readonly approval: {
    readonly taskId: string | null;
    readonly hasRuns: boolean;
  };
  readonly commentCount: number;
  /** The Nhật ký's count, from a screen whose own read carries it; otherwise the first page of the log says it. */
  readonly activityCount?: number;
  /** The record's open ToDo (Assign To), oldest first. */
  readonly assignments: readonly RecordTodo[];
}

/** One ToDo of a record (docs/design/assign-to.md). */
export interface RecordTodo {
  readonly id: string;
  readonly assignee: PersonRef;
  readonly assignedBy: PersonRef | null;
  readonly description: string;
  readonly priority: 'high' | 'medium' | 'low';
  readonly dueDate: string | null;
  readonly createdAt: string;
  /** The viewer is the assignee. */
  readonly mine: boolean;
}

export interface CommentFile {
  readonly id: string;
  readonly filename: string;
  readonly ext: string;
  readonly mimeType: string;
  readonly size: number;
  readonly kind: 'image' | 'video' | 'file';
  readonly width: number | null;
  readonly height: number | null;
  readonly duration: number | null;
  /** The authorized download, with the application's base path. */
  readonly url: string;
  readonly thumbUrl: string | null;
}

/** A file of the "Ảnh, video" or "Tệp" view. */
export interface ListedCommentFile extends CommentFile {
  readonly commentId: string;
  readonly author: PersonRef;
  readonly createdAt: string;
}

export interface RecordComment {
  readonly id: string;
  readonly author: PersonRef;
  readonly body: string;
  readonly mentions: readonly PersonRef[];
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly editedAt: string | null;
  readonly mine: boolean;
  readonly files: readonly CommentFile[];
  readonly replyTo: {
    readonly id: string;
    readonly author: string;
    readonly excerpt: string;
    readonly deleted: boolean;
  } | null;
}

/** A comment's file as the file preview dialog reads it. */
export function previewRecord(file: CommentFile) {
  return {
    id: file.id,
    disk: '',
    key: '',
    filename: file.filename,
    ext: file.ext,
    mimeType: file.mimeType,
    size: file.size,
    createdAt: '',
    updatedAt: '',
    contentUrl: file.url,
  };
}

export interface CommentCounts {
  readonly all: number;
  readonly media: number;
  readonly files: number;
}

export interface CommentPage {
  readonly items: readonly RecordComment[];
  readonly nextCursor: string | null;
  readonly counts?: CommentCounts;
}

export type ActivityFieldChange =
  { readonly from: unknown; readonly to: unknown } | 'hidden';

export interface RecordActivity {
  readonly id: string;
  readonly occurredAt: string;
  readonly action: string;
  readonly actor: {
    readonly type: string;
    readonly id: string | null;
    readonly name: string | null;
  };
  readonly onBehalfOf?: {
    readonly id: string;
    readonly name: string | null;
  } | null;
  readonly changes: {
    readonly fields?: Readonly<Record<string, ActivityFieldChange>>;
    /** Line rows added, removed and changed, by line table. */
    readonly rows?: Readonly<Record<string, ActivityLineRows>>;
    readonly details?: Readonly<Record<string, unknown>>;
  } | null;
  /** What the step of a document did, for its own sentence. */
  readonly work?: ActivityWork;
  /** The document that caused an automatic step; `forbidden` when the viewer may not view it. */
  readonly cause?: ActivityDocument | null;
  /** The other document a linked row is about, when it is not this record. */
  readonly object?: ActivityDocument | null;
  readonly reason?: string | null;
  /** The people a change of owner names, by id (the record's bundle names only its current owner). */
  readonly people?: Readonly<Record<string, string>>;
  /** The catalog records a change names, by id (the server reads them for this row). */
  readonly names?: Readonly<Record<string, string>>;
}

export interface ActivityLineRows {
  readonly added: readonly Readonly<Record<string, unknown>>[];
  readonly removed: readonly Readonly<Record<string, unknown>>[];
  readonly changed: readonly {
    readonly id: string;
    readonly label?: unknown;
    readonly fields?: Readonly<Record<string, ActivityFieldChange>>;
  }[];
  /** Changes past the ones kept. */
  readonly more?: number;
}

export interface ActivityWork {
  readonly tag:
    | 'invoice'
    | 'delivery'
    | 'receipt'
    | 'payment'
    | 'production'
    | 'stock'
    | 'job'
    | 'order'
    | 'document';
  readonly typeTitle: string;
  readonly amount?: {
    readonly value: number;
    readonly currency: string | null;
  };
  readonly quantity?: {
    readonly qty: number;
    readonly uom: string | null;
    readonly item: string;
  };
  /** How many more lines besides the one named. */
  readonly more?: number;
  /** What the record shown still waits for; 0 is all of it. */
  readonly rest?: number;
  readonly direction?: 'receive' | 'pay' | 'internalTransfer';
  readonly purpose?: string;
  readonly operation?: string;
}

export type ActivityKindCounts = Readonly<
  Record<'all' | 'edit' | 'document' | 'status', number>
>;

export interface ActivityPage extends Paged<RecordActivity> {
  readonly counts?: ActivityKindCounts;
  /** Translation keys for what the rows name. */
  readonly titles?: {
    readonly types: Readonly<Record<string, string>>;
    readonly fields: Readonly<Record<string, string>>;
    readonly lines: Readonly<Record<string, Readonly<Record<string, string>>>>;
  };
}

export interface Paged<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}

export function recordPath(type: string, id: string): string {
  return `documents/${encodeURIComponent(type)}/records/${encodeURIComponent(id)}`;
}

export function bundlePath(type: string, id: string): string {
  return `${recordPath(type, id)}/page`;
}

/** The statuses a person may edit in (server: `EDITABLE_STATUSES`); every other status reads only. */
export const EDITABLE_STATUSES: readonly DocumentStatus[] = [
  'draft',
  'returned',
];

/** The statuses after which nothing changes hands any more: the owner is locked (record-page.md, block 6). */
export const FINISHED_STATUSES: readonly DocumentStatus[] = [
  'completed',
  'closed',
  'cancelled',
];

export function isStatus(value: unknown): value is DocumentStatus {
  return DOCUMENT_STATUSES.includes(value as DocumentStatus);
}

/**
 * Whether the person may change the record now: their permission and, for a document, its status; a catalog record
 * taken out of use reads only (the server refuses its edit: `NOT_EDITABLE`).
 */
export function isEditable(bundle: RecordPageBundle): boolean {
  if (!bundle.permissions.update) return false;
  if (bundle.type.kind === 'catalog') return bundle.record.active !== false;
  const status = bundle.record.status;
  return isStatus(status) && EDITABLE_STATUSES.includes(status);
}

/** Where a rule's refusal belongs: a field of the record, or a field of a line (`row` counts from 1). */
export interface ErrorLocation {
  readonly field?: string;
  readonly line?: string;
  readonly row?: number;
}

/** The form's path of a location: `field`, or `lines.<line>.<row - 1>.<field>`. */
export function pathOfLocation(
  location: ErrorLocation | undefined,
): string | undefined {
  if (!location?.field) return undefined;
  return location.line && location.row !== undefined
    ? `lines.${location.line}.${location.row - 1}.${location.field}`
    : location.field;
}

/**
 * A failed save's field violations by field (`ApiError.fieldViolations`, documents.ts `translate`). A record page
 * marks the tabs holding these fields and moves to the first; the type's form shows each message beside its field.
 */
export function fieldErrorsOf(
  error: unknown,
): Readonly<Record<string, string>> {
  if (!(error instanceof ApiClientError)) return {};
  const payload = (error.payload ?? {}) as {
    error?: {
      message?: string;
      fieldViolations?: readonly { field?: string; description?: string }[];
      metadata?: { location?: ErrorLocation };
    };
  };
  const result: Record<string, string> = {};
  for (const violation of payload.error?.fieldViolations ?? [])
    if (violation.field && !(violation.field in result))
      result[violation.field] = violation.description ?? '';
  // A rule's refusal names its cell (`metadata.location`, documents.md "A rule's refusal names its reason and its cell"):
  // when no violation carried it, the cell is rebuilt from the location, so a refusal never lands on the page alone.
  const path = pathOfLocation(payload.error?.metadata?.location);
  if (path && !(path in result)) result[path] = payload.error?.message ?? '';
  return result;
}

/** A tab holds a field when its `fields` name it, or a line field `<line>.<field>` of a line it names. */
function holds(fields: readonly string[], field: string): boolean {
  return fields.some((name) => name === field || field.startsWith(`${name}.`));
}

/** The tabs with an error, in declaration order. */
export function tabsWithErrors(
  tabs: readonly {
    readonly value: string;
    readonly fields?: readonly string[];
  }[],
  errors: Readonly<Record<string, string>>,
): string[] {
  const failed = Object.keys(errors);
  if (!failed.length) return [];
  return tabs
    .filter((tab) => failed.some((field) => holds(tab.fields ?? [], field)))
    .map((tab) => tab.value);
}

/** A query without the record's open tab: leaving a record must not open the next one on the same tab. */
export function withoutRecordTab(search: string): string {
  const params = new URLSearchParams(search);
  if (!params.has('detailTab')) return search;
  params.delete('detailTab');
  const query = params.toString();
  return query ? `?${query}` : '';
}

/** The tab to show:the URL's when it is one of the visible tabs, else the first. */
export function resolveTab(
  requested: string | null,
  tabs: readonly { readonly value: string }[],
): string {
  return tabs.some((tab) => tab.value === requested)
    ? requested!
    : (tabs[0]?.value ?? '');
}

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** A value of an activity's field change as a person reads it. */
export function activityValue(
  field: string,
  value: unknown,
  t: Translate,
  refs?: RecordPageBundle['refs'],
  names?: Readonly<Record<string, string>>,
  language?: string,
): string {
  if (value === null || value === undefined || value === '')
    return t('recordPage.activity.emptyValue');
  if (field === 'status' && isStatus(value)) return t(`docs.statuses.${value}`);
  if (typeof value === 'string') {
    const person = refs?.users?.[value];
    if (person && /(Id|By)$/.test(field)) return person;
    const unit = refs?.units?.[value];
    if (unit && /unit/i.test(field)) return unit;
    // A catalog record (a customer, a tax template) by its name, never its id (owner 2026-12-21).
    const named = names?.[value];
    if (named) return named;
    // A day reads dd/mm/yyyy.
    if (/^\d{4}-\d{2}-\d{2}$/u.test(value)) return dayOf(value);
    // An amount the database keeps as a decimal ("73250000.00") reads as the number it is.
    if (/^-?\d+\.\d+$/u.test(value)) return readNumber(Number(value), language);
    // Never cut with "…" (rule 22): the row wraps the whole value (`break-words`).
    return value;
  }
  if (typeof value === 'boolean')
    return t(value ? 'recordPage.activity.yes' : 'recordPage.activity.no');
  if (typeof value === 'number') return readNumber(value, language);
  return t('recordPage.activity.changedValue');
}

/**
 * An older amount saved as text ("7325000") against a number on the other side of the change is that number. A
 * text with no number beside it stays text: a tax id "3600123456" is not an amount.
 */
export function asNumber(value: unknown, other: unknown): unknown {
  return typeof other === 'number' &&
    typeof value === 'string' &&
    /^-?\d+(\.\d+)?$/u.test(value)
    ? Number(value)
    : value;
}

/** 73250000 reads "73.250.000" in Vietnamese, as every other amount on the page does. */
function readNumber(value: number, language: string | undefined): string {
  return new Intl.NumberFormat(language, { maximumFractionDigits: 6 }).format(
    value,
  );
}

/** The actions with a sentence of their own (`recordPage.activity.actions.*`); others read "đã làm: <action>". */
const ACTIVITY_SENTENCES: ReadonlySet<string> = new Set([
  'record.create',
  'record.delete',
  'record.view',
  'record.export',
  'record.comment',
  'record.commentEdit',
  'record.commentDelete',
  'record.attach',
  'record.detach',
  'approval.approve',
  'approval.reject',
  'approval.selfConfirm',
  'approval.consult',
  'approval.comment',
  'approval.remind',
  // Phase 10's work on this document (assignment.md, "Ghi lại"): its rows name the source document.
  'work.create',
  'work.dispatch',
  'work.selfAssign',
  'work.claim',
  'work.return',
  'work.takeBack',
  'work.split',
  'work.done',
  'work.cancel',
  'work.reopen',
  'work.requeue',
  'work.overdue',
  'work.escalate',
]);

/** A stored day (`yyyy-mm-dd`) as dd/mm/yyyy. */
function dayOf(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/u.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

export interface ActivityLine {
  /** Stable within one row: the changed field, or the action for a row told in one sentence. */
  readonly key: string;
  /** The sentence without the actor, such as "đã đổi Trạng thái từ Nháp sang Chờ duyệt". */
  readonly text: string;
}

/**
 * The sentences of one activity row (record-page.md, "Hoạt động"): one per changed field, or one for the action.
 * The actor is drawn separately, so a screen reader and the eye read "Lan" then the sentence. A field of a hidden
 * information group reads "đã đổi Lương" without values (audit.md, "Nhóm thông tin nhạy cảm").
 */
export function activityLines(
  activity: RecordActivity,
  t: Translate,
  fieldLabel: (field: string) => string,
  refs?: RecordPageBundle['refs'],
  language?: string,
): ActivityLine[] {
  const fields = Object.entries(activity.changes?.fields ?? {});
  if (activity.people)
    refs = {
      units: {},
      ...refs,
      users: { ...refs?.users, ...activity.people },
    };
  const known = ACTIVITY_SENTENCES.has(activity.action)
    ? // A reject sends the paper back; only a flow that ends there refuses it (`details.ends`).
      activity.action === 'approval.reject' && activity.changes?.details?.ends
      ? t('recordPage.activity.rejectedEnded')
      : t(`recordPage.activity.actions.${activity.action}`)
    : '';
  if (activity.action === 'record.update' && fields.length)
    return fields.map(([field, change]) => ({
      key: field,
      text:
        change === 'hidden'
          ? t('recordPage.activity.changedHidden', { field: fieldLabel(field) })
          : t('recordPage.activity.changed', {
              field: fieldLabel(field),
              from: activityValue(
                field,
                asNumber(change.from, change.to),
                t,
                refs,
                activity.names,
                language,
              ),
              to: activityValue(
                field,
                asNumber(change.to, change.from),
                t,
                refs,
                activity.names,
                language,
              ),
            }),
    }));
  if (
    (activity.action === 'record.transition' ||
      activity.action === 'record.cancel') &&
    fields.length
  ) {
    const status = activity.changes?.fields?.status;
    if (status && status !== 'hidden')
      return [
        {
          key: 'status',
          text: t('recordPage.activity.moved', {
            from: activityValue('status', status.from, t, refs),
            to: activityValue('status', status.to, t, refs),
          }),
        },
      ];
  }
  if (activity.action === 'print.render') {
    // "đã in theo mẫu Báo giá": the template is the row's details; it read "đã làm: In" (owner 2026-12-21).
    const template = activity.changes?.details?.template;
    return [
      {
        key: 'printed',
        text:
          typeof template === 'string' && template
            ? t('recordPage.activity.printedWith', { template })
            : t('recordPage.activity.printed'),
      },
    ];
  }
  if (activity.action === 'record.emailReceived') {
    const from = activity.changes?.details?.from;
    return [
      {
        key: 'emailSent',
        text: t('recordPage.activity.emailReceived', {
          from: typeof from === 'string' ? from : '',
        }),
      },
    ];
  }
  if (activity.action === 'record.emailSent') {
    // "đã gửi báo giá cho a@x, b@y": the file and the addresses are the row's details (never a field change).
    const details = activity.changes?.details ?? {};
    const to = typeof details.to === 'string' ? details.to : '';
    const what = typeof details.what === 'string' ? details.what : '';
    if (to && what === 'reply')
      return [
        {
          key: 'emailSent',
          text: t('recordPage.activity.emailReply', { to }),
        },
      ];
    if (to)
      return [
        {
          key: 'emailSent',
          text: t('recordPage.activity.emailSent', {
            what: what
              ? t(`recordPage.activity.emailWhat.${what}`, {
                  defaultValue: what,
                })
              : '',
            to,
          }).replace(/\s{2,}/gu, ' '),
        },
      ];
  }
  if (activity.action === 'record.changeOwner') {
    const owner = activity.changes?.fields?.ownerId;
    if (owner && owner !== 'hidden')
      return [
        {
          key: 'ownerId',
          text: t('recordPage.activity.ownerChanged', {
            from: activityValue('ownerId', owner.from, t, refs),
            to: activityValue('ownerId', owner.to, t, refs),
          }),
        },
      ];
  }
  if (
    activity.action === 'accounting.invoiceHold' ||
    activity.action === 'accounting.invoiceRelease'
  ) {
    // The hold of a purchase invoice: who and when are the row's own; the date it is held until and the reason are its details.
    const details = activity.changes?.details ?? {};
    const date =
      typeof details.releaseDate === 'string' ? details.releaseDate : '';
    const reason = typeof details.reason === 'string' ? details.reason : '';
    const day = date ? dayOf(date) : '';
    const key =
      activity.action === 'accounting.invoiceRelease'
        ? day
          ? 'invoiceReleaseWas'
          : 'invoiceRelease'
        : `invoiceHold${day ? 'Until' : ''}${reason ? 'Reason' : ''}`;
    return [
      {
        key: activity.action,
        text: t(`recordPage.activity.${key}`, { date: day, reason }),
      },
    ];
  }
  return [
    {
      key: activity.action,
      text:
        known ||
        t('recordPage.activity.other', {
          action: t(`audit.actions.${activity.action}`, {
            defaultValue: t('recordPage.log.otherChange'),
          }),
        }),
    },
  ];
}

/** "Hệ thống" for a system step, the person otherwise; someone acting for another names both. */
export function activityActor(activity: RecordActivity, t: Translate): string {
  if (activity.actor.type === 'system') return t('recordPage.activity.system');
  const name = activity.actor.name ?? t('recordPage.activity.someone');
  return activity.onBehalfOf
    ? t('recordPage.activity.onBehalfOf', {
        name,
        other: activity.onBehalfOf.name ?? t('recordPage.activity.someone'),
      })
    : name;
}

export interface ActivityDocument {
  readonly type: string;
  readonly id: string | null;
  readonly number: string | null;
  readonly forbidden: boolean;
}

/**
 * The mention being typed at the caret: the text after the last "@" that starts a word, when no space follows it
 * yet. `null` when the caret is not in a mention.
 */
export function mentionQuery(
  text: string,
  caret: number,
): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf('@');
  if (at < 0) return null;
  if (at > 0 && !/\s/.test(before[at - 1])) return null;
  const query = before.slice(at + 1);
  if (/[\s@]/.test(query) || query.length > 40) return null;
  return { start: at, query };
}

/** The people still named in the text: a picked mention whose "@Name" the person deleted is dropped. */
export function keptMentions(
  text: string,
  picked: readonly PersonRef[],
): PersonRef[] {
  const seen = new Set<string>();
  return picked.filter((person) => {
    if (seen.has(person.id) || !text.includes(`@${person.name}`)) return false;
    seen.add(person.id);
    return true;
  });
}

/** Splits a comment's body into text and its mentions, for drawing the names as chips. */
export type CommentPart = (
  { kind: 'text'; text: string } | { kind: 'mention'; person: PersonRef }
) & {
  /** Where the part starts in the body: a stable key for drawing it. */
  at: number;
};

export function commentParts(
  body: string,
  mentions: readonly PersonRef[],
): CommentPart[] {
  if (!mentions.length) return [{ kind: 'text', text: body, at: 0 }];
  const names = [...mentions].sort((a, b) => b.name.length - a.name.length);
  const parts: CommentPart[] = [];
  let rest = body;
  let offset = 0;
  while (rest) {
    let best: { index: number; person: PersonRef } | null = null;
    for (const person of names) {
      const index = rest.indexOf(`@${person.name}`);
      if (index >= 0 && (!best || index < best.index)) best = { index, person };
    }
    if (!best) {
      parts.push({ kind: 'text', text: rest, at: offset });
      break;
    }
    if (best.index > 0)
      parts.push({ kind: 'text', text: rest.slice(0, best.index), at: offset });
    parts.push({
      kind: 'mention',
      person: best.person,
      at: offset + best.index,
    });
    const consumed = best.index + best.person.name.length + 1;
    rest = rest.slice(consumed);
    offset += consumed;
  }
  return parts;
}

/** The ids of the list the person came from, in its order, for ‹ › (record-page.md, header). */
const SEQUENCE_KEY = 'erp2.recordSequence';

export function rememberSequence(type: string, ids: readonly string[]): void {
  try {
    sessionStorage.setItem(
      `${SEQUENCE_KEY}:${type}`,
      JSON.stringify(ids.slice(0, 200)),
    );
  } catch {
    // Storage may be unavailable (private mode): ‹ › then stay hidden.
  }
}

export function neighboursOf(
  type: string,
  id: string,
): { previous: string | null; next: string | null } {
  try {
    const raw = sessionStorage.getItem(`${SEQUENCE_KEY}:${type}`);
    const ids = raw ? (JSON.parse(raw) as unknown) : null;
    if (!Array.isArray(ids)) return { previous: null, next: null };
    const index = ids.indexOf(id);
    if (index < 0) return { previous: null, next: null };
    return {
      previous:
        typeof ids[index - 1] === 'string' ? (ids[index - 1] as string) : null,
      next:
        typeof ids[index + 1] === 'string' ? (ids[index + 1] as string) : null,
    };
  } catch {
    return { previous: null, next: null };
  }
}

/** The road a document takes when nothing goes wrong (process.md, "Trạng thái"). */
const MAIN_PATH: readonly DocumentStatus[] = [
  'draft',
  'review',
  'approved',
  'active',
  'completed',
];

/**
 * The steps of the document's road for the status popover: the main road, plus each side state (returned, paused,
 * closed, cancelled) the document is in or went through, placed after the step it left from.
 */
export function statusSteps(
  current: DocumentStatus,
  history: RecordProcess['history'] = [],
  /**
   * What the type has: `review` is false for a type confirmed in one step (no "Chờ duyệt"), `execution` false for a type with no
   * execution part (no "Đang thực hiện", "Hoàn thành"). Both default to true; a step the document went through is kept.
   */
  road: { readonly review?: boolean; readonly execution?: boolean } = {},
): { status: DocumentStatus; state: 'done' | 'current' | 'next' }[] {
  const visited = new Set<string>(
    history.flatMap((entry) => [entry.from ?? '', entry.to]),
  );
  visited.add(current);
  const steps: DocumentStatus[] = MAIN_PATH.filter((status) => {
    if (visited.has(status)) return true;
    if (status === 'review') return road.review !== false;
    if (status === 'active' || status === 'completed')
      return road.execution !== false;
    return true;
  });
  for (const side of ['returned', 'paused', 'closed', 'cancelled'] as const) {
    if (!visited.has(side)) continue;
    const from = [...history]
      .reverse()
      .find((entry) => entry.to === side)?.from;
    const after = from && isStatus(from) ? steps.indexOf(from) : -1;
    steps.splice(after >= 0 ? after + 1 : steps.length, 0, side);
  }
  const currentIndex = steps.indexOf(current);
  return steps.map((status, index) => ({
    status,
    state:
      status === current
        ? 'current'
        : visited.has(status) || index < currentIndex
          ? 'done'
          : 'next',
  }));
}

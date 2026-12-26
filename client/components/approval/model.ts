/**
 * The approval engine as the browser reads it (`/api/approvals`, .agents/rules/approval.md), and the pure rules the
 * approval screens share: which colour a state takes, how a group's way of deciding reads, which error key a refusal
 * names. Shapes follow `server/approval/service.ts`; the API document has the exact ones.
 */
import { dayText, momentText } from '#lib/day-text';
import { ApiClientError } from '@nocobase/app-client';

import type { DocumentStatus } from '#components/document-status';

export interface PersonRef {
  readonly id: string;
  readonly name: string | null;
}

export type TaskStatus =
  | 'pending'
  | 'waiting'
  | 'approved'
  | 'rejected'
  | 'agreed'
  | 'disagreed'
  | 'transferred'
  | 'notNeeded'
  | 'cancelled';
export type RunStatus =
  'running' | 'approved' | 'rejected' | 'returned' | 'withdrawn' | 'cancelled';
export type LevelStatus =
  'waiting' | 'active' | 'passed' | 'rejected' | 'skipped' | 'carried';
export type GroupStatus = 'open' | 'passed' | 'rejected' | 'skipped';
export type DecisionMode = 'one' | 'all' | 'sequential' | 'quorum';
export type TaskKind = 'original' | 'consult' | 'after' | 'with' | 'transfer';

/** One row of `GET /approvals/tasks?view=pending|handled`. */
export interface TaskItem {
  readonly taskId: string;
  readonly kind: string;
  readonly status: string;
  readonly type: string;
  readonly typeTitle: string;
  readonly recordId: string;
  readonly number: string | null;
  readonly round: number;
  /** Where the whole round stands, whatever this person's own step did. */
  readonly runStatus?: string | null;
  readonly level: {
    readonly index: number;
    readonly title: string;
    /** `end`: refusing closes the document; anything else sends it back. */
    readonly returnTo?: string;
  } | null;
  /** The customer, the supplier or else the unit of the document. */
  readonly party?: string | null;
  readonly submitter: PersonRef | null;
  readonly delegatedFrom: PersonRef | null;
  readonly addedBy: PersonRef | null;
  readonly dueAt: string | null;
  readonly overdue: boolean;
  /** What the document costs, when its type has an amount field (`server/approval/money.ts`). */
  readonly amount?: number | null;
  readonly createdAt: string;
  readonly decidedAt: string | null;
}

/** One row of `GET /approvals/tasks?view=submitted`: a round I sent. */
export interface SubmittedItem {
  readonly runId: string;
  readonly status: string;
  readonly type: string;
  readonly typeTitle: string;
  readonly recordId: string;
  readonly number: string | null;
  readonly round: number;
  readonly level: { readonly index: number; readonly title: string } | null;
  /** Every step waiting now (several under a Song song), for "Đang chờ A và B". Absent in older answers. */
  readonly active?: readonly {
    readonly index: number;
    readonly title: string;
  }[];
  readonly flowTitle: string | null;
  readonly submittedAt: string;
  readonly endedAt: string | null;
}

export interface TaskPage<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}

export interface TaskActions {
  readonly approve: boolean;
  readonly reject: boolean;
  readonly answer: boolean;
  readonly consult: boolean;
  readonly addAfter: boolean;
  readonly addWith: boolean;
  readonly transfer: boolean;
}

export interface DocumentFieldInfo {
  readonly name: string;
  readonly type: string;
  readonly title: string;
  readonly ref?: 'user' | 'unit';
}

/** `GET /approvals/tasks/:taskId`. */
export interface TaskDetail {
  /** A sales order over the customer's limit that this person may approve past: asked before "Duyệt". */
  readonly overCredit?: {
    readonly outstanding: number;
    readonly limit: number;
  };
  readonly taskId: string;
  readonly runId: string;
  readonly type: string;
  readonly typeTitle: string;
  readonly round: number;
  readonly submitter: PersonRef | null;
  readonly submittedAt: string;
  readonly delegatedFrom: PersonRef | null;
  readonly addedBy: PersonRef | null;
  readonly decidedAt: string | null;
  readonly recordId: string;
  readonly number: string | null;
  readonly kind: string;
  readonly status: string;
  readonly comment: string | null;
  readonly dueAt: string | null;
  readonly level: {
    readonly index: number;
    readonly title: string;
    readonly returnTo: string;
    readonly allowAdd: boolean;
    readonly allowTransfer: boolean;
  } | null;
  readonly actions: TaskActions;
  readonly returnTargets: readonly {
    readonly index: number;
    readonly title: string;
  }[];
  readonly document: Readonly<Record<string, unknown>> | null;
  readonly fields?: readonly DocumentFieldInfo[];
}

export interface ProgressTask {
  readonly taskId: string;
  readonly pass: number;
  readonly assignee: PersonRef | null;
  readonly kind: string;
  readonly parentId: string | null;
  readonly addedBy: PersonRef | null;
  readonly delegatedFrom: PersonRef | null;
  readonly status: string;
  readonly auto: string | null;
  readonly comment: string | null;
  readonly dueAt: string | null;
  readonly decidedAt: string | null;
  readonly createdAt: string;
}

export interface ProgressGroup {
  readonly index: number;
  readonly title: string | null;
  readonly mode: DecisionMode;
  readonly quorum: number | null;
  readonly status: GroupStatus;
  readonly members: readonly (PersonRef | null)[];
}

export interface ProgressLevel {
  readonly index: number;
  readonly key: string;
  readonly title: string;
  readonly status: LevelStatus;
  readonly skipReason: 'condition' | 'empty' | null;
  /** The step of the diagram this level runs; null for a run of the first shape. */
  readonly node?: string | null;
  /** The levels right before this one (a Song song's branches share the same). Absent: a line, the one before. */
  readonly after?: readonly number[];
  readonly pass: number;
  readonly groups: readonly ProgressGroup[];
  readonly tasks: readonly ProgressTask[];
}

/** One round of `GET /approvals/documents/:type/:id/progress`, newest first. */
export interface ProgressRound {
  readonly runId: string;
  readonly round: number;
  readonly flowTitle: string | null;
  readonly flowVersion: number;
  readonly status: string;
  readonly submitter: PersonRef | null;
  /** Who sent this round, when not the maker of the document (`submitter`). */
  readonly sentBy?: PersonRef | null;
  readonly submittedAt: string;
  readonly endedAt: string | null;
  readonly currentLevel: number | null;
  /** Every step waiting now: more than one while a Song song is open. Absent in older answers. */
  readonly active?: readonly number[];
  readonly levels: readonly ProgressLevel[];
}

/** One row of the progress block: a step, or the branches of a Song song side by side (docs/design/luong-duyet-dag.md, 7). */
export type ProgressRow =
  | { readonly kind: 'single'; readonly level: ProgressLevel }
  | {
      readonly kind: 'parallel';
      readonly lanes: readonly (readonly ProgressLevel[])[];
    };

/**
 * The levels of a round as rows. Levels that start from the same earlier levels are the branches of a Song song; each
 * branch goes on with the one step that follows it alone, so a branch of two steps stays one column. A run of the first
 * shape has no `after` and reads as a line.
 */
export function progressRows(
  levels: readonly ProgressLevel[],
): readonly ProgressRow[] {
  const afterOf = (level: ProgressLevel): readonly number[] =>
    level.after ?? (level.index === 0 ? [] : [level.index - 1]);
  const keyOf = (level: ProgressLevel) => afterOf(level).join(',');
  const byKey = new Map<string, ProgressLevel[]>();
  for (const level of levels)
    byKey.set(keyOf(level), [...(byKey.get(keyOf(level)) ?? []), level]);
  const used = new Set<number>();
  const rows: ProgressRow[] = [];
  for (const level of levels) {
    if (used.has(level.index)) continue;
    const siblings = byKey.get(keyOf(level)) ?? [];
    if (siblings.length < 2) {
      used.add(level.index);
      rows.push({ kind: 'single', level });
      continue;
    }
    const lanes = siblings.map((first) => {
      const lane = [first];
      used.add(first.index);
      for (;;) {
        const last = lane[lane.length - 1];
        const next = levels.filter((item) => {
          const after = afterOf(item);
          return after.length === 1 && after[0] === last.index;
        });
        if (next.length !== 1 || (byKey.get(keyOf(next[0]))?.length ?? 0) > 1)
          break;
        lane.push(next[0]);
        used.add(next[0].index);
      }
      return lane;
    });
    rows.push({ kind: 'parallel', lanes });
  }
  return rows;
}

/**
 * The steps waiting now, for "Đang chờ A và B" (7): the title of each, up to two by name, then "N bước song song".
 */
export function waitingTitles(
  active: readonly { readonly title: string }[],
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  if (active.length <= 2)
    return active.map((step) => step.title).join(t('luotChay.and'));
  return t('luotChay.parallelCount', { count: active.length });
}

export type BadgeTone = 'neutral' | 'info' | 'warning' | 'success' | 'danger';

/** A person's task: waiting is amber, a yes green, a no red, handed on blue, the rest grey. Always with its words. */
export function taskTone(status: string): BadgeTone {
  switch (status) {
    case 'pending':
      return 'warning';
    case 'approved':
    case 'agreed':
      return 'success';
    case 'rejected':
    case 'disagreed':
      return 'danger';
    case 'transferred':
      return 'info';
    default:
      return 'neutral';
  }
}

/** A round reads in the colours of the document status it leads to. */
export function runDocumentStatus(status: string): DocumentStatus {
  switch (status) {
    case 'running':
      return 'review';
    case 'approved':
      return 'approved';
    case 'returned':
      return 'returned';
    case 'withdrawn':
      return 'draft';
    default:
      return 'cancelled';
  }
}

export function levelTone(status: string): BadgeTone {
  switch (status) {
    case 'active':
      return 'warning';
    case 'passed':
    case 'carried':
      return 'success';
    case 'rejected':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function groupTone(status: string): BadgeTone {
  return status === 'open'
    ? 'warning'
    : status === 'passed'
      ? 'success'
      : status === 'rejected'
        ? 'danger'
        : 'neutral';
}

const KNOWN_TASK_STATUSES = new Set<string>([
  'pending',
  'waiting',
  'approved',
  'rejected',
  'agreed',
  'disagreed',
  'transferred',
  'notNeeded',
  'cancelled',
]);
const KNOWN_RUN_STATUSES = new Set<string>([
  'running',
  'approved',
  'rejected',
  'returned',
  'withdrawn',
  'cancelled',
]);

/** The translation key of a task status; an unknown one reads as "other". */
export function taskStatusKey(status: string): string {
  return `approval.taskStatus.${KNOWN_TASK_STATUSES.has(status) ? status : 'other'}`;
}

export function runStatusKey(status: string): string {
  return `approval.runStatus.${KNOWN_RUN_STATUSES.has(status) ? status : 'other'}`;
}

/** The approval reasons the client words (`approval.errors.*`); anything else reads as a generic failure. */
const APPROVAL_REASONS = new Set([
  'DOC_TYPE_NOT_FOUND',
  'DOC_NOT_FOUND',
  'TASK_NOT_FOUND',
  'TASK_NOT_PENDING',
  'NOT_ALLOWED',
  'SELF_APPROVAL',
  'USER_NOT_FOUND',
  'RETURN_TARGET_INVALID',
  'REASON_REQUIRED',
  'NOT_INVOLVED',
  'FLOW_NOT_FOUND',
  'FLOW_INVALID',
  'FLOW_CONFLICT',
  'FLOW_DEFAULT',
  'FLOW_USED',
  'FLOW_ORDER_INVALID',
  'DELEGATION_NOT_FOUND',
  'DELEGATION_INVALID',
  'DELEGATION_OVERLAP',
]);

export interface ApprovalRefusal {
  readonly reason?: string;
  /** `approval.errors.<reason>` when the reason is one of the engine's. */
  readonly key?: string;
  /** The path in a flow definition a `FLOW_INVALID` names, such as `levels.1.groups.0.quorum`. */
  readonly field?: string;
  readonly status?: number;
}

export function refusalOf(error: unknown): ApprovalRefusal {
  if (!(error instanceof ApiClientError)) return {};
  const reason = error.reason ?? undefined;
  const payload = (error.payload ?? {}) as {
    error?: { fieldViolations?: readonly { field?: string }[] };
  };
  return {
    reason,
    status: error.status,
    key:
      reason && APPROVAL_REASONS.has(reason)
        ? `approval.errors.${reason}`
        : undefined,
    field: payload.error?.fieldViolations?.[0]?.field,
  };
}

/** The display name of a person reference, or the fallback when the account is gone. */
export function personName(
  person: PersonRef | null | undefined,
  fallback: string,
): string {
  return person?.name?.trim() || fallback;
}

/** `GET /approvals/tasks` with its query. */
export function tasksPath(input: {
  readonly view: 'pending' | 'handled' | 'submitted';
  readonly type?: string | null;
  readonly overdue?: boolean;
  readonly cursor?: string | null;
  readonly limit?: number;
}): string {
  const query = new URLSearchParams({ view: input.view });
  if (input.type) query.set('type', input.type);
  if (input.overdue) query.set('overdue', 'true');
  if (input.cursor) query.set('cursor', input.cursor);
  query.set('limit', String(input.limit ?? 50));
  return `approvals/tasks?${query.toString()}`;
}

export function progressPath(type: string, recordId: string): string {
  return `approvals/documents/${encodeURIComponent(type)}/${encodeURIComponent(recordId)}/progress`;
}

export function taskPath(taskId: string): string {
  return `approvals/tasks/${encodeURIComponent(taskId)}`;
}

/** Hours to a short duration in words' parts: whole days when it divides, else hours. */
export function hoursParts(hours: number): {
  readonly unit: 'days' | 'hours';
  readonly count: number;
} {
  return hours % 24 === 0 && hours >= 24
    ? { unit: 'days', count: hours / 24 }
    : { unit: 'hours', count: hours };
}

/** Whether a due time has passed. */
export function isOverdue(dueAt: string | null, now = Date.now()): boolean {
  return Boolean(dueAt) && new Date(dueAt!).getTime() < now;
}

/** A field's value in words: numbers grouped, dates in the locale, yes or no, lists joined. */
export function formatValue(
  value: unknown,
  type: string,
  locale: string,
  t: (key: string) => string,
): string {
  if (typeof value === 'boolean')
    return t(value ? 'approval.task.yes' : 'approval.task.no');
  if (
    typeof value === 'number' ||
    (/^(integer|decimal|number|float|money|bigInt)$/u.test(type) &&
      value !== '' &&
      !Number.isNaN(Number(value)))
  )
    return Number(value).toLocaleString(locale);
  if (
    typeof value === 'string' &&
    /^(date|datetime|dateOnly|timestamp)$/u.test(type)
  ) {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? value
      : type === 'date' || type === 'dateOnly'
        ? dayText(value)
        : momentText(value);
  }
  if (Array.isArray(value)) return value.map(String).join(', ');
  if (value && typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

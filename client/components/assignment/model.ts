/**
 * What the work assignment screens share (assignment.md, "Giao diện"; `.agents/rules/assignment.md`): the shapes of
 * `/api/work`, the query keys, the views and the refusals in words.
 */
import { ApiClientError } from '@nocobase/app-client';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

/** The keys every work list and count share, so one action refreshes them all. */
export const WORK_QUERY = ['erp2', 'work'] as const;
export const WORK_VIEWS = ['mine', 'queue', 'done'] as const;
export type WorkView = (typeof WORK_VIEWS)[number];
export type WorkStatus = 'queued' | 'assigned' | 'done' | 'cancelled';

export interface WorkTypeRef {
  readonly type: string;
  readonly typeTitle: string;
  readonly tone?: string | null;
}

/** One item as `/api/work/items` lists it. */
export interface WorkItem {
  readonly id: string;
  readonly stepId: string;
  readonly status: WorkStatus;
  readonly queueKind: 'dispatch' | 'pool' | null;
  readonly source: WorkTypeRef & {
    readonly id: string;
    readonly number: string | null;
  };
  readonly target: WorkTypeRef;
  readonly lineIds: readonly string[] | null;
  /** Whether the module lets this work be split by lines. */
  readonly splitLines: boolean;
  readonly unit: { readonly id: string; readonly title: string } | null;
  readonly assignee: { readonly id: string; readonly name: string } | null;
  readonly arrivedAt: string;
  readonly assignedAt: string | null;
  readonly dueAt: string | null;
  readonly overdue: boolean;
  readonly downstream: { readonly type: string; readonly id: string } | null;
  readonly doneAt: string | null;
  readonly cancelledAt: string | null;
  /** The reason the last person gave it back. */
  readonly note: string | null;
  readonly returnedBy?: PersonRef | null;
  /** The step's name, a translation key. */
  readonly title?: string | null;
  readonly summary?: WorkSummary | null;
  readonly assignedBy?: PersonRef | null;
  readonly updatedAt: string;
}

/** What the list shows of an item's source (server/assignment/describe.ts). */
export interface WorkSummary {
  readonly party: string | null;
  readonly goods: { readonly name: string; readonly more: number } | null;
  readonly next?: { readonly itemId: string; readonly qty: number } | null;
  readonly done: number | null;
  readonly left: number | null;
  readonly uom: string | null;
  /** The source's own date for this step, `YYYY-MM-DD`. */
  readonly due?: string | null;
  readonly drafts: readonly {
    readonly id: string;
    readonly type: string;
    readonly number: string | null;
  }[];
  /** The job card a work order's work opens first, while one is unfinished. */
  readonly card?: {
    readonly id: string;
    readonly type: string;
    readonly number: string | null;
  } | null;
  readonly supply?:
    | {
        readonly kind: 'issue';
        readonly short: number;
        readonly ready: boolean;
      }
    | {
        readonly kind: 'deliver';
        readonly can: number;
        readonly left: number;
        readonly ready: boolean;
      }
    | null;
  readonly amount: number | null;
}

export interface WorkActions {
  readonly create: boolean;
  readonly giveBack: boolean;
  /** Change who does work already given. */
  readonly reassign?: boolean;
  readonly dispatch: boolean;
  readonly selfAssign: boolean;
  readonly split: boolean;
  readonly claim: boolean;
  readonly takeBack: boolean;
}

/** One item with what the viewer may do on it now (`GET /api/work/items/:id`). */
export interface WorkDetail extends WorkItem {
  readonly sourceStatus: string | null;
  /** The source lines the item covers, in the source's order; `position` is the line's place in the source. */
  readonly lines: readonly { readonly id: string; readonly position: number }[];
  readonly actions: WorkActions;
}

export interface WorkQueueUnit {
  readonly id: string;
  readonly title: string;
  readonly role: 'dispatch' | 'pool';
}

export interface WorkPage {
  readonly items: readonly WorkItem[];
  readonly nextCursor: string | null;
  readonly units: readonly WorkQueueUnit[];
}

/** Who "Chia cho…" offers for a unit. */
export interface WorkCandidates {
  readonly people: readonly {
    readonly id: string;
    readonly name: string;
    readonly open: number;
    readonly dispatcher: boolean;
  }[];
  readonly units: readonly {
    readonly id: string;
    readonly title: string;
    readonly mode: IntakeMode;
  }[];
}

export const INTAKE_MODES = ['dispatch', 'direct', 'pool'] as const;
/** 'auto' is no longer offered; the server reads it as 'dispatch'. */
export type IntakeMode = (typeof INTAKE_MODES)[number] | 'auto';
export const AUTO_MODES = ['roundRobin', 'leastOpen'] as const;
export type AutoMode = (typeof AUTO_MODES)[number];

export interface PersonRef {
  readonly id: string;
  readonly name: string;
}

/** A unit's "Nhận việc" (`GET /api/work/units/:unitId/intake`). */
export interface UnitIntake {
  readonly unitId: string;
  readonly mode: IntakeMode;
  readonly assignee: PersonRef | null;
  readonly autoMode: AutoMode | null;
  /** Head and deputies (`default`) first, then the people named. */
  readonly dispatchers: readonly (PersonRef & { readonly default: boolean })[];
  readonly autoAssignees: readonly PersonRef[];
  readonly members: readonly (PersonRef & { readonly open: number })[];
}

export const TARGET_RULES = ['fixed', 'field', 'sourceUnit'] as const;
export type TargetRule = (typeof TARGET_RULES)[number];

/** A step of Quy trình › Phân việc (`GET /api/work/steps`). */
export interface WorkStep {
  readonly id: string;
  readonly sourceType: string;
  readonly partKey: string;
  readonly targetType: string;
  readonly title: string;
  readonly on: string;
  readonly splitLines: boolean;
  readonly enabled: boolean;
  readonly targetRule: TargetRule;
  readonly targetUnitId: string | null;
  readonly targetUnitTitle: string | null;
  /** How the fixed unit takes work; null without a fixed unit or for one that no longer exists. */
  readonly targetUnitIntake?: IntakeMode | null;
  readonly targetField: string | null;
  readonly dispatchDueHours: number | null;
  readonly workDueHours: number | null;
  readonly version: number;
  readonly updatedAt: string | null;
  readonly unitFields: readonly {
    readonly name: string;
    readonly title: string;
  }[];
}

export function itemsPath(input: {
  readonly view: WorkView;
  readonly unitId?: string | null;
  readonly limit?: number;
}): string {
  const query = new URLSearchParams({ view: input.view });
  if (input.unitId) query.set('unitId', input.unitId);
  if (input.limit) query.set('limit', String(input.limit));
  return `work/items?${query}`;
}

export const itemPath = (id: string) => `work/items/${encodeURIComponent(id)}`;

/** The event a work action fires, so lists outside the query cache (`useListData`) read again. */
export const WORK_CHANGED_EVENT = 'erp2:work-changed';

/** Refreshes every work list, count and detail after an action. */
export function useRefreshWork(): () => void {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: WORK_QUERY });
    window.dispatchEvent(new Event(WORK_CHANGED_EVENT));
  };
}

/** Calls `reload` whenever a work action somewhere on the page changed the work. */
export function useOnWorkChanged(reload: () => void): void {
  useEffect(() => {
    window.addEventListener(WORK_CHANGED_EVENT, reload);
    return () => window.removeEventListener(WORK_CHANGED_EVENT, reload);
  }, [reload]);
}

const REASONS = new Set([
  'ITEM_NOT_FOUND',
  'ITEM_TAKEN',
  'ITEM_NOT_OPEN',
  'NOT_ALLOWED',
  'REASON_REQUIRED',
  'TARGET_INVALID',
  'LINES_INVALID',
  'STEP_NOT_FOUND',
  'STEP_INVALID',
  'STEP_CONFLICT',
  'INTAKE_INVALID',
  'WORK_NOT_ASSIGNED',
]);

/** A refusal of `/api/work` in words: `assignment.errors.<reason>`, or the generic failure. */
export function workRefusal(error: unknown): {
  readonly key: string;
  readonly reason?: string;
  readonly field?: string;
} {
  if (!(error instanceof ApiClientError)) return { key: 'assignment.failed' };
  const reason = error.reason ?? undefined;
  const payload = (error.payload ?? {}) as {
    error?: { fieldViolations?: readonly { field?: string }[] };
  };
  return {
    key:
      reason && REASONS.has(reason)
        ? `assignment.errors.${reason}`
        : 'assignment.failed',
    ...(reason ? { reason } : {}),
    ...(payload.error?.fieldViolations?.[0]?.field
      ? { field: payload.error.fieldViolations[0].field }
      : {}),
  };
}

/**
 * The Vietnamese name of a document type: its title key translated. A key nobody translated (it comes back as the key,
 * as the type's own code, or as a dotted path) is never shown to a person: the empty word is returned and the caller
 * leaves the type out or says "chứng từ" (`typeWord`).
 */
export function typeLabel(
  type: string,
  typeTitle: string,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  const label = t(typeTitle, { defaultValue: typeTitle }).trim();
  if (!label || label === type || /^[\w-]+(\.[\w-]+)+$/u.test(label)) return '';
  return label;
}

/** The type's name, or the plain word "chứng từ" for a type nobody has named: never its code ("receipt"). */
export function typeWord(
  type: string,
  typeTitle: string,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  return typeLabel(type, typeTitle, t) || t('inboxPage.row.document');
}

/** "Lập B từ A-001": the type to create, then the source's number (or its type when it has none). */
export function workTitleParts(
  item: Pick<WorkItem, 'source' | 'target'>,
  t: (key: string, options?: Record<string, unknown>) => string,
): { target: string; source: string } {
  const target = typeWord(item.target.type, item.target.typeTitle, t);
  return {
    // Said in the middle of a sentence ("Lập lệnh sản xuất"): no capital of its own.
    target: target.charAt(0).toLocaleLowerCase() + target.slice(1),
    source:
      item.source.number ??
      typeWord(item.source.type, item.source.typeTitle, t),
  };
}

/** Hours from now to a deadline, rounded; negative when past. */
export function hoursLeft(dueAt: string, now = Date.now()): number {
  return Math.round((new Date(dueAt).getTime() - now) / 3_600_000);
}

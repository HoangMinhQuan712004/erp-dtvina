import type { Knex } from 'knex';

import type {
  DocumentCaller,
  DocumentFilterCondition,
  DocumentService,
} from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import { companyToday } from './company-today.js';
import { companyTotal, hasWorth } from './home-amounts.js';
import { money } from './reports/shared.js';

/**
 * What the home page's "Cần xử lý" adds to the plain counts of `accounting/homeSummary` (the redo of 2026-12-13,
 * `storage/ui-workflow/vong-3/trang-chu/ghi-chu.md`): the module, the group and the urgency of each kind of work, the
 * documents of the caller that were sent back, the work given to the caller, and who and how much waits in the approvals.
 * Every figure follows the caller's own roles: a kind of document the caller may not view is not counted, and a
 * document list is read through the document service, so the record scope applies.
 */

export type HomeModule =
  | 'accounting'
  | 'purchasing'
  | 'sales'
  | 'stock'
  | 'fixedAssets'
  | 'manufacturing';
export type HomeGroup = 'overdue' | 'waiting' | 'open';
export type HomeUrgency = 'high' | 'medium' | 'low';

/** The module a document type or catalog is shown under on the menu rail; null when it belongs to none (settings). */
export function moduleOfType(
  key: string,
  subsystem: string,
): HomeModule | null {
  if (key === 'salesInvoice') return 'sales';
  if (key === 'purchaseInvoice') return 'purchasing';
  if (key === 'dunning' || key === 'dunningType') return 'sales';
  if (key.startsWith('asset')) return 'fixedAssets';
  if (
    subsystem === 'accounting' ||
    subsystem === 'purchasing' ||
    subsystem === 'sales' ||
    subsystem === 'stock' ||
    subsystem === 'fixedAssets'
  )
    return subsystem;
  return null;
}

/** The kinds of work the answer names, with their place in it. */
export const WORK_KINDS = {
  overdueSales: { group: 'overdue', urgency: 'high', module: 'sales' },
  overduePurchase: { group: 'overdue', urgency: 'high', module: 'purchasing' },
  returned: { group: 'waiting', urgency: 'high', module: 'accounting' },
  approvals: { group: 'waiting', urgency: 'high', module: 'accounting' },
  assigned: { group: 'waiting', urgency: 'medium', module: 'accounting' },
  // Work in the queues of the caller's departments that nobody has taken or been given.
  unclaimed: { group: 'waiting', urgency: 'medium', module: 'accounting' },
  purchaseDueSoon: {
    group: 'waiting',
    urgency: 'medium',
    module: 'purchasing',
  },
  // "Còn dở" in the approved sketch (p2/4-hang-ngay): a payment not matched to an invoice is unfinished work, not
  // something that waits for this person.
  unallocatedPayments: {
    group: 'open',
    urgency: 'medium',
    module: 'accounting',
  },
  draftSales: { group: 'open', urgency: 'low', module: 'sales' },
  draftPurchase: { group: 'open', urgency: 'low', module: 'purchasing' },
  draftVouchers: { group: 'open', urgency: 'low', module: 'accounting' },
} as const satisfies Record<
  string,
  { group: HomeGroup; urgency: HomeUrgency; module: HomeModule }
>;
export type WorkKey = keyof typeof WORK_KINDS;

const URGENCY_RANK: Record<HomeUrgency, number> = {
  high: 0,
  medium: 1,
  low: 2,
};
const KEY_ORDER = Object.keys(WORK_KINDS) as WorkKey[];

/** Most urgent first; within one urgency the order of `WORK_KINDS`. */
export function byUrgency(
  items: readonly { key: WorkKey; urgency: HomeUrgency }[],
): WorkKey[] {
  return [...items]
    .sort(
      (a, b) =>
        URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency] ||
        KEY_ORDER.indexOf(a.key) - KEY_ORDER.indexOf(b.key),
    )
    .map((item) => item.key);
}

/** The most one list reads: ids beyond it are counted as "capped". */
const CAP = 500;

/** A column's value as text: a string as it is, a number written out, anything else empty. */
const textOf = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

const iso = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  const at = value instanceof Date ? value : new Date(textOf(value));
  return Number.isNaN(at.getTime()) ? null : at.toISOString();
};
/** The company's day of a column that holds a day or a moment. */
const dayOf = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return companyToday(value);
  const text = textOf(value);
  return /^\d{4}-\d{2}-\d{2}$/u.test(text.slice(0, 10)) && text.length <= 10
    ? text
    : iso(value)
      ? companyToday(new Date(text))
      : null;
};

export interface TypeInfo {
  readonly key: string;
  readonly subsystem: string;
  readonly kind: 'document' | 'catalog';
  readonly title: string;
}

export interface QueueDeps {
  readonly knex: Knex;
  readonly documents: DocumentService;
  readonly caller: DocumentCaller;
  readonly currency: string;
  readonly typeOf: (key: string) => TypeInfo | undefined;
  readonly today: string;
}

/** A figure that spans modules: how many of it each module holds. */
export interface Spread {
  readonly count: number;
  readonly capped: boolean;
  readonly amount?: number;
  readonly byModule: Partial<Record<HomeModule, number>>;
  /** The module that holds the most of it. */
  readonly module: HomeModule;
}

const dominant = (
  byModule: Partial<Record<HomeModule, number>>,
  fallback: HomeModule,
): HomeModule => {
  let best: HomeModule = fallback;
  let most = 0;
  for (const [module, count] of Object.entries(byModule))
    if ((count ?? 0) > most) {
      most = count ?? 0;
      best = module as HomeModule;
    }
  return best;
};

/** Whether the caller's roles let them view the type; false is "not in the answer", anything else is a failure. */
async function may(deps: QueueDeps, type: string): Promise<boolean> {
  try {
    await deps.documents.assertCanView(deps.caller, type);
    return true;
  } catch (error) {
    if (error instanceof DocumentError && error.reason === 'ACTION_DENIED')
      return false;
    throw error;
  }
}

/**
 * The total in the company's currency of the documents that are worth money, of every type; a type whose money the person
 * may not see is left out of the sum, and there is no total when one of them cannot be added up. `asApprover`: somebody
 * asked to approve a document sees its amount whatever their price rights.
 */
async function totalOf(
  deps: QueueDeps,
  amounts: Map<string, string[]>,
  asApprover = false,
): Promise<number | undefined> {
  let total = 0;
  let any = false;
  for (const [type, ids] of amounts) {
    if (!hasWorth(type)) continue;
    if (!asApprover && !(await deps.documents.seesTotal(deps.caller, type)))
      continue;
    const worth = await companyTotal(deps.knex, type, ids, deps.currency);
    if (worth === undefined) return undefined;
    any = true;
    total += worth;
  }
  return any ? money(total) : undefined;
}

// ---------------------------------------------------------------------------------------------------------------------
// Documents of the caller that were sent back
// ---------------------------------------------------------------------------------------------------------------------

export interface ReturnedFigure extends Spread {
  /** The ids of the documents, by type, for the card that names who sent the latest one back. */
  readonly ids: ReadonlyMap<string, readonly string[]>;
}

/**
 * "Chứng từ của bạn bị trả lại": the documents the caller owns that are in the status `returned`. The types to look at come
 * from the caller's approval runs that ended returned (one statement); each is then read through the document service, so
 * the figure is the list's own and never counts a document the caller could not open.
 */
export async function returnedFigure(
  deps: QueueDeps,
): Promise<ReturnedFigure | undefined> {
  const candidates = (await deps
    .knex('approval_runs as r')
    .distinct('r.type')
    .where('r.submitter_id', deps.caller.userId)
    .where('r.status', 'returned')
    .whereNotExists(function () {
      this.select(deps.knex.raw('1'))
        .from('approval_runs as later')
        .whereRaw('later.type = r.type')
        .whereRaw('later.record_id = r.record_id')
        .whereRaw('later.round > r.round');
    })) as { type: string }[];
  const byModule: Partial<Record<HomeModule, number>> = {};
  const ids = new Map<string, string[]>();
  let count = 0;
  let capped = false;
  await Promise.all(
    candidates.map(async ({ type }) => {
      const info = deps.typeOf(type);
      const module = info ? moduleOfType(type, info.subsystem) : null;
      if (!info || !module || !(await may(deps, type))) return;
      const filter: DocumentFilterCondition[] = [
        { field: 'status', op: 'eq', value: 'returned' },
        { field: 'ownerId', op: 'eq', value: deps.caller.userId },
      ];
      const found = await deps.documents.list(
        deps.caller,
        type,
        { filter, includeCancelled: false, sort: ['createdAt'] },
        { idsOnly: true },
      );
      const list = found.items.map((item) => String(item.id));
      if (!list.length) return;
      ids.set(type, list.slice(0, CAP));
      byModule[module] = (byModule[module] ?? 0) + list.length;
      count += list.length;
      if (list.length > CAP) capped = true;
    }),
  );
  if (!count) return undefined;
  const amount = await totalOf(deps, ids);
  return {
    count,
    capped,
    ...(amount === undefined ? {} : { amount }),
    byModule,
    module: dominant(byModule, 'accounting'),
    ids,
  };
}

export interface ReturnedBy {
  readonly type: string;
  readonly typeTitle: string;
  readonly recordId: string;
  readonly number: string | null;
  readonly by: string | null;
  readonly at: string | null;
  readonly reason: string | null;
}

/** Who sent the caller's latest returned document back, when, and the reason they gave (the card "làm trước"). */
export async function latestReturn(
  deps: QueueDeps,
  figure: ReturnedFigure,
): Promise<ReturnedBy | undefined> {
  let best:
    | { type: string; recordId: string; number: string | null; endedAt: Date }
    | undefined;
  for (const [type, list] of figure.ids) {
    const [run] = (await deps
      .knex('approval_runs')
      .select('record_id', 'number', 'ended_at')
      .where('type', type)
      .where('status', 'returned')
      .whereIn('record_id', list)
      .orderBy('ended_at', 'desc')
      .limit(1)) as {
      record_id: string;
      number: string | null;
      ended_at: Date | string;
    }[];
    if (!run) continue;
    const endedAt = new Date(run.ended_at);
    if (!best || endedAt > best.endedAt)
      best = {
        type,
        recordId: run.record_id,
        number: run.number,
        endedAt,
      };
  }
  if (!best) return undefined;
  const [task] = (await deps
    .knex('approval_tasks as t')
    .join('approval_runs as r', 'r.id', 't.run_id')
    .select('t.assignee_id', 't.comment', 't.decided_at')
    .where('r.type', best.type)
    .where('r.record_id', best.recordId)
    .where('r.status', 'returned')
    .where('t.status', 'rejected')
    .orderBy('t.decided_at', 'desc')
    .limit(1)) as {
    assignee_id: string;
    comment: string | null;
    decided_at: Date | string | null;
  }[];
  return {
    type: best.type,
    typeTitle: deps.typeOf(best.type)?.title ?? best.type,
    recordId: best.recordId,
    number: best.number,
    by: task?.assignee_id ?? null,
    at: iso(task?.decided_at) ?? best.endedAt.toISOString(),
    reason: task?.comment ?? null,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Work given to the caller
// ---------------------------------------------------------------------------------------------------------------------

export interface AssignedFigure extends Spread {
  /** How many of them are due today. */
  readonly dueToday: number;
  /** How many were due before today. */
  readonly overdue: number;
}

/**
 * "Việc được giao cho bạn": the open ToDo given to the caller by hand (`todos`) and the work items a step gave them
 * (`workItems`, status `assigned`), on records of types the caller may view. A ToDo or a work item shares the record's view
 * with its assignee, so the record is theirs to open whatever the record scope.
 */
export async function assignedFigure(
  deps: QueueDeps,
): Promise<AssignedFigure | undefined> {
  const me = deps.caller.userId;
  const [todos, items] = await Promise.all([
    deps
      .knex('todos')
      .select('reference_type', 'reference_name', 'due_date')
      .where('allocated_to', me)
      .where('status', 'open')
      .limit(CAP + 1) as Promise<
      { reference_type: string; reference_name: string; due_date: unknown }[]
    >,
    deps
      .knex('work_items')
      .select('source_type', 'source_id', 'due_at')
      .where('assignee_id', me)
      .where('status', 'assigned')
      // A document on hold keeps its work, out of sight until it is resumed.
      .whereNotIn(
        'source_id',
        deps.knex('doc_registry').select('record_id').where('status', 'paused'),
      )
      .limit(CAP + 1) as Promise<
      { source_type: string; source_id: string; due_at: unknown }[]
    >,
  ]);
  const rows = [
    ...todos.map((row) => ({
      type: row.reference_type,
      id: row.reference_name,
      due: dayOf(row.due_date),
      given: false,
    })),
    ...items.map((row) => ({
      type: row.source_type,
      id: row.source_id,
      due: dayOf(row.due_at),
      given: true,
    })),
  ];
  const allowed = new Map<string, boolean>();
  const byModule: Partial<Record<HomeModule, number>> = {};
  const ids = new Map<string, string[]>();
  let count = 0;
  let dueToday = 0;
  let overdue = 0;
  for (const row of rows) {
    let ok = allowed.get(row.type);
    if (ok === undefined) {
      const info = deps.typeOf(row.type);
      ok =
        !!info &&
        moduleOfType(row.type, info.subsystem) !== null &&
        (await may(deps, row.type));
      allowed.set(row.type, ok);
    }
    const info = deps.typeOf(row.type);
    // A work item is the person's own whether or not they may open the list of what it came from (a storekeeper
    // receives for a purchase order they cannot read): "Công việc" lists it, so the home page counts it.
    if (!info || (!ok && !row.given)) continue;
    const module = moduleOfType(row.type, info.subsystem) ?? 'accounting';
    byModule[module] = (byModule[module] ?? 0) + 1;
    count += 1;
    if (row.due === deps.today) dueToday += 1;
    else if (row.due && row.due < deps.today) overdue += 1;
    // Money is added up only from what the person may read.
    if (!ok) continue;
    const list = ids.get(row.type) ?? [];
    list.push(row.id);
    ids.set(row.type, list);
  }
  if (!count) return undefined;
  const amount = await totalOf(deps, ids);
  return {
    count: Math.min(count, CAP),
    capped: rows.length > CAP || count > CAP,
    ...(amount === undefined ? {} : { amount }),
    byModule,
    module: dominant(byModule, 'accounting'),
    dueToday,
    overdue,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Approvals that wait for the caller
// ---------------------------------------------------------------------------------------------------------------------

export interface ApprovalFigure extends Spread {
  readonly oldest: string | null;
  /** Up to three people who sent them, the one waiting longest first. */
  readonly submitters: readonly { id: string; since: string | null }[];
  /** How many people sent them in all. */
  readonly submitterCount: number;
}

/**
 * The approval tasks waiting for the caller: how many, since when, who sent them (at most three named, how many in all)
 * and what they add up to. Three grouped statements, none per task.
 */
export async function approvalFigure(
  deps: QueueDeps,
): Promise<ApprovalFigure | undefined> {
  const me = deps.caller.userId;
  const pending = () =>
    deps
      .knex('approval_tasks as t')
      .where('t.assignee_id', me)
      .where('t.status', 'pending');
  const [byType, senders, ids] = await Promise.all([
    pending()
      .select('t.type')
      .count({ count: '*' })
      .min({ oldest: 't.created_at' })
      .groupBy('t.type') as unknown as Promise<
      { type: string; count: string | number; oldest: unknown }[]
    >,
    pending()
      .join('approval_runs as r', 'r.id', 't.run_id')
      .select('r.submitter_id')
      .min({ since: 't.created_at' })
      .groupBy('r.submitter_id')
      .orderBy('since', 'asc')
      .limit(CAP) as unknown as Promise<
      { submitter_id: string; since: unknown }[]
    >,
    pending()
      .select('t.type', 't.record_id')
      .limit(CAP) as Promise<{ type: string; record_id: string }[]>,
  ]);
  let count = 0;
  let oldest: Date | null = null;
  const byModule: Partial<Record<HomeModule, number>> = {};
  for (const row of byType) {
    const n = Number(row.count);
    count += n;
    const at = row.oldest ? new Date(textOf(row.oldest)) : null;
    if (at && (!oldest || at < oldest)) oldest = at;
    const info = deps.typeOf(row.type);
    const module = info ? moduleOfType(row.type, info.subsystem) : null;
    if (module) byModule[module] = (byModule[module] ?? 0) + n;
  }
  if (!count) return undefined;
  const grouped = new Map<string, string[]>();
  for (const row of ids) {
    const list = grouped.get(row.type) ?? [];
    list.push(row.record_id);
    grouped.set(row.type, list);
  }
  const amount = await totalOf(deps, grouped, true);
  return {
    count,
    capped: false,
    ...(amount === undefined ? {} : { amount }),
    byModule,
    module: dominant(byModule, 'accounting'),
    oldest: oldest ? oldest.toISOString() : null,
    submitters: senders.slice(0, 3).map((row) => ({
      id: row.submitter_id,
      since: iso(row.since),
    })),
    submitterCount: senders.length,
  };
}

/** Two letters for a person's avatar: the first letters of the first and last words of their name. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/u).filter(Boolean);
  if (!words.length) return '?';
  const first = Array.from(words[0])[0] ?? '';
  const last = words.length > 1 ? (Array.from(words.at(-1)!)[0] ?? '') : '';
  return (first + last).toLocaleUpperCase('vi');
}

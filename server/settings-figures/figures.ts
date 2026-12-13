import type { AppAuthorization } from '@nocobase/app-plugin-authorization/server';
import type { DatabaseConnection } from '@nocobase/db';

import { roleHolders } from '../approval/sources.js';
import { MEMBER_KINDS } from '../approval/state.js';
import { unitReceives } from '../organization/queries.js';
import {
  headAtLevel,
  primaryUnitOf,
  type OrgSnapshot,
} from '../organization/tree.js';

/**
 * The numbers System settings asks the server for (storage/ui-workflow/vong-3/cai-dat-5-man-v2, M1 to M5). Every
 * function is a fixed number of statements however many units, people or roles there are: group in SQL, then read the
 * names from the snapshot or the directory that is already in memory.
 */

/** The most pending tasks of disabled approvers one answer reads; past it the answer says `capped`. */
export const STUCK_TASK_CAP = 2000;
/** How many tasks one preview of a lock lists by name. */
export const LOCK_SAMPLE = 5;
/** The days {@link roleUsage} looks back when the caller names none, and the most it may. */
export const USAGE_DAYS = 30;
export const USAGE_MAX_DAYS = 90;
/** Rows of {@link roleUsage}, most used first. */
export const USAGE_ROWS = 500;
const HOLDER_CHUNK = 500;

const count = (value: unknown): number => Number(value ?? 0);
const text = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number'
      ? String(value)
      : '';
const when = (value: unknown): string | null =>
  value instanceof Date
    ? value.toISOString()
    : typeof value === 'string' || typeof value === 'number'
      ? new Date(value).toISOString()
      : null;

function chunks<T>(items: readonly T[], size: number): T[][] {
  const result: T[][] = [];
  for (let at = 0; at < items.length; at += size)
    result.push(items.slice(at, at + size));
  return result;
}

/** What the figures need to know about a person: the Users directory's `people()`. */
export interface FigurePerson {
  readonly id: string;
  readonly name: string;
  readonly disabled: boolean;
}

// ---------------------------------------------------------------------------------------------------------------------
// M1: documents stuck for want of a head or an approver, by unit
// ---------------------------------------------------------------------------------------------------------------------

export const STUCK_REASONS = [
  'noReceiver',
  'approverDisabled',
  'noHead',
] as const;
export type StuckReason = (typeof STUCK_REASONS)[number];

export interface StuckUnit {
  readonly unitId: string | null;
  readonly title: string | null;
  /** Work waiting in the unit's queue that nobody enabled can take. */
  readonly workItems: number;
  /** Approval tasks waiting for a disabled approver, on documents of the unit. */
  readonly approvals: number;
  readonly documents: number;
  readonly reasons: readonly StuckReason[];
}

export interface StuckFigures {
  readonly documents: number;
  readonly units: number;
  /** True when more tasks of disabled approvers exist than were read ({@link STUCK_TASK_CAP}). */
  readonly capped: boolean;
  readonly items: readonly StuckUnit[];
}

/**
 * M1. Two sources, each read once:
 * - `workItems` in a queue (`queued`) whose unit takes nobody ({@link unitReceives}): grouped by unit in SQL;
 * - pending `approvalTasks` of disabled approvers, placed in a unit by their document's `docRegistry` row (one read
 *   of the registry per hundred documents).
 * A unit without an enabled head that has either kind carries the `noHead` reason too.
 */
export async function stuckFigures(input: {
  readonly connection: DatabaseConnection;
  readonly snapshot: OrgSnapshot;
  readonly people: readonly FigurePerson[];
}): Promise<StuckFigures> {
  const { connection, snapshot } = input;
  const enabled = new Set(
    input.people.filter((person) => !person.disabled).map((p) => p.id),
  );
  const isEnabled = (id: string) => enabled.has(id);

  const queued = await connection.query
    .selectFrom('workItems')
    .select((eb) => ['holderUnitId', eb.fn.countAll().as('n')])
    .where('status', '=', 'queued')
    .where('holderUnitId', 'is not', null)
    .groupBy('holderUnitId')
    .execute<{ holderUnitId: string; n: unknown }>();
  const byUnit = new Map<
    string | null,
    { workItems: number; approvals: number; documents: Set<string> }
  >();
  const slot = (unitId: string | null) => {
    let found = byUnit.get(unitId);
    if (!found) {
      found = { workItems: 0, approvals: 0, documents: new Set() };
      byUnit.set(unitId, found);
    }
    return found;
  };
  let documents = 0;
  for (const row of queued) {
    const unitId = text(row.holderUnitId);
    const unit = snapshot.units.get(unitId);
    // A unit that is off or gone takes no work either, but its queue is the Tổ chức page's `archSteps`, not a stuck one.
    if (!unit || !snapshot.effective.has(unitId)) continue;
    if (unitReceives(snapshot, unitId, isEnabled)) continue;
    const n = count(row.n);
    slot(unitId).workItems += n;
    documents += n;
  }

  const disabled = input.people.filter((person) => person.disabled);
  let capped = false;
  if (disabled.length) {
    const tasks: { type: string; recordId: string; runId: string }[] = [];
    for (const group of chunks(
      disabled.map((p) => p.id),
      HOLDER_CHUNK,
    )) {
      if (tasks.length >= STUCK_TASK_CAP) {
        capped = true;
        break;
      }
      const rows = await connection.query
        .selectFrom('approvalTasks')
        .select(['type', 'recordId', 'runId'])
        .where('status', '=', 'pending')
        .where('assigneeId', 'in', group)
        .limit(STUCK_TASK_CAP - tasks.length + 1)
        .execute<{ type: string; recordId: string; runId: string }>();
      for (const row of rows) tasks.push(row);
    }
    if (tasks.length > STUCK_TASK_CAP) {
      capped = true;
      tasks.length = STUCK_TASK_CAP;
    }
    // One document counts once however many of its tasks wait (a level may have several approvers).
    const seen = new Set<string>();
    const unitOf = new Map<string, string | null>();
    const keys = [
      ...new Set(tasks.map((task) => `${task.type}:${task.recordId}`)),
    ];
    for (const group of chunks(keys, 100)) {
      const rows = await connection.query
        .selectFrom('docRegistry')
        .select(['key', 'unitId'])
        .where('key', 'in', group)
        .execute<{ key: string; unitId: string | null }>();
      for (const row of rows) unitOf.set(row.key, row.unitId ?? null);
    }
    for (const task of tasks) {
      const key = `${task.type}:${task.recordId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const unitId = unitOf.get(key) ?? null;
      const entry = slot(unitId);
      entry.approvals += 1;
      documents += 1;
    }
  }

  const items: StuckUnit[] = [];
  for (const [unitId, entry] of byUnit) {
    const unit = unitId ? snapshot.units.get(unitId) : undefined;
    const reasons: StuckReason[] = [];
    if (entry.workItems) reasons.push('noReceiver');
    if (entry.approvals) reasons.push('approverDisabled');
    if (unit && !(unit.headId && enabled.has(unit.headId)))
      reasons.push('noHead');
    items.push({
      unitId,
      title: unit?.title ?? null,
      workItems: entry.workItems,
      approvals: entry.approvals,
      documents: entry.workItems + entry.approvals,
      reasons,
    });
  }
  items.sort(
    (a, b) =>
      b.documents - a.documents ||
      text(a.title).localeCompare(text(b.title), 'vi'),
  );
  return { documents, units: items.length, capped, items };
}

// ---------------------------------------------------------------------------------------------------------------------
// M2: people with no push device
// ---------------------------------------------------------------------------------------------------------------------

export interface PushCoverage {
  /** Enabled people (accounts that are not service accounts). */
  readonly people: number;
  readonly withDevice: number;
  readonly withoutDevice: number;
  /** False when push is not set up: nobody can have a device then. */
  readonly configured: boolean;
}

/** M2. `deviceOwners` are the owners of every enabled device (`subscriptions.enabled()`), `null` when push is off. */
export function pushCoverage(
  people: readonly FigurePerson[],
  deviceOwners: readonly string[] | null,
): PushCoverage {
  const active = people.filter((person) => !person.disabled);
  const owners = new Set(deviceOwners ?? []);
  const withDevice = active.filter((person) => owners.has(person.id)).length;
  return {
    people: active.length,
    withDevice,
    withoutDevice: active.length - withDevice,
    configured: deviceOwners !== null,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// M3: the company's change log
// ---------------------------------------------------------------------------------------------------------------------

/** The trail rows M3 reads: `accounting.companyUpdate` on `accounting.company` / `main` (server/accounting/company.ts). */
export const COMPANY_LOG_OBJECT = {
  objectType: 'accounting.company',
  objectId: 'main',
} as const;

// ---------------------------------------------------------------------------------------------------------------------
// M4: what locking an account does to what waits for it
// ---------------------------------------------------------------------------------------------------------------------

export const LOCK_DESTINATIONS = ['delegate', 'head', 'none'] as const;
export type LockDestination = (typeof LOCK_DESTINATIONS)[number];

export interface LockPreview {
  readonly userId: string;
  readonly name: string;
  readonly approvals: {
    readonly total: number;
    /** Where the tasks would go, by the order the approval engine uses: a delegation in force, else the head. */
    readonly destinations: readonly {
      readonly kind: LockDestination;
      readonly user: { readonly id: string; readonly name: string } | null;
      readonly count: number;
    }[];
    readonly samples: readonly {
      readonly type: string;
      readonly recordId: string;
      readonly number: string | null;
    }[];
  };
  readonly work: {
    /** Items assigned to the person: they go back to the unit that gave them, to its dispatchers. */
    readonly assigned: number;
    readonly units: readonly {
      readonly unitId: string;
      readonly title: string | null;
      readonly count: number;
    }[];
  };
}

/** What {@link lockPlan} found: the person's pending approval tasks by document type and where each type goes. */
export interface LockPlan {
  readonly byType: readonly { readonly type: string; readonly n: number }[];
  readonly total: number;
  /** Where a pending task of this document type goes: the one rule of the preview and of the lock itself. */
  readonly destinationOf: (type: string) => {
    readonly kind: LockDestination;
    readonly userId: string | null;
  };
}

/**
 * The one rule for what happens to an approver's pending tasks when their account is locked (build brief, "Đã chốt sau
 * đợt 1"): a delegation in force first, else the head of their main unit (the rule `ApprovalService.overdue` escalates
 * by), else nobody and the task stays. The preview ({@link lockPreview}) and the lock (`UserAdminService.lock`) both
 * call this, so what the dialog says is what happens. Pending tasks of the person grouped by type (one statement), the
 * delegations in force for them (one), and the head from the snapshot. Only the tasks that make a person count in a
 * group (`MEMBER_KINDS`) move; a consultation stays where it is and is not counted.
 */
export async function lockPlan(input: {
  readonly connection: DatabaseConnection;
  readonly snapshot: OrgSnapshot;
  readonly person: FigurePerson;
  readonly people: readonly FigurePerson[];
  readonly now: Date;
}): Promise<LockPlan> {
  const { connection, snapshot, person } = input;
  const named = new Map(input.people.map((p) => [p.id, p]));
  const enabled = (id: string) =>
    id !== person.id && named.get(id)?.disabled === false;

  const byType = (
    await connection.query
      .selectFrom('approvalTasks')
      .select((eb) => ['type', eb.fn.countAll().as('n')])
      .where('status', '=', 'pending')
      .where('assigneeId', '=', person.id)
      .where('kind', 'in', [...MEMBER_KINDS])
      .groupBy('type')
      .execute<{ type: string; n: unknown }>()
  ).map((row) => ({ type: row.type, n: count(row.n) }));
  const total = byType.reduce((sum, row) => sum + row.n, 0);

  const delegations = total
    ? await connection.query
        .selectFrom('approvalDelegations')
        .select(['toUserId', 'types'])
        .where('fromUserId', '=', person.id)
        .where('cancelledAt', 'is', null)
        .where('startsAt', '<=', input.now)
        .where('endsAt', '>', input.now)
        .orderBy('createdAt')
        .execute<{ toUserId: string; types: unknown }>()
    : [];
  const unit = primaryUnitOf(snapshot, person.id);
  const [head] = unit ? headAtLevel(snapshot, unit, 1, person.id) : [];
  const delegateFor = (type: string): string | undefined => {
    for (const row of delegations) {
      const types =
        typeof row.types === 'string' ? safeJson(row.types) : row.types;
      if (Array.isArray(types) && !types.includes(type)) continue;
      if (enabled(row.toUserId)) return row.toUserId;
    }
    return undefined;
  };
  return {
    byType,
    total,
    destinationOf: (type) => {
      const delegate = delegateFor(type);
      if (delegate) return { kind: 'delegate', userId: delegate };
      if (head && enabled(head)) return { kind: 'head', userId: head };
      return { kind: 'none', userId: null };
    },
  };
}

/**
 * M4, read only. The tasks the lock would move and where ({@link lockPlan}), the latest five by document number, and the
 * work items assigned to the person, which return to their holder unit's queue (`work.requeue`).
 */
export async function lockPreview(input: {
  readonly connection: DatabaseConnection;
  readonly snapshot: OrgSnapshot;
  readonly person: FigurePerson;
  readonly people: readonly FigurePerson[];
  readonly now: Date;
}): Promise<LockPreview> {
  const { connection, snapshot, person } = input;
  const named = new Map(input.people.map((p) => [p.id, p]));
  const plan = await lockPlan(input);
  const total = plan.total;
  const tally = new Map<
    string,
    { kind: LockDestination; id: string | null; n: number }
  >();
  for (const row of plan.byType) {
    const { kind, userId: id } = plan.destinationOf(row.type);
    const key = `${kind}:${id ?? ''}`;
    const found = tally.get(key) ?? { kind, id, n: 0 };
    found.n += row.n;
    tally.set(key, found);
  }
  const destinations = [...tally.values()]
    .sort((a, b) => b.n - a.n)
    .map((entry) => ({
      kind: entry.kind,
      user: entry.id
        ? { id: entry.id, name: named.get(entry.id)?.name ?? entry.id }
        : null,
      count: entry.n,
    }));

  const sampleRows = total
    ? await connection.query
        .selectFrom('approvalTasks')
        .select(['type', 'recordId'])
        .where('status', '=', 'pending')
        .where('assigneeId', '=', person.id)
        .where('kind', 'in', [...MEMBER_KINDS])
        .orderBy('createdAt', 'desc')
        .limit(LOCK_SAMPLE)
        .execute<{ type: string; recordId: string }>()
    : [];
  const numbers = new Map<string, string | null>();
  if (sampleRows.length) {
    const rows = await connection.query
      .selectFrom('docRegistry')
      .select(['key', 'number'])
      .where(
        'key',
        'in',
        sampleRows.map((row) => `${row.type}:${row.recordId}`),
      )
      .execute<{ key: string; number: string | null }>();
    for (const row of rows) numbers.set(row.key, row.number ?? null);
  }

  const assigned = await connection.query
    .selectFrom('workItems')
    .select((eb) => ['holderUnitId', eb.fn.countAll().as('n')])
    .where('status', '=', 'assigned')
    .where('assigneeId', '=', person.id)
    .groupBy('holderUnitId')
    .execute<{ holderUnitId: string | null; n: unknown }>();

  return {
    userId: person.id,
    name: person.name,
    approvals: {
      total,
      destinations,
      samples: sampleRows.map((row) => ({
        type: row.type,
        recordId: row.recordId,
        number: numbers.get(`${row.type}:${row.recordId}`) ?? null,
      })),
    },
    work: {
      assigned: assigned.reduce((sum, row) => sum + count(row.n), 0),
      units: assigned
        .filter((row) => row.holderUnitId)
        .map((row) => ({
          unitId: text(row.holderUnitId),
          title: snapshot.units.get(text(row.holderUnitId))?.title ?? null,
          count: count(row.n),
        }))
        .sort((a, b) => b.count - a.count),
    },
  };
}

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// M5: what a role's holders did in the last days
// ---------------------------------------------------------------------------------------------------------------------

export interface RoleUsageRow {
  /** The trail's own `module` (`doc.<type>` for a document type, an administration module key otherwise). */
  readonly module: string;
  /** The trail's own `action` (`record.update`, `org.setHead`, …). */
  readonly action: string;
  readonly count: number;
  /** People holding the role who did it at least once. */
  readonly people: number;
  readonly lastAt: string | null;
}

export interface RoleUsage {
  readonly role: string;
  readonly days: number;
  readonly since: string;
  /** People holding the role through a person, a unit, or a head or deputy seat; "everyone signed in" is not counted. */
  readonly holders: number;
  readonly rows: readonly RoleUsageRow[];
  /** True when more (module, action) pairs were used than {@link USAGE_ROWS}. */
  readonly truncated: boolean;
}

/**
 * M5. Only reads rows already in `auditEvents`: the successful actions of the role's holders since `since`, grouped by
 * module and action in SQL, through `ix_audit_events_actor` (actor, time). Holders are cut into groups of
 * {@link HOLDER_CHUNK}; the groups hold different people, so their counts and people add up.
 */
export async function roleUsage(input: {
  readonly connection: DatabaseConnection;
  readonly authz: AppAuthorization;
  readonly snapshot: OrgSnapshot;
  readonly role: string;
  readonly days: number;
  readonly now: Date;
}): Promise<RoleUsage> {
  const holders = [
    ...(await roleHolders(input.authz, input.snapshot, input.role)),
  ].sort();
  const since = new Date(input.now.getTime() - input.days * 86_400_000);
  const merged = new Map<
    string,
    {
      module: string;
      action: string;
      count: number;
      people: number;
      last: Date | null;
    }
  >();
  for (const group of chunks(holders, HOLDER_CHUNK)) {
    const rows = await input.connection.query
      .selectFrom('auditEvents')
      .select((eb) => [
        'module',
        'action',
        eb.fn.countAll().as('n'),
        eb.fn.count('actorId').distinct().as('people'),
        eb.fn.max('occurredAt').as('last'),
      ])
      .where('actorId', 'in', group)
      .where('occurredAt', '>=', since)
      .where('result', '=', 'success')
      .where('module', 'is not', null)
      .groupBy(['module', 'action'])
      .execute<{
        module: string;
        action: string;
        n: unknown;
        people: unknown;
        last: unknown;
      }>();
    for (const row of rows) {
      const key = `${row.module}\u0000${row.action}`;
      const found = merged.get(key) ?? {
        module: row.module,
        action: row.action,
        count: 0,
        people: 0,
        last: null,
      };
      found.count += count(row.n);
      found.people += count(row.people);
      const last = row.last ? new Date(row.last as string) : null;
      if (last && (!found.last || last > found.last)) found.last = last;
      merged.set(key, found);
    }
  }
  const sorted = [...merged.values()].sort(
    (a, b) =>
      b.count - a.count ||
      a.module.localeCompare(b.module) ||
      a.action.localeCompare(b.action),
  );
  return {
    role: input.role,
    days: input.days,
    since: since.toISOString(),
    holders: holders.length,
    rows: sorted.slice(0, USAGE_ROWS).map((row) => ({
      module: row.module,
      action: row.action,
      count: row.count,
      people: row.people,
      lastAt: when(row.last),
    })),
    truncated: sorted.length > USAGE_ROWS,
  };
}

import type { DatabaseConnection } from '@nocobase/db';

import {
  positionOf,
  primaryUnitOf,
  type OrgSnapshot,
} from '../organization/tree.js';
import { none, type Condition, type Partition } from './sorted-list.js';

const USER = 'user';

/**
 * The organisation and sign-in columns of the Users page (owner's request after the UX review, 2026-11-21): primary
 * unit, number of units, job title, position and last sign-in, each sortable, with the filters "in no unit" and "never
 * signed in". Organisation columns count effective units only, as the rest of the application shows them.
 *
 * "Last sign-in" is the latest successful sign-in on the trail or the latest session activity, whichever is later.
 * Both are read with one grouped query each per page (no query per person); a sort by it reads the same two
 * aggregates over every person once and orders in memory.
 *
 * Dependency to watch on plugin upgrades: the Authentication plugin's `session` table (`userId`, `updatedAt`).
 */
export interface ListColumns {
  readonly primaryUnit: { readonly id: string; readonly title: string } | null;
  readonly unitCount: number;
  readonly jobTitle: string | null;
  readonly position: 'head' | 'deputy' | 'staff' | null;
  readonly lastSignInAt: string | null;
  /** When the password last changed; null when no change was recorded (accounts older than the record). */
  readonly passwordChangedAt: string | null;
}

const CHUNK = 500;

const dateOf = (value: unknown): Date | undefined => {
  if (value === null || value === undefined) return undefined;
  if (
    !(value instanceof Date) &&
    typeof value !== 'string' &&
    typeof value !== 'number'
  )
    return undefined;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
};

/** The latest sign-in or session activity per person; for `ids` only, or for everyone when omitted. */
export async function lastSignIns(
  connection: DatabaseConnection,
  ids?: readonly string[],
): Promise<Map<string, Date>> {
  const latest = new Map<string, Date>();
  const keep = (id: string, value: unknown) => {
    const date = dateOf(value);
    if (!date) return;
    const current = latest.get(id);
    if (!current || current < date) latest.set(id, date);
  };
  const chunks: (readonly string[] | undefined)[] = ids
    ? Array.from({ length: Math.ceil(ids.length / CHUNK) }, (_, index) =>
        ids.slice(index * CHUNK, (index + 1) * CHUNK),
      )
    : [undefined];
  for (const chunk of chunks) {
    let signIns = connection.query
      .selectFrom('auditEvents')
      .select((eb) => ['actorId', eb.fn.max('occurredAt').as('at')])
      .where('action', '=', 'auth.signIn')
      .where('result', '=', 'success')
      .where('actorType', '=', 'user');
    if (chunk) signIns = signIns.where('actorId', 'in', [...chunk]);
    for (const row of await signIns
      .groupBy('actorId')
      .execute<{ actorId: string | null; at: unknown }>())
      if (row.actorId) keep(row.actorId, row.at);
    let sessions = connection.query
      .selectFrom('session')
      .select((eb) => ['userId', eb.fn.max('updatedAt').as('at')]);
    if (chunk) sessions = sessions.where('userId', 'in', [...chunk]);
    for (const row of await sessions
      .groupBy('userId')
      .execute<{ userId: string; at: unknown }>())
      keep(row.userId, row.at);
  }
  return latest;
}

/** The assigned work each person holds ("Đang giữ"), and how many of those are past their deadline. */
export async function openWorkOf(
  connection: DatabaseConnection,
  ids: readonly string[],
  now = new Date(),
): Promise<Map<string, { openWork: number; lateWork: number }>> {
  const result = new Map<string, { openWork: number; lateWork: number }>();
  if (!ids.length) return result;
  for (const row of await connection.query
    .selectFrom('workItems')
    .select(['assigneeId', 'dueAt'])
    .where('status', '=', 'assigned')
    .where('assigneeId', 'in', [...ids])
    .execute<{ assigneeId: string; dueAt: unknown }>()) {
    const held = result.get(row.assigneeId) ?? { openWork: 0, lateWork: 0 };
    held.openWork += 1;
    if (row.dueAt && new Date(row.dueAt as string) < now) held.lateWork += 1;
    result.set(row.assigneeId, held);
  }
  return result;
}

/** The columns of one person, from the snapshot and the sign-in times. */
export function columnsOf(
  snapshot: OrgSnapshot,
  userId: string,
  signIns: ReadonlyMap<string, Date>,
  passwordChanges: ReadonlyMap<string, Date> = new Map(),
): ListColumns {
  const primary = primaryUnitOf(snapshot, userId);
  const memberships = (snapshot.membershipsOf.get(userId) ?? []).filter((row) =>
    snapshot.effective.has(row.unitId),
  );
  const primaryRow = memberships.find((row) => row.unitId === primary);
  return {
    primaryUnit: primary
      ? { id: primary, title: snapshot.units.get(primary)?.title ?? primary }
      : null,
    unitCount: memberships.length,
    jobTitle: primaryRow?.title ?? null,
    position: positionOf(snapshot, userId) ?? null,
    lastSignInAt: signIns.get(userId)?.toISOString() ?? null,
    passwordChangedAt: passwordChanges.get(userId)?.toISOString() ?? null,
  };
}

const effectiveCondition =
  (snapshot: OrgSnapshot, column: string): Condition =>
  (eb) => {
    const effective = [...snapshot.effective];
    return effective.length
      ? eb(column, 'in', effective)
      : eb('user.id', 'is', null);
  };

/** In an effective unit at all. */
export function inSomeUnit(snapshot: OrgSnapshot): Condition {
  return (eb) =>
    eb.exists(
      eb
        .selectFrom('orgMemberships')
        .select('orgMemberships.userId')
        .whereRef('orgMemberships.userId', '=', 'user.id')
        .where(effectiveCondition(snapshot, 'orgMemberships.unitId')),
    );
}

/** A member of this unit (filter `unit=<id>`). */
export function inUnit(unitId: string): Condition {
  return (eb) =>
    eb.exists(
      eb
        .selectFrom('orgMemberships')
        .select('orgMemberships.userId')
        .whereRef('orgMemberships.userId', '=', 'user.id')
        .where('orgMemberships.unitId', '=', unitId),
    );
}

/** In no effective unit (filter `unit=none`). */
export function inNoUnit(snapshot: OrgSnapshot): Condition {
  return none([inSomeUnit(snapshot)]);
}

/** Never signed in: no successful sign-in on the trail and no session (filter `signIn=never`). */
export const neverSignedIn: Condition = (eb) =>
  eb.and([
    eb.not(
      eb.exists(
        eb
          .selectFrom('auditEvents')
          .select('auditEvents.id')
          .whereRef('auditEvents.actorId', '=', 'user.id')
          .where('auditEvents.action', '=', 'auth.signIn')
          .where('auditEvents.result', '=', 'success'),
      ),
    ),
    eb.not(
      eb.exists(
        eb
          .selectFrom('session')
          .select('session.id')
          .whereRef('session.userId', '=', 'user.id'),
      ),
    ),
  ]);

/** By the title of the primary (effective) unit, people without one last. */
export function primaryUnitPartitions(
  snapshot: OrgSnapshot,
  order: 'asc' | 'desc',
): Partition[] {
  const primary: Condition = (eb) =>
    eb.exists(
      eb
        .selectFrom('orgMemberships')
        .select('orgMemberships.userId')
        .whereRef('orgMemberships.userId', '=', 'user.id')
        .where('orgMemberships.isPrimary', '=', true)
        .where(effectiveCondition(snapshot, 'orgMemberships.unitId')),
    );
  return [
    {
      where: primary,
      join: (select) =>
        select
          .innerJoin('orgMemberships', (join) =>
            join
              .onRef('orgMemberships.userId', '=', 'user.id')
              .on('orgMemberships.isPrimary', '=', true),
          )
          .innerJoin('orgUnits', 'orgUnits.id', 'orgMemberships.unitId')
          .where(effectiveCondition(snapshot, 'orgUnits.id')),
      orderBy: [['orgUnits.title', order]],
    },
    { where: none([primary]) },
  ];
}

/** By username, people without one last. */
export function usernamePartitions(order: 'asc' | 'desc'): Partition[] {
  const has: Condition = (eb) => eb(`${USER}.username`, 'is not', null);
  return [
    { where: has, orderBy: [[`${USER}.username`, order]] },
    { where: none([has]) },
  ];
}

export function createdAtPartitions(order: 'asc' | 'desc'): Partition[] {
  return [
    {
      where: (eb) => eb('user.id', 'is not', null),
      orderBy: [[`${USER}.createdAt`, order]],
    },
  ];
}

export function namePartitions(order: 'asc' | 'desc'): Partition[] {
  return [
    {
      where: (eb) => eb('user.id', 'is not', null),
      orderBy: [[`${USER}.name`, order]],
    },
  ];
}

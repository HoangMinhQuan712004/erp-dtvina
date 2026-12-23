/**
 * Work is received by module, set on a role (assignment.md, "Nhận việc theo module"). A role's queue stands in the
 * organisation snapshot as a unit of its own, `@<role key>`: its members are the people who hold the role, its
 * dispatchers the heads and deputies over those people (`headsOver`; the administrators when there is none). Every
 * rule about a unit's queue then holds for it unchanged. `@` is no character of a unit code, so the two never meet.
 */
import type { DatabaseConnection } from '@nocobase/db';

import type {
  OrgMembership,
  OrgSnapshot,
  OrgUnit,
} from '../organization/tree.js';

export const RECEIVERS_TABLE = 'workReceivers';

export const RECEIVE_MODES = ['dispatch', 'pool', 'direct'] as const;
export type ReceiveMode = (typeof RECEIVE_MODES)[number];

export interface Receiver {
  readonly docType: string;
  readonly roleKey: string;
  readonly mode: ReceiveMode;
  readonly assigneeId: string | null;
  readonly version: number;
}

export const ROLE_QUEUE = '@';
export const roleQueue = (roleKey: string): string => `${ROLE_QUEUE}${roleKey}`;
export const isRoleQueue = (unitId: string): boolean =>
  unitId.startsWith(ROLE_QUEUE);

/** Where the holders of a role and the administrators are read from (the permission service). */
export interface RoleDirectory {
  roleHolders(
    key: string,
    snapshot: OrgSnapshot,
    tx?: DatabaseConnection,
  ): Promise<{ title: string; holders: string[] } | undefined>;
  administrators(
    snapshot: OrgSnapshot,
    tx?: DatabaseConnection,
  ): Promise<string[]>;
  roleMayCreate(
    key: string,
    type: string,
    tx?: DatabaseConnection,
  ): Promise<boolean>;
}

export async function readReceivers(
  connection: DatabaseConnection,
): Promise<Receiver[]> {
  const rows = await connection.query
    .selectFrom(RECEIVERS_TABLE)
    .selectAll()
    .execute<Record<string, unknown>>();
  return rows.map((row) => ({
    docType: String(row.docType),
    roleKey: String(row.roleKey),
    mode: String(row.mode) as ReceiveMode,
    assigneeId: typeof row.assigneeId === 'string' ? row.assigneeId : null,
    version: Number(row.version),
  }));
}

/** Every head and deputy of the organisation: whoever could be asked to share work out. */
export function leadersOf(snapshot: OrgSnapshot): string[] {
  const all = new Set<string>();
  for (const unit of snapshot.units.values())
    if (unit.headId) all.add(unit.headId);
  for (const deputies of snapshot.deputies.values())
    for (const userId of deputies) all.add(userId);
  return [...all];
}

/** The nearest unit at or above this one with a head or deputy who can still work, and those people. */
function ledFrom(
  snapshot: OrgSnapshot,
  unitId: string | null | undefined,
  gone: ReadonlySet<string>,
): { unit: OrgUnit | undefined; heads: string[] } | undefined {
  const seen = new Set<string>();
  let at = unitId;
  while (at && !seen.has(at) && snapshot.effective.has(at)) {
    seen.add(at);
    const unit: OrgUnit | undefined = snapshot.units.get(at);
    const heads = [
      ...(unit?.headId ? [unit.headId] : []),
      ...(snapshot.deputies.get(at) ?? []),
    ].filter((id) => !gone.has(id));
    if (heads.length) return { unit, heads };
    at = unit?.parentId;
  }
  return undefined;
}

/**
 * The heads and deputies over these people, one of whom shares a role's work out: those of each person's unit, and
 * where that unit has none who can still work (none set, or all in `gone`), those of the nearest unit above it.
 */
export function headsOver(
  snapshot: OrgSnapshot,
  people: readonly string[],
  gone: ReadonlySet<string> = new Set(),
): string[] {
  const heads = new Set<string>();
  for (const userId of people)
    for (const { unitId } of snapshot.membershipsOf.get(userId) ?? [])
      for (const id of ledFrom(snapshot, unitId, gone)?.heads ?? [])
        heads.add(id);
  return [...heads];
}

/** The heads and deputies one step above those of {@link headsOver}: who hears of work nobody has shared out. */
export function headsAbove(
  snapshot: OrgSnapshot,
  people: readonly string[],
  gone: ReadonlySet<string> = new Set(),
): string[] {
  const heads = new Set<string>();
  for (const userId of people)
    for (const { unitId } of snapshot.membershipsOf.get(userId) ?? []) {
      // A role's queue is itself a membership of its holders: it has no department above it.
      if (isRoleQueue(unitId)) continue;
      const own = ledFrom(snapshot, unitId, gone);
      for (const id of ledFrom(snapshot, own?.unit?.parentId, gone)?.heads ?? [])
        heads.add(id);
    }
  return [...heads];
}

/** The snapshot with one unit added per role named. */
export async function withRoleQueues(
  snapshot: OrgSnapshot,
  roles: ReadonlyMap<string, { readonly pool: boolean }>,
  directory: RoleDirectory,
  gone: ReadonlySet<string>,
  tx?: DatabaseConnection,
): Promise<OrgSnapshot> {
  if (!roles.size) return snapshot;
  const units = new Map(snapshot.units);
  const members = new Map(snapshot.members);
  const membershipsOf = new Map(snapshot.membershipsOf);
  const dispatchers = new Map(snapshot.dispatchers);
  const dispatcherOf = new Map(snapshot.dispatcherOf);
  const effective = new Set(snapshot.effective);
  let administrators: string[] | undefined;
  for (const [roleKey, { pool }] of roles) {
    const held = await directory.roleHolders(roleKey, snapshot, tx);
    const id = roleQueue(roleKey);
    const holders = held?.holders ?? [];
    units.set(id, {
      id,
      title: held?.title ?? roleKey,
      parentId: null,
      headId: null,
      sortOrder: 0,
      active: true,
      intake: {
        mode: pool ? 'pool' : 'dispatch',
        assigneeId: null,
        autoMode: null,
      },
    } as unknown as OrgUnit);
    effective.add(id);
    const rows = holders.map(
      (userId): OrgMembership => ({ unitId: id, userId, isPrimary: false }),
    );
    members.set(id, rows);
    for (const row of rows)
      membershipsOf.set(row.userId, [
        ...(membershipsOf.get(row.userId) ?? []),
        row,
      ]);
    let sharers = headsOver(snapshot, holders, gone);
    if (!sharers.length)
      sharers = administrators ??= await directory.administrators(snapshot, tx);
    dispatchers.set(id, sharers);
    for (const userId of sharers)
      dispatcherOf.set(userId, [...(dispatcherOf.get(userId) ?? []), id]);
  }
  return {
    ...snapshot,
    units,
    members,
    membershipsOf,
    dispatchers,
    dispatcherOf,
    effective,
  };
}

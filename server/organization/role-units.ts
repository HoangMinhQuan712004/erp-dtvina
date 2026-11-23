import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import type { Knex } from 'knex';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import { memoizePerRequest } from '../telemetry/request-store.js';
import type { OrganizationService } from './service.js';
import { ORG_SUBJECTS } from './subjects.js';
import {
  deputyUnits,
  headedUnits,
  memberUnitsWithAncestors,
  type OrgSnapshot,
} from './tree.js';

/**
 * Roles held "tại đơn vị" (access-redesign.md, "Gán vai trò tại đơn vị"; migration
 * `202611231300_create_role_unit_limits`). A role given directly to a person may name units: the data scope "Cùng
 * đơn vị" of that role, for that person, then covers only those units and the effective units below them.
 *
 * - One row per role, person and unit, written only by `PermissionAdminService` (and removed when the person's account
 *   is deleted). It is not part of the organisation tree: no version, no snapshot.
 * - `assignedAt` is the `createdAt` of the direct assignment the row was written for. A row counts only while that
 *   assignment exists with that same `createdAt`, so a direct assignment revoked elsewhere (the Users plugin's own
 *   routes, the root administration) and given again later starts without the old units instead of reviving them.
 * - The limit applies only while every way the person holds the role is limited: any other source (the role given to
 *   a unit they belong to, to every head or deputy while they hold such a seat, to every signed-in person) makes the
 *   role unlimited for them, as before. Unknown subject types are not counted as sources, so they never widen it.
 *
 * Reads the authorization plugin's `authorizationPermissionSetAssignments` table (subjectType, subjectId,
 * permissionSetKey, createdAt) read-only, as `server/users/invitations.ts` reads the Users plugin's table: the plugin's
 * API has no lookup by subject that returns `createdAt`. Recheck those columns on a plugin upgrade;
 * `tests/server/role-units.test.ts` fails when they move.
 */
export const ROLE_UNIT_LIMITS = 'erpRoleUnitLimits';
const ASSIGNMENTS = 'authorizationPermissionSetAssignments';

export interface RoleUnitLimit {
  readonly role: string;
  readonly userId: string;
  readonly unitId: string;
}

/** A datetime column as the driver returns it (a Date, an ISO string or epoch milliseconds), as a number. */
function instant(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  return new Date(String(value)).getTime();
}

/**
 * The limits whose direct assignment still exists as it was when they were written, filtered by people, roles or
 * units. One statement whatever the filter.
 */
export async function readRoleUnitLimits(
  connection: DatabaseConnection,
  filter: {
    readonly userIds?: readonly string[];
    readonly roles?: readonly string[];
    readonly unitIds?: readonly string[];
  },
): Promise<RoleUnitLimit[]> {
  for (const list of [filter.userIds, filter.roles, filter.unitIds])
    if (list && !list.length) return [];
  let query = connection.query
    .selectFrom(ROLE_UNIT_LIMITS)
    .innerJoin(ASSIGNMENTS, (join) =>
      join
        .onRef(`${ASSIGNMENTS}.subjectId`, '=', `${ROLE_UNIT_LIMITS}.userId`)
        .onRef(
          `${ASSIGNMENTS}.permissionSetKey`,
          '=',
          `${ROLE_UNIT_LIMITS}.permissionSet`,
        )
        .on(`${ASSIGNMENTS}.subjectType`, '=', 'user'),
    )
    .select([
      `${ROLE_UNIT_LIMITS}.permissionSet`,
      `${ROLE_UNIT_LIMITS}.userId`,
      `${ROLE_UNIT_LIMITS}.unitId`,
      `${ROLE_UNIT_LIMITS}.assignedAt`,
      `${ASSIGNMENTS}.createdAt`,
    ]);
  if (filter.userIds)
    query = query.where(`${ROLE_UNIT_LIMITS}.userId`, 'in', [
      ...filter.userIds,
    ]);
  if (filter.roles)
    query = query.where(`${ROLE_UNIT_LIMITS}.permissionSet`, 'in', [
      ...filter.roles,
    ]);
  if (filter.unitIds)
    query = query.where(`${ROLE_UNIT_LIMITS}.unitId`, 'in', [
      ...filter.unitIds,
    ]);
  const rows = await query.execute<{
    permissionSet: string;
    userId: string;
    unitId: string;
    assignedAt: unknown;
    createdAt: unknown;
  }>();
  return rows
    .filter((row) => instant(row.assignedAt) === instant(row.createdAt))
    .map((row) => ({
      role: String(row.permissionSet),
      userId: String(row.userId),
      unitId: String(row.unitId),
    }));
}

/** `createdAt` of a person's direct assignment of a role, read through `connection`; undefined when there is none. */
export async function directAssignmentCreatedAt(
  connection: DatabaseConnection,
  role: string,
  userId: string,
): Promise<unknown> {
  const row = await connection.query
    .selectFrom(ASSIGNMENTS)
    .select(['createdAt'])
    .where('subjectType', '=', 'user')
    .where('subjectId', '=', userId)
    .where('permissionSetKey', '=', role)
    .executeTakeFirst<{ createdAt: unknown }>();
  return row?.createdAt;
}

/**
 * Replaces the units of one direct assignment inside the caller's transaction: none means every unit again. The
 * assignment must already exist in `connection` (its `createdAt` is copied onto every row).
 */
export async function writeRoleUnitLimits(
  connection: DatabaseConnection,
  role: string,
  userId: string,
  unitIds: readonly string[],
): Promise<void> {
  await connection.query
    .deleteFrom(ROLE_UNIT_LIMITS)
    .where('permissionSet', '=', role)
    .where('userId', '=', userId)
    .execute();
  const units = [...new Set(unitIds)];
  if (!units.length) return;
  const assignedAt = await directAssignmentCreatedAt(connection, role, userId);
  if (assignedAt === undefined)
    throw new Error(`User ${userId} does not hold role ${role} directly.`);
  const createdAt = new Date();
  await connection.query
    .insertInto(ROLE_UNIT_LIMITS)
    .values(
      units.map((unitId) => ({
        permissionSet: role,
        userId,
        unitId,
        assignedAt,
        createdAt,
      })),
    )
    .execute();
}

const PERMISSION_SETS = 'authorizationPermissionSets';

/**
 * Holds the role's row until `transaction` ends, so two changes of one role's holders or units never interleave: each
 * reads what it changes after the other committed (no duplicate limit row, no assignment re-added from a stale read).
 * On PostgreSQL and MySQL it is `SELECT … FOR UPDATE` on the authorization plugin's Permission Set row, read-only, as
 * the plugin's own guard takes it; SQLite runs one writer at a time (as `server/process/progress.ts`).
 */
export async function lockRole(
  transaction: DatabaseConnection,
  role: string,
): Promise<void> {
  if (transaction.dialect === 'sqlite') return;
  const physical = await transaction.collections.getPhysical(PERMISSION_SETS);
  if (!physical) throw new Error('Permission Set schema is unavailable');
  const knex = await transaction.client<Knex>();
  await knex(physical.tableName).where({ key: role }).select('key').forUpdate();
}

/** Removes every unit of a role (the role is deleted) or of a person (the account is deleted). */
export async function removeRoleUnitLimits(
  connection: DatabaseConnection,
  filter: { readonly role: string } | { readonly userId: string },
): Promise<void> {
  const query = connection.query.deleteFrom(ROLE_UNIT_LIMITS);
  await (
    'role' in filter
      ? query.where('permissionSet', '=', filter.role)
      : query.where('userId', '=', filter.userId)
  ).execute();
}

/** The subject types that are a source of a role besides the person; any of them held makes the role unlimited. */
const INDIRECT = [
  'authenticated',
  ORG_SUBJECTS.unit,
  ORG_SUBJECTS.head,
  ORG_SUBJECTS.deputy,
];

/** Whether one assignment row reaches this person, by the organisation as it is now. */
function reaches(
  snapshot: OrgSnapshot,
  userId: string,
  subject: { type: string; id: string },
): boolean {
  if (subject.type === 'authenticated') return true;
  if (subject.type === ORG_SUBJECTS.unit)
    return memberUnitsWithAncestors(snapshot, userId).includes(subject.id);
  if (subject.type === ORG_SUBJECTS.head)
    return headedUnits(snapshot, userId).length > 0;
  if (subject.type === ORG_SUBJECTS.deputy)
    return deputyUnits(snapshot, userId).length > 0;
  return false;
}

/**
 * Reads the limits for permission checks and administration pages. Within one request a person's limits are read once
 * (one statement), and the roles they also hold through another source once more only when they have any limit, so a
 * request costs at most two statements whatever the number of roles.
 */
export class RoleUnitLimits {
  constructor(
    private readonly database: DatabaseManager,
    private readonly organization: () => OrganizationService,
  ) {}

  /** The person's limited roles with their units, as stored (units turned off included). */
  limitsOf(userId: string): Promise<ReadonlyMap<string, readonly string[]>> {
    return memoizePerRequest(`erp2.roleUnits:${userId}`, async () => {
      const result = new Map<string, string[]>();
      for (const row of await readRoleUnitLimits(this.database.connection(), {
        userIds: [userId],
      }))
        result.set(row.role, [...(result.get(row.role) ?? []), row.unitId]);
      return result;
    });
  }

  /** Of the given roles, those the person also holds through a source that is not limited. */
  private unlimitedOf(
    userId: string,
    roles: readonly string[],
  ): Promise<ReadonlySet<string>> {
    return memoizePerRequest(
      `erp2.roleUnits.unlimited:${userId}:${[...roles].sort().join(',')}`,
      async () => {
        if (!roles.length) return new Set<string>();
        const rows = await this.database
          .connection()
          .query.selectFrom(ASSIGNMENTS)
          .select(['subjectType', 'subjectId', 'permissionSetKey'])
          .where('permissionSetKey', 'in', [...roles])
          .where('subjectType', 'in', INDIRECT)
          .execute<{
            subjectType: string;
            subjectId: string;
            permissionSetKey: string;
          }>();
        const snapshot = await this.organization().snapshot();
        return new Set(
          rows
            .filter((row) =>
              reaches(snapshot, userId, {
                type: String(row.subjectType),
                id: String(row.subjectId),
              }),
            )
            .map((row) => String(row.permissionSetKey)),
        );
      },
    );
  }

  /**
   * The units "Cùng đơn vị" of `role` is limited to for this person, as stored; `null` when it is not limited (no
   * limit, or the role also comes from an unlimited source). The caller turns them into units with `unitsWithin`.
   */
  async limitFor(
    userId: string,
    role: string,
  ): Promise<readonly string[] | null> {
    const limits = await this.limitsOf(userId);
    const units = limits.get(role);
    if (!units) return null;
    const unlimited = await this.unlimitedOf(userId, [...limits.keys()]);
    return unlimited.has(role) ? null : units;
  }

  /** Every role of the person that is limited in effect, with its stored units. */
  async effectiveLimits(
    userId: string,
  ): Promise<ReadonlyMap<string, readonly string[]>> {
    const limits = await this.limitsOf(userId);
    if (!limits.size) return limits;
    const unlimited = await this.unlimitedOf(userId, [...limits.keys()]);
    return new Map(
      [...limits.entries()].filter(([role]) => !unlimited.has(role)),
    );
  }
}

export const roleUnitLimitsToken: ServiceToken<RoleUnitLimits> =
  createServiceToken<RoleUnitLimits>('erp2.roleUnitLimits');

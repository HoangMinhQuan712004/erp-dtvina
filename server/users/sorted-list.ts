import type { DatabaseConnection } from '@nocobase/db';

/**
 * Application change, at the owner's request (2026-11-21): every column of a user list sorts, while the Users and
 * Authentication plugins sort their pages by name only. The database filters, sorts and pages the list here, the same
 * way the Authentication plugin does for names, and returns only the ids of one page; the records themselves are then
 * read through the plugin's service, so their shape and the plugin's rules stay the plugin's.
 *
 * Dependency to watch on plugin upgrades: the tables and columns read here (`user`, `authorizationPermissionSetAssignments`,
 * `orgUnits`, `orgUnitDeputies`, `orgMemberships`) belong to the plugins and to this application's organisation
 * migrations. `tests/server/users-sorting.test.ts` fails when one of them changes.
 *
 * The query builder orders by plain columns only, and databases disagree on where NULL sorts. So a sort is a list of
 * partitions — "enabled" then "disabled", "has a primary unit" then "has none" — each a condition plus an order; the
 * pager counts partitions in order and reads only the slices the page covers. Empty values form the last partition in
 * both directions.
 */

type Select = ReturnType<DatabaseConnection['query']['selectFrom']>;
type Builder = Parameters<
  Extract<Parameters<Select['where']>[0], (eb: never) => unknown>
>[0];
export type Condition = (eb: Builder) => ReturnType<Builder['and']>;

export interface Partition {
  /** Rows of this partition; the partitions of one sort never overlap and together cover every row. */
  readonly where: Condition;
  /** Columns to order by inside the partition, before the name and id tie-breakers. */
  readonly orderBy?: readonly (readonly [string, 'asc' | 'desc'])[];
  /** Joins the partition's order needs. */
  readonly join?: (select: Select) => Select;
}

export interface UserFilter {
  readonly search?: string;
  readonly status?: 'enabled' | 'disabled';
  /** Already resolved by the caller (role filter); an empty list matches nobody. */
  readonly userIds?: readonly string[];
  /** Further conditions, such as "in no unit" or "never signed in" (`server/routes/users-list.ts`). */
  readonly where?: readonly Condition[];
}

const USER = 'user';

/** `%` and `_` typed into the search box mean themselves, as in the plugin's own search. */
function likePattern(search: string, dialect: string): string {
  const lowered = search.toLowerCase();
  // SQLite has no default LIKE escape character and the query builder cannot add one, so there `%` and `_` stay
  // wildcards (a looser match); PostgreSQL and MySQL escape with a backslash by default.
  const escaped =
    dialect === 'sqlite'
      ? lowered
      : lowered.replace(/[\\%_]/gu, (c) => `\\${c}`);
  return `%${escaped}%`;
}

/** The plugin's list conditions: people only, not deleted, the status, the search over name, username and email. */
function filtered(connection: DatabaseConnection, filter: UserFilter): Select {
  let select = connection.query
    .selectFrom(USER)
    .where(`${USER}.deletedAt`, 'is', null)
    .where(`${USER}.kind`, '=', 'person');
  if (filter.status === 'enabled')
    select = select.where(`${USER}.disabledAt`, 'is', null);
  if (filter.status === 'disabled')
    select = select.where(`${USER}.disabledAt`, 'is not', null);
  if (filter.userIds)
    select = select.where(`${USER}.id`, 'in', [...filter.userIds]);
  for (const condition of filter.where ?? []) select = select.where(condition);
  const search = filter.search?.trim();
  if (search) {
    const pattern = likePattern(search, connection.dialect);
    select = select.where((eb) =>
      eb.or(
        ['name', 'username', 'email'].map((column) =>
          eb(eb.fn.lower(`${USER}.${column}`), 'like', pattern),
        ),
      ),
    );
  }
  return select;
}

/**
 * One page of user ids in partition order. `total` is the count of the whole filtered list.
 */
export async function pageUserIds(
  connection: DatabaseConnection,
  filter: UserFilter,
  partitions: readonly Partition[],
  page: number,
  pageSize: number,
): Promise<{ ids: string[]; total: number }> {
  if (filter.userIds && !filter.userIds.length) return { ids: [], total: 0 };
  const count = async (where?: Condition) => {
    let select = filtered(connection, filter);
    if (where) select = select.where(where);
    const row = await select
      .select((eb) => [eb.fn.countAll().as('n')])
      .executeTakeFirst<{ n: number | string }>();
    return Number(row?.n ?? 0);
  };
  const total = await count();
  let skip = (page - 1) * pageSize;
  let remaining = pageSize;
  const ids: string[] = [];
  for (const partition of partitions) {
    if (remaining <= 0 || skip >= total) break;
    const size = await count(partition.where);
    if (skip >= size) {
      skip -= size;
      continue;
    }
    let select = filtered(connection, filter);
    if (partition.join) select = partition.join(select);
    select = select.where(partition.where);
    for (const [column, direction] of partition.orderBy ?? [])
      select = select.orderBy(column, direction);
    const rows = await select
      .select(`${USER}.id`)
      .orderBy(`${USER}.name`, 'asc')
      .orderBy(`${USER}.id`, 'asc')
      .limit(remaining)
      .offset(skip)
      .execute<{ id: string }>();
    ids.push(...rows.map((row) => row.id));
    remaining -= rows.length;
    skip = 0;
  }
  return { ids, total };
}

/** How many people the filter keeps. */
export async function countUsers(
  connection: DatabaseConnection,
  filter: UserFilter,
): Promise<number> {
  if (filter.userIds && !filter.userIds.length) return 0;
  const row = await filtered(connection, filter)
    .select((eb) => [eb.fn.countAll().as('n')])
    .executeTakeFirst<{ n: number | string }>();
  return Number(row?.n ?? 0);
}

/** Every id the filter keeps, unordered: for a sort made in memory (last sign-in). */
export async function listUserIds(
  connection: DatabaseConnection,
  filter: UserFilter,
): Promise<string[]> {
  if (filter.userIds && !filter.userIds.length) return [];
  const rows = await filtered(connection, filter)
    .select(`${USER}.id`)
    .execute<{ id: string }>();
  return rows.map((row) => row.id);
}

/** "Has none of these": the condition every partition but the last adds to exclude the ones before it. */
export function none(conditions: readonly Condition[]): Condition {
  return (eb) => eb.and(conditions.map((condition) => eb.not(condition)));
}

export function both(...conditions: Condition[]): Condition {
  return (eb) => eb.and(conditions);
}

/** People holding the role directly (a `user` assignment). */
export function holdsRole(key: string): Condition {
  return (eb) =>
    eb.exists(
      eb
        .selectFrom('authorizationPermissionSetAssignments')
        .select('id')
        .whereRef(
          'authorizationPermissionSetAssignments.subjectId',
          '=',
          `${USER}.id`,
        )
        .where('authorizationPermissionSetAssignments.subjectType', '=', 'user')
        .where(
          'authorizationPermissionSetAssignments.permissionSetKey',
          '=',
          key,
        ),
    );
}

/**
 * Partitions for a roles column: people whose first role (in `ranked` order, the order of the role names) is the
 * first role, then the second, and so on; people without a direct role last. Descending reverses the roles only.
 */
export function rolePartitions(
  ranked: readonly string[],
  order: 'asc' | 'desc',
): Partition[] {
  const keys = order === 'desc' ? [...ranked].reverse() : [...ranked];
  const held = keys.map(holdsRole);
  return [
    ...keys.map((_, index): Partition => ({
      where: index
        ? both(held[index], none(held.slice(0, index)))
        : held[index],
    })),
    { where: none(held) },
  ];
}

/** The order "Đạt" after "Dũng", for ranking a short list (roles) in memory. */
export const collator = new Intl.Collator('vi', {
  sensitivity: 'base',
  numeric: true,
});

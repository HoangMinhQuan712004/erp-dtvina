/**
 * Who may confirm past a customer's credit limit, asked through `AccountingService.holdsRole` and `holdersOf` with the key
 * of `creditKey`: the holders of the role of `credit_controller`, and where the short forms have no box for that role
 * (`fullEntry` closed) the people whose role has the level "Quản lý" in Bán hàng (permissions/levels.ts).
 */
import type { AppAuthorization } from '@nocobase/app-plugin-authorization/server';
import type { DatabaseConnection } from '@nocobase/db';

import {
  bypassesOrderCheck,
  creditLimitOf,
  customerOutstanding,
} from '../accounting/credit-limit.js';

import { roleHolders } from '../approval/sources.js';
import type { DocumentType } from '../documents/registry.js';
import type { OrgSnapshot } from '../organization/tree.js';
import { deriveLevels } from '../permissions/levels.js';

const PREFIX = '@credit:';

export const creditKey = (role: string | null | undefined): string =>
  `${PREFIX}${role ?? ''}`;

/** The configured role inside a `creditKey`; undefined for any other role key. */
export const creditRoleOf = (key: string): string | undefined =>
  key.startsWith(PREFIX) ? key.slice(PREFIX.length) : undefined;

/**
 * The roles that are the level "Quản lý" in Bán hàng, kept until a role changes: reading and parsing the grants of
 * every role and working the levels out took a sixth of the server time of a record page, and every sales screen asks
 * (.agents/rules/performance.md, "Opening a record in one round"). Every write of a role gives it a new revision, so the
 * revisions are the stamp: read with one statement before the kept answer is used, correct with two processes.
 */
const managing = new Map<string, readonly string[]>();

async function managingRoles(
  connection: DatabaseConnection,
  authz: AppAuthorization,
  types: readonly DocumentType[],
): Promise<readonly string[]> {
  const stamp = await connection.query
    .selectFrom('authorizationPermissionSets')
    .select(['key', 'revision'])
    .orderBy('key', 'asc')
    .execute<Record<string, unknown>>();
  const key = `${types.map((type) => type.key).join(',')}|${JSON.stringify(stamp)}`;
  let found = managing.get(key);
  if (!found) {
    found = (await authz.permissionSets.list())
      .filter(
        (set) =>
          Boolean(authz.permissionSets.protection(set.key)?.unrestricted) ||
          deriveLevels(types, set.grants).subsystems.sales.level === 'manage',
      )
      .map((set) => set.key);
    if (managing.size > 20) managing.clear();
    managing.set(key, found);
  }
  return found;
}

export async function salesManagers(
  connection: DatabaseConnection,
  authz: AppAuthorization,
  snapshot: OrgSnapshot,
  types: readonly DocumentType[],
): Promise<ReadonlySet<string>> {
  const people = new Set<string>();
  for (const key of await managingRoles(connection, authz, types))
    for (const id of await roleHolders(authz, snapshot, key)) people.add(id);
  return people;
}

/** What confirming this order would make the customer owe, when that is over the limit; for the question before "Duyệt". */
export async function orderOverLimit(
  connection: DatabaseConnection,
  orderId: string,
): Promise<{ outstanding: number; limit: number } | undefined> {
  const order = await connection.query
    .selectFrom('salesOrders')
    .select([
      'customer',
      'baseGrandTotal',
      'progressInvoiced',
      'bypassCreditLimitCheck',
    ])
    .where('id', '=', orderId)
    .executeTakeFirst<Record<string, unknown>>();
  const customerId = typeof order?.customer === 'string' ? order.customer : '';
  if (!order || !customerId) return undefined;
  const limit = await creditLimitOf(connection, customerId);
  if (
    !limit ||
    Number(order.bypassCreditLimitCheck) ||
    (await bypassesOrderCheck(connection, customerId))
  )
    return undefined;
  const outstanding = Math.round(
    (await customerOutstanding(connection, customerId, {
      exclude: { type: 'salesOrder', id: orderId },
    })) +
      (Number(order.baseGrandTotal) *
        (100 - Number(order.progressInvoiced ?? 0))) /
        100,
  );
  return outstanding > limit ? { outstanding, limit } : undefined;
}

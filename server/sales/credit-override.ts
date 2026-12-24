/**
 * Who may confirm past a customer's credit limit, asked through `AccountingService.holdsRole` and `holdersOf` with the key
 * of `creditKey`: the holders of the role of `credit_controller`, and where the short forms have no box for that role
 * (`fullEntry` closed) the people whose role has the level "Quản lý" in Bán hàng (permissions/levels.ts).
 */
import type { AppAuthorization } from '@nocobase/app-plugin-authorization/server';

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

export async function salesManagers(
  authz: AppAuthorization,
  snapshot: OrgSnapshot,
  types: readonly DocumentType[],
): Promise<ReadonlySet<string>> {
  const people = new Set<string>();
  for (const set of await authz.permissionSets.list()) {
    const manages =
      Boolean(authz.permissionSets.protection(set.key)?.unrestricted) ||
      deriveLevels(types, set.grants).subsystems.sales.level === 'manage';
    if (!manages) continue;
    for (const id of await roleHolders(authz, snapshot, set.key)) people.add(id);
  }
  return people;
}

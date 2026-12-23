/**
 * Nobody hands out more than they have: one rule for every way a request can write rights or give roles.
 *
 * `grantGuardMiddleware` (grant-guard.ts) keeps who is asking for the length of a writing request; the services that
 * write roles or the organisation ask `assertCanGrant` before they commit. A system administrator is never refused,
 * and work with no request behind it (seeds, jobs, the command line) is not checked.
 */
import { ApiError } from '@nocobase/app-server/router';

import { DATA_SCOPES } from '../documents/access.js';
import { readScopeOf } from '../documents/service.js';
import {
  grantorStore,
  type GrantorAccess,
  type RoleGrants,
} from './grantor-store.js';
import type { StoredGrant } from './matrix.js';
import {
  ITEM_KEYS,
  ROLE_ITEMS,
  SUBSYSTEM_ITEM_KEYS,
  type ItemKey,
} from './role-items.js';

/** A right a save adds to a role. */
export interface AddedRight {
  readonly resource: { readonly type: string; readonly id: string };
  readonly action: string;
  /** Reaches every record. */
  readonly everything: boolean;
}

/** Each action `next` has that `current` lacks, or now reaches further. */
export function addedRights(
  current: readonly StoredGrant[],
  next: readonly StoredGrant[],
): AddedRight[] {
  const held = new Map<string, string>();
  const rows = (grants: readonly StoredGrant[]) =>
    grants.flatMap((grant) =>
      grant.actions.map((item) => ({
        key: `${grant.resource.type}:${grant.resource.id}:${item.action}`,
        resource: grant.resource,
        action: item.action,
        policy: JSON.stringify((item as { policy?: unknown }).policy ?? null),
      })),
    );
  for (const row of rows(current)) held.set(row.key, row.policy);
  return rows(next)
    .filter((row) => {
      const before = held.get(row.key);
      return (
        before === undefined ||
        (before !== row.policy && row.policy.includes(DATA_SCOPES.all))
      );
    })
    .map(({ resource, action, policy }) => ({
      resource,
      action,
      everything: policy.includes(DATA_SCOPES.all),
    }));
}

/** The first right of `added` the caller does not hold themselves. */
export async function firstNotHeld(
  access: GrantorAccess,
  added: readonly AddedRight[],
): Promise<AddedRight | undefined> {
  for (const right of added) {
    // A payment side given action by action is held by whoever holds the whole side.
    const side = /^(collect|pay)_/u.exec(right.action)?.[1];
    const resource = { type: right.resource.type, id: right.resource.id };
    const decision = await access.authorize({ resource, action: right.action });
    let held =
      decision.effect !== 'deny' &&
      (!right.everything ||
        decision.effect === 'permit' ||
        right.resource.type !== 'composite');
    if (!held && decision.effect !== 'deny') held = isUnfiltered(decision);
    if (!held && side) held = await access.can({ resource, action: side });
    if (!held) return right;
  }
  return undefined;
}

/** A conditional decision whose database condition is no filter at all. */
const isUnfiltered = (decision: object) =>
  Object.values(
    (decision as { conditions?: { database?: Record<string, unknown> } })
      .conditions?.database ?? {},
  ).every((condition) => readScopeOf(condition as never) === true);

/** The rows of "Cài đặt hệ thống" of the role page: the administration of the application itself. */
const systemItems = (): readonly ItemKey[] =>
  ITEM_KEYS.filter(
    (key) => !(SUBSYSTEM_ITEM_KEYS as readonly string[]).includes(key),
  );

const systemItemOf = (right: AddedRight): ItemKey | undefined =>
  systemItems().find((key) =>
    ROLE_ITEMS[key].rights.some(
      (row) =>
        row.type === right.resource.type &&
        row.id === right.resource.id &&
        row.edit.includes(right.action),
    ),
  );

/** A right in "Cài đặt hệ thống", or one over who signs in and who may do what. */
export const isSystemRight = (right: AddedRight): boolean =>
  Boolean(systemItemOf(right)) ||
  (right.resource.type === 'settings' &&
    /^(authorization|authentication)\./u.test(right.resource.id));

const viewing = (right: AddedRight): boolean =>
  /^(view|read)$/u.test(right.action);

export function refuseGrant(
  message: string,
  metadata?: Readonly<Record<string, string>>,
): never {
  throw new ApiError({
    status: 'PERMISSION_DENIED',
    reason: 'ROLE_PROTECTED',
    domain: 'permissions',
    message,
    // `missing*` lets the screen say in the reader's language which right is missing (client/lib/right-refusal.ts).
    ...(metadata ? { metadata } : {}),
  });
}

/** Refuses the current request when it would hand out a right its caller does not hold. */
export async function assertCanGrant(
  added: readonly AddedRight[],
): Promise<void> {
  const grantor = grantorStore.getStore();
  if (!grantor || grantor.unrestricted || !added.length) return;
  const missing = await firstNotHeld(grantor.access, added);
  if (!missing) return;
  const item = systemItemOf(missing);
  const title = grantor.titleOf?.(missing.resource.id);
  refuseGrant(
    `You cannot give a right you do not hold: ${missing.resource.id} ${missing.action}. A system administrator can.`,
    {
      missingLevel: viewing(missing) ? 'view' : 'edit',
      ...(item ? { missingItem: item } : {}),
      ...(title ? { missingTitle: title } : {}),
    },
  );
}

/** Refuses giving a role whose rights the caller does not all hold, or one that skips every check. */
export async function assertCanGiveRole(
  key: string,
  set: RoleGrants | undefined,
  unrestrictedRole: boolean,
): Promise<void> {
  const grantor = grantorStore.getStore();
  if (!grantor || grantor.unrestricted) return;
  if (unrestrictedRole)
    refuseGrant(`Only a system administrator gives ${key}.`, {
      missingLevel: 'administrator',
    });
  await assertCanGrant(rightsOfRole(set));
}

export const rightsOfRole = (set: RoleGrants | undefined): AddedRight[] =>
  addedRights([], (set?.grants ?? []) as readonly StoredGrant[]);

/**
 * A role an administrator already put on a unit or a seat, reaching someone else who is placed there: only the rights
 * of "Cài đặt hệ thống" must be the caller's own. Answers whether the role holds something the caller does not, which
 * the trail then says.
 */
export async function assertCanAdmit(
  key: string,
  set: RoleGrants | undefined,
  unrestrictedRole: boolean,
): Promise<boolean> {
  const grantor = grantorStore.getStore();
  if (!grantor || grantor.unrestricted) return false;
  if (unrestrictedRole) await assertCanGiveRole(key, set, true);
  const rights = rightsOfRole(set);
  await assertCanGrant(rights.filter(isSystemRight));
  return Boolean(await firstNotHeld(grantor.access, rights));
}

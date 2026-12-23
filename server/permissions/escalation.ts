/**
 * Nobody hands out more than they have: one rule for every way a request can write rights or give roles.
 *
 * `grantGuardMiddleware` (grant-guard.ts) keeps who is asking for the length of a writing request; the services that
 * write roles or the organisation ask `assertCanGrant` before they commit. A system administrator is never refused,
 * and work with no request behind it (seeds, jobs, the command line) is not checked.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

import { ApiError } from '@nocobase/app-server/router';

import { DATA_SCOPES } from '../documents/access.js';
import { readScopeOf } from '../documents/service.js';
import type { OrgSnapshot } from '../organization/tree.js';
import type { StoredGrant } from './matrix.js';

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

/** What the rule asks of the request's authorization context. */
export interface GrantorAccess {
  authorize(input: {
    resource: { type: string; id: string };
    action: string;
  }): Promise<{ effect: string }>;
  can(input: {
    resource: { type: string; id: string };
    action: string;
  }): Promise<boolean>;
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

/** Who is asking, kept for one writing request. */
export interface Grantor {
  readonly userId: string;
  readonly unrestricted: boolean;
  readonly access: GrantorAccess;
  /** The organisation as it stood when the request came in; only for requests that may change it. */
  readonly orgBefore?: OrgSnapshot;
}

export const grantorStore = new AsyncLocalStorage<Grantor>();

export function refuseGrant(message: string): never {
  throw new ApiError({
    status: 'PERMISSION_DENIED',
    reason: 'ROLE_PROTECTED',
    domain: 'permissions',
    message,
  });
}

/** Refuses the current request when it would hand out a right its caller does not hold. */
export async function assertCanGrant(
  added: readonly AddedRight[],
): Promise<void> {
  const grantor = grantorStore.getStore();
  if (!grantor || grantor.unrestricted || !added.length) return;
  const missing = await firstNotHeld(grantor.access, added);
  if (missing)
    refuseGrant(
      `You cannot give a right you do not hold: ${missing.resource.id} ${missing.action}.`,
    );
}

/** What giving a role hands out. */
export interface RoleGrants {
  readonly grants?: readonly unknown[];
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
    refuseGrant(`Only a system administrator gives ${key}.`);
  await assertCanGrant(
    addedRights([], (set?.grants ?? []) as readonly StoredGrant[]),
  );
}

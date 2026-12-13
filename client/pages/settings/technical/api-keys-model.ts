import { daysUntil } from './format.js';

/**
 * What `GET /api/systemApiKeys` answers for one key (the plugin's `ApiKeysSystemKey` plus the key's own columns).
 * Only the fields this screen reads; anything else the plugin adds is ignored (tests/client/technical-contracts.test.ts
 * pins these against a recorded answer, and tests/server/technical-contracts.test.ts against the running plugin).
 */
export interface SystemKey {
  readonly id: string;
  readonly identityId: string;
  readonly name: string;
  readonly description: string | null;
  /** The first characters of the key, the only part stored in the clear. */
  readonly start: string | null;
  readonly enabled: boolean;
  readonly createdAt: string;
  readonly expiresAt: string | null;
  readonly lastUsedAt: string | null;
  readonly owner: { readonly id: string; readonly name: string } | null;
  /** A member's personal key (read from `GET /api/apiKeys/members`), listed beside the system keys with its owner. */
  readonly personal?: boolean;
  /** A personal key without its own permissions acts as its member in full. */
  readonly sameAsMember?: boolean;
  readonly managedBy: {
    readonly kind: string;
    readonly id: string;
    readonly title: string;
  } | null;
  readonly permissions: {
    readonly grants: readonly {
      readonly resource?: { readonly type?: string; readonly id?: string };
    }[];
  };
}

export const SYSTEM_KEYS_PATH = '/systemApiKeys';
export const MEMBER_KEYS_PATH = '/apiKeys/members';

/** What `GET /api/apiKeys/members` answers for one key (only what the list reads). */
export interface MemberKey {
  readonly id: string;
  readonly name: string;
  readonly description?: string | null;
  readonly start?: string | null;
  readonly enabled: boolean;
  readonly createdAt: string;
  readonly expiresAt: string | null;
  readonly lastUsedAt: string | null;
  readonly permissions: SystemKey['permissions'] | null;
  readonly member: {
    readonly id: string;
    readonly name: string;
    readonly disabled: boolean;
  };
}

/** A member's key as a row of the one table: the administrator sees every key of the system with its owner. */
export function memberKeyRow(key: MemberKey): SystemKey {
  return {
    id: key.id,
    // Never the id of a system key, so a row of the table is told apart by this alone.
    identityId: `member:${key.id}`,
    name: key.name,
    description: key.description ?? null,
    start: key.start ?? null,
    enabled: key.enabled,
    createdAt: key.createdAt,
    expiresAt: key.expiresAt,
    lastUsedAt: key.lastUsedAt,
    owner: { id: key.member.id, name: key.member.name },
    managedBy: null,
    permissions: key.permissions ?? { grants: [] },
    personal: true,
    sameAsMember: key.permissions === null,
  };
}
export const SOON_DAYS = 14;
export const IDLE_DAYS = 30;

export type KeyStatus = 'active' | 'soon' | 'expired' | 'off';

export function statusOf(key: SystemKey, now = Date.now()): KeyStatus {
  if (!key.enabled) return 'off';
  const left = daysUntil(key.expiresAt, now);
  if (left !== undefined && left <= 0) return 'expired';
  if (left !== undefined && left <= SOON_DAYS) return 'soon';
  return 'active';
}

export function grantCount(key: SystemKey): number {
  return key.permissions.grants.length;
}

/** How many different things (pages, settings, business objects) the grants reach. */
export function objectCount(key: SystemKey): number {
  return new Set(
    key.permissions.grants.map(
      (grant) => `${grant.resource?.type ?? ''}:${grant.resource?.id ?? ''}`,
    ),
  ).size;
}

/** Whole days since the key was last used, or since it was made when it never was. */
export function idleDays(key: SystemKey, now = Date.now()): number {
  const since = new Date(key.lastUsedAt ?? key.createdAt).getTime();
  return Number.isNaN(since) ? 0 : Math.floor((now - since) / 86_400_000);
}

export type KeyProblem = 'expired' | 'soon' | 'noPermissions' | 'idle';

export interface KeyFinding {
  readonly problem: KeyProblem;
  readonly key: SystemKey;
}

/** The keys that need a look, worst first: expired, about to expire, able to do nothing, not used for a month. */
export function findings(
  keys: readonly SystemKey[],
  now = Date.now(),
): readonly KeyFinding[] {
  const order: KeyProblem[] = ['expired', 'soon', 'noPermissions', 'idle'];
  const found: KeyFinding[] = [];
  for (const key of keys) {
    if (!key.enabled) continue;
    const status = statusOf(key, now);
    if (status === 'expired') found.push({ problem: 'expired', key });
    else if (status === 'soon') found.push({ problem: 'soon', key });
    else if (grantCount(key) === 0 && !key.sameAsMember)
      found.push({ problem: 'noPermissions', key });
    else if (idleDays(key, now) >= IDLE_DAYS)
      found.push({ problem: 'idle', key });
  }
  return found.sort(
    (a, b) => order.indexOf(a.problem) - order.indexOf(b.problem),
  );
}

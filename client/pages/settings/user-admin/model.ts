import { ApiClientError } from '@nocobase/app-client';
import type { ManagedUser } from '@nocobase/app-plugin-users/client/user-client';
import { justNow } from '#extensions/nocobase-inbox/model';

/**
 * The Users administration model (redo of 2026-11-21, storage/ui-workflow/redo-users-permissions/design.md): the shapes
 * of the application's `/api/erp/users/*` routes (.agents/rules/users-permissions.md) and the pure helpers the list,
 * the profile and the dialogs share.
 */
export type Position = 'head' | 'deputy' | 'staff';

/** A row of `GET /api/erp/users`: the Users plugin's record plus the organisation and sign-in columns. */
export interface ErpUser extends ManagedUser {
  readonly primaryUnit?: { readonly id: string; readonly title: string } | null;
  readonly unitCount?: number;
  readonly jobTitle?: string | null;
  readonly position?: Position | null;
  readonly lastSignInAt?: string | null;
  /** When the password last changed; null when no change was recorded. */
  readonly passwordChangedAt?: string | null;
  /** Assigned work the person holds, and how much of it is past its deadline. */
  readonly openWork?: number;
  readonly lateWork?: number;
}

export interface UsersSummary {
  readonly total: number;
  readonly enabled: number;
  readonly disabled: number;
  readonly withoutUnit: number;
  readonly neverSignedIn: number;
  readonly createdThisWeek: number;
}

export interface UserSession {
  readonly id: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly expiresAt: string;
  readonly ipAddress: string | null;
  readonly userAgent: string | null;
}

export interface BulkOutcome {
  readonly id: string;
  readonly ok: boolean;
  readonly reason?: string;
}

export interface DeletionRow {
  readonly id: string;
  readonly name: string | null;
  readonly deletable: boolean;
  readonly reasons: readonly string[];
  readonly archivable: boolean;
  readonly deleted?: boolean;
}

export interface OrgUserUnits {
  readonly position: Position | null;
  readonly primaryUnitId: string | null;
  readonly units: readonly {
    readonly id: string;
    readonly title: string;
    readonly isPrimary: boolean;
    readonly effective: boolean;
    readonly jobTitle?: string | null;
  }[];
  readonly headOf: readonly { readonly id: string; readonly title: string }[];
  readonly deputyOf: readonly { readonly id: string; readonly title: string }[];
  /** Units whose queue this person dispatches (Điều phối); older servers leave it out. */
  readonly dispatcherOf?: readonly {
    readonly id: string;
    readonly title: string;
  }[];
}

export interface UnitOption {
  readonly id: string;
  readonly title: string;
  readonly parentId: string | null;
  readonly path: string;
  readonly active: boolean;
  readonly effective: boolean;
}

/** The list's public URL keys: a profile links back to the list with exactly these (navigation.md). */
export const USER_LIST_KEYS = [
  'q',
  'filter',
  'roleScope',
  'role',
  'sort',
  'order',
  'page',
  'pageSize',
] as const;

/** The role scope the application's roles live in. */
export const APP_SCOPE = 'app';

export type AccountState = 'active' | 'disabled';

/**
 * Two states, each its own bright status colour (visual-language.md, status layer). "Never signed in" is not a state:
 * it shows in the last sign-in column, so the "Active" figure and the pills count the same people (design review).
 */
export function accountState(user: {
  readonly disabledAt: string | null;
}): AccountState {
  return user.disabledAt ? 'disabled' : 'active';
}

export const STATE_TONE = {
  active: 'success',
  disabled: 'danger',
} as const;

/** The roles a user holds in one scope, as a list. */
export function rolesIn(
  user: Pick<ManagedUser, 'roleScopes'>,
  scope = APP_SCOPE,
): string[] {
  const value = user.roleScopes[scope];
  if (value === undefined) return [];
  return typeof value === 'string' ? (value ? [value] : []) : [...value];
}

/**
 * The role every account has (the platform's `member`). A list of someone's roles leaves it out, because it says
 * nothing about one person; a person with only this role reads as "no role". The Quyền tab is the one place that writes
 * it down, since there each source of access is named (owner, 2026-12-13).
 */
export const DEFAULT_ROLE = 'member';

/** `keys` without the role everybody has. */
export function withoutDefaultRole<T extends string>(keys: readonly T[]): T[] {
  return keys.filter((key) => key !== DEFAULT_ROLE);
}

// The server's refusal reasons, explained by `userAdmin.errors.*` (written with the server routes).
const KNOWN_REASONS = new Set([
  'SELF_DELETE_NOT_ALLOWED',
  'SELF_DISABLE_NOT_ALLOWED',
  'LAST_ADMINISTRATOR',
  'PROTECTED_ACCOUNT',
  'USER_NOT_FOUND',
  'USER_IN_USE',
]);

// Why an account cannot be deleted, as short labels (`userAdmin.deletionReasons.*`).
const DELETION_REASONS = new Set([
  'SIGNED_IN',
  'HAS_ACTIVITY',
  'HAS_DOCUMENTS',
  'HAS_API_KEYS',
  'SELF_DELETE_NOT_ALLOWED',
  'LAST_ADMINISTRATOR',
  'PROTECTED_ACCOUNT',
  'USER_NOT_FOUND',
]);

/** The translation key that explains a refusal reason; one the page does not know reads as a generic failure. */
export function reasonKey(reason: string | undefined): string {
  if (reason && KNOWN_REASONS.has(reason)) return `userAdmin.errors.${reason}`;
  if (reason && DELETION_REASONS.has(reason))
    return `userAdmin.deletionReasons.${reason}`;
  return 'userAdmin.errors.OTHER';
}

/** A short label for why an account cannot be deleted. */
export function deletionReasonKey(reason: string): string {
  return DELETION_REASONS.has(reason)
    ? `userAdmin.deletionReasons.${reason}`
    : 'userAdmin.errors.OTHER';
}

/** The reason of a refused request, for the guards (F23); undefined for anything the page does not explain. */
export function refusalKey(error: unknown): string | undefined {
  return error instanceof ApiClientError &&
    error.reason &&
    KNOWN_REASONS.has(error.reason)
    ? reasonKey(error.reason)
    : undefined;
}

export interface FieldViolation {
  readonly field: string;
  readonly reason: string;
  readonly description?: string;
}

/** The standard error body's field violations and metadata, when there are any. */
export function errorDetails(error: unknown): {
  readonly violations: readonly FieldViolation[];
  readonly metadata: Record<string, unknown>;
} {
  if (!(error instanceof ApiClientError))
    return { violations: [], metadata: {} };
  const body = (error.payload ?? {}) as {
    error?: {
      fieldViolations?: FieldViolation[];
      metadata?: Record<string, unknown>;
    };
  };
  return {
    violations: body.error?.fieldViolations ?? [],
    metadata: body.error?.metadata ?? {},
  };
}

const LOWER = 'abcdefghijkmnpqrstuvwxyz';
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%*?-_';

/**
 * A strong password made in the browser (the server has no generator): `crypto.getRandomValues` works on plain HTTP,
 * unlike `randomUUID`. Look-alike characters (0/O, 1/l/I) are left out so it can be read out over the phone; every
 * class appears at least once.
 */
export function generatePassword(length = 16): string {
  const all = LOWER + UPPER + DIGITS + SYMBOLS;
  const random = new Uint32Array(length + 4);
  crypto.getRandomValues(random);
  const pick = (set: string, index: number) => set[random[index] % set.length];
  const chars = [
    pick(LOWER, 0),
    pick(UPPER, 1),
    pick(DIGITS, 2),
    pick(SYMBOLS, 3),
  ];
  for (let index = 4; index < length; index += 1) chars.push(pick(all, index));
  // Shuffle so the four guaranteed classes are not always first.
  for (let index = chars.length - 1; index > 0; index -= 1) {
    const other = random[(index + 3) % random.length] % (index + 1);
    [chars[index], chars[other]] = [chars[other], chars[index]];
  }
  return chars.slice(0, length).join('');
}

/** "2 hours ago", in the viewer's language; null when never. */
export function relativeTime(
  iso: string | null | undefined,
  language: string,
  now = Date.now(),
): string | null {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return null;
  const seconds = Math.round((then - now) / 1000);
  const format = new Intl.RelativeTimeFormat(language, { numeric: 'auto' });
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 365 * 24 * 3600],
    ['month', 30 * 24 * 3600],
    ['week', 7 * 24 * 3600],
    ['day', 24 * 3600],
    ['hour', 3600],
    ['minute', 60],
  ];
  for (const [unit, size] of steps)
    if (Math.abs(seconds) >= size)
      return format.format(Math.round(seconds / size), unit);
  return justNow(language);
}

export function formatDate(
  iso: string | null | undefined,
  language: string,
  withTime = false,
): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(language, {
    dateStyle: withTime ? 'medium' : 'short',
    ...(withTime ? { timeStyle: 'short' } : {}),
  }).format(date);
}

/** "Chrome on Windows" from a user agent string, or null when it says nothing recognisable. */
export function describeAgent(agent: string | null | undefined): {
  browser: string | null;
  os: string | null;
} {
  if (!agent) return { browser: null, os: null };
  const browser = /Edg\//u.test(agent)
    ? 'Edge'
    : /OPR\//u.test(agent)
      ? 'Opera'
      : /Firefox\//u.test(agent)
        ? 'Firefox'
        : /Chrome\//u.test(agent)
          ? 'Chrome'
          : /Safari\//u.test(agent)
            ? 'Safari'
            : /curl|node|undici|playwright/iu.test(agent)
              ? 'API'
              : null;
  const os = /Windows/u.test(agent)
    ? 'Windows'
    : /iPhone|iPad/u.test(agent)
      ? 'iOS'
      : /Android/u.test(agent)
        ? 'Android'
        : /Mac OS X/u.test(agent)
          ? 'macOS'
          : /Linux/u.test(agent)
            ? 'Linux'
            : null;
  return { browser, os };
}

/** The ids of a list of rows, as the bulk routes take them (at most 100 at a time). */
export function chunk<T>(items: readonly T[], size = 100): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size)
    result.push(items.slice(index, index + size));
  return result;
}

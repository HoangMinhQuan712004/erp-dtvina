import { ApiClientError } from '@nocobase/app-client';
import type { SystemCheck } from '#hooks/use-system-status';

export const AUTH_SETTINGS_PATH = '/authentication/settings';

export interface Origin {
  readonly path: string;
  readonly source: string;
}
export interface Valued<T> {
  readonly value: T;
  readonly origin: Origin;
}
interface Text {
  readonly key: string;
  readonly ns?: string;
  readonly defaultValue?: string;
}
export interface Method {
  readonly id: string;
  readonly title: Text;
  readonly description: Text;
  readonly config: string;
  readonly status: 'enabled' | 'notConfigured';
  readonly origin?: Origin;
  readonly signInEntry: boolean;
  readonly guide?: string;
}

/** `GET /api/authentication/settings`, only what this screen reads (pinned by the contract tests). */
export interface AuthSettings {
  readonly issues: readonly { readonly code: string; readonly path?: string }[];
  readonly methods: readonly Method[];
  readonly signInPage: {
    readonly password: boolean;
    readonly signUp: boolean;
    readonly forgotPassword: boolean;
  };
  readonly registration: {
    readonly selfSignUp: Valued<boolean>;
    readonly autoSignIn: Valued<boolean>;
    readonly requireEmailVerification: Valued<boolean>;
  };
  readonly password: {
    readonly minLength: Valued<number>;
    readonly maxLength: Valued<number>;
    readonly username: {
      readonly minLength: number;
      readonly maxLength: number;
    };
  };
  readonly passwordReset: {
    readonly available: boolean;
    readonly passwordSignIn: boolean;
    readonly enabled: Valued<boolean | null>;
    readonly customSender: boolean;
    readonly sender: {
      readonly kind: string;
      readonly mailer?: string;
      readonly configured: boolean;
      readonly origin: Origin;
    };
    readonly publicOrigin: boolean;
  };
  readonly session: {
    readonly expiresIn: Valued<number>;
    readonly updateAge: Valued<number>;
    readonly storage: Valued<string>;
    readonly cookie: {
      readonly secure: boolean;
      readonly sameSite: string;
      readonly httpOnly: boolean;
    };
  };
  readonly security: {
    readonly rateLimit: { readonly enabled: boolean };
  };
}

/** The route of a sign-in method's "how to turn it on" guide, which stays the plugin's page. */
export const GUIDE_PATHS: Readonly<Record<string, string>> = {
  sso: '/settings/authentication/sso',
  twoFactor: '/settings/authentication/two-factor',
  passkey: '/settings/authentication/passkey',
  // Google and Microsoft: the plugin's guide is the single sign-on page opened on its social providers; the screen's own
  // "Cách bật" drawer for Google comes first and links here for the technical steps.
  social: '/settings/authentication/sso?type=social',
};

/** The guide of a method that opens in this screen's own drawer instead of leaving it (`?guide=` on the address). */
export const OWN_GUIDES: readonly string[] = ['social'];

/** Where the API key screen lives; the "Mở API key" entry of the API key row. */
export const API_KEYS_PATH = '/settings/api-keys';

/** `GET /api/erp/authentication/summary` (server/routes/auth-support.ts); every list has at most `listLimit` rows. */
export interface AuthPerson {
  readonly id: string;
  readonly name: string;
  readonly username: string | null;
  readonly email: string;
  readonly failedCount: number;
  readonly lastFailedAt: string | null;
  readonly blockedUntil: string | null;
  readonly initialPasswordSetAt: string | null;
}
export interface AuthPeople {
  readonly total: number;
  readonly items: readonly AuthPerson[];
}
export interface AuthSummary {
  readonly blocked: AuthPeople;
  readonly manyFailures: AuthPeople;
  readonly initialPassword: AuthPeople;
  /** Null when the viewer may not invite. */
  readonly invitations: {
    readonly pending: number;
    readonly expired: number;
  } | null;
  readonly neverSignedIn: number;
  readonly disabled: number;
  readonly limits: {
    readonly allowConsecutiveLoginAttempts: number;
    readonly allowLoginAfterFail: number;
    readonly manyFailures: number;
    readonly windowHours: number;
    readonly listLimit: number;
  };
}
export const AUTH_SUMMARY_PATH = '/erp/authentication/summary';

/** Nothing counted: what the head works from until the summary is read (or when the viewer may not read it). */
export const NO_SUMMARY: AuthSummary = {
  blocked: { total: 0, items: [] },
  manyFailures: { total: 0, items: [] },
  initialPassword: { total: 0, items: [] },
  invitations: null,
  neverSignedIn: 0,
  disabled: 0,
  limits: {
    allowConsecutiveLoginAttempts: 0,
    allowLoginAfterFail: 0,
    manyFailures: 0,
    windowHours: 24,
    listLimit: 20,
  },
};

/** What a row of "people to help" is about; each kind has its own wording and its own action. */
export type HelpKind =
  'blocked' | 'expiredInvitation' | 'manyFailures' | 'initialPassword';
export interface HelpRow {
  readonly key: string;
  readonly kind: HelpKind;
  readonly name: string;
  readonly email: string;
  /** The account, for the three kinds that are about one (an invitation has none yet). */
  readonly userId?: string;
  readonly invitationId?: string;
  readonly failedCount: number;
  /** When it began: the last wrong password, the day the invitation lapsed or the day the password was set. */
  readonly since: string | null;
  readonly until: string | null;
}

/** The invitation fields this screen reads from `GET /erp/users/invitations`. */
export interface ExpiredInvitation {
  readonly id: string;
  readonly email: string;
  readonly status: string;
  readonly expiresAt: string;
}

/**
 * The rows of the head block, most urgent first: locked accounts, lapsed invitations, many wrong passwords. The people
 * who still hold the password an administrator set are `later`: the block names them in one link and shows them on
 * request, so the first thing seen is the thing that stops someone working.
 */
export function helpRows(
  summary: AuthSummary,
  expired: readonly ExpiredInvitation[],
): { readonly now: readonly HelpRow[]; readonly later: readonly HelpRow[] } {
  const person = (
    kind: HelpKind,
    p: AuthPerson,
    since: string | null,
  ): HelpRow => ({
    key: `${kind}:${p.id}`,
    kind,
    name: p.name,
    email: p.email,
    userId: p.id,
    failedCount: p.failedCount,
    since,
    until: p.blockedUntil,
  });
  const now: HelpRow[] = [
    ...summary.blocked.items.map((p) => person('blocked', p, p.lastFailedAt)),
    ...expired.map((row): HelpRow => ({
      key: `expiredInvitation:${row.id}`,
      kind: 'expiredInvitation',
      name: row.email,
      email: row.email,
      invitationId: row.id,
      failedCount: 0,
      since: row.expiresAt,
      until: null,
    })),
    ...summary.manyFailures.items.map((p) =>
      person('manyFailures', p, p.lastFailedAt),
    ),
  ];
  const later = summary.initialPassword.items.map((p) =>
    person('initialPassword', p, p.initialPasswordSetAt),
  );
  return { now, later };
}

/** People who cannot sign in right now: a locked account or an invitation that lapsed. */
export function stuckCount(summary: AuthSummary, expired: number): number {
  return summary.blocked.total + expired;
}

/** The Users page's list, filtered the way its own Filter menu writes the address. */
export function usersLink(
  filter: 'neverSignedIn' | 'disabled' | 'pendingInvitations',
): string {
  if (filter === 'pendingInvitations')
    return `/settings/users/invitations?invitationFilter=${encodeURIComponent(
      JSON.stringify([{ field: 'status', op: 'in', value: ['pending'] }]),
    )}`;
  const condition =
    filter === 'neverSignedIn'
      ? { field: 'signIn', op: 'in', value: ['never'] }
      : { field: 'status', op: 'in', value: ['disabled'] };
  return `/settings/users?filter=${encodeURIComponent(JSON.stringify([condition]))}`;
}

/** The address the identity provider sends people back to after they sign in with it. */
export function callbackUrl(provider: string, location: Location): string {
  const prefix = location.pathname.split('/settings')[0] ?? '';
  return `${location.origin}${prefix}/api/auth/callback/${provider}`;
}

export type ConditionKey = 'enabled' | 'sender' | 'origin';
export type ConditionState = 'yes' | 'missing' | 'doubt';

export interface Condition {
  readonly key: ConditionKey;
  readonly state: ConditionState;
  /** Why the sender is in doubt: the app's own mail check found no working mail setup, or only failures. */
  readonly why?: 'notConfigured' | 'allFailed';
}

/**
 * The three things password recovery needs. The sender line is the plugin's flag ("a mail service is named") checked
 * against what the application itself measures about mail (the `email` check of Tình trạng hệ thống: an email channel
 * with a filled-in mail service, and whether mail really went out), because the plugin's flag alone only says a name was
 * written down. Without the status (a viewer who may not read it) the plugin's word stands and the line says so.
 */
export function conditionsOf(
  settings: AuthSettings,
  email: SystemCheck | undefined,
): readonly Condition[] {
  const reset = settings.passwordReset;
  const sender: Condition = !reset.sender.configured
    ? { key: 'sender', state: 'missing' }
    : email?.code === 'notConfigured'
      ? { key: 'sender', state: 'doubt', why: 'notConfigured' }
      : email?.code === 'allFailed'
        ? { key: 'sender', state: 'doubt', why: 'allFailed' }
        : { key: 'sender', state: 'yes' };
  return [
    { key: 'enabled', state: reset.enabled.value === true ? 'yes' : 'missing' },
    sender,
    { key: 'origin', state: reset.publicOrigin ? 'yes' : 'missing' },
  ];
}

/** Recovery is off for a reason the page can name: the person has to be told, with what to do. */
export function recoveryBroken(settings: AuthSettings): boolean {
  return (
    settings.passwordReset.passwordSignIn && !settings.passwordReset.available
  );
}

/** "emailAndPassword · username()" read as separate pieces, never with the dot between them. */
export function configPieces(config: string): string {
  return config.split(' · ').join(', ');
}

export function daysOf(seconds: number): number {
  return Math.round(seconds / 86_400);
}

/**
 * What a refused "send a reset link" says is missing, in the server's own words (`PASSWORD_RESET_UNAVAILABLE` with
 * `metadata.conditions`); `undefined` for any other failure. The wording of the toast follows these keys, never a fixed
 * sentence, so it changes when the conditions do.
 */
export function resetMissing(error: unknown): readonly string[] | undefined {
  if (!(error instanceof ApiClientError)) return undefined;
  if (error.reason !== 'PASSWORD_RESET_UNAVAILABLE') return undefined;
  const payload = (error.payload ?? {}) as {
    error?: {
      metadata?: {
        conditions?: readonly { key?: string; state?: string }[];
      };
    };
  };
  return (payload.error?.metadata?.conditions ?? [])
    .filter((condition) => condition.state === 'missing' && condition.key)
    .map((condition) => condition.key!);
}

/** The short reasons recovery is off, one per condition of `conditionsOf`, for the head sentence. */
export function recoveryWhy(
  conditions: readonly Condition[],
): readonly string[] {
  return conditions
    .filter((condition) => condition.state !== 'yes')
    .map((condition) =>
      condition.state === 'doubt' ? `${condition.key}Doubt` : condition.key,
    );
}

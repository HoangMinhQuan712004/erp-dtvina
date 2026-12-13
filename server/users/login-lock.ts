import type { Condition } from './sorted-list.js';
import { APIError, createAuthMiddleware, isAPIError } from 'better-auth/api';
import type { BetterAuthPlugin } from 'better-auth';
import type { Knex } from 'knex';
import {
  isUniqueConstraintViolation,
  type DatabaseConnection,
  type DatabaseManager,
} from '@nocobase/db';

import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import {
  LOGIN_LOCK_DEFAULTS,
  type LoginLockConfig,
} from '../config/login-lock.js';

/**
 * The sign-in lock of one account and the "password still the one an administrator set" flag (xac-thuc/brief-dung.md,
 * đợt 1; behaviour as ERPNext `allow_consecutive_login_attempts` / `allow_login_after_fail`).
 *
 * - A wrong password for an existing account adds one to its counter; at `allowConsecutiveLoginAttempts` the account
 *   refuses every sign-in, the right password too, until `blockedUntil` (`allowLoginAfterFail` seconds on). The answer
 *   is 429 with one fixed message that names neither the account nor the time, so it says nothing a wrong password
 *   would not. An identifier that belongs to nobody leaves no row.
 * - A successful sign-in, or an unlock by an administrator, deletes the counters. A counter older than 24 hours starts
 *   over at one.
 * - Everything is in `userLoginStates` (migration `202612131000`), and each change is one atomic statement, so two
 *   server processes agree. The password typed is never read here.
 * - The hooks are a Better Auth plugin, so the Authentication plugin is untouched. The plugin object is built when the
 *   configuration loads, before any service exists, so it reaches the service through `loginLockRuntime`, which
 *   the provider fills at boot; until then the hooks do nothing.
 */
const TABLE = 'userLoginStates';
const USER = 'user';
/** A counter this old is forgotten: "many wrong passwords in 24 hours" is what the page lists. */
export const FAILURE_WINDOW_MS = 24 * 60 * 60 * 1000;
/** Wrong passwords (in the 24 hours) from which an account is listed as "sai nhiều", locked or not. */
export const MANY_FAILURES = 3;

export const SIGN_IN_PATHS: readonly string[] = [
  '/sign-in/email',
  '/sign-in/username',
];
/** The Better Auth endpoints where a person sets a password of their own. */
export const OWN_PASSWORD_PATHS: readonly string[] = [
  '/change-password',
  '/reset-password',
  '/set-password',
];
/** One answer for every locked account, whatever the account. */
export const LOCKED_MESSAGE =
  'Too many failed sign-in attempts. Try again later.';
const RESET_OWNER = '__erp2ResetOwner';
export const LOCKED_CODE = 'TOO_MANY_FAILED_ATTEMPTS';

export interface LoginState {
  readonly userId: string;
  readonly failedCount: number;
  readonly lastFailedAt: Date | null;
  readonly blockedUntil: Date | null;
  readonly initialPasswordSetAt: Date | null;
  readonly initialPasswordSetBy: string | null;
  /** The last time the password changed, whoever changed it; null when no change was recorded. */
  readonly passwordChangedAt: Date | null;
}

const dateOf = (value: unknown): Date | null => {
  if (value === null || value === undefined) return null;
  if (
    !(value instanceof Date) &&
    typeof value !== 'string' &&
    typeof value !== 'number'
  )
    return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const stateOf = (row: Record<string, unknown>): LoginState => ({
  userId: String(row.userId),
  failedCount: Number(row.failedCount ?? 0),
  lastFailedAt: dateOf(row.lastFailedAt),
  blockedUntil: dateOf(row.blockedUntil),
  initialPasswordSetAt: dateOf(row.initialPasswordSetAt),
  initialPasswordSetBy:
    typeof row.initialPasswordSetBy === 'string'
      ? row.initialPasswordSetBy
      : null,
  passwordChangedAt: dateOf(row.passwordChangedAt),
});

export class LoginLockService {
  constructor(
    private readonly database: DatabaseManager,
    readonly limits: LoginLockConfig = LOGIN_LOCK_DEFAULTS,
    private readonly clock: () => number = Date.now,
  ) {}

  private get query(): DatabaseConnection['query'] {
    return this.database.connection().query;
  }

  private now(): Date {
    return new Date(this.clock());
  }

  /** The account an identifier (email or username, any case) belongs to; nothing when it belongs to nobody. */
  async userIdOf(identifier: unknown): Promise<string | undefined> {
    if (typeof identifier !== 'string') return undefined;
    const value = identifier.trim().toLowerCase();
    if (!value || value.length > 320) return undefined;
    const row = await this.query
      .selectFrom(USER)
      .select(['id'])
      .where((eb) =>
        eb.or([eb('email', '=', value), eb('username', '=', value)]),
      )
      .executeTakeFirst<{ id: string }>();
    return row?.id;
  }

  async stateOfUser(userId: string): Promise<LoginState | undefined> {
    const row = await this.query
      .selectFrom(TABLE)
      .selectAll()
      .where('userId', '=', userId)
      .executeTakeFirst<Record<string, unknown>>();
    return row ? stateOf(row) : undefined;
  }

  /** When the account refuses sign-in until, or nothing when it is open. */
  async blockedUntil(userId: string): Promise<Date | undefined> {
    const state = await this.stateOfUser(userId);
    return state?.blockedUntil && state.blockedUntil.getTime() > this.clock()
      ? state.blockedUntil
      : undefined;
  }

  /** The row exists afterwards; a second process inserting it first is fine. */
  private async ensureRow(userId: string, now: Date): Promise<void> {
    try {
      await this.query
        .insertInto(TABLE)
        .values({ userId, failedCount: 0, updatedAt: now })
        .execute();
    } catch (error) {
      if (!isUniqueConstraintViolation(error)) throw error;
    }
  }

  /**
   * One wrong password. Returns the counter after it and the time the account is locked until, when this failure (or an
   * earlier one still in force) locks it.
   */
  async recordFailure(
    userId: string,
  ): Promise<{ failedCount: number; blockedUntil: Date | null }> {
    const now = this.now();
    await this.ensureRow(userId, now);
    // A counter older than the window starts over, in one statement.
    await this.query
      .updateTable(TABLE)
      .set({ failedCount: 0, blockedUntil: null })
      .where('userId', '=', userId)
      .where((eb) =>
        eb.and([
          eb('lastFailedAt', '<', new Date(now.getTime() - FAILURE_WINDOW_MS)),
        ]),
      )
      .execute();
    // One atomic statement, so two processes counting at once lose no failure. The query builder cannot say "count + 1",
    // so this one goes through knex, with the dates as ISO text, the form the builder itself stores and compares.
    const knex = await this.database.connection().client<Knex>();
    await knex('user_login_states')
      .where({ user_id: userId })
      .update({
        failed_count: knex.raw('failed_count + 1'),
        last_failed_at: now.toISOString(),
        updated_at: now.toISOString(),
      });
    const state = await this.stateOfUser(userId);
    const failedCount = state?.failedCount ?? 1;
    if (failedCount >= this.limits.allowConsecutiveLoginAttempts) {
      const until = new Date(
        now.getTime() + this.limits.allowLoginAfterFail * 1000,
      );
      // Only a lock that is not in force is set, so a failure that raced another keeps the first one's time.
      await this.query
        .updateTable(TABLE)
        .set({ blockedUntil: until })
        .where('userId', '=', userId)
        .where((eb) =>
          eb.or([
            eb('blockedUntil', 'is', null),
            eb('blockedUntil', '<=', now),
          ]),
        )
        .execute();
    }
    const after = await this.stateOfUser(userId);
    return {
      failedCount: after?.failedCount ?? failedCount,
      blockedUntil:
        after?.blockedUntil && after.blockedUntil.getTime() > now.getTime()
          ? after.blockedUntil
          : null,
    };
  }

  /** The counters go (a successful sign-in, an unlock); the initial-password mark stays. Returns whether anything was locked or counted. */
  async clearFailures(userId: string): Promise<boolean> {
    const state = await this.stateOfUser(userId);
    if (!state) return false;
    const had = state.failedCount > 0 || state.blockedUntil !== null;
    if (!had) return false;
    if (state.initialPasswordSetAt || state.passwordChangedAt)
      await this.query
        .updateTable(TABLE)
        .set({
          failedCount: 0,
          lastFailedAt: null,
          blockedUntil: null,
          updatedAt: this.now(),
        })
        .where('userId', '=', userId)
        .execute();
    else
      await this.query
        .deleteFrom(TABLE)
        .where('userId', '=', userId)
        .where('initialPasswordSetAt', 'is', null)
        .where('passwordChangedAt', 'is', null)
        .execute();
    return true;
  }

  /** An administrator set or created this account's password; its owner has not changed it. */
  async markInitialPassword(userId: string, actorId: string): Promise<void> {
    const now = this.now();
    await this.ensureRow(userId, now);
    await this.query
      .updateTable(TABLE)
      .set({
        initialPasswordSetAt: now,
        initialPasswordSetBy: actorId,
        passwordChangedAt: now,
        updatedAt: now,
      })
      .where('userId', '=', userId)
      .execute();
  }

  /**
   * The owner chose a password of their own: the date is recorded, and an administrator's initial password is no longer
   * in force.
   */
  async clearInitialPassword(userId: string): Promise<void> {
    const now = this.now();
    await this.ensureRow(userId, now);
    await this.query
      .updateTable(TABLE)
      .set({
        initialPasswordSetAt: null,
        initialPasswordSetBy: null,
        passwordChangedAt: now,
        updatedAt: now,
      })
      .where('userId', '=', userId)
      .execute();
  }

  /** When each of these accounts last changed its password; an account with no recorded change is left out. */
  async passwordChangedAt(
    userIds: readonly string[],
  ): Promise<Map<string, Date>> {
    const found = new Map<string, Date>();
    for (let from = 0; from < userIds.length; from += 500) {
      const rows = await this.query
        .selectFrom(TABLE)
        .select(['userId', 'passwordChangedAt'])
        .where('userId', 'in', [...userIds.slice(from, from + 500)])
        .where('passwordChangedAt', 'is not', null)
        .execute<{ userId: string; passwordChangedAt: unknown }>();
      for (const row of rows) {
        const at = dateOf(row.passwordChangedAt);
        if (at) found.set(String(row.userId), at);
      }
    }
    return found;
  }
  /** People joined to their state row, newest trouble first; one query for the rows and one for the count. */
  private async people(
    where: Condition,
    order: 'blockedUntil' | 'lastFailedAt' | 'initialPasswordSetAt',
  ): Promise<PeopleList> {
    const base = () =>
      this.query
        .selectFrom(`${TABLE} as s`)
        .innerJoin(`${USER} as u`, 'u.id', 's.userId')
        .where('u.deletedAt', 'is', null)
        .where('u.kind', '=', 'person')
        .where(where);
    const total = await base()
      .select((eb) => [eb.fn.countAll().as('n')])
      .executeTakeFirst<{ n: number | string }>();
    const rows = await base()
      .select([
        'u.id as id',
        'u.name as name',
        'u.username as username',
        'u.email as email',
        's.failedCount as failedCount',
        's.lastFailedAt as lastFailedAt',
        's.blockedUntil as blockedUntil',
        's.initialPasswordSetAt as initialPasswordSetAt',
      ])
      .orderBy(`s.${order}`, 'desc')
      .orderBy('u.id')
      .limit(SUMMARY_LIMIT)
      .execute<Record<string, unknown>>();
    return {
      total: Number(total?.n ?? 0),
      items: rows.map((row) => ({
        id: String(row.id),
        name: typeof row.name === 'string' ? row.name : '',
        username: typeof row.username === 'string' ? row.username : null,
        email: typeof row.email === 'string' ? row.email : '',
        failedCount: Number(row.failedCount ?? 0),
        lastFailedAt: dateOf(row.lastFailedAt)?.toISOString() ?? null,
        blockedUntil: dateOf(row.blockedUntil)?.toISOString() ?? null,
        initialPasswordSetAt:
          dateOf(row.initialPasswordSetAt)?.toISOString() ?? null,
      })),
    };
  }

  /** Locked now. */
  blocked(): Promise<PeopleList> {
    const now = this.now();
    return this.people((eb) => eb('s.blockedUntil', '>', now), 'blockedUntil');
  }

  /** Many wrong passwords in the last 24 hours, and not locked now (those are in `blocked`). */
  manyFailures(): Promise<PeopleList> {
    const now = this.now();
    return this.people(
      (eb) =>
        eb.and([
          eb('s.failedCount', '>=', MANY_FAILURES),
          eb(
            's.lastFailedAt',
            '>=',
            new Date(now.getTime() - FAILURE_WINDOW_MS),
          ),
          eb.or([
            eb('s.blockedUntil', 'is', null),
            eb('s.blockedUntil', '<=', now),
          ]),
        ]),
      'lastFailedAt',
    );
  }

  /** Still on the password an administrator set. */
  initialPassword(): Promise<PeopleList> {
    return this.people(
      (eb) => eb('s.initialPasswordSetAt', 'is not', null),
      'initialPasswordSetAt',
    );
  }
}

export const loginLockServiceToken: ServiceToken<LoginLockService> =
  createServiceToken<LoginLockService>('erp2.loginLock');

export interface LockedPerson {
  readonly id: string;
  readonly name: string;
  readonly username: string | null;
  readonly email: string;
  readonly failedCount: number;
  readonly lastFailedAt: string | null;
  readonly blockedUntil: string | null;
  readonly initialPasswordSetAt: string | null;
}
export interface PeopleList {
  readonly total: number;
  readonly items: readonly LockedPerson[];
}

/** Rows shown by one list of the Xác thực summary; the total says how many more there are. */
export const SUMMARY_LIMIT = 20;

/**
 * One holder for the whole process: the configuration is read through a loader that may give this file a second copy, and
 * the hooks must see the service the provider made.
 */
const RUNTIME_KEY = Symbol.for('erp2.loginLockRuntime');

/** The service the hooks use; filled by `server/providers/user-admin.ts` at boot. */
export const loginLockRuntime: { service?: LoginLockService } = ((
  globalThis as { [key: symbol]: { service?: LoginLockService } | undefined }
)[RUNTIME_KEY] ??= {});

const bodyOf = (ctx: { body?: unknown }): Record<string, unknown> =>
  ctx.body && typeof ctx.body === 'object'
    ? (ctx.body as Record<string, unknown>)
    : {};

/**
 * The Better Auth plugin: refuses a locked account before the password is looked at, counts a wrong password, and clears
 * the counters on a successful sign-in. A failure of the lock's own bookkeeping never blocks or breaks a sign-in.
 */
export function loginLockPlugin(): BetterAuthPlugin {
  const signIn = (ctx: { path?: string }) =>
    typeof ctx.path === 'string' && SIGN_IN_PATHS.includes(ctx.path);
  const userIdOf = async (
    service: LoginLockService,
    ctx: { body?: unknown },
  ) => {
    const body = bodyOf(ctx);
    return service.userIdOf(body.email ?? body.username);
  };
  return {
    id: 'erp2-login-lock',
    hooks: {
      before: [
        {
          // The reset link's token names the person only until Better Auth uses it up, so it is read first.
          matcher: (ctx: { path?: string }) => ctx.path === '/reset-password',
          handler: createAuthMiddleware(async (ctx) => {
            try {
              const body = bodyOf(ctx);
              const token =
                typeof body.token === 'string'
                  ? body.token
                  : (ctx.query as { token?: unknown } | undefined)?.token;
              if (typeof token !== 'string' || !token) return;
              const found =
                await ctx.context.internalAdapter.findVerificationValue(
                  `reset-password:${token}`,
                );
              if (found?.value)
                (ctx.context as unknown as Record<string, unknown>)[
                  RESET_OWNER
                ] = String(found.value);
            } catch {
              // The reset itself answers for a bad token.
            }
          }),
        },
        {
          matcher: signIn,
          handler: createAuthMiddleware(async (ctx) => {
            const service = loginLockRuntime.service;
            if (!service) return;
            const userId = await userIdOf(service, ctx).catch(() => undefined);
            if (
              userId &&
              (await service.blockedUntil(userId).catch(() => undefined))
            )
              throw APIError.from('TOO_MANY_REQUESTS', {
                message: LOCKED_MESSAGE,
                code: LOCKED_CODE,
              });
          }),
        },
      ],
      after: [
        {
          // A person chose a password of their own: an administrator's initial password is no longer in force.
          matcher: (ctx: { path?: string }) =>
            typeof ctx.path === 'string' &&
            OWN_PASSWORD_PATHS.includes(ctx.path),
          handler: createAuthMiddleware(async (ctx) => {
            const service = loginLockRuntime.service;
            if (!service) return;
            if (isAPIError((ctx.context as { returned?: unknown }).returned))
              return;
            const context = ctx.context as unknown as {
              session?: { user?: { id?: string } } | null;
              newSession?: { user?: { id?: string } } | null;
            } & Record<string, unknown>;
            const owner =
              ctx.path === '/reset-password'
                ? (context[RESET_OWNER] as string | undefined)
                : (context.session?.user?.id ?? context.newSession?.user?.id);
            if (!owner) return;
            await service.clearInitialPassword(owner).catch(() => undefined);
          }),
        },
        {
          matcher: signIn,
          handler: createAuthMiddleware(async (ctx) => {
            const service = loginLockRuntime.service;
            if (!service) return;
            const returned = (ctx.context as { returned?: unknown }).returned;
            const session = (
              ctx.context as { newSession?: { user?: { id?: string } } | null }
            ).newSession;
            try {
              if (isAPIError(returned)) {
                // Only a wrong password counts; a disabled account or an unverified address is another matter.
                if (returned.statusCode !== 401) return;
                const userId = await userIdOf(service, ctx);
                if (userId) await service.recordFailure(userId);
              } else if (session?.user?.id) {
                await service.clearFailures(session.user.id);
              }
            } catch {
              // The sign-in's own answer stands.
            }
          }),
        },
      ],
    },
  };
}

import type { UserAdministrationService } from '@nocobase/app-plugin-authentication/server';
import type { AppAuthorization } from '@nocobase/app-plugin-authorization/server';
import type { UserManagementService } from '@nocobase/app-plugin-users/server';
import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import type { AuditService } from '../audit/service.js';
import { removeRoleUnitLimits } from '../organization/role-units.js';
import type { OrganizationService } from '../organization/service.js';

/**
 * Account administration the Users plugin leaves to the application (UX review 2026-11-21, F1, F2, F23;
 * build-decisions.md, "Sửa sau rà soát UX trang quản trị (2026-11-21): phần server").
 *
 * - **Deletion policy** (owner, 2026-11-21): an account that was never used is deleted for real; a used one can only
 *   be disabled. "Used" means the person signed in (a sign-in row in the trail, or a session), acted (any trail row with
 *   them as actor), created or owns a document or catalog record, or holds an API key. Deleting takes the person out of
 *   every unit and role first, each change on the trail, then removes the account through the Authentication plugin,
 *   which keeps the identity row hidden (`deletedAt`) so old references still read.
 * - **Guards** on every account action, also in front of the plugin's own routes (`account-guard.ts`): nobody disables
 *   or deletes their own account; the last enabled system administrator is never disabled or deleted; only a system
 *   administrator acts on a system administrator's account, so a delegated "Users" role (F18) cannot take one over.
 */
export type UserAdminAction =
  | 'update'
  | 'disable'
  | 'enable'
  | 'reset-password'
  | 'revoke-sessions'
  | 'assign-role'
  | 'delete';

export type UserGuardReason =
  | 'SELF_DISABLE_NOT_ALLOWED'
  | 'SELF_DELETE_NOT_ALLOWED'
  | 'LAST_ADMINISTRATOR'
  | 'PROTECTED_ACCOUNT';

export type UserUseReason =
  'SIGNED_IN' | 'HAS_ACTIVITY' | 'HAS_DOCUMENTS' | 'HAS_API_KEYS';

export type UserDeletionReason =
  UserUseReason | UserGuardReason | 'USER_NOT_FOUND';

export class UserAdminError extends Error {
  constructor(
    readonly reason: UserGuardReason | 'USER_NOT_FOUND' | 'USER_IN_USE',
    message: string,
    readonly reasons?: readonly UserDeletionReason[],
  ) {
    super(message);
    this.name = 'UserAdminError';
  }
}

export interface UserActor {
  readonly id: string;
  /** Whether the actor holds unrestricted access (a system administrator). */
  readonly unrestricted: boolean;
}

export interface UserDeletion {
  readonly id: string;
  readonly name: string | null;
  readonly deletable: boolean;
  readonly reasons: readonly UserDeletionReason[];
  /** For an account that cannot be deleted: whether it may be disabled instead (it is enabled and no guard stops it). */
  readonly archivable: boolean;
}

/** One person's outcome in a bulk action. */
export interface BulkOutcome {
  readonly id: string;
  readonly ok: boolean;
  readonly reason?: string;
  readonly reasons?: readonly string[];
}

const GUARD_MESSAGES: Record<UserGuardReason, string> = {
  SELF_DISABLE_NOT_ALLOWED: 'You cannot disable your own account.',
  SELF_DELETE_NOT_ALLOWED: 'You cannot delete your own account.',
  LAST_ADMINISTRATOR:
    'This is the last enabled system administrator; give another person the role first.',
  PROTECTED_ACCOUNT:
    'Only a system administrator can change a system administrator account.',
};

/** Who holds an email address or a username; `deleted` when the account was deleted (its identity stays reserved). */
export interface AccountHolder {
  readonly id: string;
  readonly name: string;
  readonly deleted: boolean;
}

/** One signed-in session of an account, as the Users page lists it; never its token. */
export interface AccountSession {
  readonly id: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly expiresAt: string;
  readonly ipAddress: string | null;
  readonly userAgent: string | null;
}

export class UserAdminService {
  constructor(
    private readonly database: DatabaseManager,
    private readonly authz: () => AppAuthorization,
    private readonly management: () => UserManagementService,
    private readonly accounts: () => UserAdministrationService,
    private readonly organization: () => OrganizationService,
    private readonly audit: () => AuditService | undefined,
  ) {}

  private get sets() {
    return this.authz().permissionSets;
  }

  /** People directly holding a Permission Set that confers unrestricted access, read through `connection`. */
  private async administrators(
    connection?: DatabaseConnection,
  ): Promise<Set<string>> {
    const sets = connection ? this.sets.withTransaction(connection) : this.sets;
    const ids = new Set<string>();
    for (const row of await sets.listAssignments())
      if (
        row.subject.type === 'user' &&
        this.sets.protection(row.permissionSet)?.unrestricted
      )
        ids.add(row.subject.id);
    return ids;
  }

  /**
   * The system administrators who can be written to: enabled, not deleted, with their address. The recipients ERPNext's
   * `get_system_managers`-style mails go to (`deferred_revenue.py:594-602` mails the System Managers).
   */
  async administratorRecipients(
    connection?: DatabaseConnection,
  ): Promise<{ id: string; email: string | null }[]> {
    const conn = connection ?? this.database.connection();
    const ids = [...(await this.administrators(conn))];
    const people = await this.enabledPeople(conn, ids);
    const live = ids.filter(
      (id) => people.has(id) && !people.get(id)!.disabled,
    );
    const found: { id: string; email: string | null }[] = [];
    for (let at = 0; at < live.length; at += 500) {
      const rows = await conn.query
        .selectFrom('user')
        .select(['id', 'email'])
        .where('id', 'in', live.slice(at, at + 500))
        .execute<{ id: string; email: string | null }>();
      for (const row of rows)
        found.push({ id: row.id, email: row.email || null });
    }
    return found;
  }

  /** Who holds an address or a username already, deleted accounts included (their identity stays reserved). */
  async holderOf(
    field: 'email' | 'username',
    value: string,
    excludeUserId?: string,
  ): Promise<AccountHolder | undefined> {
    let select = this.database
      .connection()
      .query.selectFrom('user')
      .select(['id', 'name', 'deletedAt'])
      .where(field, '=', value.trim().toLowerCase());
    if (excludeUserId) select = select.where('id', '!=', excludeUserId);
    const row = await select.executeTakeFirst<{
      id: string;
      name: string;
      deletedAt: unknown;
    }>();
    return row
      ? {
          id: row.id,
          name: row.name,
          deleted: row.deletedAt !== null && row.deletedAt !== undefined,
        }
      : undefined;
  }

  /** The sessions of `userId` that have not expired, most recently used first, at most 100. */
  async activeSessions(userId: string): Promise<AccountSession[]> {
    const iso = (value: unknown) =>
      (value instanceof Date ? value : new Date(String(value))).toISOString();
    const rows = await this.database
      .connection()
      .query.selectFrom('session')
      .select([
        'id',
        'createdAt',
        'updatedAt',
        'expiresAt',
        'ipAddress',
        'userAgent',
      ])
      .where('userId', '=', userId)
      .where('expiresAt', '>', new Date())
      .orderBy('updatedAt', 'desc')
      .limit(100)
      .execute<{
        id: string;
        createdAt: unknown;
        updatedAt: unknown;
        expiresAt: unknown;
        ipAddress: string | null;
        userAgent: string | null;
      }>();
    return rows.map((row) => ({
      id: row.id,
      createdAt: iso(row.createdAt),
      updatedAt: iso(row.updatedAt),
      expiresAt: iso(row.expiresAt),
      ipAddress: row.ipAddress ?? null,
      userAgent: row.userAgent ?? null,
    }));
  }

  /** Whether `userId` is a system administrator (holds an unrestricted role directly). */
  async isAdministrator(
    userId: string,
    connection?: DatabaseConnection,
  ): Promise<boolean> {
    return (await this.administrators(connection)).has(userId);
  }

  private async enabledPeople(
    connection: DatabaseConnection,
    ids: readonly string[],
  ): Promise<Map<string, { name: string; disabled: boolean }>> {
    const found = new Map<string, { name: string; disabled: boolean }>();
    if (!ids.length) return found;
    for (let at = 0; at < ids.length; at += 500) {
      const rows = await connection.query
        .selectFrom('user')
        .select(['id', 'name', 'disabledAt'])
        .where('id', 'in', ids.slice(at, at + 500))
        .where('deletedAt', 'is', null)
        .execute<{ id: string; name: string; disabledAt: unknown }>();
      for (const row of rows)
        found.set(row.id, {
          name: row.name,
          disabled: row.disabledAt !== null && row.disabledAt !== undefined,
        });
    }
    return found;
  }

  /** The guard refusing `action` by `actor` on `userId`, or undefined when none does. */
  async guardReason(
    action: UserAdminAction,
    userId: string,
    actor: UserActor,
    connection: DatabaseConnection = this.database.connection(),
  ): Promise<UserGuardReason | undefined> {
    if (action === 'disable' && userId === actor.id)
      return 'SELF_DISABLE_NOT_ALLOWED';
    if (action === 'delete' && userId === actor.id)
      return 'SELF_DELETE_NOT_ALLOWED';
    const administrators = await this.administrators(connection);
    if (!administrators.has(userId)) return undefined;
    if (!actor.unrestricted) return 'PROTECTED_ACCOUNT';
    if (action === 'disable' || action === 'delete') {
      const people = await this.enabledPeople(connection, [...administrators]);
      const others = [...administrators].filter(
        (id) => id !== userId && people.has(id) && !people.get(id)!.disabled,
      );
      if (!others.length) return 'LAST_ADMINISTRATOR';
    }
    return undefined;
  }

  /**
   * Of `userIds`, those whose roles `actor` may not change: the `assign-role` guard of `guardReason` for many people at
   * once (one read of the administrators), for the role pages' own assignment routes.
   */
  async protectedAmong(
    userIds: readonly string[],
    actor: UserActor,
    connection?: DatabaseConnection,
  ): Promise<string[]> {
    if (actor.unrestricted || !userIds.length) return [];
    const administrators = await this.administrators(connection);
    return [...new Set(userIds)].filter((id) => administrators.has(id));
  }

  /** Throws the guard's refusal, if any. */
  async assertAllowed(
    action: UserAdminAction,
    userId: string,
    actor: UserActor,
    connection?: DatabaseConnection,
  ): Promise<void> {
    const reason = await this.guardReason(action, userId, actor, connection);
    if (reason) throw new UserAdminError(reason, GUARD_MESSAGES[reason]);
  }

  /** What made each account "used" (see the class comment), read through `connection`. */
  private async uses(
    connection: DatabaseConnection,
    ids: readonly string[],
  ): Promise<Map<string, Set<UserUseReason>>> {
    const result = new Map(ids.map((id) => [id, new Set<UserUseReason>()]));
    if (!ids.length) return result;
    const add = (id: string, reason: UserUseReason) =>
      result.get(id)?.add(reason);
    // The trail by actor: index (actorId, occurredAt). Only the kind of row matters, so one row per kind is enough.
    const acted = await connection.query
      .selectFrom('auditEvents')
      .select(['actorId', 'action'])
      .where('actorType', '=', 'user')
      .where('actorId', 'in', [...ids])
      .groupBy(['actorId', 'action'])
      .execute<{ actorId: string; action: string }>();
    for (const row of acted)
      add(
        row.actorId,
        row.action === 'auth.signIn' ? 'SIGNED_IN' : 'HAS_ACTIVITY',
      );
    const sessions = await connection.query
      .selectFrom('session')
      .select(['userId'])
      .where('userId', 'in', [...ids])
      .groupBy('userId')
      .execute<{ userId: string }>();
    for (const row of sessions) add(row.userId, 'SIGNED_IN');
    for (const column of ['createdById', 'ownerId'] as const) {
      const documents = await connection.query
        .selectFrom('docRegistry')
        .select([column])
        .where(column, 'in', [...ids])
        .groupBy(column)
        .execute<Record<string, string>>();
      for (const row of documents) add(row[column], 'HAS_DOCUMENTS');
    }
    const keys = await connection.query
      .selectFrom('apikey')
      .select(['referenceId'])
      .where('referenceId', 'in', [...ids])
      .groupBy('referenceId')
      .execute<{ referenceId: string }>();
    for (const row of keys) add(row.referenceId, 'HAS_API_KEYS');
    return result;
  }

  /** Whether each account could be deleted by `actor`, and every reason it cannot. */
  async deletions(
    ids: readonly string[],
    actor: UserActor,
    connection: DatabaseConnection = this.database.connection(),
  ): Promise<UserDeletion[]> {
    const wanted = [...new Set(ids)];
    const people = await this.enabledPeople(connection, wanted);
    const uses = await this.uses(
      connection,
      wanted.filter((id) => people.has(id)),
    );
    const results: UserDeletion[] = [];
    for (const id of wanted) {
      const person = people.get(id);
      if (!person) {
        results.push({
          id,
          name: null,
          deletable: false,
          reasons: ['USER_NOT_FOUND'],
          archivable: false,
        });
        continue;
      }
      const guard = await this.guardReason('delete', id, actor, connection);
      const reasons: UserDeletionReason[] = [
        ...(guard ? [guard] : []),
        ...(uses.get(id) ?? []),
      ];
      const disableGuard = person.disabled
        ? 'disabled'
        : await this.guardReason('disable', id, actor, connection);
      results.push({
        id,
        name: person.name,
        deletable: !reasons.length,
        reasons,
        archivable: Boolean(reasons.length) && disableGuard === undefined,
      });
    }
    return results;
  }

  /**
   * Deletes one never-used account in one transaction: its role assignments and its places in the organisation go
   * first, each on the trail, then the account itself. Refused with `USER_IN_USE` and the reasons otherwise.
   */
  async deleteUser(userId: string, actor: UserActor): Promise<void> {
    const revoked: { type: string; id: string }[] = [];
    let changed: readonly string[] = [];
    await this.database.connection().transaction(async (transaction) => {
      const [check] = await this.deletions([userId], actor, transaction);
      if (check.reasons.includes('USER_NOT_FOUND'))
        throw new UserAdminError('USER_NOT_FOUND', `No user ${userId}.`);
      // A guard answers first: "not yourself" says more than "you signed in".
      const guard = check.reasons.find(
        (reason): reason is UserGuardReason => reason in GUARD_MESSAGES,
      );
      if (guard) throw new UserAdminError(guard, GUARD_MESSAGES[guard]);
      if (!check.deletable)
        throw new UserAdminError(
          'USER_IN_USE',
          `User ${userId} cannot be deleted: ${check.reasons.join(', ')}.`,
          check.reasons,
        );
      const sets = this.sets.withTransaction(transaction);
      await sets.assertSubjectRemovable({ type: 'user', id: userId });
      for (const row of await sets.listAssignments()) {
        if (row.subject.type !== 'user' || row.subject.id !== userId) continue;
        await sets.revoke(row.id);
        revoked.push(row.subject);
        await this.audit()?.record(transaction, {
          category: 'admin',
          action: 'permission.unassign',
          actor: { type: 'user', id: actor.id },
          objectType: 'user',
          objectId: userId,
          ...(check.name ? { objectLabel: check.name } : {}),
          changes: {
            details: {
              role: row.permissionSet,
              subject: row.subject,
              reason: 'userDeleted',
            },
          },
          links: [{ type: 'role', id: row.permissionSet }],
        });
      }
      // Their roles held "tại đơn vị" go with the direct roles just revoked.
      await removeRoleUnitLimits(transaction, { userId });
      changed = await this.organization().detachPersonIn(transaction, userId);
      const account = await this.accounts()
        .withConnection(transaction)
        .get(userId);
      await this.accounts()
        .withConnection(transaction)
        .remove(userId, actor.id);
      await this.audit()?.record(transaction, {
        category: 'admin',
        action: 'user.delete',
        actor: { type: 'user', id: actor.id },
        objectType: 'user',
        objectId: userId,
        ...(check.name ? { objectLabel: check.name } : {}),
        changes: {
          snapshot: {
            id: userId,
            name: account?.name ?? check.name,
            username: account?.username ?? null,
            email: account?.email ?? null,
          },
        },
      });
    });
    for (const subject of [
      ...revoked,
      ...changed.map((id) => ({ type: 'user', id })),
    ])
      await this.sets.notifyAssignmentsChanged(subject).catch(() => undefined);
  }

  /** Deletes each account that may go; the others are reported with their reasons. One transaction per account. */
  async deleteUsers(
    ids: readonly string[],
    actor: UserActor,
  ): Promise<(UserDeletion & { readonly deleted: boolean })[]> {
    const checks = await this.deletions(ids, actor);
    const results: (UserDeletion & { deleted: boolean })[] = [];
    for (const check of checks) {
      if (!check.deletable) {
        results.push({ ...check, deleted: false });
        continue;
      }
      try {
        await this.deleteUser(check.id, actor);
        results.push({ ...check, deleted: true });
      } catch (error) {
        results.push({
          ...check,
          deletable: false,
          deleted: false,
          reasons:
            error instanceof UserAdminError && error.reasons
              ? error.reasons
              : [
                  ((error as { reason?: string; code?: string }).reason ??
                    (error as { code?: string }).code ??
                    'FAILED') as UserDeletionReason,
                ],
        });
      }
    }
    return results;
  }

  /**
   * Locks one account (the Người dùng screen's "Khoá tài khoản"): the guards, then the Users plugin's disable, then
   * `after` (the move of the pending approval tasks, `server/users/lock.ts`), with the trail row the plugin's own route
   * leaves plus what moved. Called again for an account already locked it skips the disable and runs `after`, so a lock
   * cut short is finished by pressing it again. Throws `UserAdminError` for a guard or an unknown account.
   */
  async lock<R>(
    userId: string,
    actor: UserActor,
    trailAction: string,
    after: (person: { id: string; name: string }) => Promise<R>,
    /** What must not happen without the disable: written in its transaction, and undoes it when it fails. */
    inside?: (tx: DatabaseConnection) => Promise<void>,
  ): Promise<R> {
    const connection = this.database.connection();
    const person = (await this.enabledPeople(connection, [userId])).get(userId);
    if (!person)
      throw new UserAdminError('USER_NOT_FOUND', `No account ${userId}.`);
    await this.assertAllowed('disable', userId, actor, connection);
    await connection.transaction(async (tx) => {
      if (!person.disabled)
        await this.management().withConnection(tx).disable(userId, actor.id);
      await inside?.(tx);
    });
    const result = await after({ id: userId, name: person.name });
    await this.audit()?.recordStandalone({
      category: 'admin',
      action: trailAction,
      actor: { type: 'user', id: actor.id },
      objectType: 'user',
      objectId: userId,
      objectLabel: person.name,
      changes: { details: { lock: result as unknown as object } },
    });
    return result;
  }

  /**
   * Disables, enables or signs out many accounts (F2): each one through the Users plugin, after the guards, with the
   * trail row the plugin's own route would leave. One person's refusal does not stop the others.
   */
  async bulk(
    action: 'disable' | 'enable' | 'revoke-sessions',
    ids: readonly string[],
    actor: UserActor,
    trailAction: string,
    /** Runs after an account is disabled (the lock's move of approval tasks); its answer goes on the trail row. */
    afterDisable?: (person: { id: string; name: string }) => Promise<unknown>,
  ): Promise<BulkOutcome[]> {
    const outcomes: BulkOutcome[] = [];
    const people = await this.enabledPeople(this.database.connection(), [
      ...new Set(ids),
    ]);
    for (const id of new Set(ids)) {
      const person = people.get(id);
      if (!person) {
        outcomes.push({ id, ok: false, reason: 'USER_NOT_FOUND' });
        continue;
      }
      const guard = await this.guardReason(action, id, actor);
      if (guard) {
        outcomes.push({ id, ok: false, reason: guard });
        continue;
      }
      try {
        let after: unknown;
        if (action === 'disable') {
          await this.management().disable(id, actor.id);
          after = await afterDisable?.({ id, name: person.name });
        } else if (action === 'enable')
          await this.management().enable(id, actor.id);
        else await this.management().revokeSessions(id, actor.id);
        await this.audit()?.recordStandalone({
          category: 'admin',
          action: trailAction,
          actor: { type: 'user', id: actor.id },
          objectType: 'user',
          objectId: id,
          objectLabel: person.name,
          changes: {
            details: { bulk: true, ...(after ? { lock: after } : {}) },
          },
        });
        outcomes.push({ id, ok: true });
      } catch (error) {
        outcomes.push({
          id,
          ok: false,
          reason:
            (error as { code?: string; reason?: string }).code ??
            (error as { reason?: string }).reason ??
            (error as Error).name ??
            'FAILED',
        });
      }
    }
    return outcomes;
  }
}

export const userAdminServiceToken: ServiceToken<UserAdminService> =
  createServiceToken<UserAdminService>('erp2.users.admin');

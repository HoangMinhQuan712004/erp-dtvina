import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  UserAdministrationError,
  userAdministrationServiceToken,
} from '@nocobase/app-plugin-authentication/server';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import {
  UserManagementError,
  UserRoleScopeError,
  userManagementServiceToken,
  type UserRoleValue,
} from '@nocobase/app-plugin-users/server';
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  emptyResponse,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';

import { auditServiceToken } from '../audit/service.js';
import { adminActionOf } from '../audit/http-middleware.js';
import {
  UserAdminError,
  userAdminServiceToken,
  type UserActor,
} from '../users/admin.js';
import { guardError } from '../users/account-guard.js';
import { OrgError, organizationServiceToken } from '../organization/service.js';
import { inNoUnit, neverSignedIn } from '../users/list-columns.js';
import { companyWeekStart } from '../accounting/company-today.js';
import { loginLockServiceToken } from '../users/login-lock.js';
import { assignmentServiceToken } from '../assignment/service.js';
import { transferApprovalsOnLock } from '../users/lock.js';
import { countUsers } from '../users/sorted-list.js';
import {
  CLOSED_DAYS,
  CLOSED_LIMIT,
  listInvitationHistory,
} from '../users/invitations.js';

/** Better Auth's default username rule, which the Authentication plugin keeps. */
const USERNAME_RULE = /^[a-zA-Z0-9_.]{3,30}$/;

/**
 * `/api/erp/users/*`: what the Users page needs beyond the Users plugin's own routes (UX review 2026-11-21, F1–F3,
 * F7, F23). Creating and editing an account run through the plugin's service, with errors that name the field, the
 * account already holding an address and the password rule; deletion follows the "never used" policy; bulk actions
 * report each person. Every route checks the same `user` actions the plugin's routes check.
 */
const USERS = { type: 'user', id: '*' };
/** The Authentication plugin's account table. */
const USER = 'user';
const APP_SCOPE = 'app';

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

/** Permission runs ahead of the validators, so a caller without it learns nothing about the input. */
const requires = (...actions: readonly string[]) =>
  createMiddleware(async (context, next) => {
    for (const action of actions)
      await authzOf(context).require({ resource: USERS, action });
    await next();
  });
const requiresAny = (...actions: readonly string[]) =>
  createMiddleware(async (context, next) => {
    const access = authzOf(context);
    for (const action of actions)
      if (await access.can({ resource: USERS, action }).catch(() => false))
        return next();
    await access.require({ resource: USERS, action: actions[0] });
    await next();
  });

const userId = z.string().min(1).max(64);
const UserIds = z.object({ userIds: z.array(userId).min(1).max(100) }).strict();
const UserParams = z.object({ userId }).strict();
/** Who takes over in "Cho nghỉ"; without them the delegate, the head and the unit's queue do. */
const HandoverQuery = z
  .object({
    approvalsTo: userId.optional(),
    workTo: userId.optional(),
    /** `unitId:userId` pairs, comma separated: who heads each unit the person headed. */
    heads: z.string().max(2000).optional(),
  })
  .strict();
const nonEmpty = z.string().trim().min(1);
const RoleValue = z.union([
  z.string().min(1).max(120),
  z.array(z.string().min(1).max(120)).max(100),
]);
const CreateInput = z
  .object({
    name: nonEmpty.max(255),
    username: nonEmpty.max(64).optional(),
    email: nonEmpty.max(320),
    password: z.string().min(1).max(1000),
    roleScopes: z.record(z.string().min(1).max(64), RoleValue).optional(),
  })
  .strict();
const UpdateInput = z
  .object({
    name: nonEmpty.max(255).optional(),
    username: nonEmpty.max(64).nullable().optional(),
    email: nonEmpty.max(320).optional(),
    roleScopes: z.record(z.string().min(1).max(64), RoleValue).optional(),
  })
  .strict();
const AvailabilityQuery = z
  .object({
    email: z.string().trim().max(320).optional(),
    username: z.string().trim().max(64).optional(),
    excludeUserId: userId.optional(),
  })
  .strict();

const Any = z.record(z.string(), z.unknown());
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '500': apiErrorResponse(500),
};
const Outcomes = z.array(
  z.object({
    id: z.string(),
    ok: z.boolean(),
    reason: z.string().optional(),
  }),
);
const Deletions = z.array(
  z.object({
    id: z.string(),
    name: z.string().nullable(),
    deletable: z.boolean(),
    reasons: z.array(z.string()),
    archivable: z.boolean(),
    deleted: z.boolean().optional(),
  }),
);

export const userAdminRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const management = () => app.container.resolve(userManagementServiceToken);
    const accounts = () =>
      app.container.resolve(userAdministrationServiceToken);
    const admin = () => app.container.resolve(userAdminServiceToken);
    const database = app.container.resolve(databaseManagerToken);
    const audit = () =>
      app.container.has(auditServiceToken)
        ? app.container.resolve(auditServiceToken)
        : undefined;

    const actorOf = async (context: Context): Promise<UserActor> => {
      const access = authzOf(context);
      return {
        id: access.identity.principal.id,
        unrestricted: (await access.snapshot()).unrestricted,
      };
    };

    /** The password rule of the Authentication plugin: Better Auth's length limits. */
    const passwordPolicy = async () => {
      const context = (await auth.administrationContext()) as unknown as {
        password: {
          config: { minPasswordLength: number; maxPasswordLength: number };
        };
      };
      return {
        minLength: context.password.config.minPasswordLength,
        maxLength: context.password.config.maxPasswordLength,
      };
    };

    /** Who holds an address or a username already, deleted accounts included (their identity stays reserved). */
    const holderOf = (
      field: 'email' | 'username',
      value: string,
      excludeUserId?: string,
    ) => admin().holderOf(field, value, excludeUserId);

    /**
     * F7: duplicates and the password rule, as field violations. The holder's name is told only to a caller who may
     * read accounts; a deleted account is named as such.
     */
    const precheck = async (
      context: Context,
      input: { email?: string; username?: string | null; password?: string },
      excludeUserId?: string,
    ) => {
      const violations: {
        field: string;
        description: string;
        reason: string;
      }[] = [];
      const holders: Record<string, unknown> = {};
      // The Authentication plugin's username rule (Better Auth defaults): 3 to 30 characters, a-z A-Z 0-9 _ .
      // Checked here so a bad value is a 400 on the field instead of the plugin's 500.
      if (input.username && !USERNAME_RULE.test(input.username)) {
        const description =
          'A username has 3 to 30 characters: letters without accents, digits, "_" and ".".';
        throw new ApiError({
          status: 'INVALID_ARGUMENT',
          reason: 'USERNAME_INVALID',
          domain: 'users',
          message: description,
          fieldViolations: [
            { field: 'username', reason: 'USERNAME_INVALID', description },
          ],
        });
      }
      const canRead = await authzOf(context)
        .can({ resource: USERS, action: 'read' })
        .catch(() => false);
      for (const field of ['email', 'username'] as const) {
        const value = input[field];
        if (!value) continue;
        const holder = await holderOf(field, value, excludeUserId);
        if (!holder) continue;
        const reason =
          field === 'email' ? 'USER_EMAIL_CONFLICT' : 'USER_USERNAME_CONFLICT';
        violations.push({
          field,
          reason,
          description: holder.deleted
            ? `This ${field} belongs to a deleted account and stays reserved.`
            : canRead
              ? `This ${field} is already used by ${holder.name}.`
              : `This ${field} is already used by another account.`,
        });
        holders[field] = canRead
          ? { id: holder.id, name: holder.name, deleted: holder.deleted }
          : { deleted: holder.deleted };
      }
      if (violations.length)
        throw new ApiError({
          status: 'ALREADY_EXISTS',
          reason: violations[0].reason,
          domain: 'users',
          message: violations.map((item) => item.description).join(' '),
          fieldViolations: violations,
          metadata: { holders },
        });
      if (input.password !== undefined) {
        const policy = await passwordPolicy();
        const length = input.password.length;
        if (length < policy.minLength || length > policy.maxLength) {
          const reason =
            length < policy.minLength
              ? 'PASSWORD_TOO_SHORT'
              : 'PASSWORD_TOO_LONG';
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason,
            domain: 'users',
            message: `The password needs ${policy.minLength} to ${policy.maxLength} characters.`,
            fieldViolations: [
              {
                field: 'password',
                reason,
                description: `${policy.minLength} to ${policy.maxLength} characters.`,
              },
            ],
            metadata: { policy },
          });
        }
      }
    };

    /** The plugins' refusals as the standard body, a conflict as a field violation. */
    const translate = async <T>(work: () => Promise<T>): Promise<T> => {
      try {
        return await work();
      } catch (error) {
        if (error instanceof OrgError)
          throw new ApiError({
            status:
              error.reason === 'UNIT_NOT_FOUND'
                ? 'NOT_FOUND'
                : 'INVALID_ARGUMENT',
            reason: error.reason,
            domain: 'org',
            message: error.message,
          });
        if (error instanceof UserAdminError) {
          if (error.reason === 'USER_NOT_FOUND')
            throw new ApiError({
              status: 'NOT_FOUND',
              reason: error.reason,
              domain: 'users',
              message: error.message,
            });
          if (error.reason === 'USER_IN_USE')
            throw new ApiError({
              status: 'FAILED_PRECONDITION',
              reason: error.reason,
              domain: 'users',
              message: error.message,
              metadata: { reasons: error.reasons ?? [] },
            });
          throw guardError(error.reason, error.message);
        }
        if (error instanceof UserAdministrationError) {
          const field = error.code.startsWith('USER_EMAIL')
            ? 'email'
            : error.code.startsWith('USER_USERNAME')
              ? 'username'
              : error.code.startsWith('PASSWORD')
                ? 'password'
                : undefined;
          throw new ApiError({
            status:
              error.code === 'USER_NOT_FOUND'
                ? 'NOT_FOUND'
                : error.code.endsWith('_CONFLICT')
                  ? 'ALREADY_EXISTS'
                  : 'INVALID_ARGUMENT',
            reason: error.code,
            domain: 'users',
            message: error.message,
            ...(field
              ? {
                  fieldViolations: [
                    { field, reason: error.code, description: error.message },
                  ],
                }
              : {}),
          });
        }
        if (
          error instanceof UserManagementError ||
          error instanceof UserRoleScopeError
        )
          throw new ApiError({
            status:
              error.status === 404
                ? 'NOT_FOUND'
                : error.status === 409
                  ? 'FAILED_PRECONDITION'
                  : 'INVALID_ARGUMENT',
            reason: error.code,
            domain: 'users',
            message: error.message,
          });
        throw error;
      }
    };

    /** The `permission.userRoles` trail row for a change of roles, with what was added and removed. */
    const recordRoles = async (
      actor: UserActor,
      target: { id: string; name: string },
      before: readonly string[],
      after: readonly string[],
    ) => {
      const added = after.filter((key) => !before.includes(key));
      const removed = before.filter((key) => !after.includes(key));
      if (!added.length && !removed.length) return;
      await audit()?.recordStandalone({
        category: 'admin',
        action: 'permission.userRoles',
        actor: { type: 'user', id: actor.id },
        objectType: 'user',
        objectId: target.id,
        objectLabel: target.name,
        changes: {
          details: { roleScopes: { [APP_SCOPE]: after }, added, removed },
        },
        links: [...added, ...removed].map((key) => ({ type: 'role', id: key })),
      });
    };
    const rolesOf = (value: UserRoleValue | undefined): string[] =>
      value === undefined
        ? []
        : typeof value === 'string'
          ? [value]
          : [...value];

    router.use('/erp/users/*', auth.required(), authz.middleware());

    const InvitationOut = z.object({
      id: z.string(),
      email: z.string(),
      status: z.enum(['pending', 'expired', 'accepted', 'revoked']),
      invitedBy: z.object({ id: z.string(), name: z.string() }),
      roleScopes: z.record(z.string(), RoleValue),
      external: z.boolean(),
      delivery: z.enum(['sent', 'failed', 'notSent']),
      sentAt: z.string().nullable(),
      expiresAt: z.string(),
      createdAt: z.string(),
      locale: z.string().nullable(),
      acceptedAt: z.string().nullable(),
      acceptedUser: z.object({ id: z.string(), name: z.string() }).nullable(),
      closedAt: z.string().nullable(),
    });
    // The Users page's invitation list (2026-11-21): the plugin's open invitations plus the ones closed lately, which
    // its own `GET /api/users/invitations` leaves out. Sending, resending and revoking stay the plugin's routes.
    router.get(
      '/erp/users/invitations',
      requires('invite'),
      describeRoute({
        tags: ['Users'],
        summary: 'Invitations for the Users page, open and lately closed',
        description: `Pending and expired invitations from the Users plugin, then those accepted or revoked in the last ${CLOSED_DAYS} days (at most ${CLOSED_LIMIT}, newest first). \`delivery\` tells whether the email went out (\`sent\`), failed (\`failed\`) or was not sent (\`notSent\`); no token or link is ever returned. Requires \`user\` invite, as the plugin's list does.`,
        operationId: 'listErpUserInvitations',
        responses: {
          '200': dataResponse(z.array(InvitationOut)),
          ...errors,
        },
      }),
      async (context) => {
        const open = await management().listInvitations();
        return context.json({
          data: await listInvitationHistory(database.connection(), open),
        });
      },
    );

    router.get(
      '/erp/users/summary',
      requires('read'),
      describeRoute({
        tags: ['Users'],
        summary: 'Counts for the Users page header',
        description:
          'People (not service accounts, not deleted): `total`, `enabled`, `disabled`, `withoutUnit` (enabled, in no effective unit), `neverSignedIn` (no successful sign-in and no session), `createdThisWeek` (created since `weekStart`, default Monday 00:00 company time). Six counting queries, independent of the number of people. Requires `user` read.',
        operationId: 'getErpUsersSummary',
        responses: {
          '200': dataResponse(
            z.object({
              total: z.number(),
              enabled: z.number(),
              disabled: z.number(),
              withoutUnit: z.number(),
              neverSignedIn: z.number(),
              createdThisWeek: z.number(),
              weekStart: z.string(),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator(
        'query',
        z
          .object({ weekStart: z.iso.datetime({ offset: true }).optional() })
          .strict(),
      ),
      async (context) => {
        const query = context.req.valid('query');
        const weekStart = query.weekStart
          ? new Date(query.weekStart)
          : companyWeekStart();
        const connection = database.connection();
        const snapshot = await app.container
          .resolve(organizationServiceToken)
          .snapshot();
        const [total, enabled, disabled, withoutUnit, never, created] =
          await Promise.all([
            countUsers(connection, {}),
            countUsers(connection, { status: 'enabled' }),
            countUsers(connection, { status: 'disabled' }),
            // People who left need no unit: the count is of the ones working, as Tổ chức counts them.
            countUsers(connection, {
              status: 'enabled',
              where: [inNoUnit(snapshot)],
            }),
            countUsers(connection, { where: [neverSignedIn] }),
            countUsers(connection, {
              where: [(eb) => eb(`${USER}.createdAt`, '>=', weekStart)],
            }),
          ]);
        return context.json({
          data: {
            total,
            enabled,
            disabled,
            withoutUnit,
            neverSignedIn: never,
            createdThisWeek: created,
            weekStart: weekStart.toISOString(),
          },
        });
      },
    );

    router.get(
      '/erp/users/:userId/sessions',
      requires('read'),
      describeRoute({
        tags: ['Users'],
        summary: "A person's active sign-in sessions",
        description:
          'Unexpired sessions, latest activity first: `id`, `createdAt`, `updatedAt` (last activity), `expiresAt`, `ipAddress`, `userAgent`. Never the token. Ending them stays `POST /api/users/:userId/revokeSessions`. Requires `user` read.',
        operationId: 'listErpUserSessions',
        responses: {
          '200': dataResponse(
            z.array(
              z.object({
                id: z.string(),
                createdAt: z.string(),
                updatedAt: z.string(),
                expiresAt: z.string(),
                ipAddress: z.string().nullable(),
                userAgent: z.string().nullable(),
              }),
            ),
          ),
          '404': apiErrorResponse(404),
          ...errors,
        },
      }),
      apiValidator('param', UserParams),
      async (context) => {
        const { userId: target } = context.req.valid('param');
        if (!(await accounts().get(target)))
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'USER_NOT_FOUND',
            domain: 'users',
            message: `No user ${target}.`,
          });
        return context.json({ data: await admin().activeSessions(target) });
      },
    );

    // Outside `/erp/users/*`, so without a session: the reset-password page says the shortest password before sending.
    router.get(
      '/erp/passwordRule',
      describeRoute({
        tags: ['Users'],
        summary: 'The length a password must have, for anyone choosing one',
        description:
          'Lengths enforced by the Authentication plugin. Public: it says nothing about any account.',
        operationId: 'getErpPasswordRule',
        security: [],
        responses: {
          '200': dataResponse(
            z.object({ minLength: z.number(), maxLength: z.number() }),
          ),
        },
      }),
      async (context) => context.json({ data: await passwordPolicy() }),
    );

    router.get(
      '/erp/users/passwordPolicy',
      requiresAny('create', 'update', 'reset-password'),
      describeRoute({
        tags: ['Users'],
        summary: 'The password rule, for the hint under a password field',
        description:
          'Lengths enforced by the Authentication plugin. Requires `user` create, update or reset-password.',
        operationId: 'getErpPasswordPolicy',
        responses: {
          '200': dataResponse(
            z.object({ minLength: z.number(), maxLength: z.number() }),
          ),
          ...errors,
        },
      }),
      async (context) => context.json({ data: await passwordPolicy() }),
    );

    router.get(
      '/erp/users/availability',
      requiresAny('create', 'update'),
      describeRoute({
        tags: ['Users'],
        summary: 'Whether an email or username is free, and who holds it',
        description:
          'For checking while typing. The holder is named only to a caller with `user` read; a deleted account keeps its address and username reserved.',
        operationId: 'getErpUserAvailability',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('query', AvailabilityQuery),
      async (context) => {
        const query = context.req.valid('query');
        const canRead = await authzOf(context)
          .can({ resource: USERS, action: 'read' })
          .catch(() => false);
        const result: Record<string, unknown> = {};
        for (const field of ['email', 'username'] as const) {
          const value = query[field];
          if (!value) continue;
          const holder = await holderOf(field, value, query.excludeUserId);
          result[field] = holder
            ? {
                available: false,
                deleted: holder.deleted,
                ...(canRead
                  ? { holder: { id: holder.id, name: holder.name } }
                  : {}),
              }
            : { available: true };
        }
        return context.json({ data: result });
      },
    );

    router.post(
      '/erp/users',
      requires('create'),
      describeRoute({
        tags: ['Users'],
        summary: 'Create an account, with errors that name the field',
        description:
          "As the Users plugin's `POST /api/users`, which it calls, and with roles it also requires `user` assign-role. A taken email or username answers 409 with a field violation and, for a caller with `user` read, the holder in `metadata.holders`; a password outside the rule answers 400 `PASSWORD_TOO_SHORT` or `PASSWORD_TOO_LONG` with `metadata.policy`.",
        operationId: 'createErpUser',
        responses: {
          '201': dataResponse(Any),
          '409': apiErrorResponse(409),
          ...errors,
        },
      }),
      apiValidator('json', CreateInput),
      async (context) => {
        const input = context.req.valid('json');
        if (input.roleScopes && Object.keys(input.roleScopes).length)
          await authzOf(context).require({
            resource: USERS,
            action: 'assign-role',
          });
        await precheck(context, input);
        const actor = await actorOf(context);
        const user = await translate(() => management().create(input));
        await audit()?.recordStandalone({
          category: 'admin',
          action: adminActionOf('user', 'POST', '/api/users'),
          actor: { type: 'user', id: actor.id },
          objectType: 'user',
          objectId: user.id,
          objectLabel: user.name,
          changes: {
            fields: {
              name: { from: null, to: user.name },
              email: { from: null, to: user.email },
              username: { from: null, to: user.username ?? null },
            },
            secrets: ['password'],
          },
        });
        await recordRoles(actor, user, [], rolesOf(user.roleScopes[APP_SCOPE]));
        // The person has not chosen this password (xac-thuc/brief-dung.md, đợt 1, item 5).
        await app.container
          .resolve(loginLockServiceToken)
          .markInitialPassword(user.id, actor.id)
          .catch(() => undefined);
        return context.json({ data: user }, 201);
      },
    );

    router.patch(
      '/erp/users/:userId',
      describeRoute({
        tags: ['Users'],
        summary: 'Change an account, with errors that name the field',
        description:
          "As the Users plugin's `PATCH /api/users/:userId`, which it calls: profile fields require `user` update, roles require assign-role. Only a system administrator changes a system administrator's account (`PROTECTED_ACCOUNT`).",
        operationId: 'updateErpUser',
        responses: {
          '200': dataResponse(Any),
          '404': apiErrorResponse(404),
          '409': apiErrorResponse(409),
          ...errors,
        },
      }),
      apiValidator('param', UserParams),
      apiValidator('json', UpdateInput),
      async (context) => {
        const { userId: target } = context.req.valid('param');
        const input = context.req.valid('json');
        const { roleScopes, ...profile } = input;
        const access = authzOf(context);
        if (roleScopes === undefined || Object.keys(profile).length)
          await access.require({
            resource: { type: 'user', id: target },
            action: 'update',
          });
        if (roleScopes && Object.keys(roleScopes).length)
          await access.require({
            resource: { type: 'user', id: target },
            action: 'assign-role',
          });
        const actor = await actorOf(context);
        await translate(() => admin().assertAllowed('update', target, actor));
        await precheck(context, profile, target);
        const before = await translate(() => management().get(target));
        const user = await translate(() =>
          management().update(target, input, actor.id),
        );
        const fields: Record<string, { from: unknown; to: unknown }> = {};
        for (const key of ['name', 'email', 'username'] as const)
          if ((before[key] ?? null) !== (user[key] ?? null))
            fields[key] = { from: before[key] ?? null, to: user[key] ?? null };
        if (Object.keys(fields).length)
          await audit()?.recordStandalone({
            category: 'admin',
            action: adminActionOf('user', 'PATCH', '/api/users/:userId'),
            actor: { type: 'user', id: actor.id },
            objectType: 'user',
            objectId: target,
            objectLabel: user.name,
            changes: { fields },
          });
        if (roleScopes?.[APP_SCOPE] !== undefined)
          await recordRoles(
            actor,
            user,
            rolesOf(before.roleScopes[APP_SCOPE]),
            rolesOf(user.roleScopes[APP_SCOPE]),
          );
        return context.json({ data: user });
      },
    );

    router.post(
      '/erp/users/deletionCheck',
      requires('delete'),
      describeRoute({
        tags: ['Users'],
        summary: 'Whether each account could be deleted, and why not',
        description:
          'An account never used is deleted for real; one that signed in, acted, created or owns a record, or holds an API key can only be disabled (`archivable`). Reasons: `SIGNED_IN`, `HAS_ACTIVITY`, `HAS_DOCUMENTS`, `HAS_API_KEYS`, `SELF_DELETE_NOT_ALLOWED`, `LAST_ADMINISTRATOR`, `PROTECTED_ACCOUNT`, `USER_NOT_FOUND`.',
        operationId: 'checkErpUserDeletion',
        responses: { '200': dataResponse(Deletions), ...errors },
      }),
      apiValidator('json', UserIds),
      async (context) => {
        const { userIds } = context.req.valid('json');
        return context.json({
          data: await admin().deletions(userIds, await actorOf(context)),
        });
      },
    );

    router.post(
      '/erp/users/delete',
      requires('delete'),
      describeRoute({
        tags: ['Users'],
        summary: 'Delete the accounts that were never used',
        description:
          'Each account in its own transaction: its roles and places in the organisation are removed on the trail, then the account. The others stay, reported with their reasons as in `deletionCheck`. Up to 100 at once.',
        operationId: 'deleteErpUsers',
        responses: { '200': dataResponse(Deletions), ...errors },
      }),
      apiValidator('json', UserIds),
      async (context) => {
        const { userIds } = context.req.valid('json');
        return context.json({
          data: await admin().deleteUsers(userIds, await actorOf(context)),
        });
      },
    );

    router.delete(
      '/erp/users/:userId',
      requires('delete'),
      describeRoute({
        tags: ['Users'],
        summary: 'Delete one account that was never used',
        description:
          '400 `USER_IN_USE` with `metadata.reasons` when it was used; the guards answer `SELF_DELETE_NOT_ALLOWED`, `LAST_ADMINISTRATOR` or `PROTECTED_ACCOUNT`.',
        operationId: 'deleteErpUser',
        responses: {
          '204': emptyResponse('Deleted.'),
          '404': apiErrorResponse(404),
          ...errors,
        },
      }),
      apiValidator('param', UserParams),
      async (context) => {
        const { userId: target } = context.req.valid('param');
        const actor = await actorOf(context);
        await translate(() => admin().deleteUser(target, actor));
        return context.body(null, 204);
      },
    );

    const LockAnswer = z.object({
      moved: z.object({
        total: z.number().int(),
        destinations: z.array(
          z.object({
            kind: z.enum(['delegate', 'head']),
            user: z.object({ id: z.string(), name: z.string() }),
            count: z.number().int(),
          }),
        ),
      }),
      kept: z.number().int(),
    });
    router.post(
      '/erp/users/:userId/lock',
      requires('disable'),
      describeRoute({
        tags: ['Users'],
        summary: 'Lock one account and move the approvals waiting for it',
        description:
          "The guards (self, last administrator, administrator accounts), the Users plugin's disable, then the pending approval tasks of the account move at once: to the delegate in force, else the head of its main unit, by the same function `GET /erp/settingsFigures/lockPreview` reads. Each move is a trail row (`approval.lockTransfer`) on the document; a task nobody takes (`kept`) stays. `heads` names the new head of each unit the person headed (needs `org.units` update); those, the disable and the handover of work are one transaction. `approvalsTo` and `workTo` name who takes the waiting approvals and the assigned work instead; work goes to them only where they belong to the unit holding it. Pressed again on a locked account it only finishes the move. Requires `user` disable.",
        operationId: 'lockErpUser',
        responses: {
          '200': dataResponse(LockAnswer),
          '404': apiErrorResponse(404),
          ...errors,
        },
      }),
      apiValidator('param', UserParams),
      apiValidator('query', HandoverQuery),
      async (context) => {
        const { userId: target } = context.req.valid('param');
        const { approvalsTo, workTo, heads } = context.req.valid('query');
        const successors = (heads ?? '')
          .split(',')
          .filter(Boolean)
          .map((pair) => {
            const [unitId, headId] = pair.split(':');
            return { unitId, headId };
          });
        if (successors.length)
          await authzOf(context).require({
            resource: { type: 'settings', id: 'org.units' },
            action: 'update',
          });
        const actor = await actorOf(context);
        const data = await translate(() =>
          admin().lock(
            target,
            actor,
            adminActionOf('user', 'POST', '/api/users/:userId/disable'),
            async (person) => {
              const moved = await transferApprovalsOnLock(
                app,
                person,
                actor.id,
                approvalsTo,
              );
              return moved;
            },
            async (tx) => {
              const organization = app.container.resolve(
                organizationServiceToken,
              );
              const snapshot = successors.length
                ? await organization.snapshotIn(tx)
                : undefined;
              for (const { unitId, headId } of successors)
                await organization.updateUnit(
                  unitId,
                  {
                    headId,
                    deputyIds: (snapshot?.deputies.get(unitId) ?? []).filter(
                      (id) => id !== headId && id !== target,
                    ),
                  },
                  tx,
                );
              if (workTo)
                await app.container
                  .resolve(assignmentServiceToken)
                  .handOver(actor.id, target, workTo, tx);
            },
          ),
        );
        return context.json({ data });
      },
    );

    for (const [path, action, plugin] of [
      ['disable', 'disable', '/api/users/:userId/disable'],
      ['enable', 'enable', '/api/users/:userId/enable'],
      [
        'revokeSessions',
        'revoke-sessions',
        '/api/users/:userId/revokeSessions',
      ],
    ] as const)
      router.post(
        `/erp/users/${path}`,
        requires(action),
        describeRoute({
          tags: ['Users'],
          summary: `Bulk ${path}: many accounts at once`,
          description: `Each account through the Users plugin, after the guards (self, last administrator, administrator accounts), with the trail row its own route leaves. One refusal does not stop the others; requires \`user\` ${action}.`,
          operationId: `bulk${path[0].toUpperCase()}${path.slice(1)}ErpUsers`,
          responses: { '200': dataResponse(Outcomes), ...errors },
        }),
        apiValidator('json', UserIds),
        async (context) => {
          const { userIds } = context.req.valid('json');
          return context.json({
            data: await admin().bulk(
              action,
              userIds,
              await actorOf(context),
              adminActionOf('user', 'POST', plugin),
              action === 'disable'
                ? async (person) =>
                    transferApprovalsOnLock(
                      app,
                      person,
                      authzOf(context).identity.principal.id,
                    )
                : undefined,
            ),
          });
        },
      );

    return router;
  });

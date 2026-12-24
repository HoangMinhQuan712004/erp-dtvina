import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import {
  UserManagementError,
  userManagementServiceToken,
  userRoleScopeRegistryToken,
} from '@nocobase/app-plugin-users/server';
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorResponse,
  apiValidator,
  defineApiRoutes,
  describeRoute,
  listResponse,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { organizationServiceToken } from '../organization/service.js';
import { userDirectoryToken } from '../users/directory.js';
import { loginLockServiceToken } from '../users/login-lock.js';
import {
  columnsOf,
  createdAtPartitions,
  inNoUnit,
  inUnit,
  lastSignIns,
  openWorkOf,
  namePartitions,
  neverSignedIn,
  primaryUnitPartitions,
  usernamePartitions,
} from '../users/list-columns.js';
import {
  collator,
  listUserIds,
  pageUserIds,
  rolePartitions,
  type Partition,
} from '../users/sorted-list.js';

/**
 * Application change, at the owner's request (2026-11-21): the System settings → Users list sorts by every column.
 * The Users plugin's `GET /api/users` sorts by name only, so the page reads this route instead. It takes the same
 * filters and answers in the same shape. By name the plugin's service pages the list as before; by another column the
 * database sorts and pages the ids (`server/users/sorted-list.ts`) and the plugin's service reads those records.
 * Writes stay on the plugin's routes.
 */
const USERS = { type: 'user', id: '*' };

const Query = z
  .object({
    page: z.coerce.number().int().min(1).max(100_000).optional(),
    pageSize: z.coerce.number().int().min(1).max(100).optional(),
    q: z.string().trim().max(100).optional(),
    status: z.enum(['enabled', 'disabled']).optional(),
    roleScope: z.string().min(1).max(100).optional(),
    role: z.string().min(1).max(200).optional(),
    sort: z
      .enum([
        'name',
        'email',
        'status',
        'roles',
        'username',
        'createdAt',
        'primaryUnit',
        'lastSignInAt',
      ])
      .optional(),
    /** `none`: people in no (effective) unit; otherwise the id of the unit they are in. */
    unit: z.string().min(1).max(64).optional(),
    /** `never`: people who never signed in. */
    signIn: z.enum(['never']).optional(),
    order: z.enum(['asc', 'desc']).optional(),
  })
  .strict();

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

const UserSchema = z.looseObject({});

export const usersListRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const users = () => app.container.resolve(userManagementServiceToken);
    const roleScopes = () => app.container.resolve(userRoleScopeRegistryToken);
    const database = app.container.resolve(databaseManagerToken);
    const directory = () => app.container.resolve(userDirectoryToken);
    const organization = () => app.container.resolve(organizationServiceToken);

    /** The plugin's rule: a role filter names both its scope and its role. */
    async function roleHolders(
      roleScope: string | undefined,
      role: string | undefined,
    ): Promise<readonly string[]> {
      if (!roleScope || !role)
        throw new UserManagementError(
          'INVALID_ROLE_SCOPE_VALUE',
          'Role filtering requires both roleScope and role',
        );
      const scope = roleScopes().get(roleScope);
      if (!scope)
        throw new UserManagementError(
          'ROLE_SCOPE_NOT_FOUND',
          `Unknown user role scope: ${roleScope}`,
        );
      return scope.findUserIds(role, database.connection());
    }

    /** When each of these people last changed their password, from the sign-in state row (one query per page). */
    const passwordChanges = (ids: readonly string[]) =>
      app.container.resolve(loginLockServiceToken).passwordChangedAt(ids);

    async function partitionsFor(
      sort: 'email' | 'status' | 'roles',
      order: 'asc' | 'desc',
    ): Promise<Partition[]> {
      if (sort === 'email')
        return [
          {
            where: (eb) => eb('user.id', 'is not', null),
            orderBy: [['user.email', order]],
          },
        ];
      if (sort === 'status')
        return (order === 'asc' ? [true, false] : [false, true]).map(
          (enabled) => ({
            where: (eb) =>
              eb('user.disabledAt', enabled ? 'is' : 'is not', null),
          }),
        );
      return rolePartitions(await rankedRoles(users), order);
    }

    router.use('/erp/users', auth.required(), authz.middleware());

    router.get(
      '/erp/users',
      async (context, next) => {
        await authzOf(context).require({ resource: USERS, action: 'read' });
        await next();
      },
      describeRoute({
        tags: ['Users'],
        summary: 'People for the Users settings page, sortable by any column',
        description:
          'Records as the Users plugin returns them, plus `primaryUnit` ({id, title} or null), `unitCount`, `jobTitle` (title in the primary unit), `position` (head, deputy, staff or null), `lastSignInAt` (latest successful sign-in or session activity) and `passwordChangedAt` (when the password last changed; null when no change was recorded), `openWork` and `lateWork` (assigned work held, and past its deadline). Organisation columns count effective units only. `q` ignores accents and case. Sorts: name, email, username, status, roles, createdAt, primaryUnit, lastSignInAt; empty values last. Filters: status, roleScope+role, `unit=none` or `unit=<unit id>`, `signIn=never`. Requires `user` read.',
        operationId: 'listErpUsers',
        responses: {
          '200': listResponse(
            UserSchema,
            z.object({
              total: z.number(),
              page: z.number(),
              pageSize: z.number(),
            }),
          ),
          '400': apiErrorResponse(
            400,
            'A role filter without both `roleScope` and `role`, or an unknown role scope.',
          ),
        },
      }),
      apiValidator('query', Query),
      async (context) => {
        const input = context.req.valid('query');
        const page = input.page ?? 1;
        const pageSize = input.pageSize ?? 20;
        const order = input.order ?? 'asc';
        return translate(async () => {
          const connection = database.connection();
          const snapshot = await organization().snapshot();
          const where = [
            ...(input.unit
              ? [
                  input.unit === 'none'
                    ? inNoUnit(snapshot)
                    : inUnit(input.unit),
                ]
              : []),
            ...(input.signIn === 'never' ? [neverSignedIn] : []),
          ];
          // A search ignores accents and case (F6): the application's index finds the people, the plugin reads them.
          const matched = (
            await directory().match(input.q, { status: input.status })
          )?.map((person) => person.id);
          let userIds: readonly string[] | undefined = matched;
          if (input.roleScope || input.role) {
            const holders = await roleHolders(input.roleScope, input.role);
            const held = new Set(holders);
            userIds = userIds ? userIds.filter((id) => held.has(id)) : holders;
          }
          const sort = input.sort ?? 'name';

          /** One page of the plugin's records with this application's columns, in the order of `ids`. */
          const respond = async (ids: readonly string[], total: number) => {
            const records = await Promise.all(ids.map((id) => users().get(id)));
            const signIns = await lastSignIns(connection, ids);
            const changes = await passwordChanges(ids);
            const held = await openWorkOf(connection, ids);
            return context.json({
              data: records.map((user) => ({
                ...user,
                ...columnsOf(snapshot, user.id, signIns, changes),
                ...(held.get(user.id) ?? { openWork: 0, lateWork: 0 }),
              })),
              meta: { total, page, pageSize },
            });
          };

          // No search and no new filter, by name: the plugin pages the list itself, as before.
          if (sort === 'name' && !matched && !where.length) {
            const result = await users().list({
              search: input.q,
              status: input.status,
              roleScope: input.roleScope,
              role: input.role,
              page,
              pageSize,
              ...(input.sort ? { sort: 'name' as const, order } : {}),
            });
            const signIns = await lastSignIns(
              connection,
              result.items.map((user) => user.id),
            );
            const changes = await passwordChanges(
              result.items.map((user) => user.id),
            );
            const held = await openWorkOf(
              connection,
              result.items.map((user) => user.id),
            );
            return context.json({
              data: result.items.map((user) => ({
                ...user,
                ...columnsOf(snapshot, user.id, signIns, changes),
                ...(held.get(user.id) ?? { openWork: 0, lateWork: 0 }),
              })),
              meta: {
                total: result.total,
                page: result.page,
                pageSize: result.pageSize,
              },
            });
          }
          // A search by name without a new filter: the index already holds the names, in Vietnamese order.
          if (sort === 'name' && matched && !where.length) {
            const ordered =
              order === 'desc' ? [...userIds!].reverse() : userIds!;
            return respond(
              ordered.slice((page - 1) * pageSize, page * pageSize),
              ordered.length,
            );
          }
          const filter = { status: input.status, userIds, where };
          if (sort === 'lastSignInAt') {
            // Ordered in memory over two grouped reads; people who never signed in last, by name.
            const ids = await listUserIds(connection, filter);
            const signIns = await lastSignIns(connection);
            const people = new Map(
              (await directory().people()).map((person) => [person.id, person]),
            );
            const byName = (a: string, b: string) =>
              collator.compare(
                people.get(a)?.name ?? '',
                people.get(b)?.name ?? '',
              ) || a.localeCompare(b);
            const seen = ids.filter((id) => signIns.has(id));
            const never = ids.filter((id) => !signIns.has(id)).sort(byName);
            seen.sort(
              (a, b) =>
                (order === 'asc' ? 1 : -1) *
                  (signIns.get(a)!.getTime() - signIns.get(b)!.getTime()) ||
                byName(a, b),
            );
            const ordered = [...seen, ...never];
            return respond(
              ordered.slice((page - 1) * pageSize, page * pageSize),
              ordered.length,
            );
          }
          const partitions =
            sort === 'name'
              ? namePartitions(order)
              : sort === 'primaryUnit'
                ? primaryUnitPartitions(snapshot, order)
                : sort === 'username'
                  ? usernamePartitions(order)
                  : sort === 'createdAt'
                    ? createdAtPartitions(order)
                    : await partitionsFor(sort, order);
          const { ids, total } = await pageUserIds(
            connection,
            filter,
            partitions,
            page,
            pageSize,
          );
          return respond(ids, total);
        });
      },
    );

    return router;
  });

/** Permission sets ordered by the name the Users page shows for them, for ordering the "Assigned roles" column. */
async function rankedRoles(
  users: () => {
    options(): Promise<{
      roleScopes: readonly {
        key: string;
        options: readonly { value: string; label: string }[];
      }[];
    }>;
  },
): Promise<string[]> {
  const options = await users().options();
  const labels = new Map<string, string>();
  for (const scope of options.roleScopes)
    for (const option of scope.options)
      if (!labels.has(option.value)) labels.set(option.value, option.label);
  return [...labels.keys()].sort(
    (a, b) =>
      collator.compare(labels.get(a)!, labels.get(b)!) || a.localeCompare(b),
  );
}

/** The plugin's errors as the plugin's own route reports them. */
async function translate(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof UserManagementError)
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
}

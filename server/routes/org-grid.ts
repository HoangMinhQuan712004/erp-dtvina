/**
 * `/api/org/grid`: the Tổ chức screen edited cell by cell (storage/ui-workflow/qt-bo-o/de-bai-ba-man.md). One read
 * holds every unit with its head, people and roles; one write saves every changed cell in
 * one transaction, or nothing. Members and seats are guarded by the organisation's version; roles are sent as what to give and what to take, so they never write over another save.
 */
import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import {
  OrgError,
  organizationServiceToken,
} from '../organization/service.js';
import {
  PermissionAdminError,
  permissionAdminServiceToken,
} from '../permissions/service.js';
import { ORG_SETTINGS } from '../providers/organization.js';
import { userDirectoryToken } from '../users/directory.js';

const ORG = { type: 'settings', id: ORG_SETTINGS.id } as const;
const ROLES = {
  type: 'settings',
  id: 'authorization.permission-sets',
} as const;

const Id = z.string().min(1).max(64);
const Ids = z.array(Id).max(200);
const UnitChange = z
  .object({
    unitId: Id,
    parentId: Id.nullable().optional(),
    headId: Id.nullable().optional(),
    deputyIds: Ids.optional(),
    add: Ids.optional(),
    remove: Ids.optional(),
    roles: z.object({ add: Ids, remove: Ids }).strict().optional(),
    titles: z
      .array(
        z
          .object({
            userId: Id,
            title: z.string().trim().max(100).nullable(),
          })
          .strict(),
      )
      .max(200)
      .optional(),
  })
  .strict();
const SaveInput = z
  .object({
    version: z.number().int(),
    units: z.array(UnitChange).max(200),
    userRoles: z
      .array(z.object({ userId: Id, add: Ids, remove: Ids }).strict())
      .max(200)
      .optional(),
  })
  .strict();

const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '500': apiErrorResponse(500),
};

/** The three services' refusals as the API errors their own routes answer. */
async function translate<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (
      error instanceof OrgError ||
      error instanceof PermissionAdminError
    )
      throw new ApiError({
        status:
          error.reason.endsWith('NOT_FOUND')
              ? 'NOT_FOUND'
              : error.reason === 'ROLE_PROTECTED'
                ? 'PERMISSION_DENIED'
                : 'FAILED_PRECONDITION',
        reason: error.reason,
        domain: 'organization',
        message: error.message,
      });
    throw error;
  }
}

export const orgGridRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const organization = () => app.container.resolve(organizationServiceToken);
    const permissions = () =>
      app.container.resolve(permissionAdminServiceToken);

    const access = (context: Context) =>
      context.get('authz' as never) as {
        identity: { principal: { id: string } };
        require(request: {
          resource: { type: string; id: string };
          action: string;
        }): Promise<void>;
        can(request: {
          resource: { type: string; id: string };
          action: string;
        }): Promise<unknown>;
        snapshot(): Promise<{ unrestricted?: unknown }>;
      };
    const may = async (
      context: Context,
      resource: { type: string; id: string },
      action: string,
    ) => Boolean(await access(context).can({ resource, action }));

    router.use('/org/grid', auth.required(), authz.middleware());

    router.get(
      '/org/grid',
      describeRoute({
        tags: ['Organization'],
        summary: 'Everything the Tổ chức table shows',
        description:
          'The units with their head, deputies, members and roles; the organisation `version` to save against. `can` says which columns the caller may change. Needs `settings:org.units` read.',
        operationId: 'getOrgGrid',
        responses: { '200': dataResponse(z.unknown()), ...errors },
      }),
      async (context) => {
        await access(context).require({ resource: ORG, action: 'read' });
        const [snapshot, roleMap, directory, edit, roleEdit] =
          await Promise.all([
            organization().snapshot(),
            permissions().unitRoleMap(),
            app.container.resolve(userDirectoryToken).people(),
            may(context, ORG, 'update'),
            may(context, ROLES, 'assign'),
          ]);
        const names = new Map(directory.map((user) => [user.id, user.name]));
        const busy = await app.container
          .resolve(databaseManagerToken)
          .connection()
          .query.selectFrom('workItems')
          .select((eb) => ['assigneeId', eb.fn.countAll().as('n')])
          .where('status', '=', 'assigned')
          .where('assigneeId', 'is not', null)
          .groupBy('assigneeId')
          .execute<{ assigneeId: string; n: unknown }>();
        const open = new Map(
          busy.map((row) => [row.assigneeId, Number(row.n)]),
        );
        const person = (id: string) => ({ id, name: names.get(id) ?? id });
        const units = [...snapshot.units.values()]
          .filter((unit) => snapshot.effective.has(unit.id))
          .map((unit) => {
            return {
              id: unit.id,
              title: unit.title,
              parentId: unit.parentId,
              sortOrder: unit.sortOrder,
              tone: unit.tone ?? null,
              head: unit.headId ? person(unit.headId) : null,
              deputies: (snapshot.deputies.get(unit.id) ?? []).map(person),
              members: (snapshot.members.get(unit.id) ?? []).map((row) =>
                person(row.userId),
              ),
              /** Job titles by person, only where one is set. */
              titles: Object.fromEntries(
                (snapshot.members.get(unit.id) ?? []).flatMap((row) =>
                  row.title ? [[row.userId, row.title]] : [],
                ),
              ),
              roles: roleMap.byUnit.get(unit.id) ?? [],
            };
          });
        const inUnits = new Set(
          units.flatMap((unit) => unit.members.map((member) => member.id)),
        );
        const enabled = directory.filter((user) => !user.disabled);
        return context.json({
          data: {
            version: snapshot.version,
            can: {
              edit,
              roles: edit && roleEdit,
            },
            units,
            roles: roleMap.roles,
            everyoneRoles: roleMap.everyone,
            /** Everyone who can sign in, and whoever a unit still holds. */
            users: directory
              .filter((user) => !user.disabled || inUnits.has(user.id))
              .map((user) => ({
                id: user.id,
                name: user.name,
                email: user.email,
                disabled: user.disabled,
                open: open.get(user.id) ?? 0,
                roles: roleMap.byUser.get(user.id) ?? [],
              })),
            people: inUnits.size,
            noUnit: enabled.filter((user) => !inUnits.has(user.id)).length,
          },
        });
      },
    );

    router.put(
      '/org/grid',
      describeRoute({
        tags: ['Organization'],
        summary: 'Save the changed cells of the Tổ chức table',
        description:
          'Every change in one transaction, or none. Needs `settings:org.units` update; roles also need the Roles assign permission. 409 `ORG_CONFLICT` when someone saved meanwhile. Sets a state from a checked version, so no `Idempotency-Key`.',
        operationId: 'saveOrgGrid',
        responses: {
          '200': dataResponse(z.object({ version: z.number() })),
          '409': apiErrorResponse(409),
          ...errors,
        },
      }),
      apiValidator('json', SaveInput),
      async (context) => {
        await access(context).require({ resource: ORG, action: 'update' });
        const input = context.req.valid('json');
        if (input.units.some((unit) => unit.roles) || input.userRoles?.length)
          await access(context).require({ resource: ROLES, action: 'assign' });
        const userId = access(context).identity.principal.id;
        await translate(async () => {
          // Everything read outside the transaction is read first: SQLite has one connection.
          const actor = {
            userId,
            unrestricted: Boolean(
              (await access(context).snapshot()).unrestricted,
            ),
          };
          const roleWrites: Awaited<
            ReturnType<ReturnType<typeof permissions>['prepareUnitRoles']>
          >[] = [];
          for (const unit of input.units)
            if (unit.roles)
              roleWrites.push(
                await permissions().prepareUnitRoles(
                  actor,
                  unit.unitId,
                  unit.roles.add,
                  unit.roles.remove,
                ),
              );
          for (const person of input.userRoles ?? [])
            roleWrites.push(
              await permissions().prepareUserRoles(
                actor,
                person.userId,
                person.add,
                person.remove,
              ),
            );
          await app.container
            .resolve(databaseManagerToken)
            .connection()
            .transaction(async (tx) => {
              const before = await organization().snapshotFor(tx);
              // Roles are deltas; anything else was read at a version.
              const guarded = input.units.some(
                (unit) =>
                  unit.add ||
                  unit.remove ||
                  unit.parentId !== undefined ||
                  unit.headId !== undefined ||
                  unit.deputyIds ||
                  unit.titles,
              );
              if (guarded && before.version !== input.version)
                throw new ApiError({
                  status: 'ABORTED',
                  reason: 'ORG_CONFLICT',
                  domain: 'organization',
                  message: 'Someone saved the organisation meanwhile.',
                });
              // Everyone who joins first, then seats and titles, then whoever leaves: a move between two units and a
              // new head both hold whatever order the units came in.
              for (const { unitId, add } of input.units)
                if (add?.length)
                  await organization().addMembers(
                    unitId,
                    add,
                    false,
                    undefined,
                    tx,
                  );
              for (const change of input.units) {
                const { unitId } = change;
                if (
                  change.parentId !== undefined ||
                  change.headId !== undefined ||
                  change.deputyIds !== undefined
                )
                  await organization().updateUnit(
                    unitId,
                    {
                      ...(change.parentId !== undefined
                        ? { parentId: change.parentId }
                        : {}),
                      ...(change.headId !== undefined
                        ? { headId: change.headId }
                        : {}),
                      ...(change.deputyIds !== undefined
                        ? { deputyIds: change.deputyIds }
                        : {}),
                    },
                    tx,
                  );
                for (const row of change.titles ?? [])
                  await organization().setMemberTitle(
                    unitId,
                    row.userId,
                    row.title,
                    tx,
                  );
              }
              for (const { unitId, remove } of input.units)
                if (remove?.length)
                  await organization().removeMembers(unitId, remove, tx);
              for (const write of roleWrites) await write.apply(tx);
            });
          for (const write of roleWrites) await write.notify();
        });
        const saved = await organization().snapshot();
        return context.json({ data: { version: saved.version } });
      },
    );

    return router;
  });

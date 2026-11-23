import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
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
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';

import { DOCUMENT_IDENTITY_TONES } from '../documents/tone.js';
import { ORG_SETTINGS } from '../providers/organization.js';
import { PERMISSION_LOG_SETTINGS } from '../providers/permissions.js';
import { CODE_RULE } from '../shared/codes.js';
import { assertCode } from './organization.js';
import {
  PermissionAdminError,
  permissionAdminServiceToken,
  type PermissionAdminErrorReason,
} from '../permissions/service.js';

const ROLES = { type: 'settings', id: 'authorization.permission-sets' };
const USERS = { type: 'user', id: '*' };
const ORG = { type: 'settings', id: ORG_SETTINGS.id };
const LOG: { type: string; id: string } = {
  type: 'settings',
  id: PERMISSION_LOG_SETTINGS.id,
};

const STATUS: Record<
  PermissionAdminErrorReason,
  | 'NOT_FOUND'
  | 'INVALID_ARGUMENT'
  | 'FAILED_PRECONDITION'
  | 'ALREADY_EXISTS'
  | 'ABORTED'
  | 'PERMISSION_DENIED'
> = {
  ROLE_NOT_FOUND: 'NOT_FOUND',
  USER_NOT_FOUND: 'NOT_FOUND',
  DOC_NOT_FOUND: 'NOT_FOUND',
  UNIT_NOT_FOUND: 'INVALID_ARGUMENT',
  MATRIX_INVALID: 'INVALID_ARGUMENT',
  ROLE_EXISTS: 'ALREADY_EXISTS',
  ROLE_CONFLICT: 'ABORTED',
  ROLE_IN_USE: 'FAILED_PRECONDITION',
  ROLE_PROTECTED: 'PERMISSION_DENIED',
  UNITS_NOT_ALLOWED: 'INVALID_ARGUMENT',
  NOT_ASSIGNED: 'NOT_FOUND',
};

async function translate<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof PermissionAdminError)
      throw new ApiError({
        status: STATUS[error.reason],
        reason: error.reason,
        domain: 'permissions',
        message: error.message,
        ...(error.field
          ? {
              fieldViolations: [
                { field: error.field, description: error.message },
              ],
            }
          : {}),
      });
    throw error;
  }
}

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;
/** Who acts, and whether they are a system administrator (they alone give a role that skips every check). */
const actorOf = async (context: Context) => {
  const access = authzOf(context);
  return {
    userId: access.identity.principal.id,
    unrestricted: Boolean((await access.snapshot()).unrestricted),
  };
};

/** Permission runs ahead of the validators, so a caller without it learns nothing about the input. */
const requires = (
  ...checks: readonly {
    resource: { type: string; id: string };
    action: string;
  }[]
) =>
  createMiddleware(async (context, next) => {
    for (const check of checks) await authzOf(context).require(check);
    await next();
  });

/** Any one of the checks is enough. */
const requiresAny = (
  ...checks: readonly {
    resource: { type: string; id: string };
    action: string;
  }[]
) =>
  createMiddleware(async (context, next) => {
    const access = authzOf(context);
    for (const check of checks)
      if (await access.can(check).catch(() => false)) return next();
    await access.require(checks[0]);
    await next();
  });

// The shared code rule is checked by the handler, so the answer names the characters it does not accept (F9).
const roleKey = z.string().max(200);
const KeyParams = z.object({ key: z.string().min(1).max(120) }).strict();
const UnitRoleParams = z
  .object({
    unitId: z.string().min(1).max(64),
    key: z.string().min(1).max(120),
  })
  .strict();
const UserParams = z.object({ userId: z.string().min(1).max(64) }).strict();
const RoleUserParams = z
  .object({
    key: z.string().min(1).max(120),
    userId: z.string().min(1).max(64),
  })
  .strict();
/** The units a direct assignment is held at ("tại đơn vị"); empty means every unit. */
const UnitIds = z.array(z.string().min(1).max(64)).max(50);
const RoleUserUnits = z.object({ units: UnitIds }).strict();
const EveryoneInput = z.object({ enabled: z.boolean() }).strict();
const RecipientsQuery = z
  .object({
    search: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().min(1).max(100_000).optional(),
    pageSize: z.coerce.number().int().min(1).max(200).optional(),
  })
  .strict();
const scope = z.enum(['erp.all', 'erp.unit', 'erp.personal']);
const TypeAccess = z
  .object({
    actions: z.array(z.string().min(1).max(80)).max(64),
    scope: scope.nullable(),
    groups: z.record(z.string().max(48), z.enum(['view', 'edit'])),
  })
  .strict();
const Matrix = z
  .object({
    documents: z.record(z.string().max(48), TypeAccess),
    admin: z
      .array(
        z
          .object({
            resource: z
              .object({
                type: z.string().min(1).max(64),
                id: z.string().min(1).max(120),
              })
              .strict(),
            actions: z.array(z.string().min(1).max(64)).max(32),
          })
          .strict(),
      )
      .max(500),
  })
  .strict();
/**
 * A role's identity tone: one of the ten identity tones (the list documents and units use), or null to hash it from the
 * key (visual-language.md step 5). Anything else answers 400.
 */
const roleTone = z.enum(DOCUMENT_IDENTITY_TONES).nullable();
const CreateRole = z
  .object({
    key: roleKey,
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().max(1000).nullable().optional(),
    tone: roleTone.optional(),
    copyFrom: z.string().min(1).max(120).optional(),
  })
  .strict();
const SaveRole = z
  .object({
    expectedRevision: z.string().min(1).max(64),
    title: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    tone: roleTone.optional(),
    matrix: Matrix,
  })
  .strict();
const Assignments = z
  .object({
    users: z.array(z.string().min(1).max(64)).max(5000),
    units: z.array(z.string().min(1).max(64)).max(1000),
    heads: z.boolean(),
    deputies: z.boolean(),
  })
  .strict();
const UserRolesChange = z
  .object({
    // A person, or a person with the units the role is held at (empty: every unit).
    add: z
      .array(
        z.union([
          z.string().min(1).max(64),
          z
            .object({
              userId: z.string().min(1).max(64),
              units: UnitIds.optional(),
            })
            .strict(),
        ]),
      )
      .max(500)
      .optional(),
    remove: z.array(z.string().min(1).max(64)).max(500).optional(),
  })
  .strict()
  .refine(
    (value) => (value.add?.length ?? 0) + (value.remove?.length ?? 0) > 0,
    {
      message: 'Name at least one person to add or remove.',
    },
  );
const DeleteRoleQuery = z
  .object({ removeAssignments: z.enum(['true', 'false']).optional() })
  .strict();
const CompareQuery = z
  .object({
    keys: z
      .string()
      .max(1000)
      .optional()
      .transform((value) =>
        value === undefined
          ? undefined
          : [
              ...new Set(
                value
                  .split(',')
                  .map((key) => key.trim())
                  .filter(Boolean),
              ),
            ],
      )
      .refine(
        (value) =>
          value === undefined || (value.length >= 2 && value.length <= 4),
        { message: 'Compare 2 to 4 roles.' },
      ),
  })
  .strict();
const UsersQuery = z
  .object({
    search: z.string().trim().max(100).optional(),
    sort: z
      .enum(['name', 'email', 'primaryUnit', 'position', 'roles'])
      .optional(),
    order: z.enum(['asc', 'desc']).optional(),
    page: z.coerce.number().int().min(1).max(100_000).optional(),
    pageSize: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();
const CheckQuery = z
  .object({
    number: z.string().trim().min(1).max(64),
    type: z.string().max(48).optional(),
  })
  .strict();
const LogQuery = z
  .object({
    actorId: z.string().max(64).optional(),
    role: z.string().max(120).optional(),
    userId: z.string().max(64).optional(),
    from: z.iso.datetime({ offset: true }).optional(),
    to: z.iso.datetime({ offset: true }).optional(),
    cursor: z.string().max(200).optional(),
    pageSize: z.coerce.number().int().min(1).max(200).optional(),
  })
  .strict();

const Any = z.record(z.string(), z.unknown());
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '500': apiErrorResponse(500),
};

/**
 * `/api/erp/permissions/*`: the Phân quyền page (permissions.md, mục 4; build-plan.md, phase 6c). Role writes and
 * assignments go through here so each one leaves its permission trail row in the same transaction; the plugin's own
 * `/api/authorization` routes stay for root administration.
 */
export const permissionRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const service = () => app.container.resolve(permissionAdminServiceToken);

    router.use('/erp/permissions/*', auth.required(), authz.middleware());

    router.get(
      '/erp/permissions/catalog',
      requires({ resource: ROLES, action: 'read' }),
      describeRoute({
        tags: ['Permissions'],
        summary:
          'Document types and catalogs with their actions, groups and scopes',
        operationId: 'getPermissionCatalog',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      (context) => context.json({ data: service().catalog() }),
    );

    router.get(
      '/erp/permissions/roles',
      requires({ resource: ROLES, action: 'read' }),
      describeRoute({
        tags: ['Permissions'],
        summary: 'Every role with its description and assignment count',
        operationId: 'listErpRoles',
        responses: { '200': dataResponse(z.array(Any)), ...errors },
      }),
      async (context) =>
        context.json({ data: await translate(() => service().listRoles()) }),
    );

    router.post(
      '/erp/permissions/roles',
      requires({ resource: ROLES, action: 'create' }),
      describeRoute({
        tags: ['Permissions'],
        summary: 'Create a role, empty or as a copy of another',
        description: `The key follows the shared code rule (${CODE_RULE}); one that breaks it answers 400 \`INVALID_ROLE_KEY\` naming each character not accepted. Suggest one with \`GET /api/erp/codes/suggest?kind=role\`.`,
        operationId: 'createErpRole',
        responses: {
          '201': dataResponse(Any),
          '409': apiErrorResponse(409),
          ...errors,
        },
      }),
      apiValidator('json', CreateRole),
      async (context) => {
        const input = context.req.valid('json');
        assertCode(input.key, 'key', 'permissions', 'INVALID_ROLE_KEY');
        // Keys are unique ignoring case, as unit codes are (the shared rule).
        const lower = input.key.toLowerCase();
        const clash = (await authz.permissionSets.list()).find(
          (set) => set.key.toLowerCase() === lower,
        );
        if (clash)
          throw new ApiError({
            status: 'ALREADY_EXISTS',
            reason: 'ROLE_EXISTS',
            domain: 'permissions',
            message: `A role with the key ${clash.key} already exists.`,
            fieldViolations: [
              {
                field: 'key',
                reason: 'ROLE_EXISTS',
                description: `A role with the key ${clash.key} already exists.`,
              },
            ],
          });
        const actor = await actorOf(context);
        const role = await translate(() => service().createRole(actor, input));
        return context.json({ data: role }, 201);
      },
    );

    router.get(
      '/erp/permissions/roles/:key',
      requires({ resource: ROLES, action: 'read' }),
      describeRoute({
        tags: ['Permissions'],
        summary:
          'A role as a matrix of document types and administration items',
        operationId: 'getErpRole',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('param', KeyParams),
      async (context) => {
        const { key } = context.req.valid('param');
        return context.json({
          data: await translate(() => service().getRole(key)),
        });
      },
    );

    router.put(
      '/erp/permissions/roles/:key',
      requires({ resource: ROLES, action: 'update' }),
      describeRoute({
        tags: ['Permissions'],
        summary: 'Save the whole matrix of a role',
        description:
          '409 ROLE_CONFLICT when `expectedRevision` is not the stored revision: someone else saved meanwhile.',
        operationId: 'saveErpRole',
        responses: {
          '200': dataResponse(Any),
          '409': apiErrorResponse(409),
          ...errors,
        },
      }),
      apiValidator('param', KeyParams),
      apiValidator('json', SaveRole),
      async (context) => {
        const { key } = context.req.valid('param');
        const input = context.req.valid('json');
        const actor = await actorOf(context);
        return context.json({
          data: await translate(() => service().saveRole(actor, key, input)),
        });
      },
    );

    router.delete(
      '/erp/permissions/roles/:key',
      requires({ resource: ROLES, action: 'delete' }),
      describeRoute({
        tags: ['Permissions'],
        summary: 'Delete a role, or remove all its assignments and delete it',
        description:
          'Refused with `ROLE_IN_USE` while anyone, any unit or every head or deputy holds it. With `removeAssignments=true` (which also needs the Roles assign permission) every assignment is revoked, each on the trail, and the role deleted, in one transaction; list them first with `GET .../assignments`.',
        operationId: 'deleteErpRole',
        responses: { '204': emptyResponse('Deleted.'), ...errors },
      }),
      apiValidator('param', KeyParams),
      apiValidator('query', DeleteRoleQuery),
      async (context) => {
        const { key } = context.req.valid('param');
        const removeAssignments =
          context.req.valid('query').removeAssignments === 'true';
        if (removeAssignments)
          await authzOf(context).require({ resource: ROLES, action: 'assign' });
        const actor = await actorOf(context);
        await translate(() =>
          service().deleteRole(actor, key, { removeAssignments }),
        );
        return context.body(null, 204);
      },
    );

    router.get(
      '/erp/permissions/roles/:key/assignments',
      requires({ resource: ROLES, action: 'read' }),
      describeRoute({
        tags: ['Permissions'],
        summary:
          'People, units and positions holding a role, and who receives it',
        operationId: 'getErpRoleAssignments',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('param', KeyParams),
      async (context) => {
        const { key } = context.req.valid('param');
        return context.json({
          data: await translate(() => service().assignments(key)),
        });
      },
    );

    router.put(
      '/erp/permissions/roles/:key/assignments',
      requires({ resource: ROLES, action: 'assign' }),
      describeRoute({
        tags: ['Permissions'],
        summary: 'Replace the people, units and positions holding a role',
        operationId: 'setErpRoleAssignments',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('param', KeyParams),
      apiValidator('json', Assignments),
      async (context) => {
        const { key } = context.req.valid('param');
        const input = context.req.valid('json');
        const actor = await actorOf(context);
        return context.json({
          data: await translate(() =>
            service().setAssignments(actor, key, input),
          ),
        });
      },
    );

    router.get(
      '/erp/permissions/compare',
      requires({ resource: ROLES, action: 'read' }),
      describeRoute({
        tags: ['Permissions'],
        summary: 'Roles as matrices, for comparing roles',
        description:
          'Every visible role, or with `keys` (comma-separated) only those, 2 to 4 of them.',
        operationId: 'compareErpRoles',
        responses: { '200': dataResponse(z.array(Any)), ...errors },
      }),
      apiValidator('query', CompareQuery),
      async (context) =>
        context.json({
          data: await service().compare(context.req.valid('query').keys),
        }),
    );

    // Giving roles to people is one relation edited from both sides (access-redesign.md, "Mỗi quan hệ có một chỗ
    // chính"): the Roles assign permission or the Users plugin's `assign-role` on `user:*` is enough.
    const assignsPeople = [
      { resource: ROLES, action: 'assign' },
      { resource: USERS, action: 'assign-role' },
    ] as const;

    router.post(
      '/erp/permissions/roles/:key/users',
      requiresAny(...assignsPeople),
      describeRoute({
        tags: ['Permissions'],
        summary:
          'Give a role to many people, take it from them, or change the units it is held at',
        description:
          'Up to 500 in each list. An item of `add` is a user id, or `{userId, units}`: `units` (at most 50, empty for every unit) sets the units the role is held at ("tại đơn vị"), also for someone who already holds it; a plain id keeps what a holder has and gives a newcomer every unit. Units and positions holding the role stay. Each person added, removed or whose units change leaves one trail row naming them, in their history and the role\'s. Naturally idempotent: it sets a state, so no `Idempotency-Key`. 403 `ROLE_PROTECTED` when the role skips every check and the caller is not a system administrator; 400 `UNITS_NOT_ALLOWED` for units on such a role; 400 `UNIT_NOT_FOUND`, 404 `USER_NOT_FOUND`. Needs the Roles assign permission or `user:*` assign-role.',
        operationId: 'changeErpRoleUsers',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('param', KeyParams),
      apiValidator('json', UserRolesChange),
      async (context) => {
        const { key } = context.req.valid('param');
        const actor = await actorOf(context);
        return context.json({
          data: await translate(() =>
            service().changeUserRoles(actor, key, context.req.valid('json')),
          ),
        });
      },
    );

    const UserRoleUnitsSchema = z.object({
      role: z.string(),
      userId: z.string(),
      assigned: z.boolean(),
      units: z.array(
        z.object({ id: z.string(), title: z.string(), active: z.boolean() }),
      ),
    });

    router.get(
      '/erp/permissions/roles/:key/users/:userId',
      requiresAny(
        { resource: ROLES, action: 'read' },
        { resource: USERS, action: 'read' },
      ),
      describeRoute({
        tags: ['Permissions'],
        summary:
          'Whether a person holds a role directly, and the units it is held at',
        description:
          '`units` empty means every unit (or not assigned). Needs the Roles view permission or `user:*` read.',
        operationId: 'getErpRoleUserUnits',
        responses: { '200': dataResponse(UserRoleUnitsSchema), ...errors },
      }),
      apiValidator('param', RoleUserParams),
      async (context) => {
        const { key, userId } = context.req.valid('param');
        return context.json({
          data: await translate(() => service().userRoleUnits(key, userId)),
        });
      },
    );

    router.put(
      '/erp/permissions/roles/:key/users/:userId',
      requiresAny(...assignsPeople),
      describeRoute({
        tags: ['Permissions'],
        summary:
          'Give a role to one person at these units, or change the units of one they hold',
        description:
          '`units` (at most 50) empty means every unit. Sets a state, so idempotent without `Idempotency-Key`; one trail row on the person when something changed (`permission.assign`, with `units` or `units: {from, to}`). Same refusals as `POST .../users`.',
        operationId: 'setErpRoleUserUnits',
        responses: { '200': dataResponse(UserRoleUnitsSchema), ...errors },
      }),
      apiValidator('param', RoleUserParams),
      apiValidator('json', RoleUserUnits),
      async (context) => {
        const { key, userId } = context.req.valid('param');
        const { units } = context.req.valid('json');
        const actor = await actorOf(context);
        return context.json({
          data: await translate(() =>
            service().setUserRoleUnits(actor, key, userId, units),
          ),
        });
      },
    );

    router.delete(
      '/erp/permissions/roles/:key/users/:userId',
      requiresAny(...assignsPeople),
      describeRoute({
        tags: ['Permissions'],
        summary: 'Take a role given directly to one person',
        description:
          'Its units go with it. Idempotent: a person who does not hold it directly answers the same shape with `assigned: false`. A role reaching them through a unit, a position or every signed-in person stays.',
        operationId: 'removeErpRoleUser',
        responses: { '200': dataResponse(UserRoleUnitsSchema), ...errors },
      }),
      apiValidator('param', RoleUserParams),
      async (context) => {
        const { key, userId } = context.req.valid('param');
        const actor = await actorOf(context);
        return context.json({
          data: await translate(() =>
            service().removeUserRole(actor, key, userId),
          ),
        });
      },
    );

    router.get(
      '/erp/permissions/roles/:key/recipients',
      requires({ resource: ROLES, action: 'read' }),
      describeRoute({
        tags: ['Permissions'],
        summary: 'Who actually receives a role, one row per person, paged',
        description:
          '"Ai thực sự nhận": each enabled person once, with every way they receive it in `via` (`direct` with `units` when held at units, `unit`, `head` and `deputy` with the units they hold, `everyone`), by name. `search` ignores accents and case. `total` is the number of people receiving the role.',
        operationId: 'listErpRoleRecipients',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('param', KeyParams),
      apiValidator('query', RecipientsQuery),
      async (context) => {
        const { key } = context.req.valid('param');
        return context.json({
          data: await translate(() =>
            service().recipients(key, context.req.valid('query')),
          ),
        });
      },
    );

    const EveryoneSchema = z.object({
      enabled: z.boolean(),
      recipientCount: z.number(),
      editable: z.boolean(),
    });

    router.get(
      '/erp/permissions/roles/:key/everyone',
      requires({ resource: ROLES, action: 'read' }),
      describeRoute({
        tags: ['Permissions'],
        summary: 'Whether every signed-in person receives a role',
        description:
          '`recipientCount` is the number of enabled accounts, who receive it while it is on. `editable` is true only for a system administrator, on a role that does not skip every check.',
        operationId: 'getErpRoleEveryone',
        responses: { '200': dataResponse(EveryoneSchema), ...errors },
      }),
      apiValidator('param', KeyParams),
      async (context) => {
        const { key } = context.req.valid('param');
        const actor = await actorOf(context);
        return context.json({
          data: await translate(() => service().everyone(actor, key)),
        });
      },
    );

    router.put(
      '/erp/permissions/roles/:key/everyone',
      requires({ resource: ROLES, action: 'assign' }),
      describeRoute({
        tags: ['Permissions'],
        summary: 'Give a role to every signed-in person, or take it back',
        description:
          'Only a system administrator (403 `ROLE_PROTECTED` for anyone else, and for a role that skips every check). Sets a state, so idempotent without `Idempotency-Key`; one trail row on the role when it changes.',
        operationId: 'setErpRoleEveryone',
        responses: { '200': dataResponse(EveryoneSchema), ...errors },
      }),
      apiValidator('param', KeyParams),
      apiValidator('json', EveryoneInput),
      async (context) => {
        const { key } = context.req.valid('param');
        const { enabled } = context.req.valid('json');
        const actor = await actorOf(context);
        return context.json({
          data: await translate(() =>
            service().setEveryone(actor, key, enabled),
          ),
        });
      },
    );

    router.get(
      '/erp/permissions/units',
      requires({ resource: ROLES, action: 'read' }),
      describeRoute({
        tags: ['Permissions'],
        summary: 'Effective units with their path, to assign a role to',
        operationId: 'listErpPermissionUnits',
        responses: { '200': dataResponse(z.array(Any)), ...errors },
      }),
      async (context) => context.json({ data: await service().units() }),
    );

    // "Vai trò nhận qua đơn vị này" on a unit's Tổng quan (access-redesign.md): reading needs only the Organisation
    // view. Giving a unit a role now happens in Vai trò › Người nhận; the two writes below stay, with their old
    // permission (Organisation view and `user:*` assign-role), only while the Tổ chức page's Roles tab
    // (client/pages/settings/organization/unit-roles.tsx) still calls them: remove them with it.
    const unitRoleChecks = [
      { resource: ORG, action: 'read' },
      { resource: USERS, action: 'assign-role' },
    ] as const;
    const UnitRoleSchema = z.object({
      key: z.string(),
      title: z.unknown(),
      tone: z.string().nullable(),
    });
    const UnitRolesSchema = z.object({
      held: z.array(UnitRoleSchema.extend({ everyone: z.boolean() })),
      assignable: z.array(UnitRoleSchema),
    });

    router.get(
      '/erp/permissions/units/:unitId/roles',
      requires({ resource: ORG, action: 'read' }),
      describeRoute({
        tags: ['Permissions'],
        summary: 'Roles a unit holds, and roles it may be given',
        description:
          "Its members and the members of every unit below receive them. A role every signed-in person holds is `everyone: true`. Requires `settings:org.units` read. `assignable` (roles that do not skip authorization and the unit does not hold) is filled only for a caller who also holds the Users plugin's `user:*` assign-role, and is empty otherwise.",
        operationId: 'getErpUnitRoles',
        responses: { '200': dataResponse(UnitRolesSchema), ...errors },
      }),
      apiValidator('param', UnitRoleParams.pick({ unitId: true })),
      async (context) => {
        const { unitId } = context.req.valid('param');
        const canAssign = await authzOf(context)
          .can({ resource: USERS, action: 'assign-role' })
          .catch(() => false);
        return context.json({
          data: await translate(() => service().unitRoles(unitId, canAssign)),
        });
      },
    );

    for (const [method, held] of [
      ['put', true],
      ['delete', false],
    ] as const)
      router[method](
        '/erp/permissions/units/:unitId/roles/:key',
        requires(...unitRoleChecks),
        describeRoute({
          tags: ['Permissions'],
          summary: held ? 'Give a unit a role' : 'Take a role from a unit',
          description: `${
            held
              ? 'Idempotent. 403 `ROLE_PROTECTED` for a role that skips authorization.'
              : 'Idempotent; a role every signed-in person holds stays.'
          } One trail row on the role, linked to the unit. Requires \`settings:org.units\` read and \`user:*\` assign-role. Deprecated: giving a unit a role belongs to Vai trò › Người nhận (\`PUT /erp/permissions/roles/:key/assignments\`); kept only while the old Roles tab of Tổ chức calls it.`,
          operationId: held ? 'assignErpUnitRole' : 'revokeErpUnitRole',
          responses: { '200': dataResponse(UnitRolesSchema), ...errors },
        }),
        apiValidator('param', UnitRoleParams),
        async (context) => {
          const { unitId, key } = context.req.valid('param');
          const actor = await actorOf(context);
          return context.json({
            data: await translate(() =>
              service().changeUnitRole(actor, unitId, key, held),
            ),
          });
        },
      );

    router.get(
      '/erp/permissions/userOptions',
      requires({ resource: ROLES, action: 'assign' }),
      describeRoute({
        tags: ['Permissions'],
        summary: 'Enabled people to assign a role to',
        description:
          'Twenty per page, by name. Requires the Roles assign permission, not the Users permission.',
        operationId: 'listErpPermissionUserOptions',
        responses: { '200': dataResponse(z.array(Any)), ...errors },
      }),
      apiValidator(
        'query',
        z
          .object({
            search: z.string().max(100).optional(),
            page: z.coerce.number().int().min(1).max(10_000).optional(),
          })
          .strict(),
      ),
      async (context) => {
        const { search, page = 1 } = context.req.valid('query');
        const result = await service().listUsers({
          search: search?.trim() || undefined,
          page,
          pageSize: 20,
        });
        return context.json({
          data: result.items
            .filter((user) => !user.disabled)
            .map((user) => ({
              id: user.id,
              name: user.name,
              email: user.email,
            })),
          meta: { total: result.total, page, pageSize: 20 },
        });
      },
    );

    router.get(
      '/erp/permissions/users',
      requires({ resource: USERS, action: 'read' }),
      describeRoute({
        tags: ['Permissions'],
        summary: 'People with primary unit, position and roles',
        operationId: 'listErpPermissionUsers',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('query', UsersQuery),
      async (context) => {
        const query = context.req.valid('query');
        return context.json({
          data: await translate(() => service().listUsers(query)),
        });
      },
    );

    router.get(
      '/erp/permissions/users/:userId/effective',
      requires(
        { resource: USERS, action: 'read' },
        { resource: ROLES, action: 'read' },
      ),
      describeRoute({
        tags: ['Permissions'],
        summary:
          "A person's roles with how each is held, and what they add up to",
        operationId: 'getEffectivePermissions',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('param', UserParams),
      async (context) => {
        const { userId } = context.req.valid('param');
        return context.json({
          data: await translate(() => service().effective(userId)),
        });
      },
    );

    router.get(
      '/erp/permissions/users/:userId/check',
      requires(
        { resource: USERS, action: 'read' },
        { resource: ROLES, action: 'read' },
      ),
      describeRoute({
        tags: ['Permissions'],
        summary: 'Whether a person can view and edit one document, and why',
        operationId: 'checkDocumentAccess',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('param', UserParams),
      apiValidator('query', CheckQuery),
      async (context) => {
        const { userId } = context.req.valid('param');
        const { number, type } = context.req.valid('query');
        return context.json({
          data: await translate(() => service().check(userId, number, type)),
        });
      },
    );

    router.get(
      '/erp/permissions/log',
      describeRoute({
        tags: ['Permissions'],
        summary: 'The permission trail, newest first',
        description:
          'The whole trail needs `settings:erp.permissionLog` read. One role (`role`) is also readable with the Roles view permission, one person (`userId`) with the Users view permission.',
        operationId: 'listPermissionLog',
        responses: { '200': dataResponse(z.array(Any)), ...errors },
      }),
      apiValidator('query', LogQuery),
      async (context, next) => {
        const query = context.req.valid('query');
        const checks: {
          resource: { type: string; id: string };
          action: string;
        }[] = [{ resource: LOG, action: 'read' }];
        if (query.role && !query.userId)
          checks.push({ resource: ROLES, action: 'read' });
        if (query.userId && !query.role)
          checks.push({ resource: USERS, action: 'read' });
        return requiresAny(...checks)(context, next);
      },
      async (context) => {
        const query = context.req.valid('query');
        const page = await service().log({
          ...query,
          from: query.from ? new Date(query.from) : undefined,
          to: query.to ? new Date(query.to) : undefined,
          limit: query.pageSize,
        });
        return context.json({
          data: page.data,
          meta: { nextCursor: page.nextCursor },
        });
      },
    );

    return router;
  });

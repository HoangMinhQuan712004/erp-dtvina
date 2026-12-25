import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationOptions,
  authorizationToken,
  grantableAuthorizationOptions,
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

import { isResourceClosed, visibleAdminOptions } from '../features/authz.js';
import { featuresServiceToken } from '../features/service.js';
import { approvalServiceToken } from '../approval/service.js';
import { documentRegistryToken } from '../documents/registry.js';
import { hiddenFromRoleTable } from '../features/subsystem.js';
import { DOCUMENT_IDENTITY_TONES } from '../documents/tone.js';
import {
  LEVEL_SUBSYSTEMS,
  LEVELS,
  MONEY_SIDES,
} from '../permissions/levels.js';
import { ITEM_KEYS, ITEM_LEVELS } from '../permissions/role-items.js';
import { RECEIVE_MODES } from '../assignment/receivers.js';
import { assignmentServiceToken } from '../assignment/service.js';
import { translate as translateWork } from './assignment.js';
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
  ROLE_NAME_EXISTS: 'ALREADY_EXISTS',
  ROLE_CONFLICT: 'ABORTED',
  ROLE_IN_USE: 'FAILED_PRECONDITION',
  ROLE_PROTECTED: 'PERMISSION_DENIED',
  UNITS_NOT_ALLOWED: 'INVALID_ARGUMENT',
  NOT_ASSIGNED: 'NOT_FOUND',
  ASSIGNMENTS_CHANGED: 'ABORTED',
  PROTECTED_ACCOUNT: 'PERMISSION_DENIED',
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
const UnitParams = z.object({ unitId: z.string().min(1).max(64) }).strict();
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
    /** Only people who receive the role this way (the Recipients tab's filter, roles-page-ui.md mục 5). */
    via: z.enum(['direct', 'unit', 'position', 'everyone']).optional(),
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
const SubsystemLevelInput = z
  .object({
    level: z.enum(LEVELS),
    scope: scope.nullable(),
    sides: z.array(z.enum(MONEY_SIDES)).max(2).optional(),
    /** Money: each side's level when they differ; `level` is then the higher of the two. */
    sideLevels: z.partialRecord(z.enum(MONEY_SIDES), z.enum(LEVELS)).optional(),
  })
  .strict();
const SaveRoleLevels = z
  .object({
    expectedRevision: z.string().min(1).max(64),
    prices: z.object({ sell: z.boolean(), buy: z.boolean() }).strict().optional(),
    subsystems: z
      .partialRecord(z.enum(LEVEL_SUBSYSTEMS), SubsystemLevelInput)
      .optional(),
    /** "Từng loại": types set by themselves, after the levels; `paymentEntry:collect` and `:pay` are a payment. */
    types: z
      .record(
        z.string().min(1).max(80),
        z
          .object({
            actions: z.array(z.string().min(1).max(64)).max(32),
            scope: scope.optional(),
          })
          .strict(),
      )
      .optional(),
    /** "Cài đặt hệ thống": each row named is set to its level (role-items.ts). */
    items: z.partialRecord(z.enum(ITEM_KEYS), z.enum(ITEM_LEVELS)).optional(),
    /** "Nhận việc": the modules switched on or off for this role, saved with the levels. */
    receivers: z
      .array(
        z
          .object({
            type: z.string().min(1).max(64),
            on: z.boolean(),
            mode: z.enum(RECEIVE_MODES).optional(),
            assigneeId: z.string().min(1).max(64).nullish(),
            version: z.number().int().min(0),
          })
          .strict(),
      )
      .max(100)
      .optional(),
  })
  .strict();
// Each field left out keeps what the role has (a tab never writes back what it read earlier).
const Assignments = z
  .object({
    users: z.array(z.string().min(1).max(64)).max(5000).optional(),
    units: z.array(z.string().min(1).max(64)).max(1000).optional(),
    heads: z.boolean().optional(),
    deputies: z.boolean().optional(),
    expectedRevision: z.string().min(1).max(64).optional(),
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
    /** "Loại" of the trail (roles-page-ui.md mục 5): who receives a role, a role's edit, a role created or deleted. */
    kind: z.enum(['recipients', 'roleUpdate', 'roleLifecycle']).optional(),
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

const switchedOff = () =>
  new ApiError({
    status: 'NOT_FOUND',
    reason: 'FEATURE_OFF',
    domain: 'features',
    message: 'There is nothing here: this part is switched off.',
  });

type OptionsHost = Parameters<typeof authorizationOptions>[0];

/**
 * The plugin's catalogue (`authorizationOptions`) without the cost it carries. CPU profile on PostgreSQL (owner
 * 2026-12-13): of its 3.4 to 4.4 s, 3.4 s is `structuredClone`. `compositeResources.list()` copies every composite
 * resource deeply on each call, and the plugin calls it once for each of the ~190 items and again for each of their
 * actions, so the one list is copied hundreds of times; `database.describe()` of the 81 collections is the small
 * remainder. The host handed to it here answers `compositeResources.list()` from one copy, made per build, and, for the
 * administration items, an empty collection list, so nothing is described and 245 KB is sent instead of 495 KB. The
 * answer is the same as the plugin's route. What it reads is registered at start-up and changes only with a
 * deployment, so every process builds each once and keeps it (architecture.md: a pure function of the code, the same
 * in each process).
 */
function quickHost(
  host: OptionsHost,
  describeCollections: boolean,
): OptionsHost {
  const composites = host.compositeResources;
  const copy = composites.list();
  const compositeResources = new Proxy({} as typeof composites, {
    get(_target, property) {
      if (property === 'list') return () => copy;
      const value: unknown = Reflect.get(composites, property);
      return typeof value === 'function'
        ? (value as (...args: unknown[]) => unknown).bind(composites)
        : value;
    },
  });
  // An empty target: the host's own properties are frozen, and a proxy may not answer differently for those.
  return new Proxy({} as OptionsHost, {
    get(_target, property) {
      if (property === 'compositeResources') return compositeResources;
      if (property === 'database' && !describeCollections)
        return { collections: { list: () => [] } };
      const value: unknown = Reflect.get(host, property);
      return typeof value === 'function'
        ? (value as (...args: unknown[]) => unknown).bind(host)
        : value;
    },
  });
}

let adminItemsRead: Promise<unknown> | undefined;
/** The catalogue without collections, for the Vai trò page. */
function adminItemsOptions(host: OptionsHost): Promise<unknown> {
  adminItemsRead ??= authorizationOptions(quickHost(host, false)).catch(
    (error: unknown) => {
      adminItemsRead = undefined;
      throw error;
    },
  );
  return adminItemsRead;
}

let fullRead: Promise<unknown> | undefined;
/** The whole catalogue, collections included, for what a person may give a key. */
function fullOptions(host: OptionsHost): Promise<unknown> {
  fullRead ??= authorizationOptions(quickHost(host, true)).catch(
    (error: unknown) => {
      fullRead = undefined;
      throw error;
    },
  );
  return fullRead;
}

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
    const features = () => app.container.resolve(featuresServiceToken);
    /** A role as answered: no level reads the types of a switched-off part. */
    const roleDetail = async (key: string) => {
      const off = await features().closed();
      return service().getRole(key, off.types, off.permissions);
    };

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
      async (context) => {
        const catalog = service().catalog();
        const off = await features().closed();
        return context.json({
          data: {
            ...catalog,
            types: catalog.types.filter(
              (type) =>
                !off.types.has(type.key) && !hiddenFromRoleTable(type.key, off),
            ),
          },
        });
      },
    );

    router.get(
      '/erp/permissions/adminItems',
      requires({ resource: ROLES, action: 'read' }),
      describeRoute({
        tags: ['Permissions'],
        summary:
          'The administration items a role can hold, without describing any collection',
        operationId: 'getPermissionAdminItems',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      async (context) =>
        context.json({
          data: visibleAdminOptions(
            await adminItemsOptions(authz),
            await features().closed(),
          ),
        }),
    );

    // What the caller may give an API key: the plugin's route describes every collection on each call (3.4 s on
    // PostgreSQL); here the full catalogue is built once per process and only the caller's share is cut from it.
    router.get(
      '/erp/permissions/grantableOptions',
      describeRoute({
        tags: ['Permissions'],
        summary:
          'What I may give a credential, from a catalogue kept per process',
        operationId: 'getPermissionGrantableOptions',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      async (context) => {
        const [options, snapshot] = await Promise.all([
          fullOptions(authz),
          authzOf(context).snapshot(),
        ]);
        return context.json({
          data: grantableAuthorizationOptions(
            visibleAdminOptions(
              options,
              await features().closed(),
            ) as Parameters<typeof grantableAuthorizationOptions>[0],
            snapshot,
          ),
        });
      },
    );

    // Signed in is enough (router.use above): the same names stand in every approval's progress. A settings or catalog form has fields
    // that name a role, and whoever may edit that form need not hold "Vai trò".
    router.get(
      '/erp/permissions/roleNames',
      describeRoute({
        tags: ['Permissions'],
        summary: 'Key and title of every role, for fields that name a role',
        operationId: 'listErpRoleNames',
        responses: { '200': dataResponse(z.array(Any)), ...errors },
      }),
      async (context) =>
        context.json({ data: await translate(() => service().roleNames()) }),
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
        const role = await translate(async () =>
          roleDetail((await service().createRole(actor, input)).key),
        );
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
          data: await translate(() => roleDetail(key)),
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
          data: await translate(async () => {
            await service().saveRole(actor, key, input);
            return roleDetail(key);
          }),
        });
      },
    );

    router.put(
      '/erp/permissions/roles/:key/levels',
      requires({ resource: ROLES, action: 'update' }),
      describeRoute({
        tags: ['Permissions'],
        summary: 'Apply the levels of some subsystems, or the prices seen',
        description:
          'Each subsystem named is rewritten to its level (`none`, `view`, `work`, `manage`); the others keep what they have. `prices` alone changes only which prices are seen. The role detail answers `levels`, where grants that match no level read as `custom`. `receivers` (see `GET /work/receivers`) saves which modules this role receives in the same transaction. 409 ROLE_CONFLICT when `expectedRevision` is not the stored revision.',
        operationId: 'saveErpRoleLevels',
        responses: {
          '200': dataResponse(Any),
          '409': apiErrorResponse(409),
          ...errors,
        },
      }),
      apiValidator('param', KeyParams),
      apiValidator('json', SaveRoleLevels),
      async (context) => {
        const { key } = context.req.valid('param');
        const input = context.req.valid('json');
        const actor = await actorOf(context);
        return context.json({
          data: await translateWork(() =>
            translate(async () =>
              service().applyRoleLevels(
                actor,
                key,
                input,
                await features().closed(),
                {
                  also: (tx) =>
                    app.container
                      .resolve(assignmentServiceToken)
                      .saveRoleReceiversIn(
                        tx,
                        actor.userId,
                        key,
                        input.receivers ?? [],
                      ),
                },
              ),
            ),
          ),
        });
      },
    );

    router.get(
      '/erp/permissions/roles/:key/approvals',
      requires({ resource: ROLES, action: 'read' }),
      describeRoute({
        tags: ['Permissions'],
        summary: 'The approval steps that name a role',
        description:
          'From the flows in use: each step (`step` of `steps`) of a document type whose approvers include this role. A switched-off type is left out.',
        operationId: 'listErpRoleApprovals',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('param', KeyParams),
      async (context) => {
        const { key } = context.req.valid('param');
        const off = await features().closed();
        const types = app.container
          .resolve(documentRegistryToken)
          .list()
          .filter((type) => !off.types.has(type.key));
        const flows = await app.container
          .resolve(approvalServiceToken)
          .activeDefinitions(types.map((type) => type.key));
        const found = new Map<
          string,
          { type: string; title: string; step: number; steps: number }
        >();
        for (const flow of flows) {
          const levels = flow.definition.levels ?? [];
          levels.forEach((level, index) => {
            const named = level.groups.some((group) =>
              group.sources.some(
                (source) => source.kind === 'role' && source.role === key,
              ),
            );
            if (!named) return;
            const type = types.find((entry) => entry.key === flow.type)!;
            found.set(`${flow.type}:${index}`, {
              type: flow.type,
              title: type.title,
              step: index + 1,
              steps: levels.length,
            });
          });
        }
        return context.json({ data: [...found.values()] });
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
        description:
          'Each of `users`, `units`, `heads`, `deputies` replaces that kind of holder; a field left out keeps what the role has now, so send only what the screen changed. `expectedRevision` (the `revision` of `GET …/assignments`) answers 409 `ASSIGNMENTS_CHANGED` when the holders changed since. People kept keep their "tại đơn vị" units; people removed lose them (the trail row names them); people added hold the role at every unit. 403 `ROLE_PROTECTED` for a role that skips every check unless a system administrator; 403 `PROTECTED_ACCOUNT` when adding or removing a system administrator without being one; 400 `UNIT_NOT_FOUND`, 404 `USER_NOT_FOUND`. Every holder change leaves a trail row. Sets a state, so no `Idempotency-Key`.',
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
          "Up to 500 in each list. An item of `add` is a user id, or `{userId, units}`: `units` (at most 50, empty or left out for every unit) are the units a newcomer receives the role at (\"tại đơn vị\"). Someone who already holds the role is left exactly as they are, never widened to every unit by a list read before another save, and named in the answer's `alreadyHeld`; change a holder's units with `PUT …/users/:userId`. Units and positions holding the role stay. Each person added, removed or whose units change leaves one trail row naming them, in their history and the role's. Naturally idempotent: it sets a state, so no `Idempotency-Key`. 403 `ROLE_PROTECTED` when the role skips every check and the caller is not a system administrator; 403 `PROTECTED_ACCOUNT` when a person changed is a system administrator and the caller is not (the account guard of `user:*` assign-role); 400 `UNITS_NOT_ALLOWED` for units on such a role; 400 `UNIT_NOT_FOUND`, 404 `USER_NOT_FOUND`. Needs the Roles assign permission or `user:*` assign-role.",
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
          'Its units go with it. Idempotent: a person who does not hold it directly answers the same shape with `assigned: false`. A role reaching them through a unit, a position or every signed-in person stays. Same refusals as `POST .../users` (`ROLE_PROTECTED`, `PROTECTED_ACCOUNT`).',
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
          '"Ai thực sự nhận": each enabled person once, with every way they receive it in `via` (`direct` with `units` when held at units, `unit`, `head` and `deputy` with the units they hold, `everyone`), by name. `search` ignores accents and case. `via` (`direct`, `unit`, `position` for head or deputy, `everyone`) keeps the people who receive it that way, among others. `counts` gives, after `search` and before `via`, how many people receive it in all and each way (a person counts once per way). `email` is present, and searched, only for a caller who also holds `user:*` read. `total` is the number of people on the pages, after both.',
        operationId: 'listErpRoleRecipients',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('param', KeyParams),
      apiValidator('query', RecipientsQuery),
      async (context) => {
        const { key } = context.req.valid('param');
        // Addresses only for those who may read accounts, as `GET /erp/permissions/users`: a role every signed-in
        // person receives would otherwise list every address to anyone with the Roles view.
        const withEmail = await authzOf(context)
          .can({ resource: USERS, action: 'read' })
          .catch(() => false);
        return context.json({
          data: await translate(() =>
            service().recipients(key, context.req.valid('query'), withEmail),
          ),
        });
      },
    );

    router.get(
      '/erp/permissions/roles/:key/deleteImpact',
      requires({ resource: ROLES, action: 'read' }),
      describeRoute({
        tags: ['Permissions'],
        summary:
          'Who loses a role if it is deleted, and who is left with no other role',
        description:
          '`recipientCount` is the enabled people who receive the role by any way and so lose what it grants. `onlyMemberCount` is how many of them hold no other role (a role given to every signed-in person does not count), so are left with only what everyone has. `people` lists them by name (at most 200), each with `onlyMember`.',
        operationId: 'getErpRoleDeleteImpact',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('param', KeyParams),
      async (context) => {
        const { key } = context.req.valid('param');
        return context.json({
          data: await translate(() => service().deleteImpact(key)),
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
    // view. A unit is given a role in Vai trò › Người nhận (`PUT /erp/permissions/roles/:key/assignments`); the old
    // unit-side writes were removed with the Tổ chức page's Roles tab (2026-11-23).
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
      apiValidator('param', UnitParams),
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
        const access = await translate(() => service().effective(userId));
        const off = await features().closed();
        return context.json({
          data: {
            ...access,
            documents: access.documents.filter(
              (item) => !off.types.has(item.type),
            ),
            admin: access.admin.filter(
              (item) => !isResourceClosed(off, item.resource),
            ),
          },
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
        if (type && (await features().closed()).types.has(type))
          throw switchedOff();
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
          'The whole trail needs `settings:erp.permissionLog` read. One role (`role`) is also readable with the Roles view permission, one person (`userId`) with the Users view permission. `kind` narrows to who receives a role (`recipients`: `permission.assign`, `permission.unassign`, `permission.userRoles`), a role edit (`roleUpdate`) or a role created or deleted (`roleLifecycle`).',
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

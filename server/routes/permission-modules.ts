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
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';

import { isResourceClosed } from '../features/authz.js';
import { featuresServiceToken } from '../features/service.js';
import {
  PermissionAdminError,
  permissionAdminServiceToken,
  type PermissionAdminErrorReason,
} from '../permissions/service.js';

const PATH = '/erp/permissions/moduleAccess';
const ROLES = { type: 'settings', id: 'authorization.permission-sets' };

const STATUS: Partial<
  Record<
    PermissionAdminErrorReason,
    'NOT_FOUND' | 'INVALID_ARGUMENT' | 'ABORTED' | 'PERMISSION_DENIED'
  >
> = {
  ROLE_NOT_FOUND: 'NOT_FOUND',
  MATRIX_INVALID: 'INVALID_ARGUMENT',
  ROLE_CONFLICT: 'ABORTED',
  ROLE_PROTECTED: 'PERMISSION_DENIED',
};

/** The service's refusals as API errors; a conflict names every role saved meanwhile in `metadata.roles`. */
async function translate<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof PermissionAdminError) {
      const roles = (error as { roles?: unknown }).roles;
      throw new ApiError({
        status: STATUS[error.reason] ?? 'FAILED_PRECONDITION',
        reason: error.reason,
        domain: 'permissions',
        message: error.message,
        ...(Array.isArray(roles) ? { metadata: { roles } } : {}),
        ...(error.field
          ? {
              fieldViolations: [
                { field: error.field, description: error.message },
              ],
            }
          : {}),
      });
    }
    throw error;
  }
}

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

/** Permission runs ahead of the validators, so a caller without it learns nothing about the input. */
const requires = (action: 'read' | 'update') =>
  createMiddleware(async (context, next) => {
    await authzOf(context).require({ resource: ROLES, action });
    await next();
  });

const typeKey = z.string().min(1).max(48);
const resourceRef = z
  .object({
    type: z.string().min(1).max(64),
    id: z.string().min(1).max(120),
  })
  .strict();
const ModuleQuery = z
  .object({
    type: typeKey.optional(),
    resourceType: z.string().min(1).max(64).optional(),
    resourceId: z.string().min(1).max(120).optional(),
  })
  .strict()
  .refine(
    (value) =>
      Boolean(value.type) !== Boolean(value.resourceType && value.resourceId),
    { message: 'Name a document type, or a resource type and id.' },
  );
const TypeAccess = z
  .object({
    actions: z.array(z.string().min(1).max(80)).max(64),
    scope: z.enum(['erp.all', 'erp.unit', 'erp.personal']).nullable(),
    groups: z.record(z.string().max(48), z.enum(['view', 'edit'])),
  })
  .strict();
// `listed`: the actions the client shows for this item. When given, only those are replaced and every other action
// the role holds on the resource (another plugin's) stays, even one added after the client loaded the role.
const AdminAccess = z
  .object({
    actions: z.array(z.string().min(1).max(64)).max(32),
    listed: z.array(z.string().min(1).max(64)).max(32).optional(),
  })
  .strict();
const change = <T extends z.ZodType>(access: T) =>
  z
    .object({
      role: z.string().min(1).max(120),
      expectedRevision: z.string().min(1).max(64),
      access,
    })
    .strict();
const distinctRoles = (changes: readonly { role: string }[]) =>
  new Set(changes.map((item) => item.role)).size === changes.length;
const SaveModuleAccess = z.union([
  z
    .object({
      type: typeKey,
      changes: z.array(change(TypeAccess)).min(1).max(200),
    })
    .strict()
    .refine((value) => distinctRoles(value.changes), {
      message: 'Each role at most once.',
      path: ['changes'],
    }),
  z
    .object({
      resource: resourceRef,
      changes: z.array(change(AdminAccess)).min(1).max(200),
    })
    .strict()
    .refine((value) => distinctRoles(value.changes), {
      message: 'Each role at most once.',
      path: ['changes'],
    }),
]);

const ModuleAccessView = z.object({
  module: z.record(z.string(), z.unknown()),
  roles: z.array(
    z.object({
      key: z.string(),
      title: z.unknown(),
      tone: z.string().nullable(),
      revision: z.string().nullable(),
      recipientCount: z.number(),
      unrestricted: z.boolean(),
      editable: z.boolean(),
      access: z.record(z.string(), z.unknown()),
    }),
  ),
});
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '500': apiErrorResponse(500),
};

/**
 * `/api/erp/permissions/moduleAccess`: one module on every role, the "Theo module" view of the Roles page
 * (docs/design/roles-page-ui.md, mục 7). Reading one role at a time would cost a request per role, and saving a whole
 * matrix per role would send every other module back; this reads and writes the one module only.
 */
export const permissionModuleRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const service = () => app.container.resolve(permissionAdminServiceToken);
    const closed = () => app.container.resolve(featuresServiceToken).closed();
    /** A module of something switched off is not there; its grants stay as they are. */
    const assertOpen = async (module: string | { type: string; id: string }) => {
      const off = await closed();
      if (
        typeof module === 'string'
          ? off.types.has(module)
          : isResourceClosed(off, module)
      )
        throw new ApiError({
          status: 'NOT_FOUND',
          reason: 'FEATURE_OFF',
          domain: 'features',
          message: 'There is nothing here: this part is switched off.',
        });
    };
    const openHolders = async <T>(holders: Record<string, T>) => {
      const off = await closed();
      return Object.fromEntries(
        Object.entries(holders).filter(([key]) => {
          const [kind, type, id] = key.split(':');
          return kind === 'doc'
            ? !off.types.has(type)
            : !isResourceClosed(off, { type, id });
        }),
      );
    };

    router.use(PATH, auth.required(), authz.middleware());

    router.use(`${PATH}/holders`, auth.required(), authz.middleware());
    router.get(
      `${PATH}/holders`,
      requires('read'),
      describeRoute({
        tags: ['Permissions'],
        summary: 'Which roles hold each module, and how many people receive it',
        description:
          'The module list of "Theo module". `data` maps a module key (`doc:<type>` or `admin:<resource type>:<id>`) to the keys of the roles that hold any action on it and the number of enabled people who receive at least one of them. Roles that skip every check are left out; a module nobody holds is absent.',
        operationId: 'getPermissionModuleHolders',
        responses: {
          '200': dataResponse(
            z.record(
              z.string(),
              z.object({ roles: z.array(z.string()), people: z.number() }),
            ),
          ),
          ...errors,
        },
      }),
      async (context) =>
        context.json({
          data: await openHolders(
            await translate(() => service().moduleHolders()),
          ),
        }),
    );

    router.get(
      PATH,
      requires('read'),
      describeRoute({
        tags: ['Permissions'],
        summary: 'One module on every role',
        description:
          'Name a document type or catalog with `type`, or an administration resource with `resourceType` and `resourceId`. Each role carries its revision for `PUT`, its recipient count, whether it is unrestricted, whether it can be edited, and `access`: the actions, scope and information groups of the type, or `{ actions }` of the resource.',
        operationId: 'getPermissionModuleAccess',
        responses: { '200': dataResponse(ModuleAccessView), ...errors },
      }),
      apiValidator('query', ModuleQuery),
      async (context) => {
        const query = context.req.valid('query');
        await assertOpen(
          query.type ?? {
            type: query.resourceType!,
            id: query.resourceId!,
          },
        );
        const module = query.type
          ? { type: query.type }
          : { resource: { type: query.resourceType!, id: query.resourceId! } };
        return context.json({
          data: await translate(() => service().moduleAccess(module)),
        });
      },
    );

    router.put(
      PATH,
      requires('update'),
      describeRoute({
        tags: ['Permissions'],
        summary: 'Save one module on several roles',
        description:
          'One transaction for at most 200 roles. Only that module changes on each role; every other grant stays. A role saved since its `expectedRevision` answers 409 `ROLE_CONFLICT` with every such role in `metadata.roles`, and nothing is written. A protected or unrestricted role answers 403 `ROLE_PROTECTED`; access that breaks the matrix rules answers 400 `MATRIX_INVALID`. Each changed role gets a `permission.roleUpdate` trail row.',
        operationId: 'savePermissionModuleAccess',
        responses: {
          '200': dataResponse(ModuleAccessView),
          '409': apiErrorResponse(409),
          ...errors,
        },
      }),
      apiValidator('json', SaveModuleAccess),
      async (context) => {
        const input = context.req.valid('json');
        await assertOpen('type' in input ? input.type : input.resource);
        const access = authzOf(context);
        const actor = {
          userId: access.identity.principal.id,
          unrestricted: Boolean((await access.snapshot()).unrestricted),
        };
        const module =
          'type' in input ? { type: input.type } : { resource: input.resource };
        return context.json({
          data: await translate(() =>
            service().saveModuleAccess(actor, module, input.changes),
          ),
        });
      },
    );

    return router;
  });

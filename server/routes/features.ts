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

import { FEATURE_KEYS } from '../features/manifest.js';
import { FeatureError, featuresServiceToken } from '../features/service.js';
import { FEATURE_SETTINGS } from '../providers/features.js';

const tags = ['Features'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
};

const Key = z.enum(FEATURE_KEYS);
const Named = z.object({ id: z.string(), name: z.string() });
const ItemGroupPreview = z.object({
  defaultGroup: Named.nullable(),
  items: z.number(),
  otherGroupItems: z.number(),
  groups: z.number(),
  withSettings: z.array(
    Named.extend({
      items: z.number(),
      settings: z.array(z.object({ field: z.string(), value: z.string() })),
    }),
  ),
});
const Blocker = z.object({
  code: z.string(),
  count: z.number().optional(),
  date: z.string().optional(),
});
const SettingsView = z.object({
  version: z.number(),
  items: z.array(
    z.object({
      key: Key,
      kind: z.enum(['subsystem', 'item']),
      parent: Key.nullable(),
      needs: z.array(Key),
      enabled: z.boolean(),
      lockedByCeiling: z.boolean(),
      offBecause: z.enum(['ceiling', 'toggle', 'requirement']).nullable(),
      alsoTurnsOff: z.array(Key),
      blockers: z.array(Blocker),
      turnsBackOnWith: z.array(Key),
      documents: z
        .object({ count: z.number(), lastAt: z.string().nullable() })
        .nullable(),
      itemGroups: z
        .object({
          groups: z.number(),
          items: z.number(),
          defaultGroup: Named.nullable(),
        })
        .nullable(),
      stockVouchersPosted: z.number().nullable(),
    }),
  ),
});
const SaveInput = z
  .object({
    version: z.number().int().min(0),
    // Checked by the service, so an unknown key is named in the answer.
    disabled: z.array(z.string().min(1).max(64)).max(64),
    alsoEnable: z.array(z.string().min(1).max(64)).max(64).optional(),
    itemGroupDefault: z.string().min(1).max(64).optional(),
  })
  .strict();

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

const allowed = (action: 'read' | 'update') =>
  createMiddleware(async (context, next) => {
    if (
      !(await authzOf(context).can({
        resource: { type: 'settings', id: FEATURE_SETTINGS.id },
        action,
      }))
    )
      throw new ApiError({
        status: 'PERMISSION_DENIED',
        reason: 'FEATURES_FORBIDDEN',
        domain: 'features',
        message: `Needs ${FEATURE_SETTINGS.id} ${action}.`,
      });
    await next();
  });

/**
 * `/api/features`: the keys switched off, for any signed-in person (the menus need them), and `/api/features/settings`:
 * the screen that switches them (`erp.features`). Mounting authenticates nothing: each path installs its own checks.
 */
export const featureRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const features = () => app.container.resolve(featuresServiceToken);

    router.use('/features', auth.required());
    router.use('/features/*', auth.required(), authz.middleware());

    router.get(
      '/features',
      describeRoute({
        tags,
        summary: 'The parts switched off',
        description:
          'Keys of the parts this installation does not show: by the project or by an administrator, with those they pull along; and the fields of open types (`hiddenFields`, a child table hidden whole is `*`) and of settings groups (`hiddenSettings`) to hide with them. Any signed-in person may read it.',
        operationId: 'getDisabledFeatures',
        responses: {
          '200': dataResponse(
            z.object({
              disabled: z.array(Key),
              hiddenFields: z.record(
                z.string(),
                z.object({
                  fields: z.array(z.string()),
                  lines: z.record(
                    z.string(),
                    z.union([z.array(z.string()), z.literal('*')]),
                  ),
                }),
              ),
              hiddenSettings: z.record(z.string(), z.array(z.string())),
            }),
          ),
          '401': apiErrorResponse(401),
        },
      }),
      async (context) => {
        const off = await features().closed();
        return context.json({
          data: {
            disabled: off.keys,
            hiddenFields: off.hiddenFields,
            hiddenSettings: off.hiddenSettings,
          },
        });
      },
    );

    router.get(
      '/features/settings',
      allowed('read'),
      describeRoute({
        tags,
        summary: 'What can be switched off, and its state',
        description: `Needs \`${FEATURE_SETTINGS.id}\` read.`,
        operationId: 'getFeatureSettings',
        responses: { '200': dataResponse(SettingsView), ...errors },
      }),
      async (context) => context.json({ data: await features().settings() }),
    );

    router.get(
      '/features/settings/itemGroup',
      allowed('read'),
      describeRoute({
        tags,
        summary: 'What switching Nhóm hàng off leaves in place',
        description: `The default group, how many items are elsewhere, and the groups with settings of their own (accounts and taxes only while Kế toán is on). Needs \`${FEATURE_SETTINGS.id}\` read.`,
        operationId: 'getFeatureItemGroupPreview',
        responses: { '200': dataResponse(ItemGroupPreview), ...errors },
      }),
      async (context) =>
        context.json({ data: await features().itemGroupPreview() }),
    );

    router.put(
      '/features/settings',
      allowed('update'),
      describeRoute({
        tags,
        summary: 'Switch parts off and on',
        description: `Replaces the administrator's list of switched-off keys. \`version\` is the one read: 409 \`FEATURES_STALE\` when saved meanwhile (which also makes a retry safe without an Idempotency-Key). 409 \`FEATURE_BLOCKED\` names in \`error.metadata.blockers\` what must be removed first; 400 \`FEATURE_UNKNOWN\` or \`FEATURE_ITEM_GROUP_INVALID\`. \`alsoEnable\`, when sent, names what may come back with a part switched on; \`itemGroupDefault\` is saved to Stock Settings with Nhóm hàng off. Keys the project switches off are ignored. Written to the audit trail. Needs \`${FEATURE_SETTINGS.id}\` update.`,
        operationId: 'updateFeatureSettings',
        responses: {
          '200': dataResponse(SettingsView),
          ...errors,
          '409': apiErrorResponse(409),
        },
      }),
      apiValidator('json', SaveInput),
      async (context) => {
        const principal = authzOf(context).identity.principal;
        if (principal.type !== 'user')
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'USER_REQUIRED',
            domain: 'features',
            message: 'Settings are changed by people.',
          });
        try {
          return context.json({
            data: await features().save(
              principal.id,
              context.req.valid('json'),
            ),
          });
        } catch (error) {
          if (!(error instanceof FeatureError)) throw error;
          const invalid =
            error.code === 'FEATURE_UNKNOWN' ||
            error.code === 'FEATURE_ITEM_GROUP_INVALID';
          throw new ApiError({
            status: invalid ? 'INVALID_ARGUMENT' : 'ABORTED',
            reason: error.code,
            domain: 'features',
            message: error.message,
            metadata: error.details,
          });
        }
      },
    );

    return router;
  });

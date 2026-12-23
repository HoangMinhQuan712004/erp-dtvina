import {
  booksOff,
  companySettingsItem,
  withoutBooks,
} from '../features/company-access.js';
import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import { webPushServiceToken } from '@nocobase/app-plugin-notification-web-push/server';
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
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';

import { assignmentServiceToken } from '../assignment/service.js';
import { AuditCursorError, auditServiceToken } from '../audit/service.js';
import { organizationServiceToken } from '../organization/service.js';
import { ORG_SETTINGS } from '../providers/organization.js';
import { NOTIFICATION_SETTINGS } from '../notification-settings/service.js';
import {
  COMPANY_LOG_OBJECT,
  LOCK_DESTINATIONS,
  STUCK_REASONS,
  USAGE_DAYS,
  USAGE_MAX_DAYS,
  USAGE_ROWS,
  lockPreview,
  pushCoverage,
  roleUsage,
  stuckFigures,
} from '../settings-figures/figures.js';
import { userDirectoryToken } from '../users/directory.js';

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

const BASE = '/erp/settingsFigures';
const ROLES = { type: 'settings', id: 'authorization.permission-sets' };
const USERS = { type: 'user', id: '*' };
const COMPANY_LOG_ROWS = 50;

const errors = {
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '500': apiErrorResponse(500),
};

const StuckSchema = z
  .object({
    documents: z.number().int().meta({
      description:
        'Documents waiting: work in a queue nobody can take plus documents whose approver is disabled, each document once.',
    }),
    units: z.number().int(),
    capped: z.boolean().meta({
      description:
        'More approval tasks of disabled approvers exist than one answer reads; the count is a floor.',
    }),
    items: z.array(
      z.object({
        unitId: z.string().nullable().meta({
          description: 'Null: the document names no unit.',
        }),
        title: z.string().nullable(),
        workItems: z.number().int(),
        approvals: z.number().int(),
        documents: z.number().int(),
        reasons: z.array(z.enum(STUCK_REASONS)),
      }),
    ),
  })
  .meta({ ref: 'SettingsStuckFigures' });

const PushSchema = z
  .object({
    people: z.number().int(),
    withDevice: z.number().int(),
    withoutDevice: z.number().int(),
    configured: z.boolean(),
  })
  .meta({ ref: 'SettingsPushCoverage' });

const CompanyLogSchema = z
  .object({
    data: z.array(
      z.object({
        id: z.string(),
        occurredAt: z.string(),
        actorId: z.string().nullable(),
        actorName: z.string().nullable(),
        action: z.string(),
        result: z.string(),
        fields: z.record(z.string(), z.unknown()).meta({
          description:
            'Field name to `{ before, after }` as the trail keeps it.',
        }),
      }),
    ),
    meta: z.object({ nextCursor: z.string().nullable() }),
  })
  .meta({ ref: 'SettingsCompanyLog' });

const LockSchema = z
  .object({
    userId: z.string(),
    name: z.string(),
    approvals: z.object({
      total: z.number().int(),
      destinations: z.array(
        z.object({
          kind: z.enum(LOCK_DESTINATIONS),
          user: z.object({ id: z.string(), name: z.string() }).nullable(),
          count: z.number().int(),
        }),
      ),
      samples: z.array(
        z.object({
          type: z.string(),
          recordId: z.string(),
          number: z.string().nullable(),
        }),
      ),
    }),
    work: z.object({
      assigned: z.number().int(),
      units: z.array(
        z.object({
          unitId: z.string(),
          title: z.string().nullable(),
          count: z.number().int(),
        }),
      ),
      /** How many items of each task, and who could be given at least one of them. */
      kinds: z.array(
        z.object({
          stepId: z.string(),
          title: z.string().nullable(),
          count: z.number().int(),
        }),
      ),
      eligible: z.array(z.object({ id: z.string(), name: z.string() })),
    }),
  })
  .meta({ ref: 'SettingsLockPreview' });

const UsageSchema = z
  .object({
    role: z.string(),
    days: z.number().int(),
    since: z.string(),
    holders: z.number().int(),
    rows: z.array(
      z.object({
        module: z.string(),
        action: z.string(),
        count: z.number().int(),
        people: z.number().int(),
        lastAt: z.string().nullable(),
      }),
    ),
    truncated: z.boolean(),
  })
  .meta({ ref: 'SettingsRoleUsage' });

const CompanyLogQuery = z
  .object({
    cursor: z.string().min(1).max(2000).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();
const LockQuery = z.object({ userId: z.string().min(1).max(64) }).strict();
const UsageQuery = z
  .object({
    role: z.string().min(1).max(120),
    days: z.coerce.number().int().min(1).max(USAGE_MAX_DAYS).optional(),
  })
  .strict();

/**
 * `/api/erp/settingsFigures/...`: the figures of System settings that only the server can count
 * (storage/ui-workflow/vong-3/cai-dat-5-man-v2/ghi-chu.md, M1 to M5). Each path has its own check, the one of the
 * module the figure belongs to: mounting authenticates nothing.
 */
export const settingsFiguresRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const database = () => app.container.resolve(databaseManagerToken);
    const people = async () =>
      (await app.container.resolve(userDirectoryToken).people()).map(
        (person) => ({
          id: person.id,
          name: person.name,
          disabled: person.disabled,
        }),
      );

    router.use(`${BASE}/*`, auth.required(), authz.middleware());
    const requires = (resource: { type: string; id: string }, action: string) =>
      createMiddleware(async (context, next) => {
        await authzOf(context).require({ resource, action });
        await next();
      });

    router.get(
      `${BASE}/stuck`,
      requires({ type: 'settings', id: ORG_SETTINGS.id }, 'read'),
      describeRoute({
        tags: ['SettingsFigures'],
        summary:
          'M1: documents stuck for want of a head or an approver, by unit',
        description:
          'Work waiting in the queue of a unit nobody enabled can take (`noReceiver`), and documents with a pending approval task of a disabled approver (`approverDisabled`), counted by unit; `noHead` marks a unit without an enabled head. A document counts once. Four statements whatever the number of units. Requires `settings:org.units` read.',
        operationId: 'settingsStuckFigures',
        responses: { '200': dataResponse(StuckSchema), ...errors },
      }),
      async (context) => {
        const data = await stuckFigures({
          connection: database().connection(),
          snapshot: await app.container
            .resolve(organizationServiceToken)
            .snapshot(),
          people: await people(),
        });
        return context.json({ data });
      },
    );

    router.get(
      `${BASE}/pushCoverage`,
      requires({ type: 'settings', id: NOTIFICATION_SETTINGS.id }, 'read'),
      describeRoute({
        tags: ['SettingsFigures'],
        summary:
          'M2: how many people have no device that receives push notices',
        description:
          'Enabled people, how many have at least one enabled device, how many have none; for the whole company, never only the caller. `configured` is false when Web Push is not set up. Requires `settings:notification` read.',
        operationId: 'settingsPushCoverage',
        responses: { '200': dataResponse(PushSchema), ...errors },
      }),
      async (context) => {
        const push = app.container.has(webPushServiceToken)
          ? app.container.resolve(webPushServiceToken)
          : undefined;
        const devices = push?.subscriptions.ready
          ? await push.subscriptions.enabled().catch(() => null)
          : null;
        return context.json({
          data: pushCoverage(
            await people(),
            devices ? devices.map((device) => device.userId) : null,
          ),
        });
      },
    );

    router.get(
      `${BASE}/companyLog`,
      createMiddleware(async (context, next) => {
        await authzOf(context).require({
          resource: { type: 'settings', id: await companySettingsItem(app) },
          action: 'read',
        });
        await next();
      }),
      describeRoute({
        tags: ['SettingsFigures'],
        summary: 'M3: the change log of the company',
        description:
          'Every save of the company information (`accounting.companyUpdate`), newest first, fifty a page by keyset: `meta.nextCursor` goes back as `cursor`. Each row names who saved it, when, and the fields it changed with their old and new values. Requires `accounting.settings` read, not the audit permission.',
        operationId: 'settingsCompanyLog',
        responses: { '200': dataResponse(CompanyLogSchema), ...errors },
      }),
      apiValidator('query', CompanyLogQuery),
      async (context) => {
        const query = context.req.valid('query');
        if (!app.container.has(auditServiceToken))
          return context.json({ data: [], meta: { nextCursor: null } });
        try {
          const page = await app.container.resolve(auditServiceToken).list(
            {
              ...COMPANY_LOG_OBJECT,
              actions: ['accounting.companyUpdate'],
              limit: query.limit ?? COMPANY_LOG_ROWS,
              ...(query.cursor ? { cursor: query.cursor } : {}),
            },
            () => true,
          );
          const off = await booksOff(app);
          return context.json({
            data: (off ? page.data.map(withoutBooks) : page.data).map(
              (row) => ({
                id: row.id,
                occurredAt: row.occurredAt,
                actorId: row.actorId,
                actorName: row.actorName,
                action: row.action,
                result: row.result,
                fields: (row.changes?.fields ?? {}),
              }),
            ),
            meta: { nextCursor: page.nextCursor },
          });
        } catch (error) {
          if (error instanceof AuditCursorError)
            throw new ApiError({
              status: 'INVALID_ARGUMENT',
              reason: 'INVALID_CURSOR',
              domain: 'settings',
              message: error.message,
              fieldViolations: [
                { field: 'cursor', description: error.message },
              ],
            });
          throw error;
        }
      },
    );

    router.get(
      `${BASE}/lockPreview`,
      requires(USERS, 'disable'),
      describeRoute({
        tags: ['SettingsFigures'],
        summary: 'M4: what locking an account does to what waits for it',
        description:
          'Read only; nothing is locked. The approval tasks waiting for the person with where each would go (`delegate`: a delegation in force; `head`: the head of their main unit, as the overdue escalation chooses; `none`: nobody, the task stays where it is), the latest five by document number, and the work assigned to them with the units whose queue it returns to. Requires `user` disable, the right to lock.',
        operationId: 'settingsLockPreview',
        responses: { '200': dataResponse(LockSchema), ...errors },
      }),
      apiValidator('query', LockQuery),
      async (context) => {
        const { userId } = context.req.valid('query');
        const everyone = await people();
        const person = everyone.find((item) => item.id === userId);
        if (!person)
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'USER_NOT_FOUND',
            domain: 'settings',
            message: `No account ${userId}.`,
          });
        const preview = await lockPreview({
          connection: database().connection(),
          snapshot: await app.container
            .resolve(organizationServiceToken)
            .snapshot(),
          person,
          people: everyone,
          now: new Date(),
        });
        return context.json({
          data: {
            ...preview,
            work: {
              ...preview.work,
              ...(await app.container
                .resolve(assignmentServiceToken)
                .takeover(userId)),
            },
          },
        });
      },
    );

    router.get(
      `${BASE}/roleUsage`,
      requires(ROLES, 'read'),
      describeRoute({
        tags: ['SettingsFigures'],
        summary: 'M5: what the holders of a role did in the last days',
        description: `The successful actions of the people holding the role (directly, through a unit, or as head or deputy; "everyone signed in" names nobody), grouped by the trail's module and action over \`days\` (default ${USAGE_DAYS}, at most ${USAGE_MAX_DAYS}), most used first, at most ${USAGE_ROWS} rows. Counted from the audit trail already written; nothing new is recorded. An action absent here was not done in the window. Requires \`authorization.permission-sets\` read.`,
        operationId: 'settingsRoleUsage',
        responses: { '200': dataResponse(UsageSchema), ...errors },
      }),
      apiValidator('query', UsageQuery),
      async (context) => {
        const query = context.req.valid('query');
        const sets = authz_(app).permissionSets;
        if (
          !(await sets.get(query.role)) ||
          sets.protection(query.role)?.hidden
        )
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'ROLE_NOT_FOUND',
            domain: 'settings',
            message: `No role ${query.role}.`,
          });
        return context.json({
          data: await roleUsage({
            connection: database().connection(),
            authz: authz_(app),
            snapshot: await app.container
              .resolve(organizationServiceToken)
              .snapshot(),
            role: query.role,
            days: query.days ?? USAGE_DAYS,
            now: new Date(),
          }),
        });
      },
    );

    return router;
  });

const authz_ = (app: Application) => app.container.resolve(authorizationToken);

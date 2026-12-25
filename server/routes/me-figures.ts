import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  scopedApiKeysToken,
  encodeKeyPermissions,
  decodeKeyPermissions,
} from '@nocobase/app-plugin-api-keys/server';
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
import { z } from 'zod';

import { SETTINGS_SUBSYSTEM } from '../audit/modules.js';
import { auditServiceToken } from '../audit/service.js';
import { documentRegistryToken } from '../documents/registry.js';
import { isResourceClosed } from '../features/authz.js';
import { hiddenFromRoleTable, shownSubsystem } from '../features/subsystem.js';
import { homeOf } from '../permissions/levels.js';
import type { Closed } from '../features/closed.js';
import { featuresServiceToken } from '../features/service.js';
import { AgentFigures, EFFORT_LEVELS } from '../me/agent-figures.js';
import {
  DeviceFigures,
  deviceKeyOf,
  type SessionInput,
} from '../me/device-figures.js';
import { KeyFigures, withAction } from '../me/key-figures.js';
import {
  MODES,
  NotificationFigures,
  type KindInfo,
} from '../me/notification-figures.js';
import {
  notificationSettingsToken,
  type PersonalKindView,
} from '../notification-settings/service.js';
import { USERS_PATH } from '../me/notices.js';
import { companyToday } from '../accounting/company-today.js';
import { organizationServiceToken } from '../organization/service.js';
import { plainActionsOf } from '../permissions/matrix.js';
import { permissionAdminServiceToken } from '../permissions/service.js';
import { meNotifierToken } from '../providers/me-notices.js';
import { userAdminServiceToken } from '../users/admin.js';

/**
 * The server figures of the personal pages (ca-nhan-v4/ghi-chu.md, mục 5). Every route is under `/me`, answers only the
 * caller's own data and takes no user id; none needs a permission grant beyond being signed in, since the data is the
 * caller's. A figure that cannot be told is absent or null, never invented, so the page shows no suggestion for it.
 */
const PATHS = [
  '/me/signIns',
  '/me/passwordState',
  '/me/devices',
  '/me/devices/answer',
  '/me/tableSettings',
  '/me/access',
  '/me/notificationStats',
  '/me/notificationOpens',
  '/me/apiKeyDenials',
  '/me/agentUsage',
  '/me/reportToAdmin',
];

const DeviceAnswerBody = z
  .object({
    deviceKey: z.string().min(1).max(200),
    answer: z.enum(['mine', 'notMine']),
  })
  .strict();
const OpenBody = z.object({ kind: z.string().min(1).max(200) }).strict();
const AddPermissionBody = z
  .object({
    resource: z.object({
      type: z.string().min(1).max(64),
      id: z.string().min(1).max(200),
    }),
    action: z.string().min(1).max(100),
  })
  .strict();
const ReportBody = z.object({ reason: z.enum(['noUnit']) }).strict();
const AgentQuery = z
  .object({
    to: z.enum(EFFORT_LEVELS).optional(),
    from: z.string().min(1).max(32).optional(),
  })
  .strict();

const who = (context: Context) => {
  const auth = (
    context.var as {
      auth?: { user?: { id?: unknown }; session?: { id?: unknown } };
    }
  ).auth;
  const userId = auth?.user?.id;
  if (typeof userId !== 'string')
    throw new ApiError({
      status: 'UNAUTHENTICATED',
      reason: 'SESSION_REQUIRED',
      domain: 'meFigures',
      message: 'Sign in to see this.',
    });
  return {
    userId,
    sessionId:
      typeof auth?.session?.id === 'string' ? auth.session.id : undefined,
  };
};

interface SessionRow {
  id: string;
  token: string;
  createdAt: unknown;
  updatedAt: unknown;
  ipAddress: string | null;
  userAgent: string | null;
}

const asDate = (value: unknown) =>
  value instanceof Date ? value : new Date(String(value));

const Any = z.unknown();

/** The order the parts are listed in, as the menu has them; an unknown one goes last. */
const PARTS = [
  'purchasing',
  'sales',
  'stock',
  'manufacturing',
  'fixedAssets',
  'money',
  'shared',
];
const placeOf = (subsystem: string): number => {
  const at = PARTS.indexOf(subsystem);
  return at < 0 ? PARTS.length : at;
};

/**
 * Where a key's card lists a type. The short role page (`fullEntry` off) sorts papers by the role levels, so the card
 * counts what that page lists under the same name; a type two parts share is listed once, under its first. A catalog of
 * the books' own that no level gives stays among the shared ones. The full role page sorts by the type's subsystem.
 */
function sectionOf(
  key: string,
  type: { readonly subsystem: string; readonly kind: string },
  off: Pick<Closed, 'has'>,
): string {
  const listed = shownSubsystem(key, type.subsystem, off);
  if (!off.has('fullEntry')) return listed;
  const home = homeOf(key);
  const part = home === 'assets' ? 'fixedAssets' : home;
  if (part && (part === 'money' || !off.has(part))) return part;
  const borrowed =
    type.subsystem === 'accounting' &&
    off.has('accounting') &&
    type.kind === 'catalog';
  return borrowed ? 'shared' : listed;
}

export const meFiguresRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const database = app.container.resolve(databaseManagerToken);
    for (const path of PATHS) router.use(path, auth.required());
    router.use('/me/apiKeys/*', auth.required());

    const devices = new DeviceFigures(database);
    const notices = new NotificationFigures(database);
    const agents = new AgentFigures(database);
    const keyFigures = new KeyFigures(database);
    const audit = () => {
      try {
        return app.container.resolve(auditServiceToken);
      } catch {
        return undefined;
      }
    };

    const sessionRows = (userId: string): Promise<SessionRow[]> =>
      database
        .connection()
        .query.selectFrom('session')
        .select([
          'id',
          'token',
          'createdAt',
          'updatedAt',
          'ipAddress',
          'userAgent',
        ])
        .where('userId', '=', userId)
        .where('expiresAt', '>', new Date())
        .orderBy('updatedAt', 'desc')
        .limit(100)
        .execute<SessionRow>();
    const asInput = (row: SessionRow): SessionInput => ({
      id: row.id,
      createdAt: asDate(row.createdAt),
      updatedAt: asDate(row.updatedAt),
      ipAddress: row.ipAddress ?? null,
      userAgent: row.userAgent ?? null,
    });

    // --- M3 ---------------------------------------------------------------------------------------------------------
    router.get(
      '/me/signIns',
      describeRoute({
        tags: ['Account'],
        summary:
          "The caller's own sign-ins and wrong passwords of the last 30 days",
        description:
          "Successful sign-ins (newest first, at most 50: `at`, `ip`, `browser`, `os`, `deviceType`, `current`) from the audit trail, and `failed`: how many wrong passwords were typed for the account in 30 days and when last. Only the caller's own account.",
        operationId: 'getMySignIns',
        responses: {
          '200': dataResponse(Any),
          '401': apiErrorResponse(401),
          '500': apiErrorResponse(500),
        },
      }),
      async (context) => {
        const me = who(context);
        return context.json({
          data: await devices.signIns(me.userId, me.sessionId),
        });
      },
    );

    // --- M4 ---------------------------------------------------------------------------------------------------------
    router.get(
      '/me/passwordState',
      describeRoute({
        tags: ['Account'],
        summary:
          "Whether the caller's password is still the one an administrator set",
        description:
          "`initialPassword`: null, or `{ setAt, setByName }` while the owner has not changed a password an administrator created or reset. The owner's own change clears it.",
        operationId: 'getMyPasswordState',
        responses: {
          '200': dataResponse(Any),
          '401': apiErrorResponse(401),
          '500': apiErrorResponse(500),
        },
      }),
      async (context) => {
        const me = who(context);
        return context.json({
          data: { initialPassword: await devices.initialPassword(me.userId) },
        });
      },
    );

    // --- M15 --------------------------------------------------------------------------------------------------------
    router.get(
      '/me/devices',
      describeRoute({
        tags: ['Account'],
        summary:
          "The caller's devices (browser, system and place) from their active sessions",
        description:
          'One entry per browser + system + /24 block of the address with its sessions. `isNew` marks a device first seen after the list was built and not answered yet ("Đây là bạn?"); only then is `ip` given. `place` is the address block, not a province: the application has no address-to-province table. The first time the list is built every device counts as already known.',
        operationId: 'listMyDevices',
        responses: {
          '200': dataResponse(Any),
          '401': apiErrorResponse(401),
          '500': apiErrorResponse(500),
        },
      }),
      async (context) => {
        const me = who(context);
        const rows = await sessionRows(me.userId);
        return context.json({
          data: await devices.devices(
            me.userId,
            rows.map(asInput),
            me.sessionId,
          ),
        });
      },
    );

    router.post(
      '/me/devices/answer',
      describeRoute({
        tags: ['Account'],
        summary: 'Answer "Đây là bạn?" for one of the caller\'s devices',
        description:
          '`mine` keeps the device. `notMine` ends every session of that device and answers `mustResetPassword: true`, so the page opens the password change. 404 for a device the caller does not have.',
        operationId: 'answerMyDevice',
        responses: {
          '200': dataResponse(Any),
          '400': apiErrorResponse(400),
          '401': apiErrorResponse(401),
          '404': apiErrorResponse(404),
          '500': apiErrorResponse(500),
        },
      }),
      apiValidator('json', DeviceAnswerBody),
      async (context) => {
        const me = who(context);
        const body = context.req.valid('json');
        const saved = await devices.answer(
          me.userId,
          body.deviceKey,
          body.answer,
        );
        if (!saved)
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'DEVICE_NOT_FOUND',
            domain: 'meFigures',
            message: 'No such device.',
          });
        let revoked = 0;
        if (body.answer === 'notMine') {
          const targets = (await sessionRows(me.userId)).filter(
            (row) => deviceKeyOf(row).key === body.deviceKey,
          );
          const adapter = (await auth.administrationContext()) as unknown as {
            internalAdapter: { deleteSession(token: string): Promise<void> };
          };
          for (const row of targets)
            await adapter.internalAdapter.deleteSession(row.token);
          revoked = targets.length;
          await audit()
            ?.recordStandalone({
              category: 'security',
              action: 'auth.deviceNotMine',
              actor: { type: 'user', id: me.userId },
              objectType: 'user',
              objectId: me.userId,
              changes: { details: { sessions: revoked } },
            })
            .catch(() => undefined);
        }
        return context.json({
          data: {
            answer: body.answer,
            revoked,
            mustResetPassword: body.answer === 'notMine',
          },
        });
      },
    );

    // --- M12 --------------------------------------------------------------------------------------------------------
    router.get(
      '/me/tableSettings',
      describeRoute({
        tags: ['Account'],
        summary: 'The tables the caller changed the columns of',
        description:
          'One entry per saved table or drawer: `tableId`, `updatedAt` the declared `title` of the document or catalog it belongs to, and what was changed (`hidden`, `pinned`, `widths`, `views` counts, `ordered`, `drawer`). Reset one with `DELETE /api/me/tableSettings/:tableId`.',
        operationId: 'listMyTableSettings',
        responses: {
          '200': dataResponse(Any),
          '401': apiErrorResponse(401),
          '500': apiErrorResponse(500),
        },
      }),
      async (context) => {
        const me = who(context);
        const rows = await database
          .connection()
          .query.selectFrom('userTableSettings')
          .select(['tableId', 'config', 'updatedAt'])
          .where('userId', '=', me.userId)
          // The jobs put off on the front page of System settings live here too; they are not a table.
          .where('tableId', '!=', 'page.settingsHome')
          .orderBy('updatedAt', 'desc')
          .limit(500)
          .execute<{ tableId: string; config: unknown; updatedAt: unknown }>();
        const registry = app.container.resolve(documentRegistryToken);
        // The declared name of the document or catalog a table belongs to, when its id carries one.
        const titleOf = (tableId: string) =>
          tableId
            .split('.')
            .map((part) => registry.get(part)?.title)
            .find((title) => title !== undefined);
        return context.json({
          data: rows.map((row) => {
            let config: Record<string, unknown> = {};
            try {
              const parsed: unknown =
                typeof row.config === 'string'
                  ? JSON.parse(row.config)
                  : row.config;
              if (parsed && typeof parsed === 'object')
                config = parsed as Record<string, unknown>;
            } catch {
              // A broken row still lists, so the person can reset it.
            }
            const count = (value: unknown) =>
              Array.isArray(value)
                ? value.length
                : value && typeof value === 'object'
                  ? Object.keys(value).length
                  : 0;
            return {
              tableId: row.tableId,
              title: titleOf(row.tableId) ?? null,
              kind: row.tableId.startsWith('drawer.') ? 'drawer' : 'table',
              updatedAt: asDate(row.updatedAt).toISOString(),
              hidden: count(config.hidden),
              pinned: count(config.pinned),
              widths: count(config.widths),
              views: count(config.views),
              ordered: count(config.order) > 0,
              drawer: !!config.drawer,
            };
          }),
        });
      },
    );

    // --- M6, M8 -----------------------------------------------------------------------------------------------------
    router.get(
      '/me/access',
      describeRoute({
        tags: ['Account'],
        summary:
          'What the caller may do, by module, and what a key of theirs may hold',
        description:
          '`modules`: the document types the caller holds actions on, grouped by module (subsystem), each with the action names (the roles merged). `keys`: the ceiling of a key the caller makes (`unrestricted`, the permissions they may give, in total) and the rules an administrator set (`allowSameAsMe`, `personalMaxDays`, `personalDefaultDays`, `idleDisableDays`).',
        operationId: 'getMyAccess',
        responses: {
          '200': dataResponse(Any),
          '401': apiErrorResponse(401),
          '500': apiErrorResponse(500),
        },
      }),
      async (context) => {
        const me = who(context);
        const effective = await app.container
          .resolve(permissionAdminServiceToken)
          .effective(me.userId);
        const registry = app.container.resolve(documentRegistryToken);
        const bySubsystem = new Map<
          string,
          {
            type: string;
            title: string;
            actions: string[];
            custom: { name: string; title: string }[];
          }[]
        >();
        const off = await app.container.resolve(featuresServiceToken).closed();
        // An unrestricted account holds no matrix of its own, so its modules are every type of the parts switched on.
        const holds = effective.unrestricted
          ? registry
              .list()
              .filter((type) => type.subsystem !== SETTINGS_SUBSYSTEM)
              .map((type) => ({
                type: type.key,
                actions: plainActionsOf(type),
              }))
          : effective.documents.map((entry) => ({
              type: entry.type,
              actions: entry.actions.map((action) => action.name),
            }));
        const opens = (key: string): boolean =>
          !off.types.has(key) && !hiddenFromRoleTable(key, off);
        for (const entry of holds) {
          const type = registry.get(entry.type);
          // What the role table does not offer is not offered to a key either, and each type sits where the settings pages list it.
          if (!type || !opens(entry.type)) continue;
          const subsystem = sectionOf(entry.type, type, off);
          const list = bySubsystem.get(subsystem) ?? [];
          list.push({
            type: entry.type,
            title: type.title,
            actions: [...entry.actions],
            // The type's own actions (Duyệt, Ghi sổ…) with the translation key of their name, for the profile's chips.
            custom: (type.actions ?? []).map((action) => ({
              name: action.name,
              title: action.title,
            })),
          });
          bySubsystem.set(subsystem, list);
        }
        const keys = app.container.resolve(scopedApiKeysToken);
        const [rules, held] = await Promise.all([
          keys.rules(),
          keys.grantable(me.userId),
        ]);
        const grantable = {
          ...held,
          grants: held.grants.filter(
            (grant) =>
              !isResourceClosed(off, grant.resource) &&
              !(
                grant.resource.id.startsWith('doc.') &&
                hiddenFromRoleTable(grant.resource.id.slice(4), off)
              ),
          ),
        };
        return context.json({
          data: {
            unrestricted: effective.unrestricted,
            modules: [...bySubsystem.entries()]
              .map(([subsystem, types]) => ({
                subsystem,
                types: types.sort((a, b) =>
                  a.title.localeCompare(b.title, 'vi'),
                ),
              }))
              .sort((a, b) => placeOf(a.subsystem) - placeOf(b.subsystem)),
            keys: {
              mayCreate: grantable.mayCreate,
              unrestricted: grantable.unrestricted,
              resources: grantable.grants.length,
              actions: grantable.grants.reduce(
                (sum, grant) =>
                  sum +
                  grant.actions.filter((a) => a.humanOnly === null).length,
                0,
              ),
              rules: {
                allowSameAsMe: rules.allowSameAsMe,
                personalMaxDays: rules.personalMaxDays,
                personalDefaultDays: rules.personalDefaultDays,
                idleDisableDays: rules.idleDisableDays,
              },
            },
          },
        });
      },
    );

    // --- M1, M2 -----------------------------------------------------------------------------------------------------
    router.get(
      '/me/notificationStats',
      describeRoute({
        tags: ['Account'],
        summary:
          'Notices the caller received and opened in 30 days, and a forecast by way of receiving',
        description:
          "`kinds`: per kind, `inbox`, `push` and `email` each `{ sent, opened }` (an email's `opened` is null: it cannot be told). `forecast.perDay`: notices a day to the phone and email for `everything`, `mine` (work sent to the caller plus what cannot be turned off) and `minimal` (what cannot be turned off only); `basis` is `own`, `peers` (no history: the average of people with the same role) or `none`.",
        operationId: 'getMyNotificationStats',
        responses: {
          '200': dataResponse(Any),
          '401': apiErrorResponse(401),
          '500': apiErrorResponse(500),
        },
      }),
      async (context) => {
        const me = who(context);
        const kinds = await notices.kinds(me.userId);
        const personal: PersonalKindView[] = app.container.has(
          notificationSettingsToken,
        )
          ? await app.container
              .resolve(notificationSettingsToken)
              .personalKinds(me.userId)
          : [];
        const info: KindInfo[] = personal.map((kind) => ({
          id: kind.id,
          group: kind.group,
          required: (['inbox', 'push', 'email'] as const).filter(
            (channel) => kind.channels[channel]?.required,
          ),
        }));
        const own = notices.forecast(kinds, info);
        const history = kinds.reduce(
          (sum, kind) =>
            sum + kind.inbox.sent + kind.push.sent + kind.email.sent,
          0,
        );
        let forecast: { perDay: Record<string, number>; basis: string } = {
          perDay: { ...own.perDay },
          basis: 'own',
        };
        if (!history) {
          const peers = await peersOf(me.userId);
          const averaged = await notices.peerForecast(peers, info);
          forecast = averaged
            ? { perDay: { ...averaged.perDay }, basis: 'peers' }
            : { perDay: { ...own.perDay }, basis: 'none' };
        }
        return context.json({
          data: { days: 30, modes: MODES, kinds, forecast },
        });
      },
    );

    /** People who share the caller's first role, at most 200, without the caller. */
    async function peersOf(userId: string): Promise<string[]> {
      const service = app.container.resolve(permissionAdminServiceToken);
      const effective = await service.effective(userId);
      for (const role of effective.roles) {
        if (role.unrestricted) continue;
        const page = await service.recipients(role.key, { pageSize: 200 });
        const ids = page.items
          .map((item) => item.userId)
          .filter((id) => id !== userId);
        if (ids.length) return ids;
      }
      return [];
    }

    router.post(
      '/me/notificationOpens',
      describeRoute({
        tags: ['Account'],
        summary: 'Report that the caller tapped a push notice of one kind',
        description:
          "Sent once by the service worker when a push notice is tapped; `kind` is the notice's kind. Counts one open on today's row of the caller; it only ever adds to the caller's own figures.",
        operationId: 'reportMyNotificationOpen',
        responses: {
          '204': emptyResponse('Counted.'),
          '400': apiErrorResponse(400),
          '401': apiErrorResponse(401),
          '500': apiErrorResponse(500),
        },
      }),
      apiValidator('json', OpenBody),
      async (context) => {
        const me = who(context);
        await notices.recordPushOpen(me.userId, context.req.valid('json').kind);
        return context.body(null, 204);
      },
    );

    // --- M5 ---------------------------------------------------------------------------------------------------------
    router.get(
      '/me/apiKeyDenials',
      describeRoute({
        tags: ['API keys'],
        summary:
          "Requests the caller's own keys were refused in the last 7 days",
        description:
          'Per key and route: `count`, `lastAt` and `suggestion` (`{ resource, action }`), the one permission that would have let it through, offered only when the caller holds it themselves. No suggestion for a route that is not a document route.',
        operationId: 'listMyApiKeyDenials',
        responses: {
          '200': dataResponse(Any),
          '401': apiErrorResponse(401),
          '500': apiErrorResponse(500),
        },
      }),
      async (context) => {
        const me = who(context);
        const grantable = await app.container
          .resolve(scopedApiKeysToken)
          .grantable(me.userId);
        return context.json({
          data: await keyFigures.denials(me.userId, grantable),
        });
      },
    );

    router.post(
      '/me/apiKeys/:keyId/addPermission',
      describeRoute({
        tags: ['API keys'],
        summary: 'Add one permission to a key of the caller',
        description:
          "Adds `action` on `resource` to the key's permissions. Only a key the caller owns (404 for any other) that has permissions of its own (400 `KEY_NOT_SCOPED` for a key that is the caller in full), and only a permission the caller holds and a key may hold (400/403 as for creating one). Audited as `apiKey.permissionAdd`.",
        operationId: 'addMyApiKeyPermission',
        responses: {
          '200': dataResponse(Any),
          '400': apiErrorResponse(400),
          '401': apiErrorResponse(401),
          '403': apiErrorResponse(403),
          '404': apiErrorResponse(404),
          '500': apiErrorResponse(500),
        },
      }),
      apiValidator('json', AddPermissionBody),
      async (context) => {
        const me = who(context);
        const keyId = context.req.param('keyId') ?? '';
        const body = context.req.valid('json');
        const keys = app.container.resolve(scopedApiKeysToken);
        await keys.requireOwnCreation(me.userId);
        const row = await database
          .connection()
          .query.selectFrom('apikey')
          .select(['id', 'permissions'])
          .where('id', '=', keyId)
          .where('referenceId', '=', me.userId)
          .executeTakeFirst<{ id: string; permissions: unknown }>();
        if (!row)
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'KEY_NOT_FOUND',
            domain: 'meFigures',
            message: 'No such key.',
          });
        const current = decodeKeyPermissions(row.permissions);
        if (current === null || !('grants' in current))
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'KEY_NOT_SCOPED',
            domain: 'meFigures',
            message: 'This key has no permissions of its own to extend.',
          });
        const next = withAction(current as never, body);
        // `checkPermissions` refuses an action the caller does not hold or a key may not hold.
        const identity = await keys.identityOf(me.userId);
        const checked = await keys.checkPermissions(next, identity);
        await database
          .connection()
          .query.updateTable('apikey')
          .set({ permissions: encodeKeyPermissions(checked) })
          .where('id', '=', keyId)
          .execute();
        await audit()
          ?.recordStandalone({
            category: 'security',
            action: 'apiKey.permissionAdd',
            actor: { type: 'user', id: me.userId },
            objectType: 'apiKey',
            objectId: keyId.slice(0, 64),
            changes: {
              details: { resource: body.resource, action: body.action },
            },
          })
          .catch(() => undefined);
        return context.json({ data: { keyId, permissions: checked } });
      },
    );

    // --- M11 --------------------------------------------------------------------------------------------------------
    router.post(
      '/me/reportToAdmin',
      describeRoute({
        tags: ['Account'],
        summary:
          'Tell the system administrators the caller is in no unit ("Báo quản trị")',
        description:
          'Only for a person who belongs to no unit (400 `ALREADY_IN_UNIT` otherwise). Sends one Inbox notice to each system administrator, at most one a day for the same person: a second press the same day sends nothing and answers `sent: 0` with `alreadySentToday: true`.',
        operationId: 'reportMyselfToAdministrators',
        responses: {
          '200': dataResponse(Any),
          '400': apiErrorResponse(400),
          '401': apiErrorResponse(401),
          '500': apiErrorResponse(500),
        },
      }),
      apiValidator('json', ReportBody),
      async (context) => {
        const me = who(context);
        const snapshot = await app.container
          .resolve(organizationServiceToken)
          .snapshot();
        const inUnit = (snapshot.membershipsOf.get(me.userId) ?? []).some(
          (row) => snapshot.effective.has(row.unitId),
        );
        if (inUnit)
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'ALREADY_IN_UNIT',
            domain: 'meFigures',
            message: 'You already belong to a unit.',
          });
        const person = await database
          .connection()
          .query.selectFrom('user')
          .select(['name'])
          .where('id', '=', me.userId)
          .executeTakeFirst<{ name: string }>();
        const admins = await app.container
          .resolve(userAdminServiceToken)
          .administratorRecipients();
        const day = companyToday();
        const result = await app.container.resolve(meNotifierToken).deliver(
          admins
            .filter((admin) => admin.id !== me.userId)
            .map((admin) => ({
              key: `admin-report:${me.userId}:${admin.id}:${day}`,
              userId: admin.id,
              event: 'adminReport' as const,
              variables: { person: person?.name ?? '' },
              path: USERS_PATH,
              reference: me.userId,
            })),
        );
        return context.json({
          data: {
            sent: result.sent.length,
            alreadySentToday:
              result.sent.length === 0 && result.already.length > 0,
          },
        });
      },
    );

    // --- M13, M14 ---------------------------------------------------------------------------------------------------
    router.get(
      '/me/agentUsage',
      describeRoute({
        tags: ['Account'],
        summary:
          "What the caller's own agent runs cost, by day and by reasoning effort",
        description:
          "`days`: runs and cost per UTC day of the last 30; `byEffort`: runs, cost and the average cost of one priced run per reasoning effort. With `to` (a reasoning level) and optionally `from` (default: the effort of most runs), `estimate` says what the `from` runs of 30 days would have cost at `to`'s average: runs x that average. No estimate when there are no runs of `from` or none of `to` was priced. Costs are in `currency`, the currency of the model prices; runs of unpriced models add no cost, so `pricedRuns` may be lower than `totalRuns`.",
        operationId: 'getMyAgentUsage',
        responses: {
          '200': dataResponse(Any),
          '400': apiErrorResponse(400),
          '401': apiErrorResponse(401),
          '500': apiErrorResponse(500),
        },
      }),
      apiValidator('query', AgentQuery),
      async (context) => {
        const me = who(context);
        const query = context.req.valid('query');
        const usage = await agents.usage(me.userId);
        let estimate;
        if (query.to) {
          const from =
            query.from ??
            [...usage.byEffort].sort((a, b) => b.runs - a.runs)[0]?.effort;
          if (from) estimate = agents.estimate(usage, from, query.to);
        }
        return context.json({
          data: { ...usage, estimate: estimate ?? null },
        });
      },
    );

    return router;
  });

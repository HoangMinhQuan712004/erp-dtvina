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

import { CONTENT_LIMITS } from '../notification-settings/content.js';
import {
  CHANNEL_KEYS,
  NOTIFICATION_SETTINGS,
  NotificationSettingsError,
  notificationSettingsToken,
  SCENARIO_GROUPS,
  type NotificationSettingsCaller,
  type NotificationSettingsErrorReason,
} from '../notification-settings/service.js';

const DOMAIN = 'notificationSettings';
const SETTINGS = { type: 'settings', id: NOTIFICATION_SETTINGS.id } as const;
const BASE = '/notificationSettings';

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

const STATUS: Record<
  NotificationSettingsErrorReason,
  | 'NOT_FOUND'
  | 'INVALID_ARGUMENT'
  | 'FAILED_PRECONDITION'
  | 'ABORTED'
  | 'RESOURCE_EXHAUSTED'
> = {
  SCENARIO_NOT_FOUND: 'NOT_FOUND',
  CHANNEL_NOT_SUPPORTED: 'INVALID_ARGUMENT',
  CHANNEL_REQUIRED: 'ABORTED',
  CONTENT_NOT_EDITABLE: 'FAILED_PRECONDITION',
  INVALID_CONTENT: 'INVALID_ARGUMENT',
  TEST_RATE_LIMITED: 'RESOURCE_EXHAUSTED',
  DELIVERY_NOT_FOUND: 'NOT_FOUND',
  DELIVERY_NOT_RETRYABLE: 'ABORTED',
};

async function translate<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof NotificationSettingsError) {
      const { violations, retryAfterSeconds } = error.details;
      throw new ApiError({
        status: STATUS[error.reason],
        reason: error.reason,
        domain: DOMAIN,
        message: error.message,
        ...(violations?.length
          ? {
              fieldViolations: violations.map((item) => ({
                field: item.field,
                reason: item.reason,
                description: item.description,
              })),
            }
          : {}),
        ...(retryAfterSeconds !== undefined
          ? { metadata: { retryAfterSeconds } }
          : {}),
      });
    }
    throw error;
  }
}

function callerOf(context: Context): NotificationSettingsCaller {
  const principal = authzOf(context).identity.principal;
  if (principal.type !== 'user')
    throw new ApiError({
      status: 'PERMISSION_DENIED',
      reason: 'USER_REQUIRED',
      domain: DOMAIN,
      message: 'Notification settings are changed by people.',
    });
  return { userId: principal.id };
}

function operationKey(context: Context): string {
  const key = context.req.header('Idempotency-Key');
  if (!key)
    throw new ApiError({
      status: 'INVALID_ARGUMENT',
      reason: 'OPERATION_KEY_REQUIRED',
      domain: DOMAIN,
      message: 'A change requires an Idempotency-Key header.',
    });
  return key;
}

const channel = z.enum(CHANNEL_KEYS);
const scenarioId = z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,127}$/u);
const ScenarioParams = z.object({ scenarioId }).strict();
const ScenarioChannelParams = z.object({ scenarioId, channel }).strict();
const ChannelParams = z.object({ channel }).strict();
const DeliveryParams = z
  .object({ deliveryId: z.string().min(1).max(128) })
  .strict();
const Switch = z.object({ enabled: z.boolean() }).strict();
const Words = z
  .object({
    title: z.string().max(CONTENT_LIMITS.title * 4),
    body: z.string().max(CONTENT_LIMITS.body * 4),
  })
  .strict();
const TestInput = z
  .object({
    channels: z.array(channel).min(1).max(3),
    draft: Words.optional(),
  })
  .strict();
const RetryInput = z
  .object({ reason: z.string().max(200).optional() })
  .strict();

const TextSchema = z.union([
  z.string(),
  z.object({ ns: z.string(), key: z.string(), defaultValue: z.string() }),
]);
const PersonSchema = z.object({ id: z.string(), name: z.string() }).nullable();
const ScenarioChannelSchema = z.object({
  supported: z.boolean(),
  required: z.boolean(),
  enabled: z.boolean(),
  overridden: z.boolean(),
  effective: z.boolean(),
});
const ScenarioSchema = z.object({
  id: z.string(),
  group: z.enum(SCENARIO_GROUPS),
  category: TextSchema,
  name: TextSchema,
  trigger: TextSchema,
  recipients: TextSchema,
  channels: z.object({
    inbox: ScenarioChannelSchema,
    push: ScenarioChannelSchema,
    email: ScenarioChannelSchema,
  }),
  content: z.object({
    editable: z.boolean(),
    customized: z.boolean(),
    updatedAt: z.string().nullable(),
    updatedBy: PersonSchema,
  }),
});
const ChannelSchema = z.object({
  channel,
  configured: z.boolean(),
  enabled: z.boolean(),
  provider: z.string().nullable(),
  scenarios: z.object({ supported: z.number(), effective: z.number() }),
  devices: z.object({ mine: z.number(), total: z.number() }).optional(),
  myAddress: z.boolean().optional(),
  updatedAt: z.string().nullable(),
  updatedBy: PersonSchema,
});
const ContentSchema = z.object({
  scenarioId: z.string(),
  editable: z.boolean(),
  locale: z.string(),
  title: z.string(),
  body: z.string(),
  default: z.object({ title: z.string(), body: z.string() }),
  customized: z.boolean(),
  updatedAt: z.string().nullable(),
  updatedBy: PersonSchema,
  variables: z.array(
    z.object({ name: z.string(), description: TextSchema, sample: z.string() }),
  ),
  appended: z.array(TextSchema),
  limits: z.object({
    title: z.number(),
    body: z.number(),
    titleWarn: z.number(),
  }),
  preview: z.object({ title: z.string(), body: z.string() }),
});
const TestResultSchema = z.object({
  notificationId: z.string().nullable(),
  results: z.array(
    z.object({
      channel,
      status: z.enum(['queued', 'skipped']),
      reason: z
        .enum(['NOT_CONFIGURED', 'NOT_SUPPORTED', 'NO_DEVICE', 'NO_EMAIL'])
        .optional(),
    }),
  ),
});
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '409': apiErrorResponse(409),
  '429': apiErrorResponse(429),
  '500': apiErrorResponse(500),
};
const tags = ['Notification settings'];
const keyNote =
  ' Needs an `Idempotency-Key` header (400 `OPERATION_KEY_REQUIRED`); the same key answers the first result again with `Idempotency-Replayed: true`.';

/**
 * `/api/notificationSettings`: System settings › Thông báo (docs/design/notification-settings.md, "Hợp đồng API").
 * Every path needs a signed-in person and the settings item `notification.settings`: `read` for reading, `update` for
 * switches, words and retries, `test` for test sends, which only ever go to the caller.
 */
export const notificationSettingsRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const settings = () => app.container.resolve(notificationSettingsToken);
    const allowed = (action: 'read' | 'update' | 'test') =>
      createMiddleware(async (context, next) => {
        if (!(await authzOf(context).can({ resource: SETTINGS, action })))
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'NOTIFICATION_SETTINGS_FORBIDDEN',
            domain: DOMAIN,
            message: `Needs ${NOTIFICATION_SETTINGS.id} ${action}.`,
          });
        await next();
      });
    const replayed = (context: Context, value: boolean) => {
      if (value) context.header('Idempotency-Replayed', 'true');
    };

    router.use(`${BASE}/*`, auth.required(), authz.middleware());

    router.get(
      `${BASE}/scenarios`,
      allowed('read'),
      describeRoute({
        tags,
        summary: 'Every kind of notification and its channels',
        description:
          'Grouped by part of the application. Per channel: `supported` (the kind is built for it), `required` (cannot be turned off), `enabled` (its switch), `overridden` (differs from the default, on), `effective` (it goes out now: supported, enabled, the channel on and configured). Needs `notification.settings` read.',
        operationId: 'listNotificationScenarios',
        responses: { '200': dataResponse(z.array(ScenarioSchema)), ...errors },
      }),
      async (context) =>
        context.json({ data: await settings().listScenarios() }),
    );

    router.put(
      `${BASE}/scenarios/:scenarioId/channels/:channel`,
      allowed('update'),
      describeRoute({
        tags,
        summary: 'Turn a channel on or off for one kind',
        description: `A notice already queued still goes. 400 \`CHANNEL_NOT_SUPPORTED\` for a channel the kind never uses, 409 \`CHANNEL_REQUIRED\` for one it cannot go without. Written to the audit trail. Needs \`notification.settings\` update.${keyNote}`,
        operationId: 'setNotificationScenarioChannel',
        responses: { '200': dataResponse(ScenarioSchema), ...errors },
      }),
      apiValidator('param', ScenarioChannelParams),
      apiValidator('json', Switch),
      async (context) => {
        const { scenarioId: id, channel: key } = context.req.valid('param');
        const { enabled } = context.req.valid('json');
        const result = await translate(() =>
          settings().setScenarioChannel(
            callerOf(context),
            id,
            key,
            enabled,
            operationKey(context),
          ),
        );
        replayed(context, result.replayed);
        return context.json({ data: result.scenario });
      },
    );

    router.get(
      `${BASE}/channels`,
      allowed('read'),
      describeRoute({
        tags,
        summary: 'The three channels and their application switches',
        description:
          'Whether each channel is configured on the server and of which type (never its host, key or sender), its switch, how many kinds use it; for push the enabled devices of the caller and of everyone, for email whether the caller has an address. Needs `notification.settings` read.',
        operationId: 'listNotificationChannels',
        responses: { '200': dataResponse(z.array(ChannelSchema)), ...errors },
      }),
      async (context) =>
        context.json({
          data: await settings().listChannels(callerOf(context)),
        }),
    );

    router.put(
      `${BASE}/channels/:channel`,
      allowed('update'),
      describeRoute({
        tags,
        summary: 'Turn a channel on or off for every kind',
        description: `The switches of each kind are kept: turned on again, everything is as before. A required channel (the invitation's email) does not follow it. Written to the audit trail. Needs \`notification.settings\` update.${keyNote}`,
        operationId: 'setNotificationChannel',
        responses: { '200': dataResponse(ChannelSchema), ...errors },
      }),
      apiValidator('param', ChannelParams),
      apiValidator('json', Switch),
      async (context) => {
        const { channel: key } = context.req.valid('param');
        const { enabled } = context.req.valid('json');
        const result = await translate(() =>
          settings().setChannel(
            callerOf(context),
            key,
            enabled,
            operationKey(context),
          ),
        );
        replayed(context, result.replayed);
        return context.json({ data: result.channel });
      },
    );

    router.get(
      `${BASE}/scenarios/:scenarioId/content`,
      allowed('read'),
      describeRoute({
        tags,
        summary: "A kind's words",
        description:
          'The words in use (saved or default) with their `{{variables}}`, the default words, the variables with sample values, what the system adds, the limits, and the words with the samples (`preview`). 400 `CONTENT_NOT_EDITABLE` for a kind whose words belong to its plugin. Needs `notification.settings` read.',
        operationId: 'getNotificationContent',
        responses: { '200': dataResponse(ContentSchema), ...errors },
      }),
      apiValidator('param', ScenarioParams),
      async (context) => {
        const { scenarioId: id } = context.req.valid('param');
        return context.json({
          data: await translate(() => settings().content(id)),
        });
      },
    );

    router.put(
      `${BASE}/scenarios/:scenarioId/content`,
      allowed('update'),
      describeRoute({
        tags,
        summary: "Save a kind's words",
        description: `Plain text: only the kind's variables, written \`{{name}}\`; no HTML, no typed link; the title one line of at most ${CONTENT_LIMITS.title} characters, the body at most ${CONTENT_LIMITS.body}. 400 \`INVALID_CONTENT\` with \`fieldViolations\` (\`title\`, \`body\`). Used by every channel, the preview and the tests. Written to the audit trail with the old and new words. Needs \`notification.settings\` update.${keyNote}`,
        operationId: 'setNotificationContent',
        responses: { '200': dataResponse(ContentSchema), ...errors },
      }),
      apiValidator('param', ScenarioParams),
      apiValidator('json', Words),
      async (context) => {
        const { scenarioId: id } = context.req.valid('param');
        const input = context.req.valid('json');
        const result = await translate(() =>
          settings().setContent(
            callerOf(context),
            id,
            input,
            operationKey(context),
          ),
        );
        replayed(context, result.replayed);
        return context.json({ data: result.content });
      },
    );

    router.delete(
      `${BASE}/scenarios/:scenarioId/content`,
      allowed('update'),
      describeRoute({
        tags,
        summary: "Return a kind's words to the default",
        description: `Deletes the saved words; the answer carries the default ones. Written to the audit trail. Needs \`notification.settings\` update.${keyNote}`,
        operationId: 'resetNotificationContent',
        responses: { '200': dataResponse(ContentSchema), ...errors },
      }),
      apiValidator('param', ScenarioParams),
      async (context) => {
        const { scenarioId: id } = context.req.valid('param');
        const result = await translate(() =>
          settings().resetContent(callerOf(context), id, operationKey(context)),
        );
        replayed(context, result.replayed);
        return context.json({ data: result.content });
      },
    );

    router.post(
      `${BASE}/scenarios/:scenarioId/test`,
      allowed('test'),
      describeRoute({
        tags,
        summary: 'Send a kind to yourself',
        description: `Its real words (saved, or \`draft\`) with sample values and a test prefix, on the chosen channels, to the caller's Inbox, enabled push devices and account email only. Allowed while the kind or channel is off, not while the channel is not configured. Each channel answers \`queued\` or \`skipped\` with a reason; follow \`notificationId\` in \`/api/notifications/logs\`. 429 \`TEST_RATE_LIMITED\` with \`metadata.retryAfterSeconds\` past 10 tests in 10 minutes. Needs \`notification.settings\` test.${keyNote}`,
        operationId: 'testNotificationScenario',
        responses: { '200': dataResponse(TestResultSchema), ...errors },
      }),
      apiValidator('param', ScenarioParams),
      apiValidator('json', TestInput),
      async (context) => {
        const { scenarioId: id } = context.req.valid('param');
        const input = context.req.valid('json');
        const data = await translate(() =>
          settings().testScenario(
            callerOf(context),
            id,
            input,
            operationKey(context),
          ),
        );
        return context.json({ data });
      },
    );

    router.post(
      `${BASE}/channels/:channel/test`,
      allowed('test'),
      describeRoute({
        tags,
        summary: 'Send a short fixed message on one channel to yourself',
        description: `To tell whether the channel works at all. Same limits and answer as a kind's test. Needs \`notification.settings\` test.${keyNote}`,
        operationId: 'testNotificationChannel',
        responses: { '200': dataResponse(TestResultSchema), ...errors },
      }),
      apiValidator('param', ChannelParams),
      async (context) => {
        const { channel: key } = context.req.valid('param');
        const data = await translate(() =>
          settings().testChannel(callerOf(context), key, operationKey(context)),
        );
        return context.json({ data });
      },
    );

    router.post(
      `${BASE}/deliveries/:deliveryId/retry`,
      allowed('update'),
      describeRoute({
        tags,
        summary: 'Send a failed delivery again',
        description: `Only a delivery that failed (409 \`DELIVERY_NOT_RETRYABLE\` otherwise, including "unknown", which may have arrived); 404 \`DELIVERY_NOT_FOUND\`. Written to the audit trail. Needs \`notification.settings\` update.${keyNote}`,
        operationId: 'retryNotificationDelivery',
        responses: {
          '200': dataResponse(
            z.object({ deliveryId: z.string(), status: z.string() }),
          ),
          ...errors,
        },
      }),
      apiValidator('param', DeliveryParams),
      apiValidator('json', RetryInput),
      async (context) => {
        const { deliveryId } = context.req.valid('param');
        const { reason } = context.req.valid('json');
        operationKey(context);
        const data = await translate(() =>
          settings().retryDelivery(deliveryId, reason),
        );
        return context.json({ data });
      },
    );

    return router;
  });

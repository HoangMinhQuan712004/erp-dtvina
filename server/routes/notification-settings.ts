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
  listResponse,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';

import { booksOff } from '../features/company-access.js';
import { CONTENT_LIMITS } from '../notification-settings/content.js';
import { pushReminderToken } from '../notification-settings/push-reminder.js';
import {
  DELIVERY_STATUSES,
  HISTORY_PAGE_SIZE,
  HISTORY_SOURCE_TYPES_MAX,
  HistoryPageTokenError,
  type HistoryEntry,
} from '../notification-settings/history.js';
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
/** The plugin's own grant for its log (`GET /notifications/logs`); the history reads the same log. */
const LOGS = { type: 'page', id: 'notification.logs' } as const;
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
  PUSH_NOT_CONFIGURED: 'FAILED_PRECONDITION',
  NOTHING_TO_REMIND: 'FAILED_PRECONDITION',
  REMINDER_RATE_LIMITED: 'RESOURCE_EXHAUSTED',
};

async function translate<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof NotificationSettingsError) {
      const { violations, unknownVariables, retryAfterSeconds } = error.details;
      const metadata = {
        ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
        ...(unknownVariables ? { unknownVariables } : {}),
      };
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
        ...(Object.keys(metadata).length ? { metadata } : {}),
      });
    }
    if (error instanceof HistoryPageTokenError)
      throw new ApiError({
        status: 'INVALID_ARGUMENT',
        reason: 'INVALID_PAGE_TOKEN',
        domain: DOMAIN,
        message: error.message,
        fieldViolations: [{ field: 'pageToken', description: error.message }],
      });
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

const sourceType = z.string().regex(/^[A-Za-z][A-Za-z0-9_.:-]{0,99}$/u);
const HistoryQuery = z
  .object({
    sourceType: z
      .string()
      .max(4_000)
      .transform((value) =>
        value
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
      )
      .pipe(z.array(sourceType).max(HISTORY_SOURCE_TYPES_MAX))
      .optional()
      .meta({
        description: `Kinds, comma separated (\`erp2.approval.assigned,approval\`), at most ${HISTORY_SOURCE_TYPES_MAX}. With \`tests=true\`, the kinds the test sends were of.`,
      }),
    channel: channel.optional(),
    status: z.enum(DELIVERY_STATUSES).optional(),
    tests: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true')
      .optional()
      .meta({ description: 'Only test sends.' }),
    from: z.iso
      .datetime({ offset: true })
      .optional()
      .meta({ description: 'Created at or after this instant.' }),
    to: z.iso
      .datetime({ offset: true })
      .optional()
      .meta({ description: 'Created before this instant.' }),
    pageSize: z.coerce
      .number()
      .int()
      .min(1)
      .max(HISTORY_PAGE_SIZE.max)
      .default(HISTORY_PAGE_SIZE.default),
    pageToken: z.string().min(1).max(512).optional(),
  })
  .strict()
  .refine((value) => !value.from || !value.to || value.from < value.to, {
    message: '`from` must be before `to`.',
    path: ['to'],
  });
const HistoryErrorSchema = z.object({
  message: z.string(),
  code: z.string().optional(),
  category: z
    .enum([
      'authentication',
      'channel',
      'configuration',
      'content',
      'network',
      'provider',
      'rate_limit',
      'recipient',
      'storage',
      'timeout',
      'unknown',
    ])
    .optional(),
});
const HistoryEntrySchema: z.ZodType<HistoryEntry> = z.object({
  id: z.string().meta({ description: 'The delivery; retry it by this id.' }),
  notificationId: z
    .string()
    .meta({ description: 'Details in `GET /notifications/logs/{id}`.' }),
  sourceType: z.string(),
  sourceReferenceId: z.string().nullable(),
  channel: channel
    .nullable()
    .meta({ description: 'The application channel; null for another one.' }),
  channelName: z.string(),
  channelType: z.string(),
  providerType: z.string(),
  status: z.enum(DELIVERY_STATUSES),
  attemptCount: z.number().int().min(0),
  nextRunAt: z.string().nullable(),
  lastError: HistoryErrorSchema.nullable().meta({
    description:
      "The provider's message, code and category only, as the plugin's log shows them.",
  }),
  createdAt: z.string(),
  updatedAt: z.string(),
});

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
  recipients: z.object({ reached: z.number(), total: z.number() }).optional(),
  updatedAt: z.string().nullable(),
  updatedBy: PersonSchema,
});
const PushReminderStatusSchema = z.object({
  configured: z.boolean(),
  withoutDevice: z.number().int(),
  lastSentAt: z.string().nullable(),
  lastCount: z.number().int().nullable(),
  nextAt: z.string().nullable(),
});
const PushReminderResultSchema = z.object({
  count: z.number().int(),
  sentAt: z.string(),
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
  appended: z.array(
    z.object({
      text: TextSchema,
      channels: z
        .array(channel)
        .meta({ description: 'The channels whose message carries it.' }),
    }),
  ),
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
const PersonalChannelSchema = z.object({
  required: z.boolean(),
  enabled: z.boolean(),
});
const PersonalKindSchema = z.object({
  id: z.string(),
  group: z.enum(SCENARIO_GROUPS),
  category: TextSchema,
  name: TextSchema,
  trigger: TextSchema,
  channels: z.object({
    inbox: PersonalChannelSchema.optional(),
    push: PersonalChannelSchema.optional(),
    email: PersonalChannelSchema.optional(),
  }),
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
 * switches, words and retries, `test` for test sends, which only ever go to the caller. The history alone needs the
 * plugin's log grant `page:notification.logs` instead, as the plugin's own log API does.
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
      async (context) => {
        const scenarios = await settings().listScenarios();
        // The kinds the books send stop with them (.agents/rules/features.md).
        const off = await booksOff(app);
        return context.json({
          data: off
            ? scenarios.filter(({ id }) => !id.startsWith('erp2.accounting.'))
            : scenarios,
        });
      },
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
          'Whether each channel is configured on the server and of which type (never its host, key or sender), its switch, how many kinds use it; for push the enabled devices of the caller and of everyone, for email whether the caller has an address; `recipients` counts the whole company: how many enabled people the channel reaches out of all enabled people. Needs `notification.settings` read.',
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

    router.get(
      `${BASE}/channels/push/reminder`,
      allowed('read'),
      describeRoute({
        tags,
        summary: 'Whether the reminder to turn on push can be sent now',
        description:
          'People with no device that receives push (the whole company), when the last reminder went and to how many, and when the next may go (`nextAt`, null when now). `configured` is false when Web Push is not set up. Needs `notification.settings` read.',
        operationId: 'getPushReminder',
        responses: { '200': dataResponse(PushReminderStatusSchema), ...errors },
      }),
      async (context) =>
        context.json({
          data: await app.container.resolve(pushReminderToken).status(),
        }),
    );

    router.post(
      `${BASE}/channels/push/reminder`,
      allowed('update'),
      describeRoute({
        tags,
        summary: 'Remind everyone without a push device to turn it on',
        description: `One Inbox message to each enabled person with no device that receives push, sent with \`notify()\` through the notice outbox and written to the audit trail. At most one a day for the whole company: 429 \`REMINDER_RATE_LIMITED\` with \`metadata.retryAfterSeconds\`. 400 \`PUSH_NOT_CONFIGURED\` when Web Push is not set up, 400 \`NOTHING_TO_REMIND\` when everyone has a device. Needs \`notification.settings\` update.${keyNote}`,
        operationId: 'sendPushReminder',
        responses: { '200': dataResponse(PushReminderResultSchema), ...errors },
      }),
      async (context) => {
        const done = await translate(() =>
          app.container
            .resolve(pushReminderToken)
            .send(callerOf(context), operationKey(context)),
        );
        replayed(context, done.replayed);
        return context.json({ data: done.result });
      },
    );

    router.get(
      `${BASE}/history`,
      createMiddleware(async (context, next) => {
        if (!(await authzOf(context).can({ resource: LOGS, action: 'access' })))
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'NOTIFICATION_HISTORY_FORBIDDEN',
            domain: DOMAIN,
            message: `Needs ${LOGS.type}:${LOGS.id} access.`,
          });
        await next();
      }),
      describeRoute({
        tags,
        summary: 'Every channel delivery of every notification, filtered',
        description: `One row per delivery, newest first, paged by \`pageToken\` (pass \`meta.nextPageToken\` back unchanged; it is absent on the last page; a token this list did not issue answers 400 \`INVALID_PAGE_TOKEN\`). Filters: \`sourceType\` (kinds, comma separated), \`channel\`, \`status\`, \`tests\`, \`from\`/\`to\`; each narrows the others. Never carries the recipient, the message, the lease or the provider's idempotency data. Needs \`page:notification.logs\` access, the grant of the plugin's log (403 \`NOTIFICATION_HISTORY_FORBIDDEN\`).`,
        operationId: 'listNotificationHistory',
        responses: {
          '200': listResponse(
            HistoryEntrySchema,
            z.object({ nextPageToken: z.string().optional() }),
          ),
          '400': apiErrorResponse(
            400,
            'The `pageToken` was not issued by this list (`INVALID_PAGE_TOKEN`).',
          ),
          '401': apiErrorResponse(401),
          '403': apiErrorResponse(403),
          '500': apiErrorResponse(500),
        },
      }),
      apiValidator('query', HistoryQuery),
      async (context) => {
        const input = context.req.valid('query');
        const page = await translate(() =>
          settings().history({
            ...(input.sourceType?.length
              ? { sourceTypes: input.sourceType }
              : {}),
            ...(input.channel ? { channel: input.channel } : {}),
            ...(input.status ? { status: input.status } : {}),
            ...(input.tests ? { tests: true } : {}),
            ...(input.from ? { from: new Date(input.from) } : {}),
            ...(input.to ? { to: new Date(input.to) } : {}),
            pageSize: input.pageSize,
            ...(input.pageToken ? { pageToken: input.pageToken } : {}),
          }),
        );
        return context.json({
          data: page.data,
          meta: page.nextPageToken ? { nextPageToken: page.nextPageToken } : {},
        });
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

    // The signed-in person's own choices (Personal settings › Thông báo). No settings grant: everyone decides for
    // themselves which of the kinds the administrator lets through reach them, and only for themselves.
    router.get(
      `${BASE}/mine`,
      describeRoute({
        tags,
        summary:
          'The kinds of notification that can reach me, with my switches',
        description:
          'Only the channels the administrator lets through, per kind: `required` (cannot be turned off) and `enabled` (mine). Signed-in people only; no settings grant needed.',
        operationId: 'listMyNotificationKinds',
        responses: {
          '200': dataResponse(z.array(PersonalKindSchema)),
          ...errors,
        },
      }),
      async (context) =>
        context.json({
          data: await settings().personalKinds(callerOf(context).userId),
        }),
    );

    router.put(
      `${BASE}/mine/:scenarioId/channels/:channel`,
      describeRoute({
        tags,
        summary: 'Turn a channel of one kind on or off for me',
        description:
          'Only for myself. 400 `CHANNEL_NOT_SUPPORTED` for a channel the kind never uses for a person, 409 `CHANNEL_REQUIRED` for one that cannot be turned off.',
        operationId: 'setMyNotificationChannel',
        responses: { '200': dataResponse(PersonalKindSchema), ...errors },
      }),
      apiValidator('param', ScenarioChannelParams),
      apiValidator('json', Switch),
      async (context) => {
        const { scenarioId: id, channel: key } = context.req.valid('param');
        const { enabled } = context.req.valid('json');
        return context.json({
          data: await translate(() =>
            settings().setPersonalChoice(
              callerOf(context).userId,
              id,
              key,
              enabled,
            ),
          ),
        });
      },
    );

    return router;
  });

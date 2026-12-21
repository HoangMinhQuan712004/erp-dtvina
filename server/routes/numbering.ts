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

import {
  documentRegistryToken,
  type DocumentType,
} from '../documents/registry.js';
import { featuresServiceToken } from '../features/service.js';
import { shownSubsystem } from '../features/subsystem.js';
import {
  NumberingError,
  numberingServiceToken,
  numberingStatus,
} from '../numbering/service.js';
import { NUMBERING_RESETS, type NumberingReset } from '../numbering/pattern.js';
import { NUMBERING_SETTINGS } from '../providers/documents.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';

const SETTINGS = { type: 'settings', id: NUMBERING_SETTINGS.id } as const;
const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

async function translate<T>(work: () => Promise<T> | T): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof NumberingError)
      throw new ApiError({
        status: numberingStatus(error.reason),
        reason: error.reason,
        domain: 'numbering',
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

/**
 * A type the numbering page lists: every document, and every catalog numbered by its series. A catalog named by its own fields
 * (`naming`: languages, countries, units, warehouses…) never takes a number, so a pattern for it would change nothing.
 */
const numbered = (type: DocumentType): boolean =>
  !(type.kind === 'catalog' && type.naming);

const typeKey = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,47}$/u);
const TypeParams = z.object({ type: typeKey }).strict();
const SeriesParams = z.object({ seriesId: z.string().min(1).max(64) }).strict();
const reset = z.enum(NUMBERING_RESETS as [NumberingReset, ...NumberingReset[]]);
const Condition = z
  .object({
    field: z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/u),
    op: z.enum(['eq', 'ne', 'in']),
    value: z.union([
      z.string().max(200),
      z.number(),
      z.boolean(),
      z.null(),
      z.array(z.string().max(200)).max(100),
    ]),
  })
  .strict();
const SeriesInput = z
  .object({
    pattern: z.string().min(1).max(100),
    reset,
    conditions: z.array(Condition).max(10).optional(),
    active: z.boolean().optional(),
  })
  .strict();
const SeriesChanges = z
  .object({
    pattern: z.string().min(1).max(100).optional(),
    reset: reset.optional(),
    conditions: z.array(Condition).max(10).optional(),
    active: z.boolean().optional(),
  })
  .strict();
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/u)
  .optional();
const StateQuery = z
  .object({ unitId: z.string().min(1).max(64).optional(), date: day })
  .strict();
const PreviewInput = z
  .object({
    pattern: z.string().min(1).max(100),
    reset,
    unitId: z.string().min(1).max(64).optional(),
    date: day,
  })
  .strict();
const NextInput = z
  .object({
    next: z.number().int().min(1).max(2_000_000_000),
    unitId: z.string().min(1).max(64).optional(),
    /** A day of the period to set; today when left out. */
    date: day,
  })
  .strict();

const SeriesSchema = z.object({
  id: z.string(),
  type: z.string(),
  pattern: z.string(),
  conditions: z.array(Condition),
  sortOrder: z.number(),
  reset,
  active: z.boolean(),
  isDefault: z.boolean(),
  used: z.boolean(),
});
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '500': apiErrorResponse(500),
};
/** A `YYYY-MM-DD` day as the noon of that day in UTC, which falls on the same day in every business time zone. */
const noonOf = (date: string | undefined) =>
  date ? new Date(`${date}T12:00:00.000Z`) : undefined;

/**
 * `/api/numbering`: System settings › Đánh số chứng từ (numbering.md; build-plan.md, phase 7). Reading needs
 * `settings:numbering.series` read; every change needs its update, and is written to the audit trail.
 */
export const numberingRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const numbering = () => app.container.resolve(numberingServiceToken);
    const allowed = (action: 'read' | 'update') =>
      createMiddleware(async (context, next) => {
        await authzOf(context).require({ resource: SETTINGS, action });
        await next();
      });

    router.use('/numbering/*', auth.required(), authz.middleware());

    router.get(
      '/numbering/types',
      allowed('read'),
      describeRoute({
        tags: ['Numbering'],
        summary: 'Document types and catalogs that are numbered',
        description: 'Every registered type; `title` is a translation key.',
        operationId: 'listNumberingTypes',
        responses: {
          '200': dataResponse(
            z.array(
              z.object({
                type: z.string(),
                kind: z.enum(['document', 'catalog']),
                title: z.string(),
                subsystem: z.string(),
              }),
            ),
          ),
          ...errors,
        },
      }),
      async (context) => {
        const off = await app.container.resolve(featuresServiceToken).closed();
        return context.json({
          data: app.container
            .resolve(documentRegistryToken)
            .list()
            .filter(numbered)
            .filter((type) => !off.types.has(type.key))
            .map((type) => ({
              type: type.key,
              kind: type.kind,
              title: type.title,
              subsystem: shownSubsystem(type.key, type.subsystem, off),
            })),
        });
      },
    );

    router.get(
      '/numbering/overview',
      allowed('read'),
      describeRoute({
        tags: ['Numbering'],
        summary: 'Every numbered type with its patterns and next numbers',
        description:
          'What `GET /numbering/types/:type` answers for each type, in one call, for the page that lists every type in one table. `date` is the day the next numbers are read for (today by default); a pattern with {DV} has no next number here.',
        operationId: 'getNumberingOverview',
        responses: {
          '200': dataResponse(
            z.array(
              z.object({
                type: z.string(),
                kind: z.enum(['document', 'catalog']),
                title: z.string(),
                subsystem: z.string(),
                manualNumber: z.boolean(),
                manualSetting: z.boolean().nullable(),
                series: z.array(
                  SeriesSchema.extend({
                    next: z.string().nullable(),
                    nextValue: z.number(),
                    periodKey: z.string(),
                    usedInPeriod: z.number(),
                    capacity: z.number().nullable(),
                    nearlyFull: z.boolean(),
                    lastIssued: z
                      .object({ number: z.string(), at: z.string() })
                      .nullable(),
                  }),
                ),
              }),
            ),
          ),
          ...errors,
        },
      }),
      apiValidator('query', z.object({ date: day }).strict()),
      async (context) => {
        const { date } = context.req.valid('query');
        const off = await app.container.resolve(featuresServiceToken).closed();
        const keys = app.container
          .resolve(documentRegistryToken)
          .list()
          .filter(numbered)
          .map((type) => type.key)
          .filter((key) => !off.types.has(key));
        // A few types at a time: each one reads its counters, and the page asks for all of them at once.
        const data = [];
        for (let from = 0; from < keys.length; from += 8)
          data.push(
            ...(await Promise.all(
              keys
                .slice(from, from + 8)
                .map((key) =>
                  translate(() => numbering().state(key, { at: noonOf(date) })),
                ),
            )),
          );
        return context.json({
          data: data.map((type) => ({
            ...type,
            subsystem: shownSubsystem(type.type, type.subsystem, off),
          })),
        });
      },
    );

    router.get(
      '/numbering/types/:type',
      allowed('read'),
      describeRoute({
        tags: ['Numbering'],
        summary: "A type's patterns, in the order they are tried",
        description:
          "Each pattern with the number it issues next (`next`) on `date` (today by default); a pattern with {DV} shows it only for `unitId`. The default pattern, without conditions, is last. `manualNumber` says whether a number may be typed by hand; `manualSetting` is the administrator's choice (null: documents off, catalogs on).",
        operationId: 'getNumberingType',
        responses: {
          '200': dataResponse(
            z.object({
              type: z.string(),
              kind: z.enum(['document', 'catalog']),
              title: z.string(),
              subsystem: z.string(),
              manualNumber: z.boolean(),
              manualSetting: z.boolean().nullable(),
              series: z.array(
                SeriesSchema.extend({
                  next: z.string().nullable(),
                  nextValue: z.number(),
                  periodKey: z.string(),
                  usedInPeriod: z.number(),
                  capacity: z.number().nullable(),
                  nearlyFull: z.boolean(),
                  lastIssued: z
                    .object({ number: z.string(), at: z.string() })
                    .nullable(),
                }),
              ),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('param', TypeParams),
      apiValidator('query', StateQuery),
      async (context) => {
        const { type } = context.req.valid('param');
        const { unitId, date } = context.req.valid('query');
        return context.json({
          data: await translate(() =>
            numbering().state(type, { unitId, at: noonOf(date) }),
          ),
        });
      },
    );

    router.get(
      '/numbering/series/:seriesId/nextNumbers',
      allowed('read'),
      describeRoute({
        tags: ['Numbering'],
        summary: 'The next numbers a pattern would issue, read only',
        description:
          'The following `count` numbers (3 by default) on `date` (today by default); a pattern with {DV} needs `unitId`. Reads the counter and never raises it, so asking reserves nothing.',
        operationId: 'getNumberingNextNumbers',
        responses: {
          '200': dataResponse(z.object({ numbers: z.array(z.string()) })),
          ...errors,
        },
      }),
      apiValidator('param', z.object({ seriesId: z.string().min(1).max(64) })),
      apiValidator(
        'query',
        z
          .object({
            count: z.coerce.number().int().min(1).max(10).default(3),
            unitId: z.string().min(1).max(64).optional(),
            date: day,
          })
          .strict(),
      ),
      async (context) => {
        const { seriesId } = context.req.valid('param');
        const { count, unitId, date } = context.req.valid('query');
        return context.json({
          data: {
            numbers: await translate(() =>
              numbering().nextNumbers(seriesId, {
                count,
                unitId,
                at: noonOf(date),
              }),
            ),
          },
        });
      },
    );

    router.post(
      '/numbering/types/:type/preview',
      allowed('read'),
      describeRoute({
        tags: ['Numbering'],
        summary: 'The first number a pattern would issue',
        description:
          'Checks the pattern as saving would (one counter, fixed text first, a reset the pattern shows) and renders number 1 on `date`, without saving or raising anything.',
        operationId: 'previewNumberingPattern',
        responses: {
          '200': dataResponse(z.object({ number: z.string() })),
          ...errors,
        },
      }),
      apiValidator('param', TypeParams),
      apiValidator('json', PreviewInput),
      async (context) => {
        const { type } = context.req.valid('param');
        const input = context.req.valid('json');
        const number = await translate(() =>
          numbering().preview(type, {
            pattern: input.pattern,
            reset: input.reset,
            unitId: input.unitId,
            at: noonOf(input.date),
          }),
        );
        return context.json({ data: { number } });
      },
    );

    router.post(
      '/numbering/types/:type/series',
      allowed('update'),
      describeRoute({
        tags: ['Numbering'],
        summary: 'Add a pattern',
        description:
          'Placed just above the default pattern, with at least one condition. Its fixed text may not start, or be started by, that of another pattern of the type (400 `NUMBERING_PREFIX_TAKEN`).' +
          RECEIPT_NOTE,
        operationId: 'createNumberingSeries',
        responses: { '201': dataResponse(SeriesSchema), ...errors },
      }),
      apiValidator('param', TypeParams),
      apiValidator('json', SeriesInput),
      async (context) => {
        const { type } = context.req.valid('param');
        const input = context.req.valid('json');
        // One click adds one pattern (numbering.md, "Submission keys").
        const receipt = operationReceipt(
          context,
          app.appName,
          authzOf(context).identity.principal.id,
        );
        const series = await translate(() =>
          numbering().addSeries(type, input, receipt),
        );
        markReplayed(context, receipt);
        return context.json({ data: series }, 201);
      },
    );

    router.put(
      '/numbering/types/:type/order',
      allowed('update'),
      describeRoute({
        tags: ['Numbering'],
        summary: 'Order the patterns',
        description:
          'Every pattern but the default one, each once, in the order they are tried; the default stays last.',
        operationId: 'orderNumberingSeries',
        responses: { '204': emptyResponse('Saved.'), ...errors },
      }),
      apiValidator('param', TypeParams),
      apiValidator(
        'json',
        z.object({ ids: z.array(z.string().min(1).max(64)).max(100) }).strict(),
      ),
      async (context) => {
        const { type } = context.req.valid('param');
        const { ids } = context.req.valid('json');
        await translate(() => numbering().reorder(type, ids));
        return context.body(null, 204);
      },
    );

    router.put(
      '/numbering/types/:type/settings',
      allowed('update'),
      describeRoute({
        tags: ['Numbering'],
        summary: 'Allow or forbid typing a number by hand',
        description:
          '`manualNumber` true or false, or null to follow the default (documents off, catalogs on). A typed number must be free; a generated one then skips the typed ones.',
        operationId: 'updateNumberingSettings',
        responses: { '204': emptyResponse('Saved.'), ...errors },
      }),
      apiValidator('param', TypeParams),
      apiValidator(
        'json',
        z.object({ manualNumber: z.boolean().nullable() }).strict(),
      ),
      async (context) => {
        const { type } = context.req.valid('param');
        const { manualNumber } = context.req.valid('json');
        await translate(() => numbering().setManual(type, manualNumber));
        return context.body(null, 204);
      },
    );

    router.patch(
      '/numbering/series/:seriesId',
      allowed('update'),
      describeRoute({
        tags: ['Numbering'],
        summary: 'Change a pattern',
        description:
          'Once a pattern has issued a number its text and reset are fixed (400 `NUMBERING_SERIES_USED`; add a new pattern instead); its conditions and "in use" stay editable. The default pattern keeps no conditions and stays in use (`NUMBERING_DEFAULT_LOCKED`).',
        operationId: 'updateNumberingSeries',
        responses: { '200': dataResponse(SeriesSchema), ...errors },
      }),
      apiValidator('param', SeriesParams),
      apiValidator('json', SeriesChanges),
      async (context) => {
        const { seriesId } = context.req.valid('param');
        const changes = context.req.valid('json');
        const series = await translate(() =>
          numbering().updateSeries(seriesId, changes),
        );
        return context.json({ data: series });
      },
    );

    router.delete(
      '/numbering/series/:seriesId',
      allowed('update'),
      describeRoute({
        tags: ['Numbering'],
        summary: 'Remove a pattern that never issued a number',
        description:
          'A used pattern is stopped instead (`NUMBERING_SERIES_USED`); the default one is never removed.',
        operationId: 'deleteNumberingSeries',
        responses: { '204': emptyResponse('Removed.'), ...errors },
      }),
      apiValidator('param', SeriesParams),
      async (context) => {
        const { seriesId } = context.req.valid('param');
        await translate(() => numbering().removeSeries(seriesId));
        return context.body(null, 204);
      },
    );

    router.put(
      '/numbering/series/:seriesId/next',
      allowed('update'),
      describeRoute({
        tags: ['Numbering'],
        summary: 'Set the next number of a period',
        description:
          'For the period that `date` (today by default) falls in, and for `unitId` when the pattern has {DV}. It must be above the largest number already issued there (400 `NUMBERING_NEXT_TOO_LOW`).',
        operationId: 'setNumberingNext',
        responses: {
          '200': dataResponse(
            z.object({
              periodKey: z.string(),
              unitKey: z.string(),
              next: z.number(),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('param', SeriesParams),
      apiValidator('json', NextInput),
      async (context) => {
        const { seriesId } = context.req.valid('param');
        const input = context.req.valid('json');
        const result = await translate(() =>
          numbering().setNext(seriesId, {
            next: input.next,
            unitId: input.unitId,
            at: noonOf(input.date),
          }),
        );
        return context.json({ data: result });
      },
    );

    return router;
  });

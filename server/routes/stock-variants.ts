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
import { databaseManagerToken } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { stockError } from '../stock/errors.js';
import { CREATE_NOW_MAX, variantJobs } from '../stock/variant-queue.js';
import { freshCombinations, makeVariants } from '../stock/variant-make.js';
import { numberingServiceToken } from '../numbering/service.js';
import { scanCode, suggestBatches } from '../stock/scan.js';
import {
  attributeUsage,
  variantGrid,
  variantReport,
} from '../stock/variant-views.js';
import { MAX_VARIANT_COMBINATIONS } from '../stock/variants.js';
import { callerOf, translate } from './documents.js';

/**
 * `/api/stock/scan` (what a scanned code names) and `/api/stock/variants/*` (the variants of an item template, K57a;
 * docs/design/kho-fields/k5-k6-ma-vach-se-ri-bien-the.md, parts 1 and 5). Each path owns its check: reading is `view` of the item,
 * making variants is `create` of the item. Both close with their switch (`itemBarcodes`, `itemVariants`; server/features/manifest.ts).
 */
const tags = ['Stock'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};
const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

const Any = z.record(z.string(), z.unknown());
const Id = z.string().min(1).max(64);
const IdParams = z.object({ id: Id }).strict();
const ScanQuery = z
  .object({ code: z.string().min(1).max(140) })
  .strict();
const SuggestQuery = z.object({ text: z.string().min(1).max(140) }).strict();
const List = (max: number) =>
  z
    .string()
    .max(7000)
    .optional()
    .transform((value) => (value ? value.split(',').filter(Boolean) : []))
    .pipe(z.array(Id).max(max));
const CodesQuery = z
  .object({ count: z.coerce.number().int().min(1).max(60).default(30) })
  .strict();

const ReportQuery = z
  .object({ templates: List(50), itemGroups: List(50), warehouses: List(50) })
  .strict();
/** All the variants one call asks for; ten or more are made by a job. */
const BATCH = MAX_VARIANT_COMBINATIONS;
const CreateBody = z
  .object({
    combinations: z
      .array(z.record(z.string().min(1).max(64), z.string().min(1).max(140)))
      .min(1)
      .max(BATCH),
  })
  .strict();

export const stockVariantRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const database = () =>
      app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);

    const may = async (context: Context, action: string): Promise<void> => {
      const registered = app.container.resolve(documentRegistryToken).get('item');
      const decision = registered
        ? await authzOf(context).authorize({
            resource: { type: 'composite', id: registered.compositeId },
            action,
          })
        : undefined;
      if (!decision || decision.effect === 'deny')
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACTION_DENIED',
          domain: 'accounting',
          message: `You may not ${action} items.`,
        });
    };

    router.use('/stock/scan', auth.required(), authz.middleware());
    router.use('/stock/scan/*', auth.required(), authz.middleware());
    router.use('/stock/variants/*', auth.required(), authz.middleware());

    router.get(
      '/stock/scan',
      describeRoute({
        tags,
        summary: 'What a scanned code names',
        description:
          'The items (by a barcode of the item or by its code), batches and warehouses that `code` names, barcodes first. An item template never comes back: it holds no stock. An empty list means no item, batch or warehouse has that code. Needs view on the item.',
        operationId: 'stockScan',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('query', ScanQuery),
      async (context) => {
        await may(context, 'view');
        const { code } = context.req.valid('query');
        return context.json({
          data: { matches: await scanCode(database(), code) },
        });
      },
    );

    router.get(
      '/stock/scan/batches',
      describeRoute({
        tags,
        summary: 'Batch numbers that hold a text',
        description:
          'Up to eight batches whose number holds `text` (two characters or more), newest first, for the suggestions of the scan box. Needs view on the item.',
        operationId: 'stockScanBatches',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('query', SuggestQuery),
      async (context) => {
        await may(context, 'view');
        const { text } = context.req.valid('query');
        return context.json({
          data: await suggestBatches(database(), text),
        });
      },
    );

    router.get(
      '/stock/variants/report',
      describeRoute({
        tags,
        summary: 'Item variant details',
        description:
          'The templates with their variants as a tree: one column for each attribute, the stock, what left in the last 30 days and the days the stock lasts at that rate. `templates`, `itemGroups` and `warehouses` are comma-separated ids and narrow the report. Needs view on the item.',
        operationId: 'stockVariantReport',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('query', ReportQuery),
      async (context) => {
        await may(context, 'view');
        const query = context.req.valid('query');
        const report = await variantReport(database(), query);
        const registered = app.container.resolve(documentRegistryToken).get('item');
        const levels = registered
          ? await app.container
              .resolve(documentServiceToken)
              .groupLevels(callerOf(context), registered)
          : undefined;
        // The average cost is the item's money: without its group "Giá mua, giá vốn" the column is left out.
        const priced = !!levels && (levels.get('cost') ?? 'edit') !== 'hidden';
        return context.json({
          data: priced
            ? report
            : {
                ...report,
                priced: false,
                rows: report.rows.map((row) => ({ ...row, avgRate: null })),
              },
        });
      },
    );

    router.get(
      '/stock/variants/attributes/:id/usage',
      describeRoute({
        tags,
        summary: 'What uses an item attribute',
        description:
          'The templates that vary by the attribute, how many variants carry a value of it and how many use each value. Needs view on the item attribute.',
        operationId: 'stockAttributeUsage',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('param', IdParams),
      async (context) => {
        await may(context, 'view');
        const { id } = context.req.valid('param');
        return context.json({ data: await attributeUsage(database(), id) });
      },
    );

    router.get(
      '/stock/variants/:id/codes',
      describeRoute({
        tags,
        summary: 'The codes the next variants would take',
        description:
          'The next `count` codes the numbering page would issue for a new variant of this template (the pattern its group and fields pick), read only: the counter is not raised, so showing them reserves nothing. An empty list when the numbering cannot say (a pattern that needs a unit, or none that applies). Needs view on the item.',
        operationId: 'stockVariantCodes',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('param', IdParams),
      apiValidator('query', CodesQuery),
      async (context) => {
        await may(context, 'view');
        const { id } = context.req.valid('param');
        const { count } = context.req.valid('query');
        const caller = callerOf(context);
        const codes = await translate(async () => {
          const template = await documents().get(caller, 'item', id);
          const numbering = app.container.resolve(numberingServiceToken);
          try {
            const plan = await numbering.plan('item', template);
            return await numbering.nextNumbers(plan.series.id, { count });
          } catch {
            return [];
          }
        });
        return context.json({ data: { codes } });
      },
    );

    router.get(
      '/stock/variants/:id/grid',
      describeRoute({
        tags,
        summary: 'The variants of a template',
        description:
          'The attributes of the template with the values a person may pick, and each variant with its value of each attribute, its stock and what left in the last 30 days. 404 when the item is not a template. Needs view on the item.',
        operationId: 'stockVariantGrid',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('param', IdParams),
      async (context) => {
        await may(context, 'view');
        const { id } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await documents().get(caller, 'item', id);
          return variantGrid(database(), id);
        });
        if (!data)
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'NOT_FOUND',
            domain: 'accounting',
            message: 'The item is not a template with variants.',
          });
        return context.json({ data });
      },
    );

    router.post(
      '/stock/variants/:id',
      describeRoute({
        tags,
        summary: 'Make variants of a template',
        description:
          `Makes one variant for each combination (a value of each attribute, by attribute id) that does not exist yet and answers the ones made and the ones that already existed. A variant takes the fields and tables of the template a copy takes, its attribute rows, and a code from the numbering (typed or issued as the numbering page says). At most ${MAX_VARIANT_COMBINATIONS} variants a template. Ten or more new ones are made by a background job: the answer is 202 with { queued: true, count }. Needs create on the item.`,
        operationId: 'stockVariantCreate',
        responses: { '200': dataResponse(Any), '202': dataResponse(Any), ...errors },
      }),
      apiValidator('param', IdParams),
      apiValidator('json', CreateBody),
      async (context) => {
        await may(context, 'create');
        const { id } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        // A few variants are made while the person waits; ten or more run as a job (item.js 1472-1489) and the answer says so.
        const queue = variantJobs();
        const { fresh } = await translate(async () => {
          const counted = await freshCombinations(
            database(),
            id,
            body.combinations,
          );
          if (counted.made + counted.fresh.length > MAX_VARIANT_COMBINATIONS)
            throw stockError(
              'ACCOUNTING_STOCK_VARIANT_TOO_MANY',
              `A template has at most ${MAX_VARIANT_COMBINATIONS} variants.`,
            );
          return counted;
        });
        if (queue && fresh.length > CREATE_NOW_MAX) {
          const identity = caller.authz.identity;
          if (!identity.keyScope) {
            await queue.enqueue({
              kind: 'create',
              templateId: id,
              combinations: fresh,
              userId: caller.userId,
              identity: {
                principal: {
                  type: identity.principal.type,
                  id: identity.principal.id,
                },
                ...(identity.subjects
                  ? {
                      subjects: identity.subjects.map((item) => ({
                        type: item.type,
                        id: item.id,
                      })),
                    }
                  : {}),
              },
            });
            return context.json(
              { data: { queued: true, count: fresh.length } },
              202,
            );
          }
        }
        const data = await translate(() =>
          makeVariants(
            { database, documents },
            caller,
            id,
            body.combinations,
          ),
        );
        return context.json({ data });
      },
    );

    return router;
  });

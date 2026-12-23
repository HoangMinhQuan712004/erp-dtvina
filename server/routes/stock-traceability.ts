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
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';

import { companyToday } from '../accounting/company-today.js';
import { documentServiceToken } from '../documents/service.js';
import { reachFor } from '../stock/reports-reach.js';
import { withoutCost } from '../stock/voucher-figures.js';
import type { Reach } from '../stock/reports-shared.js';
import { peekLotNumber } from '../stock/lot-numbering.js';
import {
  availableSerials,
  batchBalance,
  batchesOfItem,
  expiredLots,
  expiryReport,
  serialHistory,
  serialLedger,
  serialOverview,
  suggestBatches,
  expiryAlertDays,
  traceReport,
} from '../stock/traceability.js';
import { callerOf, translate } from './documents.js';

/**
 * Lots, serials and tracing (K57b; docs/design/kho-fields/k5-k6-ma-vach-se-ri-bien-the.md, parts 2 to 4), under `/api/stock/`:
 * - `trace/*`: the reports. `batches` (the tab "Lô" of an item) and `batch-balance` (Tồn theo lô) are always there, the lot is the core
 *   of Kho; `trace` closes with `traceability`, `expiry` with `batchExpiry`, `serial-ledger` with `serialNumbers`.
 * - `serials/*`: what a voucher line picks serials from, and the history of one serial; closes with `serialNumbers`.
 * - `batch-expiry/*`: the suggestion of the lot that expires first and the lots to throw away; closes with `batchExpiry`.
 * Each path owns its check (`stock.ledger` read) and the reach of the caller over items and warehouses cuts what it answers. Reading
 * only: the ledger is written by the vouchers.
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
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const Flag = z
  .enum(['0', '1', 'true', 'false'])
  .transform((value) => value === '1' || value === 'true');

const BatchesQuery = z.object({ itemCode: Id }).strict();
const BalanceQueryShape = z
  .object({
    from: Day.optional(),
    to: Day.optional(),
    itemCode: Id.optional(),
    warehouse: Id.optional(),
    batchNo: z.string().min(1).max(140).optional(),
    hideEmpty: Flag.optional(),
  })
  .strict();
const ExpiryQueryShape = z
  .object({ from: Day.optional(), to: Day.optional(), itemCode: Id.optional() })
  .strict();
const TraceQueryShape = z
  .object({
    itemCode: Id.optional(),
    batchNo: z.string().min(1).max(140).optional(),
    serialNo: z.string().min(1).max(140).optional(),
    direction: z.enum(['back', 'forward', 'both']).default('both'),
  })
  .strict();
const LotMovesQuery = z
  .object({ itemCode: Id, batchNo: z.string().min(1).max(140) })
  .strict();
const SerialLedgerQuery = z
  .object({
    itemCode: Id,
    warehouse: Id.optional(),
    serialNo: z.string().min(1).max(140).optional(),
    until: Day.optional(),
  })
  .strict();
const PickQuery = z
  .object({
    itemCode: Id,
    warehouse: Id,
    q: z.string().max(140).optional(),
    limit: z.coerce.number().int().min(1).max(500).default(200),
  })
  .strict();
const OverviewQuery = z.object({ itemCode: Id }).strict();
const IdParams = z.object({ id: Id }).strict();
const SuggestBody = z
  .object({
    warehouse: Id,
    lines: z
      .array(z.object({ itemCode: Id, qty: z.number().positive().max(1e12) }).strict())
      .min(1)
      .max(200),
  })
  .strict();
const ExpiredQuery = z.object({ warehouse: Id }).strict();

export const stockTraceabilityRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const database = () =>
      app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);

    const allowed = createMiddleware(async (context, next) => {
      await authzOf(context).require({
        resource: { type: 'settings', id: 'stock.ledger' },
        action: 'read',
      });
      await next();
    });
    const reachOf = async (context: Context): Promise<Reach> => {
      const reach = await reachFor(documents(), callerOf(context));
      if (!reach)
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACTION_DENIED',
          domain: 'accounting',
          message: 'You may not view items or warehouses.',
        });
      return reach;
    };

    router.use('/stock/trace/*', auth.required(), authz.middleware());
    router.use('/stock/serials/*', auth.required(), authz.middleware());
    router.use('/stock/lots/*', auth.required(), authz.middleware());
    router.use('/stock/batch-expiry/*', auth.required(), authz.middleware());

    router.get(
      '/stock/trace/batches',
      allowed,
      describeRoute({
        tags,
        summary: 'The lots of an item',
        description:
          'Each lot of the item in each warehouse it is held in: quantity, dates, days to its expiry and its first receipt; and the two things the data says to do (the lot past its expiry that still holds stock, the lot that expires within 30 days with how fast the item went out).',
        operationId: 'stockTraceBatches',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('query', BatchesQuery),
      async (context) => {
        const { itemCode } = context.req.valid('query');
        const reach = await reachOf(context);
        return context.json({
          data: await translate(() => batchesOfItem(database(), reach, itemCode)),
        });
      },
    );

    router.get(
      '/stock/trace/batch-balance',
      allowed,
      describeRoute({
        tags,
        summary: 'Tồn theo lô',
        description:
          'Per item, warehouse and lot: the opening, what went in and out, and what is left on the last day (ERPNext Batch-Wise Balance History). The date columns come only when a lot has an expiry date.',
        operationId: 'stockTraceBatchBalance',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('query', BalanceQueryShape),
      async (context) => {
        const query = context.req.valid('query');
        const today = companyToday();
        const from = query.from ?? `${today.slice(0, 4)}-01-01`;
        const to = query.to ?? today;
        if (from > to)
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'RANGE_INVALID',
            domain: 'accounting',
            message: 'The first day is after the last.',
          });
        const reach = await reachOf(context);
        const report = await translate(() =>
          batchBalance(database(), reach, {
            from,
            to,
            itemCode: query.itemCode,
            warehouse: query.warehouse,
            batchNo: query.batchNo,
            hideEmpty: query.hideEmpty ?? true,
          }),
        );
        // The value of a lot is its cost: whoever sees none gets the quantities only (G5).
        return context.json({
          data: (await documents().seesMoney(callerOf(context), 'cost'))
            ? report
            : withoutCost(report, ['closingValue']),
        });
      },
    );

    router.get(
      '/stock/trace/expiry',
      allowed,
      describeRoute({
        tags,
        summary: 'Lô sắp hết hạn',
        description:
          'The lots that hold stock and expire between two days (by default every lot up to 30 days ahead), with the three counts of the strip and, for each lot, what to do: throw it away, move it or use it first, or nothing (ERPNext Batch Item Expiry Status).',
        operationId: 'stockTraceExpiry',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('query', ExpiryQueryShape),
      async (context) => {
        const query = context.req.valid('query');
        const today = companyToday();
        const to = query.to ?? new Date(Date.parse(`${today}T00:00:00.000Z`) + (await translate(() => expiryAlertDays(database()))) * 86_400_000).toISOString().slice(0, 10);
        const from = query.from ?? '1970-01-01';
        if (from > to)
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'RANGE_INVALID',
            domain: 'accounting',
            message: 'The first day is after the last.',
          });
        const reach = await reachOf(context);
        return context.json({
          data: await translate(() =>
            expiryReport(database(), reach, { from, to, itemCode: query.itemCode }),
          ),
        });
      },
    );

    router.get(
      '/stock/trace/trace',
      allowed,
      describeRoute({
        tags,
        summary: 'Truy vết',
        description:
          'The vouchers a lot or a serial went through, the one that brought it in (and who from) first, with what was left after each. `direction` is back (to the source), forward (to where it went) or both. Past 500 vouchers it answers `tooMany` and the lots that hold stock. The sale of a lot comes with Bán hàng.',
        operationId: 'stockTraceTrace',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('query', TraceQueryShape),
      async (context) => {
        const query = context.req.valid('query');
        if (!query.batchNo && !query.serialNo)
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'TRACE_SUBJECT_MISSING',
            domain: 'accounting',
            message: 'Name a lot (with its item) or a serial number.',
          });
        if (query.batchNo && !query.itemCode && !query.serialNo)
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'TRACE_SUBJECT_MISSING',
            domain: 'accounting',
            message: 'A lot is named with its item.',
          });
        const reach = await reachOf(context);
        return context.json({
          data: await translate(() => traceReport(database(), reach, query)),
        });
      },
    );

    router.get(
      '/stock/trace/serial-ledger',
      allowed,
      describeRoute({
        tags,
        summary: 'Sổ sê-ri',
        description:
          'Every move of the serial numbers of one item: day, voucher, warehouse, serial, rate, and who it came from (ERPNext Serial No Ledger). The summary counts the serials by state.',
        operationId: 'stockTraceSerialLedger',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('query', SerialLedgerQuery),
      async (context) => {
        const query = context.req.valid('query');
        const reach = await reachOf(context);
        return context.json({
          data: await translate(() => serialLedger(database(), reach, query)),
        });
      },
    );

    router.get(
      '/stock/serials/pick',
      allowed,
      describeRoute({
        tags,
        summary: 'The serials a line can issue',
        description:
          'The serial numbers of an item that are in the warehouse and can be issued, the one received first first. Searchable by part of the number.',
        operationId: 'stockSerialsPick',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('query', PickQuery),
      async (context) => {
        const query = context.req.valid('query');
        const reach = await reachOf(context);
        return context.json({
          data: await translate(() => availableSerials(database(), reach, query)),
        });
      },
    );

    // The lot's own screen (xem-lo) in a project of short forms: the same trail as "Truy vết", which is a switch of its own.
    router.get(
      '/stock/lots/moves',
      allowed,
      describeRoute({
        tags,
        summary: 'What moved a lot',
        description:
          'What is left of the lot, what came in and went out, and the vouchers that moved it, oldest first, with what was left after each. No money. Needs view on the stock ledger.',
        operationId: 'stockLotMoves',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('query', LotMovesQuery),
      async (context) => {
        const query = context.req.valid('query');
        const reach = await reachOf(context);
        return context.json({
          data: await translate(() =>
            traceReport(database(), reach, { ...query, direction: 'both' }),
          ),
        });
      },
    );

    router.get(
      '/stock/lots/next',
      allowed,
      describeRoute({
        tags,
        summary: 'The next numbers of lots and serials',
        description:
          'The numbers the next lot and the next serial number get from the numbering page, read only, and the pattern each comes from.',
        operationId: 'stockLotsNext',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      async (context) =>
        context.json({
          data: {
            batch: await peekLotNumber('batch'),
            serialNo: await peekLotNumber('serialNo'),
          },
        }),
    );

    router.get(
      '/stock/serials/overview',
      allowed,
      describeRoute({
        tags,
        summary: 'The serials of an item at a glance',
        description:
          'How many serials the item has in each state, and the number the numbering page gives next.',
        operationId: 'stockSerialsOverview',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('query', OverviewQuery),
      async (context) => {
        const { itemCode } = context.req.valid('query');
        const reach = await reachOf(context);
        return context.json({
          data: {
            ...(await translate(() => serialOverview(database(), reach, itemCode))),
            next: await peekLotNumber('serialNo'),
          },
        });
      },
    );

    router.get(
      '/stock/serials/:id/history',
      allowed,
      describeRoute({
        tags,
        summary: 'The history of one serial',
        description:
          'The serial and every live move of it, the latest first. 404 when the serial does not exist or is out of the caller\'s reach.',
        operationId: 'stockSerialHistory',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('param', IdParams),
      async (context) => {
        const { id } = context.req.valid('param');
        const reach = await reachOf(context);
        const found = await translate(() => serialHistory(database(), reach, id));
        if (!found)
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'SERIAL_NOT_FOUND',
            domain: 'accounting',
            message: 'There is no such serial number.',
          });
        return context.json({ data: found });
      },
    );

    router.post(
      '/stock/batch-expiry/suggest',
      allowed,
      describeRoute({
        tags,
        summary: 'The lots to take first',
        description:
          'For the quantities a voucher issues from a warehouse, the lots that expire first (the lots received first for an item with no expiry date). It never fills a line: the person confirms. An item priced by lot gets none. A lot past its expiry or switched off is not offered.',
        operationId: 'stockBatchExpirySuggest',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('json', SuggestBody),
      async (context) => {
        const body = context.req.valid('json');
        const reach = await reachOf(context);
        return context.json({
          data: await translate(() => suggestBatches(database(), reach, body)),
        });
      },
    );

    router.get(
      '/stock/batch-expiry/expired',
      allowed,
      describeRoute({
        tags,
        summary: 'The lots past their expiry',
        description:
          'Every lot past its expiry date that still holds stock in the warehouse: what "Lấy lô hết hạn" puts on a disposal voucher (ERPNext `get_expired_batch_items`).',
        operationId: 'stockBatchExpiryExpired',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('query', ExpiredQuery),
      async (context) => {
        const { warehouse } = context.req.valid('query');
        const reach = await reachOf(context);
        return context.json({
          data: await translate(() => expiredLots(database(), reach, { warehouse })),
        });
      },
    );

    return router;
  });

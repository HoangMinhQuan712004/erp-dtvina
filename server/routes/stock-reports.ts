import { booksOff } from '../features/company-access.js';
import { excelTranslate } from './excel.js';
import { featuresServiceToken } from '../features/service.js';
import {
  withoutBookAccounts,
  withoutHomeParts,
} from '../features/stock-views.js';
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
import { userAdministrationServiceToken } from '@nocobase/app-plugin-authentication/server';
import { databaseManagerToken } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';

import { companyToday } from '../accounting/company-today.js';
import { documentServiceToken } from '../documents/service.js';
import {
  bookDetail,
  bookSummary,
  valueComparison,
} from '../stock/reports-books.js';
import { documentRegistryToken } from '../documents/registry.js';
import { workGateToken } from '../process/work.js';
import { buildBoard } from '../home-board/board.js';
import { registerBoardReader } from '../home-board/readers.js';
import type { BoardOptions } from '../home-board/board.js';
import {
  stockExtras,
  stockSteps,
  storeStart,
  withStoreHas,
} from '../stock/board.js';
import { stockHome } from '../stock/reports-home.js';
import { reachFor } from '../stock/reports-reach.js';
import { withoutCost } from '../stock/voucher-figures.js';
import { EVERYTHING, type Reach } from '../stock/reports-shared.js';
import { balanceReport, ledgerReport } from '../stock/reports.js';
import { reportOptions } from '../stock/reports-options.js';
import { excelServiceToken, type ExcelActor } from '../excel/service.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { callerOf, translate } from './documents.js';

/**
 * `/api/stock/reports`: Sổ kho, Tồn kho, the two books of the circulars, the comparison with the general ledger, the home of Kho and the
 * Excel file of each (K3; docs/design/kho-ui.md, mục 3 đến 5; `.agents/rules/stock.md`, "K3"). Each path owns its check: the settings item
 * `stock.ledger` read (the comparison and its figures: `stock.comparison`), and the caller's view scope over items and warehouses, so a
 * person sees the stock of the records they may open. Nothing here writes.
 */
const tags = ['Stock'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
};
const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

function actorOf(context: Context): ExcelActor {
  const authz = authzOf(context);
  const user = (
    context.var as {
      auth?: {
        user?: { name?: string; username?: string | null; email?: string };
      };
    }
  ).auth?.user;
  return {
    authz,
    userId: authz.identity.principal.id,
    ...(user?.name ? { userName: user.name } : {}),
    ...(user?.username || user?.email
      ? { account: (user.username || user.email)! }
      : {}),
  };
}

const Any = z.record(z.string(), z.unknown());
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const Id = z.string().min(1).max(64);
const Page = z.coerce.number().int().min(0).max(1_000_000).default(0);
const Size = z.coerce.number().int().min(1).max(200).default(50);

const LedgerQuery = z
  .object({
    from: Day.optional(),
    to: Day.optional(),
    item: Id.optional(),
    warehouse: Id.optional(),
    kind: z.enum(['entry', 'count', 'invoice']).optional(),
    offset: Page,
    limit: Size,
  })
  .strict();
const BalanceQuery = z
  .object({
    asOf: Day.optional(),
    warehouse: Id.optional(),
    group: Id.optional(),
    view: z.enum(['item', 'warehouse']).default('item'),
    tile: z.enum(['all', 'provisional', 'low']).optional(),
    search: z.string().max(100).optional(),
    zero: z
      .enum(['0', '1'])
      .optional()
      .transform((value) => value === '1'),
    offset: Page,
    limit: Size,
  })
  .strict();
const BookQuery = z
  .object({ item: Id, warehouse: Id, from: Day, to: Day })
  .strict();
const SummaryQuery = z
  .object({
    account: Id.optional(),
    warehouse: Id.optional(),
    from: Day,
    to: Day,
  })
  .strict();
const ComparisonQuery = z
  .object({
    account: Id.optional(),
    from: Day.optional(),
    asOf: Day.optional(),
    offset: Page,
    limit: Size,
  })
  .strict();
const OptionsParams = z
  .object({ kind: z.enum(['item', 'warehouse', 'itemGroup', 'account']) })
  .strict();
const OptionsQuery = z
  .object({
    search: z.string().max(200).optional(),
    ids: z
      .string()
      .max(7_000)
      .transform((value) => value.split(',').filter(Boolean).slice(0, 100))
      .optional(),
  })
  .strict();
const ExportBody = z
  .object({
    report: z.enum([
      'ledger',
      'balance',
      'book',
      'summary',
      'comparison',
      'variants',
      'batchBalance',
      'quality',
    ]),
    filters: z.record(z.string(), z.string().max(200)).default({}),
    language: z.enum(['vi', 'en', 'zh']).default('vi'),
  })
  .strict();

export const stockReportRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const database = () =>
      app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);

    const allowed = (id: 'stock.ledger' | 'stock.comparison') =>
      createMiddleware(async (context, next) => {
        await authzOf(context).require({
          resource: { type: 'settings', id },
          action: 'read',
        });
        await next();
      });
    const may = async (
      context: Context,
      id: 'stock.ledger' | 'stock.comparison',
    ): Promise<boolean> =>
      (
        await authzOf(context).authorize({
          resource: { type: 'settings', id },
          action: 'read',
        })
      ).effect !== 'deny';

    /** Whether the person reads a buying price or a cost anywhere: without it no value leaves these reports. */
    const seesCost = (context: Context): Promise<boolean> =>
      documents().seesMoney(callerOf(context), 'cost');
    const requireCost = async (context: Context): Promise<void> => {
      if (!(await seesCost(context)))
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'PRICE_GROUP_REQUIRED',
          domain: 'accounting',
          message: 'This report holds nothing but money you may not read.',
        });
    };
    const costed = async <T>(context: Context, answer: T): Promise<T> =>
      (await seesCost(context))
        ? answer
        : ({
            ...(withoutCost(answer, [
              'value',
              'rate',
              'valueChange',
              'valueAfter',
              'openingValue',
              'closingValue',
              'inValue',
              'outValue',
            ]) as object),
            // Tells the screen to draw no money column or tile, also when there is no row to tell it by.
            withheld: true,
          } as T);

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
    /** A date range defaults to the current month; the end may not come before the start. */
    const range = (from: string, to: string): void => {
      if (from > to)
        throw new ApiError({
          status: 'INVALID_ARGUMENT',
          reason: 'RANGE_INVALID',
          domain: 'accounting',
          message: 'The first day is after the last.',
        });
    };

    router.use('/stock/reports/*', auth.required(), authz.middleware());

    router.get(
      '/stock/reports/ledger',
      describeRoute({
        tags,
        summary: 'Sổ kho: the stock ledger',
        description:
          'The live rows of the stock ledger by day, warehouse (with the ones under it) and item, one page, with the count capped. One item in one warehouse is a stock card: the opening, the closing and the totals of the days.',
        operationId: 'stockReportLedger',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      allowed('stock.ledger'),
      apiValidator('query', LedgerQuery),
      async (context) => {
        const query = context.req.valid('query');
        if (query.from && query.to) range(query.from, query.to);
        const reach = await reachOf(context);
        return context.json({
          data: await costed(
            context,
            await translate(() =>
              ledgerReport(database(), { ...query, reach }),
            ),
          ),
        });
      },
    );

    router.get(
      '/stock/reports/balance',
      describeRoute({
        tags,
        summary: 'Tồn kho: the stock by item or by warehouse',
        description:
          'What each item holds in each warehouse on a day (today reads the bins), as a tree: the item and its warehouses, or the warehouse and its items. The strip carries the value, the counts and the items on a provisional price.',
        operationId: 'stockReportBalance',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      allowed('stock.ledger'),
      apiValidator('query', BalanceQuery),
      async (context) => {
        const query = context.req.valid('query');
        const reach = await reachOf(context);
        return context.json({
          data: await costed(
            context,
            await translate(() =>
              balanceReport(database(), {
                ...query,
                includeZero: query.zero,
                reach,
              }),
            ),
          ),
        });
      },
    );

    router.get(
      '/stock/reports/book',
      describeRoute({
        tags,
        summary: 'Sổ chi tiết vật liệu, dụng cụ, sản phẩm, hàng hoá',
        description:
          'The detail book of one item in one warehouse (TT99 S10-DN, TT133 S06-DNN): the opening, each voucher with the account opposite the stock account, the totals of each month and the closing.',
        operationId: 'stockReportBook',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      allowed('stock.ledger'),
      apiValidator('query', BookQuery),
      async (context) => {
        const query = context.req.valid('query');
        range(query.from, query.to);
        const reach = await reachOf(context);
        const book = await translate(() =>
          bookDetail(database(), { ...query, reach }),
        );
        return context.json({
          data: await costed(
            context,
            (await booksOff(app)) ? withoutBookAccounts(book) : book,
          ),
        });
      },
    );

    router.get(
      '/stock/reports/summary',
      describeRoute({
        tags,
        summary: 'Bảng tổng hợp chi tiết vật liệu, dụng cụ, sản phẩm, hàng hoá',
        description:
          "The value of each item of a stock account at the start, the receipts, the issues and the end of the days (TT99 S11-DN, TT133 S07-DNN), with the general ledger's figures for the account beside the totals.",
        operationId: 'stockReportSummary',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      allowed('stock.ledger'),
      apiValidator('query', SummaryQuery),
      async (context) => {
        await requireCost(context);
        const query = context.req.valid('query');
        range(query.from, query.to);
        const reach = await reachOf(context);
        const everyAccount = await booksOff(app);
        return context.json({
          data: await translate(() =>
            bookSummary(database(), { ...query, everyAccount, reach }),
          ),
        });
      },
    );

    router.get(
      '/stock/reports/comparison',
      describeRoute({
        tags,
        summary: 'The stock value against the general ledger',
        description:
          "ERPNext's Stock and Account Value Comparison: for each voucher, what the stock ledger says and what the stock account says, the vouchers that differ, and the difference of each stock account.",
        operationId: 'stockReportComparison',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      allowed('stock.comparison'),
      apiValidator('query', ComparisonQuery),
      async (context) => {
        await requireCost(context);
        const query = context.req.valid('query');
        const reach = await reachOf(context);
        const asOf = query.asOf ?? companyToday();
        if (query.from) range(query.from, asOf);
        return context.json({
          data: await translate(() =>
            valueComparison(database(), { ...query, asOf, reach }),
          ),
        });
      },
    );

    router.use('/stock/home/*', auth.required(), authz.middleware());
    /** The board, as the route answers it and as the home page reads it (`server/home-board/readers.ts`). */
    const readBoard = async (
      context: Context,
      step: string | undefined,
      options?: BoardOptions,
    ) => {
      const today = companyToday();
      const caller = callerOf(context);
      const closed = await app.container
        .resolve(featuresServiceToken)
        .closed();
      // What is in the store is for whoever may view the items and the stores; the books are a right of their own.
      const books = await may(context, 'stock.ledger');
      const reach = (await reachFor(documents(), caller)) ?? null;
      const deps = {
        documents: documents(),
        registry: app.container.resolve(documentRegistryToken),
        connection: database(),
        ...(app.container.has(workGateToken)
          ? { work: app.container.resolve(workGateToken) }
          : {}),
      };
      const namesOf = async (ids: readonly string[]) => {
        if (!ids.length || !app.container.has(userAdministrationServiceToken))
          return new Map<string, string>();
        const page = await app.container
          .resolve(userAdministrationServiceToken)
          .list({ userIds: [...ids], pageSize: ids.length, kind: 'all' });
        return new Map(page.items.map((user) => [user.id, user.name]));
      };
      const board = await translate(async () =>
        buildBoard(
          deps,
          caller,
          stockSteps(today).filter(
            (def) => !def.features.some((key) => closed.has(key as never)),
          ),
          today,
          step,
          await stockExtras(
            deps,
            caller,
            reach,
            closed,
            today,
            namesOf,
            books,
          ),
          options,
        ),
      );
      if (!board)
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACTION_DENIED',
          domain: 'documents',
          message: 'You do not work in Kho.',
        });
      return {
        ...board,
        rows: reach
          ? await withStoreHas(database(), reach, board.rows)
          : board.rows,
        start: board.total === 0 && (await storeStart(database())) ? [] : null,
      };
    };
    registerBoardReader('stock', readBoard);

    router.get(
      '/stock/home/board',
      apiValidator(
        'query',
        z.object({
          step: z
            .enum([
              'late',
              'receive',
              'finished',
              'customerReturn',
              'stockLevel',
              'transfer',
              'count',
              'deliver',
              'issue',
              'supplierReturn',
            ])
            .optional(),
        }),
      ),
      describeRoute({
        tags,
        summary: 'The overview of Kho: what waits at each step',
        description:
          'Goods to receive, to give out, what runs short or expires, moves and counts. Each step is read by the view scope of the person; a step they may not see is left out. `start` is set while no stock paper was typed yet.',
        operationId: 'getStockHomeBoard',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      async (context) =>
        context.json({
          data: await readBoard(context, context.req.valid('query').step),
        }),
    );

    router.get(
      '/stock/reports/home',
      describeRoute({
        tags,
        summary: 'The home of Kho',
        description:
          'Every figure of the home in one answer: what needs attention, what changed last and the value of the stock. A figure the caller may not read is left out.',
        operationId: 'stockReportHome',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      async (context) => {
        const ledger = await may(context, 'stock.ledger');
        const comparison = await may(context, 'stock.comparison');
        if (
          !ledger &&
          !comparison &&
          !(await documents().viewsAny(callerOf(context), [
            'stockEntry',
            'stockReconciliation',
            'warehouse',
            'deliveryNote',
            'purchaseReceipt',
          ]))
        )
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: 'documents',
            message: 'You do not work in Kho.',
          });
        // The counts of drafts and of transfers in transit are over every voucher, so only a caller whose view scope is all of them
        // sees them (a scope that is a filter, or only the vouchers one is named on, would make the count a leak).
        const canView = async (type: string): Promise<boolean> => {
          const service = documents();
          return (
            (await service.viewScope(callerOf(context), service.type(type))) ===
            true
          );
        };
        const vouchers =
          (await canView('stockEntry')) &&
          (await canView('stockReconciliation'));
        if (!ledger && !comparison && !vouchers)
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: 'accounting',
            message: 'You may not see the stock figures.',
          });
        const reach =
          ledger || comparison ? await reachOf(context) : EVERYTHING;
        const home = await translate(() =>
          stockHome(database(), { ledger, comparison, vouchers }, reach),
        );
        const off = await app.container.resolve(featuresServiceToken).closed();
        const shown = withoutHomeParts(home, off);
        if (await seesCost(context)) return context.json({ data: shown });
        // No value card, no amount in transit, no gap against the ledger.
        const { value: _value, attention, ...rest } = shown;
        const { glGap: _gap, inTransit, ...waiting } = attention;
        return context.json({
          data: {
            ...rest,
            attention: {
              ...waiting,
              ...(inTransit
                ? { inTransit: withoutCost(inTransit, ['value']) }
                : {}),
            },
          },
        });
      },
    );

    router.get(
      '/stock/reports/options/:kind',
      describeRoute({
        tags,
        summary: 'The choices of the report filters',
        description:
          'Items, warehouses, item groups or stock accounts, twenty at a time, searched by code or name; `ids` names the ones the filter holds. The shape of `GET /api/documents/:type/options/:field`. Items and warehouses are the ones the caller may open.',
        operationId: 'stockReportOptions',
        responses: { '200': dataResponse(z.array(Any)), ...errors },
      }),
      allowed('stock.ledger'),
      apiValidator('param', OptionsParams),
      apiValidator('query', OptionsQuery),
      async (context) => {
        const { kind } = context.req.valid('param');
        const { search, ids } = context.req.valid('query');
        const reach = await reachOf(context);
        return context.json({
          data: await translate(() =>
            reportOptions(database(), kind, { search, ids, reach }),
          ),
        });
      },
    );

    router.post(
      '/stock/reports/export',
      describeRoute({
        tags,
        summary: 'Queue the Excel file of a stock report',
        description:
          'The same figures as the screen, every row (at most 50,000), written in the background like every export (the jobs service): answers 202 with the Excel task; poll `GET /api/excel/tasks/:id`, then download its file. The comparison needs `stock.comparison` read, the others `stock.ledger` read; the items and warehouses the caller may open are read when the task is queued.' +
          RECEIPT_NOTE,
        operationId: 'startStockReportExport',
        responses: { '202': dataResponse(Any), ...errors },
      }),
      apiValidator('json', ExportBody),
      async (context) => {
        const body = context.req.valid('json');
        // The variant details belong to the part "Biến thể": with it off the file does not exist, like its screen (K57a).
        if (
          body.report === 'variants' &&
          (await app.container.resolve(featuresServiceToken).closed()).has(
            'itemVariants',
          )
        )
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'FEATURE_OFF',
            domain: 'features',
            message: 'There is nothing here: this part is switched off.',
          });
        // K57c: the quality summary is a screen of the part "Kiểm tra chất lượng" and of the check's own view.
        if (body.report === 'quality') {
          if (
            (await app.container.resolve(featuresServiceToken).closed()).has(
              'qualityInspection',
            )
          )
            throw new ApiError({
              status: 'NOT_FOUND',
              reason: 'FEATURE_OFF',
              domain: 'features',
              message: 'There is nothing here: this part is switched off.',
            });
        }
        if (body.report === 'summary' || body.report === 'comparison')
          await requireCost(context);
        const actor = actorOf(context);
        const reach = await reachOf(context);
        const receipt = operationReceipt(context, app.appName, actor.userId);
        const task = await excelTranslate(() =>
          app.container.resolve(excelServiceToken).startStockExport(
            actor,
            {
              report: body.report,
              filters: body.filters,
              language: body.language,
              reach: {
                items: reach.items ? [...reach.items] : null,
                warehouses: reach.warehouses ? [...reach.warehouses] : null,
              },
            },
            receipt,
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data: task }, 202);
      },
    );

    return router;
  });

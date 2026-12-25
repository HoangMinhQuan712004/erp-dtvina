import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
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
import { Hono } from 'hono';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

import { auditServiceToken } from '../audit/service.js';
import { documentRegistryToken } from '../documents/registry.js';
import {
  documentServiceToken,
  type DocumentCaller,
} from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import { readCompanyRow } from '../accounting/records.js';
import { MANUFACTURING_FIXED_OVERHEADS } from '../manufacturing/access.js';
import { costBooks, costLedger } from '../manufacturing/cost-books.js';
import {
  cardsWorkbook,
  ledgerWorkbook,
} from '../manufacturing/cost-books-sheet.js';
import {
  fixedOverheadView,
  PRODUCTION_COSTING,
  runCosting,
} from '../manufacturing/costing.js';
import { manufacturingHome } from '../manufacturing/home.js';
import {
  overviewOf,
  paperProgress,
  paperDefaults,
} from '../manufacturing/work-order-papers.js';
import { WORK_ORDER } from '../manufacturing/work-order-types.js';
import { workGateToken } from '../process/work.js';
import { callerOf, translate } from './documents.js';

const tags = ['Manufacturing'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '409': apiErrorResponse(409),
};
const id = z.string().min(1).max(64);
const Params = z.object({ id });
const Defaults = z
  .object({
    kind: z.enum(['transfer', 'additional', 'return', 'consumption', 'entry']),
    qty: z.coerce.number().finite().gt(0).max(1e12).optional(),
    /** For `entry` on an order that makes several items: which finished good. */
    workOrderProductId: id.optional(),
  })
  .strict();
const Overheads = z
  .object({
    accounts: z.array(id).max(500),
    costCenters: z.array(id).max(500),
  })
  .strict();

/**
 * The reads and commands of dots 3 to 6 that the document routes do not have (docs/design/san-xuat-fields/dot-5-nhap-thanh-pham.md,
 * dot-6-gia-thanh-ky.md): what a work order's overview shows (materials, stock, what is short), the rows a paper starts with, "Chạy giá
 * thành", and the marks of the fixed overhead. Writing, approving and cancelling the papers, the cards and the costing go through the
 * document routes. Every path closes with the switch Sản xuất (`apiPaths`, features/manifest.ts).
 */
export const manufacturingProductionRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const database = () =>
      app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);
    const may = async (caller: DocumentCaller, key: string, action: string) => {
      const type = app.container.resolve(documentRegistryToken).get(key);
      return (
        !!type && (await documents().roleScope(caller, type, action)) !== false
      );
    };
    const need = async (
      caller: DocumentCaller,
      key: string,
      action: string,
    ) => {
      if (!(await may(caller, key, action)))
        throw new DocumentError('ACTION_DENIED', 'You may not do this.');
    };
    const item =
      (action: 'read' | 'update') => async (caller: DocumentCaller) => {
        const allowed = await caller.authz.can({
          resource: { type: 'settings', id: MANUFACTURING_FIXED_OVERHEADS.id },
          action,
        });
        if (!allowed)
          throw new DocumentError('ACTION_DENIED', 'You may not do this.');
      };

    /** Who has the work of one paper of an order, when that is not the reader. */
    const heldWork = async (userId: string, orderId: string, target: string) =>
      app.container.has(workGateToken)
        ? (
            await app.container
              .resolve(workGateToken)
              .holders?.(userId, WORK_ORDER, [orderId], target)
          )?.get(orderId)
        : undefined;

    router.use('/manufacturing/*', auth.required(), authz.middleware());

    router.get(
      '/manufacturing/home',
      describeRoute({
        tags,
        summary: 'What waits on a person in Sản xuất',
        description:
          'Orders past their end day, orders nobody has started, paused job cards and the papers still in draft: each counted over the records the caller may see, and left out when the caller may not see the type. No amount of money.',
        operationId: 'getManufacturingHome',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      async (context) => {
        const registry = app.container.resolve(documentRegistryToken);
        if (
          !(await documents().viewsAny(
            callerOf(context),
            registry
              .list()
              .filter((type) => type.subsystem === 'manufacturing')
              .map((type) => type.key),
          ))
        )
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: 'documents',
            message: 'You do not work in Sản xuất.',
          });
        return context.json({
          data: await translate(() =>
            manufacturingHome(documents(), registry, callerOf(context)),
          ),
        });
      },
    );

    router.get(
      '/manufacturing/workOrders/:id/overview',
      describeRoute({
        tags,
        summary:
          'What a work order has issued, used and returned, and what is short',
        description:
          'Each material of the order with what it needs, what was issued, used and returned, the stock where it is taken from and what is short of the rest, and what is left to make. Needs view on the work order.',
        operationId: 'getWorkOrderOverview',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await documents().get(caller, WORK_ORDER, orderId);
          return database().transaction(async (tx) => ({
            ...(await overviewOf(tx, orderId)),
            papers: await paperProgress(tx, orderId),
          }));
        });
        // The order's page offers each paper only to who may write it, and names who has it otherwise.
        const work = {
          transfer: await heldWork(
            caller.userId,
            orderId,
            'manufactureTransfer',
          ),
          entry: await heldWork(caller.userId, orderId, 'manufactureEntry'),
        };
        return context.json({ data: { ...data, work } });
      },
    );

    router.get(
      '/manufacturing/workOrders/:id/paperDefaults',
      describeRoute({
        tags,
        summary: 'The head and rows a paper of a work order starts with',
        description:
          '`kind` is `transfer` (what each material still needs), `additional` (an extra issue), `return` (what is left in the workshop), `consumption` (the same, to be recorded as used) or `entry` (finished goods for `qty`, all that is left when not given). Nothing is saved. Needs view on the work order.',
        operationId: 'getWorkOrderPaperDefaults',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('query', Defaults),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const query = context.req.valid('query');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await documents().get(caller, WORK_ORDER, orderId);
          return database().transaction((tx) =>
            paperDefaults(
              tx,
              orderId,
              query.kind,
              query.qty,
              query.workOrderProductId,
            ),
          );
        });
        // Said when the form opens: who has this work, and whether the reader may write the paper at all. A return of
        // material is not the work the order asked for, so it is held by nobody.
        const work =
          query.kind === 'return'
            ? undefined
            : await heldWork(
                caller.userId,
                orderId,
                query.kind === 'entry'
                  ? 'manufactureEntry'
                  : query.kind === 'consumption'
                    ? 'manufactureConsumption'
                    : 'manufactureTransfer',
              );
        return context.json({ data: work ? { ...data, work } : data });
      },
    );

    router.post(
      '/manufacturing/costings/:id/run',
      describeRoute({
        tags,
        summary: 'Run the costing of a period',
        description:
          'Reads the books and the papers of the period and replaces the lines of a draft costing; run again, it gives the same lines. Refusals are `ACCOUNTING_MFG_COSTING_*`. Needs update on the production costing.',
        operationId: 'runProductionCosting',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: costingId } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await documents().get(caller, PRODUCTION_COSTING, costingId);
          await need(caller, PRODUCTION_COSTING, 'update');
          const lines = await database().transaction((tx) =>
            runCosting(tx, costingId),
          );
          return { lines: lines.length };
        });
        return context.json({ data });
      },
    );

    // The books of a costing hold its money: only a person who sees the information group "Giá và chi phí" of the costing reads them.
    const pricedBooks = async (caller: DocumentCaller, costingId: string) => {
      await documents().get(caller, PRODUCTION_COSTING, costingId);
      const described = await documents().describe(caller, PRODUCTION_COSTING);
      if (!described.fields.some((field) => field.name === 'totalIncurred'))
        throw new DocumentError('ACTION_DENIED', 'You may not do this.');
    };
    const company = async () => {
      const row: Record<string, unknown> = await readCompanyRow(
        database(),
      ).catch((): Record<string, unknown> => ({}));
      const text = (value: unknown): string =>
        typeof value === 'string' ? value.trim() : '';
      return {
        name: text(row.companyName),
        address: text(row.address),
        taxId: text(row.taxId),
        currency: text(row.defaultCurrency) || 'VND',
      };
    };
    const Ledger = z
      .object({
        account: z.string().min(1).max(16),
        v: z.string().max(80).optional(),
      })
      .strict();
    const Card = z.object({ item: z.string().max(64).optional() }).strict();
    const sheet =
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

    router.get(
      '/manufacturing/costings/:id/books',
      describeRoute({
        tags,
        summary:
          'The cost cards of a costing and the accounts it keeps a ledger of',
        description:
          'The cost card of each product (S37-DN, S18-DNN): the four rows of the form by khoản mục, and the list of ledgers (S36-DN, S17-DNN). Needs view on the production costing and on its information group "Giá và chi phí".',
        operationId: 'getCostingBooks',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: costingId } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await pricedBooks(caller, costingId);
          return database().transaction((tx) => costBooks(tx, costingId));
        });
        return context.json({ data });
      },
    );

    router.get(
      '/manufacturing/costings/:id/books/ledger',
      describeRoute({
        tags,
        summary: 'The cost ledger of one account of a costing',
        description:
          'The entries of the account in the period of the costing, with the opening balance, the totals and the closing balance, the debit split in the columns of the form (S36-DN, S17-DNN). `account` is the number: 621, 622, 627 and 154 (Thông tư 99), 154 (Thông tư 133). Needs view on the production costing and on its information group "Giá và chi phí".',
        operationId: 'getCostingLedger',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('query', Ledger),
      async (context) => {
        const { id: costingId } = context.req.valid('param');
        const { account } = context.req.valid('query');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await pricedBooks(caller, costingId);
          return database().transaction((tx) =>
            costLedger(tx, costingId, account),
          );
        });
        return context.json({ data });
      },
    );

    router.get(
      '/manufacturing/costings/:id/books/cards.xlsx',
      describeRoute({
        tags,
        summary: 'The cost cards of a costing as the printed form',
        description:
          'A workbook with a sheet for each product (or the one named by `item`), laid out as S37-DN or S18-DNN. Needs the same as the books.',
        operationId: 'getCostingCardsFile',
        responses: { '200': { description: 'The workbook.' }, ...errors },
      }),
      apiValidator('param', Params),
      apiValidator('query', Card),
      async (context) => {
        const { id: costingId } = context.req.valid('param');
        const { item } = context.req.valid('query');
        const caller = callerOf(context);
        const bytes = await translate(async () => {
          await pricedBooks(caller, costingId);
          const books = await database().transaction((tx) =>
            costBooks(tx, costingId),
          );
          const cards = item
            ? books.cards.filter((card) => card.itemId === item)
            : books.cards;
          return cardsWorkbook(await company(), books, cards);
        });
        return context.body(new Uint8Array(bytes), 200, {
          'Content-Type': sheet,
          'Content-Disposition': 'attachment; filename="the-gia-thanh.xlsx"',
          'Cache-Control': 'private, no-store',
        });
      },
    );

    router.get(
      '/manufacturing/costings/:id/books/ledger.xlsx',
      describeRoute({
        tags,
        summary: 'The cost ledger of one account as the printed form',
        description:
          'A workbook laid out as S36-DN or S17-DNN for the account. Needs the same as the books.',
        operationId: 'getCostingLedgerFile',
        responses: { '200': { description: 'The workbook.' }, ...errors },
      }),
      apiValidator('param', Params),
      apiValidator('query', Ledger),
      async (context) => {
        const { id: costingId } = context.req.valid('param');
        const { account } = context.req.valid('query');
        const caller = callerOf(context);
        const bytes = await translate(async () => {
          await pricedBooks(caller, costingId);
          const ledger = await database().transaction((tx) =>
            costLedger(tx, costingId, account),
          );
          return ledgerWorkbook(await company(), ledger);
        });
        return context.body(new Uint8Array(bytes), 200, {
          'Content-Type': sheet,
          'Content-Disposition': 'attachment; filename="so-chi-phi.xlsx"',
          'Cache-Control': 'private, no-store',
        });
      },
    );

    router.get(
      '/manufacturing/fixedOverheads',
      describeRoute({
        tags,
        summary: 'The accounts and cost centres marked as fixed overhead',
        description: 'Their ids. Needs read on `manufacturing.fixedOverheads`.',
        operationId: 'getFixedOverheads',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      async (context) => {
        const data = await translate(async () => {
          await item('read')(callerOf(context));
          const rows = await database()
            .query.selectFrom('manufacturingFixedOverheads')
            .select(['kind', 'targetId'])
            .execute<{ kind: string; targetId: string }>();
          return {
            accounts: rows
              .filter((row) => row.kind === 'account')
              .map((row) => row.targetId),
            costCenters: rows
              .filter((row) => row.kind === 'costCenter')
              .map((row) => row.targetId),
            // What the screen lists: the accounts and cost centres to mark, with the latest period's amounts.
            // The amounts belong to the price group: a person who may not view it gets the lists without them.
            view: await (async () => {
              const view = await database().transaction((tx) =>
                fixedOverheadView(tx),
              );
              const described = await documents()
                .describe(callerOf(context), PRODUCTION_COSTING)
                .catch(() => undefined);
              if (
                described?.fields.some(
                  (field) => field.name === 'totalIncurred',
                )
              )
                return { ...view, priced: true };
              return {
                ...view,
                priced: false,
                accounts: view.accounts.map((one) => ({
                  ...one,
                  amount: null,
                })),
                costCenters: view.costCenters.map((one) => ({
                  ...one,
                  amount: null,
                })),
                latest: null,
              };
            })(),
          };
        });
        return context.json({ data });
      },
    );

    router.put(
      '/manufacturing/fixedOverheads',
      describeRoute({
        tags,
        summary: 'Mark the accounts and cost centres of the fixed overhead',
        description:
          'Replaces the marks. Written to the audit trail. Needs update on `manufacturing.fixedOverheads`.',
        operationId: 'putFixedOverheads',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('json', Overheads),
      async (context) => {
        const body = context.req.valid('json');
        const data = await translate(async () => {
          await item('update')(callerOf(context));
          await database().transaction(async (tx) => {
            const before = await tx.query
              .selectFrom('manufacturingFixedOverheads')
              .select(['kind', 'targetId'])
              .execute<{ kind: string; targetId: string }>();
            const was = (kind: string) =>
              before
                .filter((row) => row.kind === kind)
                .map((row) => row.targetId)
                .sort();
            await tx.query
              .deleteFrom('manufacturingFixedOverheads')
              .allowAllRows()
              .execute();
            for (const [kind, ids] of [
              ['account', body.accounts],
              ['costCenter', body.costCenters],
            ] as const)
              for (const targetId of new Set(ids))
                await tx.query
                  .insertInto('manufacturingFixedOverheads')
                  .values({
                    id: randomUUID().replaceAll('-', ''),
                    kind,
                    targetId,
                    createdAt: new Date(),
                  })
                  .execute();
            await app.container.resolve(auditServiceToken).record(tx, {
              category: 'admin',
              action: 'manufacturing.fixedOverheadsUpdate',
              objectType: 'manufacturing.fixedOverheads',
              objectId: 'main',
              objectLabel: 'Fixed overhead',
              changes: {
                fields: {
                  accounts: {
                    from: was('account'),
                    to: [...new Set(body.accounts)].sort(),
                  },
                  costCenters: {
                    from: was('costCenter'),
                    to: [...new Set(body.costCenters)].sort(),
                  },
                },
              },
            });
          });
          return {
            accounts: [...new Set(body.accounts)],
            costCenters: [...new Set(body.costCenters)],
          };
        });
        return context.json({ data });
      },
    );
    return router;
  });

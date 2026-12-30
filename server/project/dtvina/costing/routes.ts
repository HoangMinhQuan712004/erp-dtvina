import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { Hono } from 'hono';
import { z } from 'zod';

import { AccountingError } from '../../../accounting/errors.js';
import { todayOf } from '../../../accounting/invoice-build.js';
import { numberOf } from '../../../accounting/posting-math.js';
import { text } from '../../../accounting/records.js';
import {
  documentServiceToken,
  type DocumentCaller,
} from '../../../documents/service.js';
import { DocumentError } from '../../../documents/values.js';
import { callerOf, translate } from '../../../routes/documents.js';
import { COST_GROUPS, priceOf } from './formula.js';
import { suggestFor } from './suggest.js';
import { DTV_COSTING, QUOTATION_COSTINGS } from './types.js';

type Row = Record<string, unknown>;

const id = z.string().min(1).max(64);
const SuggestBody = z.object({ itemId: id }).strict();
const QuoteBody = z
  .object({
    customerId: id,
    /** On top of the cost, in per cent. */
    margin: z.number().finite().min(0).max(1000),
    qty: z.number().finite().positive().max(1e9),
  })
  .strict();
const Params = z.object({ id }).strict();
const Line = z.object({
  group: z.enum(COST_GROUPS),
  itemId: z.string().nullish(),
  workstationId: z.string().nullish(),
  name: z.string(),
  basis: z.string(),
  qty: z.number(),
  price: z.number(),
});
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};
/** How long a quotation stands when nobody says. */
const VALID_DAYS = 30;

export const costingRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const documents = () => app.container.resolve(documentServiceToken);
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();
    router.use('/dtv/costing/*', auth.required(), authz.middleware());

    /** What an estimate is made of is money: who may not see the cost gets none of it, whatever else they may do. */
    async function needCost(caller: DocumentCaller): Promise<void> {
      const levels = await documents().groupLevels(
        caller,
        documents().type(DTV_COSTING),
      );
      if ((levels.get('cost') ?? 'hidden') === 'hidden')
        throw new DocumentError('ACTION_DENIED', 'You may not see the cost.');
    }

    router.post(
      '/dtv/costing/suggest',
      describeRoute({
        tags: ['Sales'],
        summary: 'The lines of a cost estimate, from the bill of the product',
        description:
          'For one unit: the materials of the default bill at what they cost in stock, its operations by the hour, and the shares of managing by the weight of the product. Nothing is saved. Needs view on the product and the cost of an estimate.',
        operationId: 'suggestDtvCosting',
        responses: {
          '200': dataResponse(
            z.object({
              bomId: z.string().nullable(),
              lot: z.number(),
              lines: z.array(Line),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('json', SuggestBody),
      async (context) => {
        const { itemId } = context.req.valid('json');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await needCost(caller);
          await documents().get(caller, 'item', itemId);
          return suggestFor(connection(), itemId);
        });
        return context.json({ data });
      },
    );

    router.get(
      '/dtv/costing/:id/quotations',
      describeRoute({
        tags: ['Sales'],
        summary: 'The quotations made from an estimate',
        operationId: 'listDtvCostingQuotations',
        responses: {
          '200': dataResponse(
            z.array(
              z.object({
                id: z.string(),
                number: z.string().nullable(),
                margin: z.number(),
              }),
            ),
          ),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: costingId } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await needCost(caller);
          await documents().get(caller, DTV_COSTING, costingId);
          const links = await connection()
            .query.selectFrom(QUOTATION_COSTINGS)
            .select(['id', 'margin'])
            .where('costingId', '=', costingId)
            .orderBy('createdAt', 'desc')
            .limit(50)
            .execute<Row>();
          const ids = links.map((link) => String(link.id));
          const seen = await documents().viewable(caller, 'quotation', ids);
          if (!seen.size) return [];
          const numbers = new Map(
            (
              await connection()
                .query.selectFrom('quotations')
                .select(['id', 'number'])
                .where('id', 'in', [...seen])
                .execute<Row>()
            ).map((row) => [String(row.id), text(row.number)]),
          );
          // A quotation deleted since is not in it any more.
          return links.flatMap((link) => {
            const key = String(link.id);
            return numbers.has(key)
              ? [
                  {
                    id: key,
                    number: numbers.get(key) ?? null,
                    margin: numberOf(link.margin),
                  },
                ]
              : [];
          });
        });
        return context.json({ data });
      },
    );

    router.post(
      '/dtv/costing/:id/quote',
      describeRoute({
        tags: ['Sales'],
        summary: 'A draft quotation at the cost and a margin on it',
        description:
          'Price = cost × (1 + margin), to the hundred. The quotation is made with the rights of the person, so it needs create on quotations and their price; and view on the estimate with its cost.',
        operationId: 'quoteDtvCosting',
        responses: {
          '200': dataResponse(z.object({ id: z.string(), rate: z.number() })),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', QuoteBody),
      async (context) => {
        const { id: costingId } = context.req.valid('param');
        const { customerId, margin, qty } = context.req.valid('json');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await needCost(caller);
          const costing = await documents().get(caller, DTV_COSTING, costingId);
          if (costing.status === 'cancelled')
            throw new DocumentError(
              'RULE_REJECTED',
              'The estimate is cancelled.',
            );
          const unitCost = numberOf(costing.unitCost);
          const rate = priceOf(unitCost, margin);
          if (!(rate > 0))
            throw new AccountingError(
              'ACCOUNTING_DTV_COSTING_ZERO',
              'The estimate comes to nothing, so it makes no price.',
            );
          return connection().transaction((tx) =>
            documents().join(tx, async () => {
              const made = await documents().create(caller, 'quotation', {
                values: {
                  customer: customerId,
                  transactionDate: todayOf(),
                  validTill: todayOf(
                    new Date(Date.now() + VALID_DAYS * 86_400_000),
                  ),
                },
                lines: {
                  items: [
                    { values: { itemCode: text(costing.itemId), qty, rate } },
                  ],
                },
              });
              await tx.query
                .insertInto(QUOTATION_COSTINGS)
                .values({
                  id: String(made.id),
                  costingId,
                  margin,
                  unitCost,
                  createdAt: new Date(),
                })
                .execute();
              return { id: String(made.id), rate };
            }),
          );
        });
        return context.json({ data });
      },
    );
    return router;
  });

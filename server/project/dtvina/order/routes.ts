import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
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
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { documentRegistryToken } from '../../../documents/registry.js';
import {
  documentServiceToken,
  type DocumentCaller,
} from '../../../documents/service.js';
import { DocumentError } from '../../../documents/values.js';
import { WORK_ORDER } from '../../../manufacturing/work-order-types.js';
import { MATERIAL_REQUEST } from '../../../purchasing/request-types.js';
import { callerOf, translate } from '../../../routes/documents.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../../../shared/operation-receipt.js';
import { receipted } from '../../../stock/receipted.js';
import { owedOf } from '../cash/owed.js';
import { DTV_GOODS_RECEIPT, GOODS_RECEIPT_ITEMS } from '../goods/types.js';
import { worksNow } from '../plan/chain.js';
import { STEP_KEYS } from '../plan/steps.js';
import { hidden, hiderOf, refsOf, type Hide, type PaperRef } from './hide.js';
import { allShortages, orderNext, workNext } from './next.js';
import { openQuotations } from './quotations.js';
import { orderMaterials, requestFor, type Asked } from './requests.js';
import { waitingFor } from './waiting.js';

const SALES_ORDER = 'salesOrder';
const QUOTATION = 'quotation';
/** A paused, closed or cancelled order waits for nobody. */
const OPEN: readonly unknown[] = ['approved', 'active', 'completed'];
const id = z.string().min(1).max(64);
const Params = z.object({ id }).strict();
const Lines = z
  .object({
    lines: z
      .string()
      .max(8000)
      .transform((value) => value.split(',').filter(Boolean))
      .optional(),
  })
  .strict();
const OfCustomer = z.object({ customer: id, except: id.optional() }).strict();
const Body = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('goods') }).strict(),
  z
    .object({
      kind: z.literal('materials'),
      lines: z.array(id).min(1).max(200),
    })
    .strict(),
]);

const name = z.string().nullable();
export const Paper = z.object({
  type: z.enum(['workOrder', 'purchaseOrder', 'materialRequest']),
  id: name,
  number: name,
  date: name,
  status: name,
  qty: z.number(),
  late: z.number(),
});
export const Holder = z.object({
  type: z.enum(['workOrder', 'salesOrder']),
  id: name,
  number: name,
  qty: z.number(),
});
const Rivals = z.array(
  z.object({
    type: z.enum(['workOrder', 'salesOrder']),
    id: name,
    number: name,
    need: z.number(),
    earlier: z.boolean(),
  }),
);
export const Beyond = z.object({
  qty: z.number(),
  works: z.array(
    z.object({ type: z.literal(WORK_ORDER), id: name, number: name }),
  ),
});
export const Late = z.object({
  due: z.string(),
  days: z.number(),
  delivery: z.boolean(),
});
const Issued = z.object({
  none: z.boolean(),
  goods: z.array(
    z.object({ productId: name, enough: z.number(), total: z.number() }),
  ),
});
const Held = z.object({
  qty: z.number(),
  uom: z.string(),
  lacking: z.array(
    z.object({
      itemId: z.string(),
      itemName: z.string(),
      uom: z.string(),
      need: z.number(),
      inShop: z.number(),
      missing: z.number(),
    }),
  ),
});
export const Material = z.object({
  itemId: z.string(),
  itemName: z.string(),
  uom: z.string(),
  need: z.number(),
  onHand: z.number(),
  coming: z.number(),
  held: z.number(),
  holders: z.array(Holder),
  short: z.number(),
  unserved: z.number(),
  rivals: Rivals,
  missing: z.number(),
  papers: z.array(Paper),
});
/** Where a work order stands (`../plan/steps.ts`). */
export const WorkStepNow = z.object({
  key: z.enum(STEP_KEYS),
  state: z.enum(['waiting', 'doing', 'done', 'blocked']),
  operation: name,
  done: z.number().nullable(),
  total: z.number().nullable(),
});
const Next = z.object({
  step: z.enum(['none', 'lines', 'collect', 'done']),
  makes: z.boolean(),
  lines: z.array(
    z.object({
      lineId: z.string(),
      itemId: z.string(),
      itemName: z.string(),
      uom: z.string(),
      step: z.enum(['ship', 'service', 'make', 'making', 'buy', 'buying']),
      left: z.number(),
      onHand: z.number(),
      held: z.number(),
      rivals: Rivals,
      bought: z.boolean(),
      missing: z.number(),
      uncovered: z.number(),
      beyond: Beyond.nullable(),
      take: z.number(),
      ready: z.number(),
      covered: z.number(),
      paper: Paper.nullable(),
      morePapers: z.number(),
      work: z
        .object({
          confirmed: z.boolean(),
          done: z.number(),
          operations: z.number(),
          late: Late.nullable(),
        })
        .nullable(),
      elsewhere: z
        .object({ warehouse: z.string(), qty: z.number() })
        .nullable(),
      works: z.array(
        z.object({
          type: z.literal(WORK_ORDER),
          id: name,
          number: name,
          end: name,
          plannedEnd: name,
          step: WorkStepNow.nullable(),
        }),
      ),
      warehouseId: name,
      due: name,
    }),
  ),
  materials: z.array(Material),
  owed: z.number().optional(),
});
const Materials = z.object({
  lines: z.array(
    z.object({
      lineId: z.string(),
      itemName: z.string(),
      qty: z.number(),
      uom: z.string(),
    }),
  ),
  materials: z.array(Material),
  requests: z.array(
    z.object({
      type: z.literal(MATERIAL_REQUEST),
      id: name,
      number: name,
      status: z.string(),
    }),
  ),
});
const Shortages = z.array(
  z.object({
    itemId: z.string(),
    itemName: z.string(),
    uom: z.string(),
    short: z.number(),
    coming: z.number(),
    missing: z.number(),
    papers: z.array(Paper),
    wanted: z.array(Holder),
  }),
);
const Quotations = z.array(
  z.object({
    id: z.string(),
    number: name,
    customerName: name,
    date: name,
    validTill: name,
    total: z.number().optional(),
    left: z.array(z.string()),
    orders: z.array(
      z.object({ type: z.literal(SALES_ORDER), id: name, number: name }),
    ),
  }),
);
const WaitingOnes = z.array(
  z.object({
    type: z.enum(['workOrder', 'salesOrder']),
    id: name,
    number: name,
    what: z.enum(['materials', 'goods']),
    confirmed: z.boolean(),
    lacks: z.array(
      z.object({ itemName: z.string(), uom: z.string(), qty: z.number() }),
    ),
  }),
);
export const Made = z.object({ id: name, number: name, made: z.boolean() });
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};

/** What a sales order, a work order and all of them together wait for, and the requests to buy made from them. */
export const orderRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const documents = () => app.container.resolve(documentServiceToken);
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();
    const shown = (
      caller: DocumentCaller,
      papers: readonly PaperRef[],
    ): Promise<Hide> => hiderOf(documents(), caller, papers);
    /** Asking what to buy is making a request: the paper seen, the request allowed. */
    const need = async (
      caller: DocumentCaller,
      type: string,
      paperId: string,
    ): Promise<void> => {
      await documents().get(caller, type, paperId);
      if (
        (await documents().roleScope(
          caller,
          documents().type(MATERIAL_REQUEST),
          'create',
        )) === false
      )
        throw new DocumentError(
          'ACTION_DENIED',
          'You may not make a request to buy.',
        );
    };

    router.use('/dtv/orders/*', auth.required(), authz.middleware());
    router.use('/dtv/workOrders/*', auth.required(), authz.middleware());
    router.use('/dtv/shortages', auth.required(), authz.middleware());
    router.use('/dtv/goodsReceipts/*', auth.required(), authz.middleware());
    router.get(
      '/dtv/orders/:id/next',
      describeRoute({
        tags: ['Sales'],
        summary: 'What a sales order waits for next',
        description:
          'For each line not delivered: what is left, what the warehouse holds for it, what is missing, and the work order or purchase that brings it, with the work orders that make it, where each stands and when it is planned to end (`works`); what is missing though work orders for all of the line are there already (`beyond`); the material of what no work order makes yet (`materials`, the short ones first); once all is delivered, whether the customer still owes. Needs view on the order. `owed` is left out without the right to its price; a paper the caller may not open has no id and no number.',
        operationId: 'getDtvOrderNext',
        responses: { '200': dataResponse(Next), ...errors },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          const order = await documents().get(caller, SALES_ORDER, orderId);
          const nothing = { makes: false, lines: [], materials: [] };
          if (!OPEN.includes(order.status) || order.skipDeliveryNote === true)
            return { ...nothing, step: 'none' as const };
          const found = await orderNext(connection(), orderId);
          if (found.lines.length) {
            const now = await worksNow(
              connection(),
              found.lines.flatMap(({ works }) => works.map(({ id }) => id)),
            );
            const hide = await shown(caller, [
              ...found.lines.flatMap(({ paper, rivals, works, beyond }) => [
                ...(paper ? [paper] : []),
                ...rivals,
                ...works,
                ...(beyond?.works ?? []),
              ]),
              ...refsOf(found.materials),
            ]);
            return {
              step: 'lines' as const,
              makes: found.makes,
              lines: found.lines.map((line) => ({
                ...line,
                paper: line.paper && hide(line.paper),
                rivals: line.rivals.map(hide),
                beyond: line.beyond && {
                  ...line.beyond,
                  works: line.beyond.works.map(hide),
                },
                works: line.works.map((work) => ({
                  ...hide(work),
                  plannedEnd: now.get(work.id)?.plannedEnd ?? null,
                  step: now.get(work.id)?.step ?? null,
                })),
              })),
              materials: hidden(found.materials, hide),
            };
          }
          const debt = await owedOf(
            connection(),
            documents(),
            app.container.resolve(documentRegistryToken),
            caller,
            { type: SALES_ORDER, id: orderId },
          );
          return debt.invoice
            ? {
                ...nothing,
                step: 'collect' as const,
                ...(debt.owed === undefined ? {} : { owed: debt.owed }),
              }
            : { ...nothing, step: 'done' as const };
        });
        return context.json({ data });
      },
    );
    router.get(
      '/dtv/orders/:id/materials',
      describeRoute({
        tags: ['Sales'],
        summary: 'The materials the workshop still needs for a sales order',
        description:
          'The lines some of which no work order makes yet and, for those named in `lines` (ids, by commas; all when left out), each material: needed, on hand, held for other orders and by which, coming, and what is to be bought; and the requests the order already has for them. Needs view on the order and create on the material request.',
        operationId: 'getDtvOrderMaterials',
        responses: { '200': dataResponse(Materials), ...errors },
      }),
      apiValidator('param', Params),
      apiValidator('query', Lines),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const { lines } = context.req.valid('query');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await need(caller, SALES_ORDER, orderId);
          const found = await orderMaterials(
            connection(),
            orderId,
            lines ?? null,
          );
          const hide = await shown(caller, [
            ...refsOf(found.materials),
            ...found.requests,
          ]);
          return {
            ...found,
            materials: hidden(found.materials, hide),
            requests: found.requests.map(hide),
          };
        });
        return context.json({ data });
      },
    );
    router.get(
      '/dtv/workOrders/:id/next',
      describeRoute({
        tags: ['Manufacturing'],
        summary: 'What a work order waits for',
        description:
          'Each material: needed, on hand, held for others, coming and by which paper, short of the warehouse now (`short`) and what nobody was asked to buy (`missing`), the short ones first (none for an order on hold or over); and `late` when the operations left cannot be done, eight hours a day but Sunday, by the day of delivery, or else by the end the order itself says; how many pieces the material issued is enough for (`issued`); and what the workshop lacks to take in the pieces already made (`held`). Needs view on the work order.',
        operationId: 'getDtvWorkOrderNext',
        responses: {
          '200': dataResponse(
            z.object({
              materials: z.array(Material),
              late: Late.nullable(),
              issued: Issued.nullable(),
              held: Held.nullable(),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: workOrderId } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await documents().get(caller, WORK_ORDER, workOrderId);
          const found = await workNext(connection(), workOrderId);
          const { materials } = found;
          return {
            ...found,
            materials: hidden(
              materials,
              await shown(caller, refsOf(materials)),
            ),
          };
        });
        return context.json({ data });
      },
    );
    router.get(
      '/dtv/shortages',
      describeRoute({
        tags: ['Purchasing'],
        summary: 'What all the open orders and work orders miss, by item',
        description:
          'Needed and not in the warehouse (`short`), how much of it is coming or asked for, what nobody was asked to buy (`missing`), and for which orders. Goods the workshop makes are not among them. Needs view on the material request; a paper the caller may not open has no id and no number.',
        operationId: 'listDtvShortages',
        responses: { '200': dataResponse(Shortages), ...errors },
      }),
      async (context) => {
        const caller = callerOf(context);
        const data = await translate(async () => {
          if (
            (await documents().roleScope(
              caller,
              documents().type(MATERIAL_REQUEST),
              'view',
            )) === false
          )
            throw new DocumentError(
              'ACTION_DENIED',
              'You may not view the requests to buy.',
            );
          const found = await allShortages(connection());
          const hide = await shown(
            caller,
            found.flatMap(({ wanted, papers }) => [...wanted, ...papers]),
          );
          return found.map((row) => ({
            ...row,
            wanted: row.wanted.map(hide),
            papers: row.papers.map(hide),
          }));
        });
        return context.json({ data });
      },
    );
    router.get(
      '/dtv/goodsReceipts/:id/waiting',
      describeRoute({
        tags: ['Stock'],
        summary: 'Who waited for the goods of a receipt slip',
        description:
          'The open sales orders and unfinished work orders that need any item of the slip, the first due first, and what each still misses of everything it needs (`lacks`, empty when it can go on), as it stands now. Needs view on the slip; a paper the caller may not open has no id and no number.',
        operationId: 'listDtvGoodsReceiptWaiting',
        responses: { '200': dataResponse(WaitingOnes), ...errors },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: slipId } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await documents().get(caller, DTV_GOODS_RECEIPT, slipId);
          const rows = await connection()
            .query.selectFrom(GOODS_RECEIPT_ITEMS)
            .select(['itemId'])
            .where('documentId', '=', slipId)
            .execute<{ itemId: string | null }>();
          const found = await waitingFor(
            connection(),
            rows.flatMap(({ itemId }) => itemId ?? []),
          );
          return found.map(await shown(caller, found));
        });
        return context.json({ data });
      },
    );
    router.get(
      '/dtv/orders/quotations',
      describeRoute({
        tags: ['Sales'],
        summary: 'The quotations of a customer an order can take from',
        description:
          'The newest fifty confirmed ones, neither lost nor replaced, that the caller may view: the lines something is left of (`left`, counting orders not confirmed too, but the one named in `except`) and the orders that took from it. `total` is left out without the right to its price.',
        operationId: 'listDtvOrderQuotations',
        responses: { '200': dataResponse(Quotations), ...errors },
      }),
      apiValidator('query', OfCustomer),
      async (context) => {
        const { customer, except } = context.req.valid('query');
        const caller = callerOf(context);
        const data = await translate(async () => {
          const found = await openQuotations(
            connection(),
            customer,
            except ?? null,
          );
          const seen = await documents().viewable(
            caller,
            QUOTATION,
            found.map((row) => row.id),
          );
          const priced = await documents().seesTotal(caller, QUOTATION);
          const mine = found.filter((row) => seen.has(row.id));
          const hide = await shown(
            caller,
            mine.flatMap(({ orders }) => orders),
          );
          return mine.map(({ total, ...row }) => ({
            ...row,
            ...(priced ? { total } : {}),
            orders: row.orders.map(hide),
          }));
        });
        return context.json({ data });
      },
    );
    const ask = (
      context: Context,
      type: string,
      paperId: string,
      asked: Asked,
    ): Promise<z.infer<typeof Made>> => {
      const caller = callerOf(context);
      const receipt = operationReceipt(
        context,
        app.appName,
        (context.get('authz' as never) as AuthorizationContext).identity
          .principal.id,
      );
      return translate(() =>
        receipted(
          connection(),
          receipt,
          `dtv.${type}.request:${paperId}`,
          asked,
          (tx) => requestFor(tx, documents, caller, asked),
          () => need(caller, type, paperId),
        ),
      ).then((data) => {
        markReplayed(context, receipt);
        return data;
      });
    };
    router.post(
      '/dtv/orders/:id/request',
      describeRoute({
        tags: ['Sales'],
        summary: 'A draft request to buy what a sales order misses',
        description: `\`goods\`: the lines sold as they are bought. \`materials\`: what the chosen lines need made and no work order makes yet. The quantities are those \`next\` and \`materials\` answer as missing; with nothing missing, the draft the order already has is answered (\`made\` false), or no id. Needs view on the order and create on the material request.${RECEIPT_NOTE}`,
        operationId: 'makeDtvOrderRequest',
        responses: { '200': dataResponse(Made), ...errors },
      }),
      apiValidator('param', Params),
      apiValidator('json', Body),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const body = context.req.valid('json');
        return context.json({
          data: await ask(context, SALES_ORDER, orderId, { ...body, orderId }),
        });
      },
    );
    router.post(
      '/dtv/workOrders/:id/request',
      describeRoute({
        tags: ['Manufacturing'],
        summary: 'A draft request to buy what a work order misses',
        description: `The materials \`GET /dtv/workOrders/:id/next\` answers as missing; as for a sales order, never twice. Needs view on the work order and create on the material request.${RECEIPT_NOTE}`,
        operationId: 'makeDtvWorkOrderRequest',
        responses: { '200': dataResponse(Made), ...errors },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: workOrderId } = context.req.valid('param');
        return context.json({
          data: await ask(context, WORK_ORDER, workOrderId, {
            kind: 'work',
            workOrderIds: [workOrderId],
          }),
        });
      },
    );
    return router;
  });

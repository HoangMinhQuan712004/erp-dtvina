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
import { Hono } from 'hono';
import { z } from 'zod';

import { documentRegistryToken } from '../../../documents/registry.js';
import {
  documentServiceToken,
  type DocumentCaller,
} from '../../../documents/service.js';
import { DocumentError } from '../../../documents/values.js';
import { MATERIAL_REQUEST } from '../../../purchasing/request-types.js';
import { callerOf, translate } from '../../../routes/documents.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../../../shared/operation-receipt.js';
import { receipted } from '../../../stock/receipted.js';
import { owedOf } from '../cash/owed.js';
import { orderLines } from './next.js';
import { orderMaterials, requestFor } from './requests.js';

const SALES_ORDER = 'salesOrder';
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
      missing: z.number(),
      uncovered: z.number(),
      take: z.number(),
      ready: z.number(),
      covered: z.number(),
      paper: z
        .object({
          type: z.enum(['workOrder', 'purchaseOrder', 'materialRequest']),
          id: name,
          number: name,
          date: name,
        })
        .nullable(),
      morePapers: z.number(),
      work: z
        .object({
          confirmed: z.boolean(),
          done: z.number(),
          operations: z.number(),
        })
        .nullable(),
      elsewhere: z
        .object({ warehouse: z.string(), qty: z.number() })
        .nullable(),
      warehouseId: name,
      due: name,
    }),
  ),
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
  materials: z.array(
    z.object({
      itemId: z.string(),
      itemName: z.string(),
      uomId: z.string(),
      uom: z.string(),
      need: z.number(),
      onHand: z.number(),
      held: z.number(),
      holders: z.array(
        z.object({
          type: z.enum(['workOrder', 'salesOrder']),
          id: name,
          number: name,
          qty: z.number(),
        }),
      ),
      coming: z.number(),
      asked: z.number(),
      missing: z.number(),
      warehouseId: name,
      due: z.string(),
    }),
  ),
  requests: z.array(
    z.object({ type: z.literal(MATERIAL_REQUEST), id: name, number: name }),
  ),
});
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};

/** What a sales order waits for next, and the requests to buy made from it. */
export const orderRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const documents = () => app.container.resolve(documentServiceToken);
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();
    /** Papers the person may not open keep their kind and day, and lose their id and number. */
    const closed = async <
      T extends { readonly type: string; readonly id: string | null },
    >(
      caller: DocumentCaller,
      papers: readonly T[],
    ): Promise<ReadonlySet<string>> => {
      const seen = new Set<string>();
      for (const type of new Set(papers.map((paper) => paper.type)))
        for (const found of await documents().viewable(
          caller,
          type,
          papers.flatMap((paper) =>
            paper.type === type && paper.id ? [paper.id] : [],
          ),
        ))
          seen.add(`${type}:${found}`);
      return new Set(
        papers
          .map((paper) => `${paper.type}:${paper.id}`)
          .filter((key) => !seen.has(key)),
      );
    };
    const hide = <
      T extends {
        readonly type: string;
        readonly id: string | null;
        readonly number: string | null;
      },
    >(
      paper: T,
      hidden: ReadonlySet<string>,
    ): T =>
      hidden.has(`${paper.type}:${paper.id}`)
        ? { ...paper, id: null, number: null }
        : paper;
    /** Asking what to buy is making a request: the order seen, the request allowed. */
    const need = async (
      caller: DocumentCaller,
      orderId: string,
    ): Promise<void> => {
      await documents().get(caller, SALES_ORDER, orderId);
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
    router.get(
      '/dtv/orders/:id/next',
      describeRoute({
        tags: ['Sales'],
        summary: 'What a sales order waits for next',
        description:
          'For each line not delivered: what is left, what the warehouse holds for it, what is missing, and the work order or purchase that brings it; once all is delivered, whether the customer still owes. Needs view on the order. `owed` is left out without the right to its price; a paper the caller may not open has no id and no number.',
        operationId: 'getDtvOrderNext',
        responses: { '200': dataResponse(Next), ...errors },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await documents().get(caller, SALES_ORDER, orderId);
          const found = await orderLines(connection(), orderId);
          const { makes, open } = found;
          if (!open) return { step: 'none' as const, makes, lines: [] };
          if (found.lines.length) {
            const hidden = await closed(
              caller,
              found.lines.flatMap(({ paper }) => paper ?? []),
            );
            return {
              step: 'lines' as const,
              makes,
              lines: found.lines.map((line) => ({
                ...line,
                paper: line.paper && hide(line.paper, hidden),
              })),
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
                step: 'collect' as const,
                makes,
                lines: [],
                ...(debt.owed === undefined ? {} : { owed: debt.owed }),
              }
            : { step: 'done' as const, makes, lines: [] };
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
          'The lines with a BOM and, for those named in `lines` (ids, by commas; all when left out), each material: needed, on hand, held for other orders and by which, coming, and what is to be bought; and the requests the order already has for them. Needs view on the order and create on the material request.',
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
          await need(caller, orderId);
          const found = await orderMaterials(
            connection(),
            orderId,
            lines ?? null,
          );
          const hidden = await closed(caller, [
            ...found.materials.flatMap(({ holders }) => holders),
            ...found.requests,
          ]);
          return {
            ...found,
            requests: found.requests.map((paper) => hide(paper, hidden)),
            materials: found.materials.map((row) => ({
              ...row,
              holders: row.holders.map((holder) => hide(holder, hidden)),
            })),
          };
        });
        return context.json({ data });
      },
    );
    router.post(
      '/dtv/orders/:id/request',
      describeRoute({
        tags: ['Sales'],
        summary: 'A draft request to buy what a sales order misses',
        description: `\`goods\`: the lines sold as they are bought, what is missing of them. \`materials\`: what the BOMs of the chosen lines need. What is on hand, coming or already asked for is taken off; with nothing left to ask, the draft the order already has is answered (\`made\` false), or no id. Needs view on the order and create on the material request.${RECEIPT_NOTE}`,
        operationId: 'makeDtvOrderRequest',
        responses: {
          '200': dataResponse(
            z.object({ id: name, number: name, made: z.boolean() }),
          ),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', Body),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const receipt = operationReceipt(
          context,
          app.appName,
          (context.get('authz' as never) as AuthorizationContext).identity
            .principal.id,
        );
        const data = await translate(() =>
          receipted(
            connection(),
            receipt,
            `dtv.orders.request:${orderId}`,
            body,
            (tx) => requestFor(tx, documents, caller, orderId, body),
            () => need(caller, orderId),
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );
    return router;
  });

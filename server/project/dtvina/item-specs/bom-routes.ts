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

import {
  documentServiceToken,
  type DocumentCaller,
} from '../../../documents/service.js';
import { DocumentError } from '../../../documents/values.js';
import { callerOf, translate } from '../../../routes/documents.js';
import { bomsByItem, materialsOf } from './boms.js';

const BOM = 'bom';
const Params = z.object({ id: z.string().min(1).max(64) }).strict();
const Bom = z
  .object({
    id: z.string(),
    number: z.string().nullable(),
    status: z.string(),
    standard: z.boolean(),
  })
  .nullable();
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};

/** The BOM of a product, for the list of products and the product itself. Read by who may view BOMs; no cost is answered. */
export const itemBomRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const documents = () => app.container.resolve(documentServiceToken);
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();
    const mayView = async (caller: DocumentCaller): Promise<void> => {
      if (
        (await documents().roleScope(caller, documents().type(BOM), 'view')) ===
        false
      )
        throw new DocumentError('ACTION_DENIED', 'You may not view BOMs.');
    };
    /** Of these records, those the caller may open; nothing is read for who may open all. */
    const seen = async (
      caller: DocumentCaller,
      type: string,
      ids: readonly string[],
    ): Promise<ReadonlySet<string>> =>
      (await documents().viewScope(caller, documents().type(type))) === true
        ? new Set(ids)
        : documents().viewable(caller, type, ids);
    router.use('/dtv/itemBoms', auth.required(), authz.middleware());
    router.use('/dtv/itemBoms/:id', auth.required(), authz.middleware());
    router.get(
      '/dtv/itemBoms',
      describeRoute({
        tags: ['Manufacturing'],
        summary: 'The BOM of every product',
        description:
          'By the id of the item: the BOM in use, else the newest, or null while it has none. What is bought and services are not there, nor what the caller may not open. Needs view on BOMs.',
        operationId: 'listDtvItemBoms',
        responses: {
          '200': dataResponse(z.record(z.string(), Bom)),
          ...errors,
        },
      }),
      async (context) => {
        const caller = callerOf(context);
        const data = await translate(async () => {
          await mayView(caller);
          const boms = await bomsByItem(connection());
          const items = await seen(caller, 'item', [...boms.keys()]);
          const open = await seen(
            caller,
            BOM,
            [...boms.values()].flatMap((bom) => bom?.id ?? []),
          );
          return Object.fromEntries(
            [...boms].filter(
              ([item, bom]) => items.has(item) && (!bom || open.has(bom.id)),
            ),
          );
        });
        return context.json({ data });
      },
    );
    router.get(
      '/dtv/itemBoms/:id',
      describeRoute({
        tags: ['Manufacturing'],
        summary: 'What one product is made of',
        description:
          '`product` is false for what is bought and for a service. Else its BOM, or null, and each material for one unit of the product, in the stock unit of the material. Needs view on the item and on BOMs.',
        operationId: 'getDtvItemBom',
        responses: {
          '200': dataResponse(
            z.object({
              product: z.boolean(),
              /** It has a BOM the caller may not open. */
              hidden: z.boolean(),
              bom: Bom,
              materials: z.array(
                z.object({
                  id: z.string(),
                  itemId: z.string(),
                  itemName: z.string(),
                  qty: z.number(),
                  uom: z.string(),
                }),
              ),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await documents().get(caller, 'item', id);
          await mayView(caller);
          const made = (await bomsByItem(connection())).get(id);
          const hidden =
            Boolean(made) &&
            !(await documents().canView(caller, BOM, made?.id ?? ''));
          const bom = hidden ? null : made;
          return {
            product: made !== undefined,
            hidden,
            bom: bom ?? null,
            materials: bom ? await materialsOf(connection(), bom.id) : [],
          };
        });
        return context.json({ data });
      },
    );
    return router;
  });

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
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import { Hono } from 'hono';
import { z } from 'zod';

import { numberOf } from '../../../accounting/posting-math.js';
import { text } from '../../../accounting/records.js';
import { documentServiceToken } from '../../../documents/service.js';
import { DocumentError } from '../../../documents/values.js';
import { callerOf, translate } from '../../../routes/documents.js';

type Row = Record<string, unknown>;

const TABLE = 'dtvItemSpecs';
const WORDS = [
  'drawing',
  'revision',
  'material',
  'tolerance',
  'roughness',
  'hardness',
  'surface',
] as const;

const word = z.string().trim().max(140).nullable();
const Specs = z
  .object({
    drawing: word,
    revision: word,
    material: word,
    tolerance: word,
    roughness: word,
    hardness: word,
    surface: word,
    /** Kilograms of one piece: what the cost estimate shares electricity, water and rent out by. */
    measure: z.number().finite().min(0).max(1e6).nullable(),
  })
  .strict();
export type ItemSpecs = z.infer<typeof Specs>;

export async function readSpecs(
  connection: DatabaseConnection,
  itemId: string,
): Promise<ItemSpecs> {
  const row = await connection.query
    .selectFrom(TABLE)
    .selectAll()
    .where('id', '=', itemId)
    .executeTakeFirst<Row>();
  return {
    ...(Object.fromEntries(
      WORDS.map((name) => [name, text(row?.[name])]),
    ) as Record<(typeof WORDS)[number], string | null>),
    measure: row?.measure == null ? null : numberOf(row.measure),
  };
}

const Params = z.object({ id: z.string().min(1).max(64) }).strict();
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};

/** Read by who may view the item, written by who may change it. */
export const itemSpecsRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const documents = () => app.container.resolve(documentServiceToken);
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();
    const PATH = '/dtv/itemSpecs/:id';
    router.use(PATH, auth.required(), authz.middleware());
    router.get(
      PATH,
      describeRoute({
        tags: ['Stock'],
        summary: 'The technical data of a product',
        operationId: 'getDtvItemSpecs',
        responses: {
          '200': dataResponse(Specs.extend({ editable: z.boolean() })),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id } = context.req.valid('param');
        const caller = callerOf(context);
        await translate(() => documents().get(caller, 'item', id));
        return context.json({
          data: {
            ...(await readSpecs(connection(), id)),
            editable: await documents().canAct(
              caller,
              documents().type('item'),
              id,
              'update',
            ),
          },
        });
      },
    );
    router.put(
      PATH,
      describeRoute({
        tags: ['Stock'],
        summary: 'Writes the technical data of a product',
        operationId: 'saveDtvItemSpecs',
        responses: { '200': dataResponse(Specs), ...errors },
      }),
      apiValidator('param', Params),
      apiValidator('json', Specs),
      async (context) => {
        const { id } = context.req.valid('param');
        const caller = callerOf(context);
        const body = context.req.valid('json');
        await translate(async () => {
          await documents().get(caller, 'item', id);
          if (
            !(await documents().canAct(
              caller,
              documents().type('item'),
              id,
              'update',
            ))
          )
            throw new DocumentError(
              'ACTION_DENIED',
              'You may not change this item.',
            );
        });
        const values = {
          ...Object.fromEntries(
            WORDS.map((name) => [name, body[name] || null]),
          ),
          measure: body.measure,
          updatedById: caller.userId,
          updatedAt: new Date(),
        };
        await connection().transaction(async (tx) => {
          const found = await tx.query
            .selectFrom(TABLE)
            .select(['id'])
            .where('id', '=', id)
            .executeTakeFirst<Row>();
          if (found)
            await tx.query
              .updateTable(TABLE)
              .set(values)
              .where('id', '=', id)
              .execute();
          else
            await tx.query
              .insertInto(TABLE)
              .values({ id, ...values })
              .execute();
        });
        return context.json({ data: await readSpecs(connection(), id) });
      },
    );
    return router;
  });

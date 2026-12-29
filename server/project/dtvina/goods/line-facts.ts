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
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import { Hono } from 'hono';
import { z } from 'zod';

import { numberOf, roundTo } from '../../../accounting/posting-math.js';
import { text } from '../../../accounting/records.js';
import { documentServiceToken } from '../../../documents/service.js';
import { callerOf } from '../../../routes/documents.js';
import { DTV_GOODS_ISSUE, DTV_GOODS_RECEIPT } from './types.js';

type Row = Record<string, unknown>;

/** What a slip does not hold itself and its screen has to say beside a line. No money: the slip's own fields carry it. */
export interface LineFacts {
  /** The unit the quantity is in: the order line's, else the stock unit of the item. */
  readonly uom: string;
  /** What the order still waits for, in that unit; null for a line of no order, or of one the person may not open. */
  readonly left: number | null;
  /** What the warehouse holds, in that unit; null without a warehouse. */
  readonly onHand: number | null;
}

const ORDER_ITEMS = {
  [DTV_GOODS_RECEIPT]: {
    type: 'purchaseOrder',
    table: 'purchaseOrderItems',
    moved: 'receivedQty',
  },
  [DTV_GOODS_ISSUE]: {
    type: 'salesOrder',
    table: 'salesOrderItems',
    moved: 'deliveredQty',
  },
} as const;
type SlipType = keyof typeof ORDER_ITEMS;

const Line = z
  .object({
    itemId: z.string().min(1).max(64),
    orderItemId: z.string().max(64).nullish(),
    warehouseId: z.string().max(64).nullish(),
  })
  .strict();
const Body = z
  .object({
    type: z.enum([DTV_GOODS_RECEIPT, DTV_GOODS_ISSUE]),
    lines: z.array(Line).max(500),
  })
  .strict();

const unique = (values: readonly (string | null | undefined)[]): string[] => [
  ...new Set(values.filter((value): value is string => Boolean(value))),
];

async function byId(
  connection: DatabaseConnection,
  table: string,
  columns: readonly string[],
  ids: readonly string[],
): Promise<Map<string, Row>> {
  if (!ids.length) return new Map();
  const rows = await connection.query
    .selectFrom(table)
    .select(['id', ...columns])
    .where('id', 'in', [...ids])
    .execute<Row>();
  return new Map(rows.map((row) => [String(row.id), row]));
}

export async function lineFacts(
  connection: DatabaseConnection,
  type: SlipType,
  lines: readonly z.infer<typeof Line>[],
  /** Of these orders, those the person may open: what another still waits for is not said. */
  opened: (
    type: string,
    ids: readonly string[],
  ) => Promise<ReadonlySet<string>>,
): Promise<LineFacts[]> {
  const order = ORDER_ITEMS[type];
  const orderLines = await byId(
    connection,
    order.table,
    ['documentId', 'itemCode', 'qty', order.moved, 'uom', 'conversionFactor'],
    unique(lines.map((line) => line.orderItemId)),
  );
  const seen = await opened(
    order.type,
    unique([...orderLines.values()].map((row) => text(row.documentId))),
  );
  const items = await byId(
    connection,
    'items',
    ['uom'],
    unique(lines.map((line) => line.itemId)),
  );
  const uoms = await byId(
    connection,
    'uoms',
    ['name'],
    unique([
      ...[...orderLines.values()].map((row) => text(row.uom)),
      ...[...items.values()].map((row) => text(row.uom)),
    ]),
  );
  const places = unique(lines.map((line) => line.warehouseId));
  const bins =
    places.length && items.size
      ? await connection.query
          .selectFrom('stockBins')
          .select(['itemCode', 'warehouse', 'actualQty'])
          .where('itemCode', 'in', [...items.keys()])
          .where('warehouse', 'in', places)
          .execute<Row>()
      : [];
  const held = new Map(
    bins.map((bin) => [
      `${String(bin.itemCode)}|${String(bin.warehouse)}`,
      numberOf(bin.actualQty),
    ]),
  );
  return lines.map((line) => {
    const found = orderLines.get(line.orderItemId ?? '');
    // A line id of another item says nothing about this one.
    const own = found && String(found.itemCode) === line.itemId ? found : null;
    const unit = text(own?.uom) ?? text(items.get(line.itemId)?.uom) ?? '';
    const factor = numberOf(own?.conversionFactor) || 1;
    return {
      uom: text(uoms.get(unit)?.name) ?? '',
      // The unit is that of the slip's own quantity; what the order waits for is the order's to say.
      left:
        own && seen.has(String(own.documentId))
          ? roundTo(
              Math.max(0, numberOf(own.qty) - numberOf(own[order.moved])),
              6,
            )
          : null,
      onHand: line.warehouseId
        ? roundTo(
            (held.get(`${line.itemId}|${line.warehouseId}`) ?? 0) / factor,
            6,
          )
        : null,
    };
  });
}

export const lineFactsRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const PATH = '/dtv/goods/lineFacts';
    router.use(PATH, auth.required(), authz.middleware());
    router.post(
      PATH,
      describeRoute({
        tags: ['Stock'],
        summary: 'The unit, the stock and what is left of the lines of a slip',
        description:
          'For each line, in the order given: the unit its quantity is in, what its order line still waits for (only of an order the caller may view) and what the warehouse holds. Nothing is saved and no money is answered. Needs view or create on the type of slip.',
        operationId: 'getDtvSlipLineFacts',
        responses: {
          '200': dataResponse(
            z.array(
              z.object({
                uom: z.string(),
                left: z.number().nullable(),
                onHand: z.number().nullable(),
              }),
            ),
          ),
          '400': apiErrorResponse(400),
          '401': apiErrorResponse(401),
          '403': apiErrorResponse(403),
        },
      }),
      apiValidator('json', Body),
      async (context) => {
        const { type, lines } = context.req.valid('json');
        const caller = callerOf(context);
        const documents = app.container.resolve(documentServiceToken);
        const slip = documents.type(type);
        // The roles alone: everybody has a view scope of their own over documents they may be asked to approve.
        const may =
          (await documents.roleScope(caller, slip, 'view')) !== false ||
          (await documents.roleScope(caller, slip, 'create')) !== false;
        if (!may)
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: 'documents',
            message: `You may not view ${type}.`,
          });
        return context.json({
          data: await lineFacts(
            app.container.resolve(databaseManagerToken).connection(),
            type,
            lines,
            (order, ids) => documents.viewable(caller, order, ids),
          ),
        });
      },
    );
    return router;
  });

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

import { AccountingError } from '../../../accounting/errors.js';
import { numberOf } from '../../../accounting/posting-math.js';
import { dateText, text } from '../../../accounting/records.js';
import { diffFields, auditServiceToken } from '../../../audit/service.js';
import {
  documentServiceToken,
  type DocumentCaller,
  type DocumentService,
} from '../../../documents/service.js';
import { DocumentError } from '../../../documents/values.js';
import { PRODUCT_ORDERS } from '../../../manufacturing/work-order-products.js';
import { WORK_ORDER } from '../../../manufacturing/work-order-types.js';
import { callerOf, translate } from '../../../routes/documents.js';
import { SALES_ORDER } from '../../../sales/documents.js';
import { holds, latestInspections } from './gate.js';
import { INSPECTED_ORDERS } from './rules.js';
import {
  DEFECT_KINDS,
  DTV_INSPECTION,
  INSPECTION_DEFECTS,
  INSPECTIONS,
  RESULTS,
} from './types.js';

type Row = Record<string, unknown>;

/** The newest defects the list holds. */
const MOST_DEFECTS = 300;

const Nullable = z.string().nullable();
const OrderSchema = z.object({
  id: z.string(),
  number: z.string(),
  /** In production, so it can be inspected. */
  open: z.boolean(),
  itemName: z.string(),
  qty: z.number(),
  operations: z.array(z.object({ id: z.string(), name: z.string() })),
  /** The customers' orders it is made for, those the person may open. */
  salesOrders: z.array(z.object({ id: z.string(), number: z.string() })),
  /** What decides: an inspection that holds the order back, else the newest. */
  latest: z
    .object({
      id: z.string(),
      number: z.string(),
      operationId: Nullable,
      result: z.enum(RESULTS),
      inspectedOn: Nullable,
      waived: z.boolean(),
      canOpen: z.boolean(),
    })
    .nullable(),
  /** The inspections that hold the order back, one an operation at most. */
  holding: z.array(z.string()),
  /** The person runs the production: "Cho qua" is theirs. */
  mayWaive: z.boolean(),
  /** The name of the person asking, to begin a new inspection with. */
  me: z.string(),
});
const DefectSchema = z.object({
  id: z.string(),
  inspectionId: z.string(),
  inspectionNumber: z.string(),
  inspectedOn: Nullable,
  workOrderId: z.string(),
  workOrderNumber: z.string(),
  itemName: z.string(),
  operationName: z.string(),
  kind: z.enum(DEFECT_KINDS),
  qty: z.number(),
  note: z.string(),
});
const Params = z.object({ id: z.string().min(1).max(64) }).strict();
const WaiveBody = z
  .object({ reason: z.string().trim().min(1).max(500) })
  .strict();
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};

/** One column of the rows of `ids`, by id. */
async function columnOf(
  connection: DatabaseConnection,
  table: string,
  column: string,
  ids: readonly unknown[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.map(text).filter((id) => id !== null))];
  if (!wanted.length) return new Map();
  const rows = await connection.query
    .selectFrom(table)
    .select(['id', column])
    .where('id', 'in', wanted)
    .execute<Row>();
  return new Map(rows.map((row) => [String(row.id), text(row[column]) ?? '']));
}

/** Cancelling a work order is given with "Quản lý" of Sản xuất and with no lower level. */
const mayWaive = (
  documents: DocumentService,
  caller: DocumentCaller,
  workOrderId: string,
): Promise<boolean> =>
  documents.canAct(caller, documents.type(WORK_ORDER), workOrderId, 'cancel');

async function orderFacts(
  connection: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  id: string,
): Promise<z.infer<typeof OrderSchema>> {
  // Refuses who may not open the order.
  const order: Row = await documents.get(caller, WORK_ORDER, id);
  const steps = await connection.query
    .selectFrom('workOrderOperations')
    .select(['operationId'])
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
  const stepIds = [
    ...new Set(steps.flatMap((row) => text(row.operationId) ?? [])),
  ];
  const stepNames = await columnOf(connection, 'operations', 'name', stepIds);
  const products = await connection.query
    .selectFrom('workOrderProducts')
    .select(['itemId'])
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
  const itemIds = [order.itemId, ...products.map((row) => row.itemId)];
  const items = await columnOf(connection, 'items', 'name', itemIds);
  const parts = await connection.query
    .selectFrom(PRODUCT_ORDERS)
    .select(['salesOrderId'])
    .where('documentId', '=', id)
    .execute<Row>();
  const sales = await documents.viewableNumbers(
    caller,
    documents.type(SALES_ORDER),
    [
      ...new Set(
        [order.salesOrderId, ...parts.map((row) => row.salesOrderId)].flatMap(
          (value) => text(value) ?? [],
        ),
      ),
    ],
  );
  const inspections = await latestInspections(connection, id);
  const holding = inspections.filter(holds);
  const latest = holding[0] ?? inspections[0];
  const user = await columnOf(connection, 'user', 'name', [caller.userId]);
  return {
    id,
    number: text(order.number) ?? '',
    open: INSPECTED_ORDERS.includes(String(order.status)),
    itemName: [...items.values()].join(', '),
    qty: numberOf(order.qty),
    operations: stepIds.map((step) => ({
      id: step,
      name: stepNames.get(step) ?? '',
    })),
    salesOrders: [...sales].map(([key, number]) => ({
      id: key,
      number: number ?? '',
    })),
    latest: latest
      ? {
          ...latest,
          canOpen: await documents.canView(caller, DTV_INSPECTION, latest.id),
        }
      : null,
    holding: holding.map((inspection) => inspection.id),
    mayWaive: await mayWaive(documents, caller, id),
    me: user.get(caller.userId) ?? '',
  };
}

async function defectsOf(
  connection: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
): Promise<z.infer<typeof DefectSchema>[]> {
  if (
    (await documents.roleScope(
      caller,
      documents.type(DTV_INSPECTION),
      'view',
    )) === false
  )
    throw new DocumentError('ACTION_DENIED', 'You may not view inspections.');
  const heads = await connection.query
    .selectFrom(INSPECTIONS)
    .select([
      'id',
      'number',
      'inspectedOn',
      'workOrderId',
      'itemId',
      'operationId',
    ])
    .where('status', 'in', ['approved', 'active', 'completed'])
    // The rules ask for a defect of exactly these.
    .where((eb) => eb.or([eb('result', '=', 'fail'), eb('failedQty', '>', 0)]))
    .orderBy('inspectedOn', 'desc')
    .orderBy('createdAt', 'desc')
    .limit(MOST_DEFECTS)
    .execute<Row>();
  const seen = await documents.viewable(
    caller,
    DTV_INSPECTION,
    heads.map((row) => String(row.id)),
  );
  const kept = heads.filter((row) => seen.has(String(row.id)));
  if (!kept.length) return [];
  const lines = await connection.query
    .selectFrom(INSPECTION_DEFECTS)
    .select(['id', 'documentId', 'kind', 'qty', 'note'])
    .where(
      'documentId',
      'in',
      kept.map((row) => String(row.id)),
    )
    .orderBy('sort')
    .execute<Row>();
  const [orders, items, operations] = [
    await columnOf(
      connection,
      'workOrders',
      'number',
      kept.map((row) => row.workOrderId),
    ),
    await columnOf(
      connection,
      'items',
      'name',
      kept.map((row) => row.itemId),
    ),
    await columnOf(
      connection,
      'operations',
      'name',
      kept.map((row) => row.operationId),
    ),
  ];
  return kept.flatMap((head) =>
    lines
      .filter((line) => line.documentId === head.id)
      .map((line) => ({
        id: String(line.id),
        inspectionId: String(head.id),
        inspectionNumber: text(head.number) ?? '',
        inspectedOn: dateText(head.inspectedOn),
        workOrderId: String(head.workOrderId),
        workOrderNumber: orders.get(String(head.workOrderId)) ?? '',
        itemName: items.get(String(head.itemId)) ?? '',
        operationName: operations.get(String(head.operationId)) ?? '',
        kind: DEFECT_KINDS.find((kind) => kind === line.kind) ?? 'broken',
        qty: numberOf(line.qty),
        note: text(line.note) ?? '',
      })),
  );
}

export const qualityRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const documents = () => app.container.resolve(documentServiceToken);
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();
    router.use('/dtv/inspections/*', auth.required(), authz.middleware());

    router.get(
      '/dtv/inspections/orders/:id',
      describeRoute({
        tags: ['Manufacturing'],
        summary: 'What an inspection of a work order begins with',
        description:
          "The product, the operations, the customers' orders the person may open and the confirmed inspection that decides: one that holds the order back, else the newest. No money. Needs view on the work order.",
        operationId: 'inspectedDtvWorkOrder',
        responses: { '200': dataResponse(OrderSchema), ...errors },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id } = context.req.valid('param');
        const caller = callerOf(context);
        return context.json({
          data: await translate(() =>
            orderFacts(connection(), documents(), caller, id),
          ),
        });
      },
    );

    router.get(
      '/dtv/inspections/defects',
      describeRoute({
        tags: ['Manufacturing'],
        summary: 'The defects of the newest inspections',
        description: `Of the ${MOST_DEFECTS} newest confirmed inspections with a defect, those the person may open. Needs view on inspections.`,
        operationId: 'listDtvDefects',
        responses: { '200': dataResponse(z.array(DefectSchema)), ...errors },
      }),
      async (context) => {
        const caller = callerOf(context);
        return context.json({
          data: await translate(() =>
            defectsOf(connection(), documents(), caller),
          ),
        });
      },
    );

    router.post(
      '/dtv/inspections/:id/waive',
      describeRoute({
        tags: ['Manufacturing'],
        summary: 'Let the finished goods in although the inspection failed',
        description:
          'Needs view on the inspection and the right to cancel its work order, which the level "Quản lý" of Sản xuất gives. The reason is kept with the name of the person and in the change log.',
        operationId: 'waiveDtvInspection',
        responses: {
          '200': dataResponse(z.object({ id: z.string() })),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', WaiveBody),
      async (context) => {
        const { id } = context.req.valid('param');
        const { reason } = context.req.valid('json');
        const caller = callerOf(context);
        await translate(async () => {
          const record: Row = await documents().get(caller, DTV_INSPECTION, id);
          const order = String(record.workOrderId);
          if (!(await mayWaive(documents(), caller, order)))
            throw new DocumentError(
              'ACTION_DENIED',
              'Only who runs the production lets it pass.',
            );
          const names = await columnOf(connection(), 'user', 'name', [
            caller.userId,
          ]);
          const values = {
            waivedAt: new Date(),
            waivedByName: names.get(caller.userId) ?? '',
            waiveReason: reason,
          };
          await connection().transaction(async (tx) => {
            const inspections = await latestInspections(tx, order);
            if (!inspections.some((one) => one.id === id && holds(one)))
              throw new AccountingError(
                'ACCOUNTING_DTV_KCS_NOT_HOLDING',
                'This inspection does not hold its work order back.',
              );
            await tx.query
              .updateTable(INSPECTIONS)
              .set({
                ...values,
                updatedById: caller.userId,
                updatedAt: new Date(),
              })
              .where('id', '=', id)
              .execute();
            await app.container.resolve(auditServiceToken).record(tx, {
              category: 'data',
              action: 'record.update',
              objectType: DTV_INSPECTION,
              objectId: id,
              objectLabel: text(record.number) ?? undefined,
              reason,
              changes: {
                fields: diffFields(record, { ...record, ...values }, [
                  'waivedByName',
                  'waiveReason',
                ]),
                details: { typed: ['waiveReason'] },
              },
            });
          });
        });
        return context.json({ data: { id } });
      },
    );
    return router;
  });

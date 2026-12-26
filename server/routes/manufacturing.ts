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
import { todayOf } from '../accounting/invoice-build.js';
import { buildBoard } from '../home-board/board.js';
import { registerBoardReader } from '../home-board/readers.js';
import type { BoardOptions } from '../home-board/board.js';
import { manufacturingExtras } from '../manufacturing/board.js';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { documentRegistryToken } from '../documents/registry.js';
import { workGateToken } from '../process/work.js';
import {
  documentServiceToken,
  type DocumentCaller,
} from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import { noticeOutboxToken } from '../approval/outbox.js';
import { BOM } from '../manufacturing/bom-types.js';
import { queueMachineStopped } from '../manufacturing/machine-notify.js';
import {
  makeRawMaterialRequest,
  workItemsOf,
} from '../manufacturing/work-order-sales.js';
import {
  hasOtherLines,
  makeFromLines,
  makeLinesOf,
  otherMakeLines,
} from '../manufacturing/work-order-make.js';
import { shortItems } from '../manufacturing/work-order-products.js';
import {
  checkReceive,
  receiveGoods,
  reportOutput,
  runOperation,
  sharedRuns,
} from '../manufacturing/work-order-report.js';
import { takeRest } from '../manufacturing/job-card-rest.js';
import {
  makeWorkOrderRequest,
  toBuyOf,
} from '../manufacturing/work-order-buy.js';
import {
  machineOf,
  restartMachine,
  setMachine,
  stationById,
  stationOfAsset,
  stopMachine,
} from '../manufacturing/machines.js';
import { JOB_CARD } from '../manufacturing/job-card-types.js';
import { WORKSTATION } from '../manufacturing/types.js';
import { ASSET } from '../accounting/asset-types.js';
import { WORK_ORDER } from '../manufacturing/work-order-types.js';
import { featuresServiceToken } from '../features/service.js';
import {
  bomUsage,
  previewWorkOrder,
} from '../manufacturing/work-order-view.js';
import { MATERIAL_REQUEST } from '../purchasing/request-types.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { SALES_ORDER } from '../sales/documents.js';
import { receipted } from '../stock/receipted.js';
import { voucherLedger, withoutCost } from '../stock/voucher-figures.js';
import {
  MANUFACTURE_CONSUMPTION,
  MANUFACTURE_ENTRY,
  MANUFACTURE_TRANSFER,
} from '../manufacturing/material-types.js';
import { callerOf, translate } from './documents.js';
import { entryStandard } from '../manufacturing/finished-goods.js';
import { draftAsk, draftAskRows } from '../purchasing/request-drafts.js';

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
const Preview = z
  .object({
    bomId: id.optional(),
    itemId: id.optional(),
    qty: z.coerce.number().finite().gt(0).max(1e12),
    sourceWarehouseId: id.optional(),
    plannedStartDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/u)
      .optional(),
    expectedEndDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/u)
      .optional(),
    salesOrderId: id.optional(),
    salesOrderLineId: id.optional(),
    workOrderId: id.optional(),
  })
  .strict();
const Labels = z.object({ ids: z.string().min(1).max(13000) }).strict();
const WorkItems = z
  .object({ for: z.enum(['workOrder', 'rawMaterial']).default('workOrder') })
  .strict();
const OtherMakeLines = z
  .object({ exclude: id, search: z.string().max(100).optional() })
  .strict();
const MakeWorkOrders = z
  .object({
    lines: z
      .array(
        z
          .object({
            lineId: id,
            qty: z.number().finite().gt(0).max(1e12),
            seen: z.number().finite().min(0).max(1e13),
          })
          .strict(),
      )
      .min(1)
      .max(200),
    mode: z.enum(['together', 'each']),
    send: z.boolean(),
  })
  .strict();
const RunOperation = z
  .object({
    sequence: z.number().int().min(1).max(1000),
    action: z.enum(['start', 'pause']),
    employeeName: z.string().max(200).nullable().optional(),
  })
  .strict();
const ReportOutput = z
  .object({
    sequence: z.number().int().min(1).max(1000),
    rows: z
      .array(
        z
          .object({
            productId: id,
            good: z.number().finite().min(0).max(1e12),
            lost: z.number().finite().min(0).max(1e12),
          })
          .strict(),
      )
      .min(1)
      .max(200),
  })
  .strict();
const ReceiveGoods = z
  .object({
    rows: z
      .array(
        z
          .object({ productId: id, qty: z.number().finite().gt(0).max(1e12) })
          .strict(),
      )
      .min(1)
      .max(200),
  })
  .strict();
const MakeRequest = z.object({ lines: z.array(id).min(1).max(200) }).strict();

const Text = z.string().min(1).max(64);
const MachineInput = z.object({ assetId: Text.nullable() }).strict();
const DownInput = z
  .object({
    reason: z.string().trim().min(1).max(500),
    until: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/u)
      .optional(),
    moves: z
      .array(z.object({ jobCardId: Text, stationId: Text.optional() }).strict())
      .max(200),
  })
  .strict();

const BuyInput = z
  .object({ items: z.array(z.string().min(1).max(64)).max(200).optional() })
  .strict();

const principalOf = (context: Context): string =>
  (context.get('authz' as never) as AuthorizationContext).identity.principal.id;

/**
 * The reads and commands of Lệnh sản xuất that the document routes do not have (docs/design/san-xuat-fields/dot-2-lenh-san-xuat.md): the
 * preview a new order shows, the block "Dùng" of a BOM, and what a sales order asks of Sản xuất. Writing, approving, pausing, closing and
 * cancelling an order go through the document routes. Every path closes with the switch Sản xuất (`apiPaths`, features/manifest.ts).
 */
export const manufacturingRoutes: AppApiRouteContribution<Application> =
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
    const isShort = async (): Promise<boolean> =>
      app.container.has(featuresServiceToken) &&
      (
        await app.container.resolve(featuresServiceToken).closed(database())
      ).has('fullEntry');
    const need = async (
      caller: DocumentCaller,
      key: string,
      action: string,
    ) => {
      if (!(await may(caller, key, action)))
        throw new DocumentError('ACTION_DENIED', 'You may not do this.');
    };

    router.use('/manufacturing/*', auth.required(), authz.middleware());

    /** The board, as the route answers it and as the home page reads it (`server/home-board/readers.ts`). */
    const readBoard = async (
      context: Context,
      step: string | undefined,
      options?: BoardOptions,
    ) => {
      const today = todayOf();
      const closed = app.container.has(featuresServiceToken)
        ? await app.container.resolve(featuresServiceToken).closed()
        : { has: () => false };
      const deps = {
        documents: documents(),
        registry: app.container.resolve(documentRegistryToken),
        connection: database(),
        ...(app.container.has(workGateToken)
          ? { work: app.container.resolve(workGateToken) }
          : {}),
      };
      const caller = callerOf(context);
      return translate(async () => {
        const board = await buildBoard(
          deps,
          caller,
          [],
          today,
          // A workshop opens on its running orders; a late one is in there too.
          step ?? 'orders',
          await manufacturingExtras(deps, caller, today, closed),
          options,
        );
        if (!board)
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: 'manufacturing',
            message: 'You may not view any manufacturing document.',
          });
        return board;
      });
    };
    registerBoardReader('manufacturing', readBoard);

    router.get(
      '/manufacturing/home/board',
      apiValidator(
        'query',
        z.object({
          step: z
            .enum([
              'late',
              'sales',
              'orders',
              'issue',
              'jobCards',
              'receive',
              'boms',
              'short',
              'leftover',
            ])
            .optional(),
        }),
      ),
      describeRoute({
        tags,
        summary: 'The overview of Sản xuất: what waits at each step',
        description:
          'Each step is read from the records of its type by the view scope of the person; a step they may not see is left out. No money.',
        operationId: 'getManufacturingHomeBoard',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      async (context) =>
        context.json({
          data: await readBoard(context, context.req.valid('query').step),
        }),
    );

    router.get(
      '/manufacturing/workOrders/preview',
      describeRoute({
        tags,
        summary: 'What a work order would hold before it is saved',
        description:
          'The materials the BOM asks for `qty` (the default BOM of `itemId` when no `bomId`), what is usable of each where it is taken from (`GET /stock/usable`) and what is short, and the operations with their times. What is due after the start day (else the end day, else the delivery date of `salesOrderId`) does not count. Needs create on the work order.',
        operationId: 'previewWorkOrder',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('query', Preview),
      async (context) => {
        const query = context.req.valid('query');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await need(caller, WORK_ORDER, 'create');
          // The delivery date of a sales order is told only to who may open that order.
          const seen =
            query.salesOrderId &&
            (await documents().canView(
              caller,
              'salesOrder',
              query.salesOrderId,
            ));
          return previewWorkOrder(database(), {
            ...query,
            salesOrderId: seen ? query.salesOrderId : undefined,
            shortEntry: await isShort(),
          });
        });
        return context.json({ data });
      },
    );

    router.get(
      '/manufacturing/workOrders/labels',
      describeRoute({
        tags,
        summary: 'What work orders are called, by id',
        description:
          'The number and the product of each of `ids` (comma-separated, at most 200) the person may open, in one read: the lists of the papers made from an order name it with this.',
        operationId: 'labelWorkOrders',
        responses: {
          '200': dataResponse(z.array(z.record(z.string(), z.unknown()))),
          ...errors,
        },
      }),
      apiValidator('query', Labels),
      async (context) => {
        const caller = callerOf(context);
        const ids = context.req.valid('query').ids.split(',').slice(0, 200);
        const data = await translate(async () => {
          await need(caller, WORK_ORDER, 'view');
          const type = app.container
            .resolve(documentRegistryToken)
            .get(WORK_ORDER)!;
          const numbers = await documents().viewableNumbers(caller, type, ids);
          if (!numbers.size) return [];
          const rows = await database()
            .query.selectFrom('workOrders')
            .select(['id', 'itemName'])
            .where('id', 'in', [...numbers.keys()])
            .execute<{ id: string; itemName: string | null }>();
          return rows.map((row) => ({
            id: String(row.id),
            number: numbers.get(String(row.id)) ?? '',
            itemName: shortItems(row.itemName) ?? '',
          }));
        });
        return context.json({ data });
      },
    );

    router.get(
      '/manufacturing/boms/:id/usage',
      describeRoute({
        tags,
        summary: 'The work orders made from a BOM',
        description:
          'How many are open (approved, in progress or paused) and how many were completed or closed this month. Needs view on the BOM and on the work order.',
        operationId: 'getBomUsage',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: bomId } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await need(caller, WORK_ORDER, 'view');
          await documents().get(caller, BOM, bomId);
          const usage = await bomUsage(database(), bomId);
          const type = app.container
            .resolve(documentRegistryToken)
            .get(WORK_ORDER)!;
          const seen = await documents().viewableNumbers(
            caller,
            type,
            usage.shared.map((row) => String(row.id)),
          );
          return {
            ...usage,
            shared: usage.shared.filter((row) => seen.has(String(row.id))),
          };
        });
        return context.json({ data });
      },
    );

    router.get(
      '/manufacturing/papers/manufactureEntry/:id/standard',
      describeRoute({
        tags,
        summary: 'What the bill called for on a goods receipt of a work order',
        description:
          'By item, in stock units, rounded as a new entry is filled: a unit counted whole is rounded up on all the order had made, less what was used before. Needs view on the entry.',
        operationId: 'manufacturingEntryStandard',
        responses: {
          '200': dataResponse(z.record(z.string(), z.number())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id } = context.req.valid('param');
        const data = await translate(async () => {
          await documents().get(callerOf(context), MANUFACTURE_ENTRY, id);
          return entryStandard(database(), id);
        });
        return context.json({ data });
      },
    );

    router.get(
      '/manufacturing/papers/:type/:id/ledger',
      describeRoute({
        tags,
        summary: 'The stock ledger rows of a paper of a work order',
        description:
          'Xuất nguyên liệu, nhập thành phẩm or ghi tiêu hao: the rows it wrote to the stock ledger, with the names. Needs view on the record; the money is left out for who may not see cost. Empty for a draft.',
        operationId: 'manufacturingPaperLedger',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator(
        'param',
        z
          .object({
            type: z.enum([
              MANUFACTURE_TRANSFER,
              MANUFACTURE_ENTRY,
              MANUFACTURE_CONSUMPTION,
            ]),
            id: z.string().min(1).max(64),
          })
          .strict(),
      ),
      async (context) => {
        const { type, id } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await documents().get(caller, type, id);
          const registered = app.container
            .resolve(documentRegistryToken)
            .get(type);
          const ledger = await voucherLedger(database(), { type, id });
          const levels = registered
            ? await documents().groupLevels(caller, registered)
            : undefined;
          return levels?.get('cost') === 'hidden'
            ? withoutCost(ledger, [])
            : ledger;
        });
        return context.json({ data });
      },
    );

    /** Buying needs the part "Yêu cầu vật tư" on, the order seen and a request allowed. */
    const buying = async (caller: DocumentCaller, orderId: string) => {
      const closed = await app.container.resolve(featuresServiceToken).closed();
      if (closed.has('materialRequests'))
        throw new DocumentError('ACTION_DENIED', 'Material requests are off.');
      await documents().get(caller, WORK_ORDER, orderId);
      await need(caller, MATERIAL_REQUEST, 'create');
    };

    router.post(
      '/manufacturing/workOrders/:id/operations/:rowId/rest',
      describeRoute({
        tags,
        summary: 'Carry on with, or give up, what an operation still lacks',
        description:
          'For an operation whose confirmed cards made less than the order asks. Gives the card that takes the rest, made if there is none, so a second press gives the same one. With `giveUp` the rest is written as loss and confirmed. Needs view on the work order and create (and, to give up, submit) on job cards.',
        operationId: 'takeWorkOrderOperationRest',
        responses: {
          '200': dataResponse(z.object({ cardId: z.string().nullable() })),
          ...errors,
        },
      }),
      apiValidator(
        'param',
        Params.extend({ rowId: z.string().min(1).max(64) }),
      ),
      apiValidator('json', z.object({ giveUp: z.boolean() }).strict()),
      async (context) => {
        const { id: orderId, rowId } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const receipt = operationReceipt(
          context,
          app.appName,
          principalOf(context),
        );
        const data = await translate(async () => {
          await need(caller, JOB_CARD, 'create');
          return receipted(
            database(),
            receipt,
            `manufacturing.workOrder.operationRest:${orderId}:${rowId}`,
            body,
            (tx) =>
              takeRest(tx, documents(), caller, {
                orderId,
                rowId,
                giveUp: body.giveUp,
              }),
          );
        });
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.get(
      '/manufacturing/workOrders/:id/toBuy',
      describeRoute({
        tags,
        summary: 'What a work order still has to buy',
        description:
          'Per material and warehouse: what is short of the order after what is usable and what was already asked for it, with the drafts and requests that already hold each material. Needs view on the order; the quantity to ask for is 0 for who may not create a material request.',
        operationId: 'getWorkOrderToBuy',
        responses: {
          '200': dataResponse(z.array(z.record(z.string(), z.unknown()))),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          // Who only sees the order is told what is already asked for, and offered nothing to ask (#270).
          const may = await buying(caller, orderId).then(
            () => true,
            async (error: unknown) => {
              const closed = await app.container
                .resolve(featuresServiceToken)
                .closed();
              if (closed.has('materialRequests')) throw error;
              await documents().get(caller, WORK_ORDER, orderId);
              return false;
            },
          );
          const rows = await toBuyOf(database(), orderId);
          const order = await database()
            .query.selectFrom('workOrderItems')
            .select(['itemId'])
            .where('documentId', '=', orderId)
            .execute<{ itemId: string }>();
          // What a draft already holds is said beside the material, so that it is opened and not written again (#270).
          const items = [...new Set(order.map((line) => String(line.itemId)))];
          const drafts = await draftAskRows(database(), items);
          const sent = await draftAskRows(database(), items, true);
          const readable = new Set(
            drafts.length || sent.length
              ? (
                  await documents()
                    .getMany(caller, 'materialRequest', [
                      ...new Set([...drafts, ...sent].map((row) => row.id)),
                    ])
                    .catch(() => [])
                ).map((record) => String(record.id))
              : [],
          );
          const of = (itemId: string) =>
            draftAsk(
              drafts.filter((row) => row.item === itemId),
              readable,
            );
          const asked = (itemId: string) =>
            draftAsk(
              sent.filter((row) => row.item === itemId),
              readable,
            );
          return [
            ...rows.map((row) => ({
              ...row,
              qty: may ? row.qty : 0,
              draft: of(row.itemId),
              sent: asked(row.itemId),
            })),
            ...[...new Set([...drafts, ...sent].map((row) => row.item))]
              .filter((item) => !rows.some((row) => row.itemId === item))
              .map((item) => ({
                itemId: item,
                qty: 0,
                draft: of(item),
                // Nothing is short of it: an old request is no news for this order.
                sent: undefined,
              })),
          ];
        });
        return context.json({ data });
      },
    );

    router.post(
      '/manufacturing/workOrders/:id/materialRequest',
      describeRoute({
        tags,
        summary: 'One draft request to buy what a work order is short of',
        description: `All that is short, or the items named. Each line names the order. \`made\` is null when nothing is left to buy, so a second press buys nothing twice.${RECEIPT_NOTE}`,
        operationId: 'makeWorkOrderMaterialRequest',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', BuyInput),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const receipt = operationReceipt(
          context,
          app.appName,
          principalOf(context),
        );
        const data = await translate(() =>
          receipted(
            database(),
            receipt,
            `manufacturing.workOrder.materialRequest:${orderId}`,
            body,
            (tx) =>
              makeWorkOrderRequest(
                tx,
                documents(),
                caller,
                orderId,
                body.items,
              ),
            () => buying(caller, orderId),
          ),
        );
        return context.json({ data });
      },
    );

    /** Machines are part of Tài sản: with it off a station has none. */
    const machines = async () => {
      const closed = await app.container.resolve(featuresServiceToken).closed();
      if (closed.has('fixedAssets'))
        throw new DocumentError('ACTION_DENIED', 'Assets are off.');
    };
    const readMachine = async (
      caller: DocumentCaller,
      station: Record<string, unknown> | undefined,
    ) => {
      const read = await machineOf(database(), station, todayOf());
      // The work on a machine is that of the job cards.
      return (await may(caller, JOB_CARD, 'view'))
        ? read
        : { ...read, work: [], monthMins: 0, lastMonthMins: 0 };
    };

    for (const by of ['asset', 'station'] as const)
      router.get(
        `/manufacturing/machines/${by}/:id`,
        describeRoute({
          tags,
          summary: `The machine and its waiting work, by ${by}`,
          operationId:
            by === 'asset' ? 'getMachineOfAsset' : 'getMachineOfStation',
          responses: {
            '200': dataResponse(z.record(z.string(), z.unknown())),
            ...errors,
          },
        }),
        apiValidator('param', Params),
        async (context) => {
          const { id } = context.req.valid('param');
          const caller = callerOf(context);
          const data = await translate(async () => {
            await machines();
            if (by === 'asset') {
              await documents().get(caller, ASSET, id);
              return readMachine(caller, await stationOfAsset(database(), id));
            }
            await documents().get(caller, WORKSTATION, id);
            return readMachine(caller, await stationById(database(), id));
          });
          return context.json({ data });
        },
      );

    const keeper = async (caller: DocumentCaller, stationId: string) => {
      await machines();
      await documents().get(caller, WORKSTATION, stationId);
      await need(caller, WORKSTATION, 'update');
    };

    router.put(
      '/manufacturing/machines/:id/asset',
      describeRoute({
        tags,
        summary: 'Names the machine of a station, or takes it off',
        operationId: 'setStationMachine',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', MachineInput),
      async (context) => {
        const { id } = context.req.valid('param');
        const { assetId } = context.req.valid('json');
        const caller = callerOf(context);
        await translate(async () => {
          await keeper(caller, id);
          if (assetId) await documents().get(caller, ASSET, assetId);
          await database().transaction((tx) => setMachine(tx, id, assetId));
        });
        return context.json({ data: { assetId } });
      },
    );

    router.post(
      '/manufacturing/machines/:id/down',
      describeRoute({
        tags,
        summary:
          'Stops a machine and moves the unfinished work to other stations',
        operationId: 'stopMachine',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', DownInput),
      async (context) => {
        const { id } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await keeper(caller, id);
          return database().transaction(async (tx) => {
            const stopped = await stopMachine(tx, id, body);
            if (app.container.has(noticeOutboxToken))
              await queueMachineStopped(
                tx,
                app.container.resolve(noticeOutboxToken),
                {
                  stationId: id,
                  machine: stopped.machine,
                  reason: body.reason,
                  orders: stopped.orders,
                  actorId: caller.userId,
                },
              );
            return { moved: stopped.moved };
          });
        });
        return context.json({ data });
      },
    );

    router.post(
      '/manufacturing/machines/:id/up',
      describeRoute({
        tags,
        summary: 'The machine runs again',
        operationId: 'restartMachine',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id } = context.req.valid('param');
        const caller = callerOf(context);
        await translate(async () => {
          await keeper(caller, id);
          await database().transaction((tx) => restartMachine(tx, id));
        });
        return context.json({ data: { up: true } });
      },
    );

    router.get(
      '/manufacturing/salesOrders/:id/workItems',
      describeRoute({
        tags,
        summary: 'The lines of a sales order Sản xuất can work on',
        description:
          'The lines with a default BOM and something left: for `workOrder` the quantity not yet asked of work orders, for `rawMaterial` the whole line (ERPNext `get_work_order_items`). Needs view on the sales order and create on the work order.',
        operationId: 'getSalesOrderWorkItems',
        responses: {
          '200': dataResponse(z.array(z.record(z.string(), z.unknown()))),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('query', WorkItems),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const { for: purpose } = context.req.valid('query');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await documents().get(caller, SALES_ORDER, orderId);
          await need(
            caller,
            purpose === 'workOrder' ? WORK_ORDER : MATERIAL_REQUEST,
            'create',
          );
          return workItemsOf(database(), orderId, purpose === 'rawMaterial');
        });
        return context.json({ data });
      },
    );

    router.get(
      '/manufacturing/salesOrders/:id/makeLines',
      describeRoute({
        tags,
        summary: 'What the box "Tạo lệnh sản xuất" of a sales order shows',
        description:
          'The lines of the order with a BOM in use: ordered, usable stock, what the work orders not cancelled already ask and their numbers, and a text of the operations (lines with the same text may share a work order). Needs view on the sales order and create on the work order.',
        operationId: 'getSalesOrderMakeLines',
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
          await documents().get(caller, SALES_ORDER, orderId);
          await need(caller, WORK_ORDER, 'create');
          const short = await isShort();
          const [box, type, canCreateBom] = await Promise.all([
            makeLinesOf(database(), orderId, short),
            documents().describe(caller, WORK_ORDER),
            may(caller, BOM, 'create'),
          ]);
          return {
            ...box,
            submitLabel: type.submitLabel,
            canCreateBom,
            hasOthers: await hasOtherLines(
              database(),
              documents(),
              caller,
              orderId,
            ),
          };
        });
        return context.json({ data });
      },
    );

    router.get(
      '/manufacturing/makeLines',
      describeRoute({
        tags,
        summary: 'Lines of other confirmed sales orders still to make',
        description:
          'For "Thêm mã từ đơn khác": at most 100 lines of the confirmed sales orders the person may view, other than `exclude`, matching `search` (order number, customer, item). Needs create on the work order.',
        operationId: 'getOtherMakeLines',
        responses: {
          '200': dataResponse(z.array(z.record(z.string(), z.unknown()))),
          ...errors,
        },
      }),
      apiValidator('query', OtherMakeLines),
      async (context) => {
        const query = context.req.valid('query');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await need(caller, WORK_ORDER, 'create');
          return otherMakeLines(
            database(),
            documents(),
            caller,
            query,
            await isShort(),
          );
        });
        return context.json({ data });
      },
    );

    router.post(
      '/manufacturing/workOrders/make',
      describeRoute({
        tags,
        summary: 'Work orders from the picked sales order lines',
        description: `\`together\`: one work order for all the lines; \`each\`: one for each item (the same item of two sales orders is one row). \`seen\` is the "already asked" figure the person saw: a larger one now refuses with \`ACCOUNTING_MFG_WO_PICK_TAKEN\`. \`send\` submits them. All or nothing. Needs create on the work order and view on the sales orders.${RECEIPT_NOTE}`,
        operationId: 'makeWorkOrdersFromSales',
        responses: {
          '200': dataResponse(z.array(z.record(z.string(), z.unknown()))),
          ...errors,
        },
      }),
      apiValidator('json', MakeWorkOrders),
      async (context) => {
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const receipt = operationReceipt(
          context,
          app.appName,
          principalOf(context),
        );
        const data = await translate(() =>
          receipted(
            database(),
            receipt,
            'manufacturing.workOrders.make',
            body,
            (tx) => makeFromLines(tx, documents(), caller, body),
            () => need(caller, WORK_ORDER, 'create'),
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.post(
      '/manufacturing/workOrders/:id/report',
      describeRoute({
        tags,
        summary: 'The output of one operation of a work order of several items',
        description: `One confirmed job card for each row with something made or lost, at the operation of this \`sequence\`; a run begun on the operation is shared out over them. All or nothing. Needs view on the work order and the rights of the job card. Refusals name \`rows.N\`.${RECEIPT_NOTE}`,
        operationId: 'reportWorkOrderOutput',
        responses: {
          '200': dataResponse(z.object({ written: z.number() })),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', ReportOutput),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const receipt = operationReceipt(
          context,
          app.appName,
          principalOf(context),
        );
        const data = await translate(() =>
          receipted(
            database(),
            receipt,
            `manufacturing.workOrders.report:${orderId}`,
            body,
            (tx) => reportOutput(tx, documents(), caller, orderId, body),
            async () => {
              await documents().get(caller, WORK_ORDER, orderId);
            },
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.get(
      '/manufacturing/workOrders/:id/runs',
      describeRoute({
        tags,
        summary: 'The operations of a work order with a run begun on them',
        description:
          'Running or paused, by the `sequence` of the operation, until the output is written. Needs view on the work order.',
        operationId: 'listWorkOrderRuns',
        responses: {
          '200': dataResponse(z.array(z.record(z.string(), z.unknown()))),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await documents().get(caller, WORK_ORDER, orderId);
          return sharedRuns(database(), orderId);
        });
        return context.json({ data });
      },
    );

    router.post(
      '/manufacturing/workOrders/:id/run',
      describeRoute({
        tags,
        summary: 'Starts or pauses the run of an operation all items share',
        description: `One run for the operation at this \`sequence\`, kept on the job card of one item until the output is written; \`start\` also resumes. Needs view on the work order and the rights of the job card.${RECEIPT_NOTE}`,
        operationId: 'runWorkOrderOperation',
        responses: {
          '200': dataResponse(z.object({ state: z.string().nullable() })),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', RunOperation),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const receipt = operationReceipt(
          context,
          app.appName,
          principalOf(context),
        );
        const data = await translate(() =>
          receipted(
            database(),
            receipt,
            `manufacturing.workOrders.run:${orderId}`,
            body,
            (tx) => runOperation(tx, documents(), caller, orderId, body),
            async () => {
              await documents().get(caller, WORK_ORDER, orderId);
            },
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.post(
      '/manufacturing/workOrders/:id/receive',
      describeRoute({
        tags,
        summary: 'Finished goods of several items of a work order brought in',
        description: `One confirmed finished goods entry for each row, all or nothing. Needs view on the work order and the rights of the entry. Refusals name \`rows.N\`.${RECEIPT_NOTE}`,
        operationId: 'receiveWorkOrderGoods',
        responses: {
          '200': dataResponse(z.array(z.record(z.string(), z.unknown()))),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', ReceiveGoods),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const receipt = operationReceipt(
          context,
          app.appName,
          principalOf(context),
        );
        const data = await translate(() =>
          receipted(
            database(),
            receipt,
            `manufacturing.workOrders.receive:${orderId}`,
            body,
            (tx) => receiveGoods(tx, documents(), caller, orderId, body.rows),
            async () => {
              await documents().get(caller, WORK_ORDER, orderId);
            },
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.post(
      '/manufacturing/workOrders/:id/receive/check',
      describeRoute({
        tags,
        summary: 'Whether the finished goods of these rows can be brought in',
        description:
          'The same write as `receive`, rolled back: nothing is kept. A refusal (a material short in stock, more than made) answers as `receive` would. Same rights.',
        operationId: 'checkWorkOrderReceipt',
        responses: {
          '200': dataResponse(z.object({ ok: z.boolean() })),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', ReceiveGoods),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        await translate(() =>
          checkReceive(database(), documents(), caller, orderId, body.rows),
        );
        return context.json({ data: { ok: true } });
      },
    );

    router.post(
      '/manufacturing/salesOrders/:id/rawMaterialRequest',
      describeRoute({
        tags,
        summary: 'A draft request for the raw materials of a sales order',
        description: `The BOMs of the chosen lines taken apart, the stock on hand taken off, and what is missing asked for in a draft request to buy. \`made\` is null when every material is already in stock. Needs view on the sales order and create on the material request.${RECEIPT_NOTE}`,
        operationId: 'makeSalesOrderRawMaterialRequest',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', MakeRequest),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const receipt = operationReceipt(
          context,
          app.appName,
          principalOf(context),
        );
        const data = await translate(() =>
          receipted(
            database(),
            receipt,
            `manufacturing.salesOrder.rawMaterialRequest:${orderId}`,
            body,
            (tx) =>
              makeRawMaterialRequest(
                tx,
                { documents },
                caller,
                orderId,
                body.lines,
              ),
            async () => {
              await documents().get(caller, SALES_ORDER, orderId);
              await need(caller, MATERIAL_REQUEST, 'create');
            },
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );
    return router;
  });

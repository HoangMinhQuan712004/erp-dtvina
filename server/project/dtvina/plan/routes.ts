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
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import { Hono } from 'hono';
import { z } from 'zod';

import { dateText, text } from '../../../accounting/records.js';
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
import { balanceOf, workTag } from '../order/balance.js';
import { hidden, hiderOf, refsOf, type Hide } from '../order/hide.js';
import { materialsOf } from '../order/next.js';
import { requestFor } from '../order/requests.js';
import {
  Beyond,
  Holder,
  Late,
  Made,
  Material,
  Paper,
  WorkStepNow,
} from '../order/routes.js';
import { boardOf } from './board.js';
import { CHAINED, chainOf } from './chain.js';
import {
  clashesOf,
  materialPlan,
  planOrders,
  waitingLines,
  type OrderRef,
} from './read.js';
import { roadOf, STEP_KEYS } from './steps.js';
import {
  moved,
  operationsOf,
  PRIORITIES,
  schedule,
  writeHead,
  writeStep,
} from './store.js';

type Row = Record<string, unknown>;
const id = z.string().min(1).max(64);
const day = z.iso.date();
const moment = z.iso.datetime({ offset: true });
const Params = z.object({ id }).strict();
const StepParams = z
  .object({ id, place: z.coerce.number().int().min(0).max(999) })
  .strict();
const Chosen = z
  .object({
    orders: z
      .string()
      .max(8000)
      .transform((value) => value.split(',').filter(Boolean))
      .pipe(z.array(id).min(1).max(100)),
  })
  .strict();
const HeadBody = z
  .object({
    priority: z.enum(PRIORITIES).optional(),
    assignee: z.string().trim().max(140).nullable().optional(),
    note: z.string().trim().max(2000).nullable().optional(),
    start: day.nullable().optional(),
    end: day.nullable().optional(),
  })
  .strict();
const StepBody = z
  .object({
    stationId: id.nullable().optional(),
    person: z.string().trim().max(140).nullable().optional(),
    startsAt: moment.nullable().optional(),
    endsAt: moment.nullable().optional(),
  })
  .strict();
/** The longest calendar is a month. */
const MOST_DAYS = 31;
const Days = z
  .object({ from: day, to: day })
  .strict()
  .refine(
    ({ from, to }) => {
      const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
      return days >= 1 && days <= MOST_DAYS;
    },
    { path: ['to'], message: 'Ask for one to 31 days.' },
  );
const PaperParams = z.object({ type: z.enum(CHAINED), id }).strict();
const RequestBody = z.object({ orders: z.array(id).min(1).max(100) }).strict();

const name = z.string().nullable();
const Order = z.object({
  type: z.literal('salesOrder'),
  id: name,
  number: name,
  customerName: name,
  due: name,
});
const Line = z.object({
  lineId: z.string(),
  order: Order,
  itemId: z.string(),
  itemName: z.string(),
  uom: z.string(),
  ordered: z.number(),
  delivered: z.number(),
  stock: z.number(),
  working: z.number(),
  buying: z.number(),
  toMake: z.number(),
  beyond: Beyond.nullable(),
  due: name,
  bom: z.object({ state: z.enum(['ready', 'draft', 'none']), id: name }),
  works: z.array(Paper),
});
const Plan = z.object({
  id: z.string(),
  number: name,
  status: z.string(),
  released: z.boolean(),
  priority: z.enum(PRIORITIES),
  assignee: name,
  note: name,
  itemName: z.string(),
  qty: z.number(),
  uom: z.string(),
  orders: z.array(Order),
  start: name,
  end: name,
  minutes: z.number(),
  machines: z.object({ named: z.number(), total: z.number() }),
  plannedEnd: name,
  material: z
    .object({
      state: z.enum(['none', 'enough', 'shared', 'waits', 'missing']),
      count: z.number(),
      date: name,
    })
    .nullable(),
  late: z.enum(['over', 'planned', 'cannot']).nullable(),
  lateBy: Late.nullable(),
  canEdit: z.boolean(),
});
const Operation = z.object({
  place: z.number(),
  operationId: z.string(),
  operationName: z.string(),
  stationId: name,
  stationName: name,
  routedName: name,
  person: name,
  minutes: z.number(),
  startsAt: name,
  endsAt: name,
  typed: z.boolean(),
  status: z.enum(['pending', 'inProgress', 'completed']),
  before: z.array(z.number()),
  clashes: z.array(
    z.object({
      type: z.literal('workOrder'),
      id: name,
      number: name,
      operationName: z.string(),
    }),
  ),
});
const Detail = z.object({
  operations: z.array(Operation),
  materials: z.array(Material),
  /** The machines to choose from, and the people and teams named before. */
  stations: z.array(z.object({ id: z.string(), name: z.string() })),
  people: z.array(z.string()),
});
const PlanMaterialRow = z.object({
  itemId: z.string(),
  itemName: z.string(),
  uom: z.string(),
  need: z.number(),
  onHand: z.number(),
  held: z.number(),
  holders: z.array(Holder),
  coming: z.number(),
  papers: z.array(Paper),
  missing: z.number(),
});
const BoardShape = z.object({
  works: z.array(
    z.object({
      orderId: z.string(),
      number: name,
      itemName: z.string(),
      priority: z.enum(PRIORITIES),
      end: name,
      late: z.boolean(),
      place: z.number(),
      operationName: z.string(),
      stationId: name,
      person: name,
      from: z.string(),
      to: z.string(),
      status: z.enum(['pending', 'inProgress', 'completed']),
      clash: z.boolean(),
    }),
  ),
  blocks: z.array(
    z.object({
      stationId: z.string(),
      kind: z.enum(['repair', 'maintenance']),
      machine: z.string(),
      from: z.string(),
      to: z.string(),
    }),
  ),
  stations: z.array(z.object({ id: z.string(), name: z.string() })),
  unplanned: z.array(
    z.object({ type: z.literal(WORK_ORDER), id: z.string(), number: name }),
  ),
});
const ChainShape = z.object({
  works: z.array(
    z.object({
      type: z.literal(WORK_ORDER),
      id: name,
      number: name,
      step: WorkStepNow.nullable(),
      why: name,
      plannedEnd: name,
      orders: z.array(Order),
    }),
  ),
  orders: z.array(Order),
});
const RoadPaper = z.object({
  type: z.string(),
  id: name,
  number: name,
  status: z.string(),
});
const RoadShape = z.object({
  id: z.string(),
  number: name,
  status: z.string(),
  uom: z.string(),
  priority: z.string(),
  assignee: name,
  plannedEnd: name,
  finishedOn: name,
  orders: z.array(
    z.object({
      type: z.literal('salesOrder'),
      id: name,
      number: name,
      customerId: name,
      customerName: name,
      due: name,
      contract: z
        .object({ type: z.literal('dtvContract'), id: name, number: name })
        .nullable(),
    }),
  ),
  steps: z.array(
    z.object({
      key: z.enum(STEP_KEYS),
      state: z.enum(['waiting', 'doing', 'done', 'blocked']),
      done: z.number().nullable(),
      total: z.number().nullable(),
      byLine: z.boolean(),
      operation: name,
      inspected: z
        .object({
          operation: name,
          passed: z.number(),
          checked: z.number(),
        })
        .nullable(),
      why: z
        .object({
          code: z.string(),
          count: z.number(),
          date: name,
          paper: RoadPaper.nullable(),
        })
        .nullable(),
      papers: z.array(RoadPaper),
    }),
  ),
  ready: z.array(
    z.object({ orderId: z.string(), lineId: z.string(), take: z.number() }),
  ),
});
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};

/** The names people were planned or written under before, for the box of the person in charge. */
async function peopleOf(tx: DatabaseConnection): Promise<string[]> {
  const names = new Set<string>();
  for (const [table, column] of [
    ['dtvWorkPlanSteps', 'person'],
    ['dtvWorkPlans', 'assignee'],
    ['jobCardTimeLogs', 'employeeName'],
  ] as const)
    for (const row of await tx.query
      .selectFrom(table)
      .select([column])
      .distinct()
      .where(column, 'is not', null)
      .limit(200)
      .execute<Row>()) {
      const found = text(row[column]);
      if (found) names.add(found);
    }
  return [...names].sort((a, b) => a.localeCompare(b, 'vi'));
}

/** An order the person may not open keeps its day, and loses its customer with its number. */
const hideOrder = (hide: Hide, order: OrderRef): OrderRef => {
  const shown = hide(order);
  return shown.id ? shown : { ...shown, customerName: null };
};

/**
 * Kế hoạch sản xuất: what the confirmed orders still need made, the work orders to release, their machines and hours, the material
 * of several together, and the road of one work order. To see it is to see work orders; to change it, or to release, is to change
 * them. No money.
 */
export const planRoutes: AppApiRouteContribution<Application> = defineApiRoutes(
  (app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const documents = () => app.container.resolve(documentServiceToken);
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();
    const seesWork = async (caller: DocumentCaller): Promise<void> => {
      if (
        (await documents().roleScope(
          caller,
          documents().type(WORK_ORDER),
          'view',
        )) === false
      )
        throw new DocumentError(
          'ACTION_DENIED',
          'You may not view work orders.',
        );
    };
    const mayEdit = (caller: DocumentCaller, orderId: string) =>
      documents().canAct(
        caller,
        documents().type(WORK_ORDER),
        orderId,
        'update',
      );
    /** The order seen and changed: whoever may not open it reads that it is not there. */
    const need = async (
      caller: DocumentCaller,
      orderId: string,
    ): Promise<void> => {
      await documents().get(caller, WORK_ORDER, orderId);
      if (!(await mayEdit(caller, orderId)))
        throw new DocumentError(
          'ACTION_DENIED',
          'You may not plan this work order.',
        );
    };
    /** Of these work orders each has to be one the person may open. */
    const allSeen = async (
      caller: DocumentCaller,
      orderIds: readonly string[],
    ): Promise<void> => {
      const seen = await documents().viewable(caller, WORK_ORDER, orderIds);
      if (orderIds.some((one) => !seen.has(one)))
        throw new DocumentError('DOC_NOT_FOUND', 'There is no such order.');
    };
    const detailOf = async (
      caller: DocumentCaller,
      orderId: string,
    ): Promise<z.infer<typeof Detail>> => {
      await documents().get(caller, WORK_ORDER, orderId);
      const tx = connection();
      const balance = await balanceOf(tx);
      const steps = await operationsOf(tx, [
        ...new Set([...balance.work.keys(), orderId]),
      ]);
      const clashes = clashesOf(
        steps,
        (one) => balance.work.get(one)?.number ?? null,
      );
      const own = (steps.get(orderId) ?? []).map((step) => ({
        ...step,
        before: [...step.before],
        clashes: clashes(orderId, step.place),
      }));
      const materials = materialsOf(balance, workTag(orderId));
      const hide = await hiderOf(documents(), caller, [
        ...refsOf(materials),
        ...own.flatMap((step) => step.clashes),
      ]);
      const stations = await tx.query
        .selectFrom('workstations')
        .select(['id', 'name'])
        .orderBy('name')
        .execute<Row>();
      return {
        operations: own.map((step) => ({
          ...step,
          clashes: step.clashes.map(hide),
        })),
        materials: hidden(materials, hide) as z.infer<typeof Material>[],
        stations: stations.map((row) => ({
          id: String(row.id),
          name: text(row.name) ?? '',
        })),
        people: await peopleOf(tx),
      };
    };

    router.use('/dtv/plan/*', auth.required(), authz.middleware());
    router.use('/dtv/workOrders/*', auth.required(), authz.middleware());
    router.get(
      '/dtv/plan/lines',
      describeRoute({
        tags: ['Manufacturing'],
        summary: 'What of the confirmed orders no work order makes yet',
        description:
          'By line of a confirmed sales order, in the stock unit, the first due first: ordered, delivered, in the warehouse for it, on work orders (drafts too), being bought, and what is left to make, which is the first less the others; of that, what no work order of the line can be made for, because those it has bring all of it (`beyond`); and whether the item has a BOM in force. Needs view on the work order; an order the caller may not open has no id, number or customer.',
        operationId: 'listDtvPlanLines',
        responses: { '200': dataResponse(z.array(Line)), ...errors },
      }),
      async (context) => {
        const caller = callerOf(context);
        const data = await translate(async () => {
          await seesWork(caller);
          const lines = await waitingLines(
            connection(),
            await balanceOf(connection()),
          );
          const hide = await hiderOf(
            documents(),
            caller,
            lines.flatMap(({ order, works, beyond }) => [
              order,
              ...works,
              ...(beyond?.works ?? []),
            ]),
          );
          return lines.map((line) => ({
            ...line,
            order: hideOrder(hide, line.order),
            works: line.works.map(hide),
            beyond: line.beyond && {
              ...line.beyond,
              works: line.beyond.works.map(hide),
            },
          }));
        });
        return context.json({ data });
      },
    );
    router.get(
      '/dtv/plan/orders',
      describeRoute({
        tags: ['Manufacturing'],
        summary: 'The unfinished work orders as the plan sees them',
        description:
          'Those to release and those at work (`released`), the urgent first, then by the day each is due: how far its machines and hours are planned, what the warehouse holds of its material, and whether it is late. Only the orders the caller may open; `canEdit` says whether the caller may plan it.',
        operationId: 'listDtvPlanOrders',
        responses: { '200': dataResponse(z.array(Plan)), ...errors },
      }),
      async (context) => {
        const caller = callerOf(context);
        const data = await translate(async () => {
          await seesWork(caller);
          const balance = await balanceOf(connection());
          const seen = await documents().viewable(caller, WORK_ORDER, [
            ...balance.work.keys(),
          ]);
          const found = await planOrders(connection(), balance, seen);
          const hide = await hiderOf(
            documents(),
            caller,
            found.flatMap(({ orders }) => orders),
          );
          const scope = await documents().roleScope(
            caller,
            documents().type(WORK_ORDER),
            'update',
          );
          const out: z.infer<typeof Plan>[] = [];
          for (const order of found)
            out.push({
              ...order,
              orders: order.orders.map((one) => hideOrder(hide, one)),
              canEdit:
                scope === true ||
                (scope !== false && (await mayEdit(caller, order.id))),
            });
          return out;
        });
        return context.json({ data });
      },
    );
    router.get(
      '/dtv/plan/orders/:id',
      describeRoute({
        tags: ['Manufacturing'],
        summary: 'The operations and the material of one planned work order',
        description:
          'Each operation with its machine, person and hours, and the other work orders its machine is given to at the same hour (`clashes`); each material as `GET /dtv/workOrders/:id/next` says it; and the machines and names to choose from. Needs view on the work order.',
        operationId: 'getDtvPlanOrder',
        responses: { '200': dataResponse(Detail), ...errors },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const caller = callerOf(context);
        return context.json({
          data: await translate(() => detailOf(caller, orderId)),
        });
      },
    );
    router.patch(
      '/dtv/plan/orders/:id',
      describeRoute({
        tags: ['Manufacturing'],
        summary: 'Change how a work order is planned',
        description:
          'How urgent it is, who answers for it, a note, and the days it starts and is due, which are the fields of the work order itself. What is left out stays. With another start the hours laid out before are laid out anew; those typed by hand stay. Needs update on the work order.',
        operationId: 'updateDtvPlanOrder',
        responses: {
          '200': dataResponse(z.object({ id: z.string() })),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', HeadBody),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const { start, end, ...head } = context.req.valid('json');
        const caller = callerOf(context);
        await translate(async () => {
          await need(caller, orderId);
          const before = dateText(
            (await documents().get(caller, WORK_ORDER, orderId))
              .plannedStartDate,
          );
          const days = {
            ...(start === undefined ? {} : { plannedStartDate: start }),
            ...(end === undefined ? {} : { expectedEndDate: end }),
          };
          await connection().transaction(async (tx) => {
            if (Object.keys(head).length)
              await writeHead(
                tx,
                orderId,
                {
                  ...head,
                  ...(head.assignee === undefined
                    ? {}
                    : { assignee: head.assignee || null }),
                  ...(head.note === undefined
                    ? {}
                    : { note: head.note || null }),
                },
                caller.userId,
              );
            if (Object.keys(days).length)
              await documents().join(tx, () =>
                documents().update(caller, WORK_ORDER, orderId, days),
              );
            if (start !== undefined && start !== before)
              await moved(tx, orderId, caller.userId);
          });
        });
        return context.json({ data: { id: orderId } });
      },
    );
    router.patch(
      '/dtv/plan/orders/:id/steps/:place',
      describeRoute({
        tags: ['Manufacturing'],
        summary: 'Say the machine, the person or the hours of an operation',
        description:
          'Hours given here stay when the order is laid out again; `startsAt` null takes them away; without `endsAt` it ends by the standard time of the operation. `place` counts from 0. Needs update on the work order; refused for an operation that is done.',
        operationId: 'updateDtvPlanStep',
        responses: { '200': dataResponse(Detail), ...errors },
      }),
      apiValidator('param', StepParams),
      apiValidator('json', StepBody),
      async (context) => {
        const { id: orderId, place } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        return context.json({
          data: await translate(async () => {
            await need(caller, orderId);
            await connection().transaction((tx) =>
              writeStep(tx, orderId, place, body, caller.userId),
            );
            return detailOf(caller, orderId);
          }),
        });
      },
    );
    router.post(
      '/dtv/plan/orders/:id/schedule',
      describeRoute({
        tags: ['Manufacturing'],
        summary: 'Lay out the operations of a work order',
        description:
          'One after the other from 07:30 of the day the order starts, or from now when that has passed, by their standard time, from 07:30 to 17:00 on any day but Sunday, 15 minutes apart, and later where the machine is given to another order, is due for maintenance or is broken. Hours typed by hand and work begun stay. Needs update on the work order.',
        operationId: 'scheduleDtvPlanOrder',
        responses: { '200': dataResponse(Detail), ...errors },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const caller = callerOf(context);
        return context.json({
          data: await translate(async () => {
            await need(caller, orderId);
            await connection().transaction((tx) =>
              schedule(tx, orderId, caller.userId),
            );
            return detailOf(caller, orderId);
          }),
        });
      },
    );
    router.post(
      '/dtv/plan/orders/:id/release',
      describeRoute({
        tags: ['Manufacturing'],
        summary: 'Release a work order to the workshop',
        description:
          'The confirmation of the work order itself, with every check of it; missing material does not refuse it. Under an approval flow the answer is `review`. Needs update and submit on the work order.',
        operationId: 'releaseDtvPlanOrder',
        responses: {
          '200': dataResponse(z.object({ status: z.string() })),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await need(caller, orderId);
          const { status } = await documents().transition(
            caller,
            WORK_ORDER,
            orderId,
            'submit',
          );
          return { status };
        });
        return context.json({ data });
      },
    );
    router.get(
      '/dtv/plan/materials',
      describeRoute({
        tags: ['Manufacturing'],
        summary: 'The material of several work orders together',
        description:
          'By material over the orders named in `orders` (ids, by commas): needed, in the warehouse, of that what goes to other orders and to which, on its way for these, and what is to be bought. Needs view on each work order.',
        operationId: 'getDtvPlanMaterials',
        responses: { '200': dataResponse(z.array(PlanMaterialRow)), ...errors },
      }),
      apiValidator('query', Chosen),
      async (context) => {
        const { orders } = context.req.valid('query');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await seesWork(caller);
          await allSeen(caller, orders);
          const rows = materialPlan(await balanceOf(connection()), orders);
          const hide = await hiderOf(
            documents(),
            caller,
            rows.flatMap(({ holders, papers }) => [...holders, ...papers]),
          );
          return rows.map((row) => ({
            ...row,
            holders: row.holders.map(hide),
            papers: row.papers.map(hide),
          }));
        });
        return context.json({ data });
      },
    );
    router.post(
      '/dtv/plan/request',
      describeRoute({
        tags: ['Manufacturing'],
        summary: 'A draft request to buy what several work orders miss',
        description: `One request for all of them, each line for its work order, by the figures \`GET /dtv/plan/materials\` answers as missing; with nothing missing, the draft already there is answered (\`made\` false), or no id. Needs view on each work order and create on the material request.${RECEIPT_NOTE}`,
        operationId: 'makeDtvPlanRequest',
        responses: { '200': dataResponse(Made), ...errors },
      }),
      apiValidator('json', RequestBody),
      async (context) => {
        const caller = callerOf(context);
        const orders = [...new Set(context.req.valid('json').orders)];
        const receipt = operationReceipt(
          context,
          app.appName,
          (context.get('authz' as never) as AuthorizationContext).identity
            .principal.id,
        );
        const asked = { kind: 'work' as const, workOrderIds: orders };
        const data = await translate(() =>
          receipted(
            connection(),
            receipt,
            'dtv.plan.request',
            asked,
            (tx) => requestFor(tx, documents, caller, asked),
            async () => {
              await allSeen(caller, orders);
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
            },
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );
    router.get(
      '/dtv/plan/board',
      describeRoute({
        tags: ['Manufacturing'],
        summary: 'The calendar of the workshop between two days',
        description:
          'The operations of the unfinished work orders the caller may open that have hours in those days, at most 31: whether the order is late and whether the machine has other work at that hour; the days a machine is due for maintenance and the breakdowns not mended; and the orders with an operation that has no hours yet. Needs view on the work order.',
        operationId: 'getDtvPlanBoard',
        responses: { '200': dataResponse(BoardShape), ...errors },
      }),
      apiValidator('query', Days),
      async (context) => {
        const days = context.req.valid('query');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await seesWork(caller);
          const balance = await balanceOf(connection());
          const seen = await documents().viewable(caller, WORK_ORDER, [
            ...balance.work.keys(),
          ]);
          return boardOf(connection(), balance, seen, days);
        });
        return context.json({ data });
      },
    );
    router.get(
      '/dtv/plan/papers/:type/:id',
      describeRoute({
        tags: ['Manufacturing'],
        summary: 'The work order and the order a paper belongs to',
        description:
          'Of an issue of material, finished goods, an inspection, a request to buy or a goods issue: its work orders, six at most, with the step each stands at now and why it is held up, and the orders they are for. Needs view on the paper; a work order or an order the caller may not open has no id, number or customer.',
        operationId: 'getDtvPaperChain',
        responses: { '200': dataResponse(ChainShape), ...errors },
      }),
      apiValidator('param', PaperParams),
      async (context) => {
        const { type, id: paperId } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await documents().get(caller, type, paperId);
          const chain = await chainOf(connection(), type, paperId);
          const hide = await hiderOf(documents(), caller, [
            ...chain.orders,
            ...chain.works.flatMap((work) => [work, ...work.orders]),
          ]);
          return {
            works: chain.works.map((work) => ({
              ...hide(work),
              orders: work.orders.map((order) => hideOrder(hide, order)),
            })),
            orders: chain.orders.map((order) => hideOrder(hide, order)),
          };
        });
        return context.json({ data });
      },
    );
    router.get(
      '/dtv/workOrders/:id/road',
      describeRoute({
        tags: ['Manufacturing'],
        summary: 'Where a work order stands, from its release to the customer',
        description:
          'Six steps: release, material, operations, inspection, finished goods, delivery. Of each: not yet, under way, done or held up (`why`), one figure and its papers; and the orders it is made for, with their customer, day and contract. Needs view on the work order; a paper the caller may not open has no id and no number.',
        operationId: 'getDtvWorkOrderRoad',
        responses: { '200': dataResponse(RoadShape), ...errors },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await documents().get(caller, WORK_ORDER, orderId);
          const road = await roadOf(connection(), orderId);
          const hide = await hiderOf(documents(), caller, [
            ...road.orders.flatMap((order) => [
              order,
              ...(order.contract ? [order.contract] : []),
            ]),
            ...road.steps.flatMap(({ papers, why }) => [
              ...papers,
              ...(why?.paper ? [why.paper] : []),
            ]),
          ]);
          return {
            ...road,
            ready: road.ready.filter(({ orderId: one }) =>
              road.orders.some((order) => order.id === one && hide(order).id),
            ),
            orders: road.orders.map((order) => {
              const shown = hide(order);
              return {
                ...shown,
                ...(shown.id ? {} : { customerId: null, customerName: null }),
                contract: order.contract && hide(order.contract),
              };
            }),
            steps: road.steps.map((step) => ({
              ...step,
              why: step.why && {
                ...step.why,
                paper: step.why.paper && hide(step.why.paper),
              },
              papers: step.papers.map(hide),
            })),
          };
        });
        return context.json({ data });
      },
    );
    return router;
  },
);

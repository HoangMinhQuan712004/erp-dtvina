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

import { numberOf, roundTo } from '../../../accounting/posting-math.js';
import { asString, dateText, text } from '../../../accounting/records.js';
import {
  documentServiceToken,
  type DocumentCaller,
} from '../../../documents/service.js';
import { DocumentError } from '../../../documents/values.js';
import { callerOf, translate } from '../../../routes/documents.js';
import { salesOrdersMoney } from '../cash/owed.js';
import {
  CONTRACT_ORDERS,
  contractMoney,
  contractOfOrders,
  COUNTED,
  ordersOfContracts,
} from './orders.js';
import { CONTRACTS, DTV_CONTRACT } from './types.js';

type Row = Record<string, unknown>;

const SALES_ORDER = 'salesOrder';
const CUSTOMER = 'customer';
/** The contracts of a workshop are far below it. */
const MOST = 5000;

const id = z.string().min(1).max(64);
const Params = z.object({ id }).strict();
const Nullable = z.string().nullable();
const MoneySchema = z.object({
  total: z.number(),
  paid: z.number(),
  owed: z.number(),
});
/** Nothing is owed on a contract that is not signed. */
const ContractMoney = MoneySchema.extend({ owed: z.number().nullable() });
const Contract = z.object({
  id: z.string(),
  number: Nullable,
  title: z.string(),
  customerId: Nullable,
  customerName: z.string(),
  signDate: Nullable,
  endDate: Nullable,
  status: z.string(),
  orders: z.number(),
  /** Left out for who may not see the money of the contract and of the orders. */
  money: ContractMoney.optional(),
});
const Order = z.object({
  id: z.string(),
  number: Nullable,
  date: Nullable,
  status: z.string(),
  /** Percent. */
  delivered: z.number(),
  /** Left out while the order is not confirmed too: it is in no sum. */
  money: MoneySchema.optional(),
});
const Orders = z.object({
  orders: z.array(Order),
  /** Orders of the contract the caller may not open; their money is in the sums. */
  hidden: z.number(),
  money: ContractMoney.optional(),
  /** What its confirmed orders come to. */
  ordered: z.number().optional(),
});
const Named = z.object({ id: z.string(), number: Nullable, title: z.string() });
const OfOrder = z.object({
  contract: Named.nullable(),
  canChange: z.boolean(),
  /** The contracts of the same customer, for who may change it. */
  choices: z.array(Named),
});
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};

const missing = (): never => {
  throw new DocumentError('DOC_NOT_FOUND', 'The paper does not exist.');
};

/** The contracts with what was collected on their orders, and which order belongs to which. */
export const contractOrderRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const documents = () => app.container.resolve(documentServiceToken);
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();
    const LIST = '/dtv/contracts';
    const ORDERS = '/dtv/contracts/:id/orders';
    const OF_ORDER = '/dtv/contracts/ofOrder/:id';
    for (const path of [LIST, ORDERS, OF_ORDER])
      router.use(path, auth.required(), authz.middleware());

    const seesMoney = async (caller: DocumentCaller): Promise<boolean> =>
      (await documents().seesTotal(caller, SALES_ORDER)) &&
      (
        await documents().groupLevels(caller, documents().type(DTV_CONTRACT))
      ).get('price') !== 'hidden';
    const seen = async (
      caller: DocumentCaller,
      type: string,
      ids: readonly string[],
    ): Promise<ReadonlySet<string>> =>
      ids.length ? documents().viewable(caller, type, ids) : new Set();
    const mayWrite = async (caller: DocumentCaller): Promise<boolean> =>
      (await documents().roleScope(
        caller,
        documents().type(DTV_CONTRACT),
        'create',
      )) !== false;

    router.get(
      LIST,
      describeRoute({
        tags: ['Sales'],
        summary: 'The contracts with what was collected',
        description:
          'Every contract the caller may open, the latest signed first. `money`: its value, what came in on its orders with their deposits, and what is still to come in, null while it is not signed; left out for who may not see it. Needs view on contracts.',
        operationId: 'listDtvContracts',
        responses: { '200': dataResponse(z.array(Contract)), ...errors },
      }),
      async (context) => {
        const caller = callerOf(context);
        const data = await translate(async () => {
          if (
            (await documents().roleScope(
              caller,
              documents().type(DTV_CONTRACT),
              'view',
            )) === false
          )
            throw new DocumentError(
              'ACTION_DENIED',
              'You may not view contracts.',
            );
          const all = await connection()
            .query.selectFrom(CONTRACTS)
            .select([
              'id',
              'number',
              'title',
              'customerId',
              'quotation',
              'signDate',
              'endDate',
              'status',
              'totalAmount',
            ])
            .orderBy('signDate', 'desc')
            .orderBy('number', 'desc')
            .limit(MOST)
            .execute<Row>();
          const open = await seen(
            caller,
            DTV_CONTRACT,
            all.map((row) => asString(row.id)),
          );
          const rows = all.filter((row) => open.has(asString(row.id)));
          const [orders, priced, customers] = await Promise.all([
            ordersOfContracts(
              connection(),
              rows.map((row) => ({
                id: asString(row.id),
                quotation: text(row.quotation),
              })),
            ),
            seesMoney(caller),
            connection()
              .query.selectFrom('customers')
              .select(['id', 'name'])
              .execute<Row>(),
          ]);
          const names = new Map(
            customers.map((row) => [asString(row.id), text(row.name)]),
          );
          const money = priced
            ? await salesOrdersMoney(connection(), [...orders.values()].flat())
            : undefined;
          return rows.map((row) => {
            const own = orders.get(asString(row.id)) ?? [];
            return {
              id: asString(row.id),
              number: text(row.number),
              title: text(row.title) ?? '',
              customerId: text(row.customerId),
              customerName: names.get(asString(row.customerId)) ?? '',
              signDate: dateText(row.signDate),
              endDate: dateText(row.endDate),
              status: asString(row.status),
              orders: own.length,
              ...(money
                ? {
                    money: contractMoney(
                      { status: row.status, totalAmount: row.totalAmount },
                      own.flatMap((order) => money.get(order) ?? []),
                    ),
                  }
                : {}),
            };
          });
        });
        return context.json({ data });
      },
    );

    router.get(
      ORDERS,
      describeRoute({
        tags: ['Sales'],
        summary: 'The orders of a contract',
        description:
          'The orders the caller may open, the latest first, each with how much was delivered and what came in on it; and the sums over all of them. Needs view on the contract.',
        operationId: 'listDtvContractOrders',
        responses: { '200': dataResponse(Orders), ...errors },
      }),
      apiValidator('param', Params),
      async (context) => {
        const contractId = context.req.valid('param').id;
        const caller = callerOf(context);
        const data = await translate(async () => {
          const contract: Row = await documents().get(
            caller,
            DTV_CONTRACT,
            contractId,
          );
          const all =
            (
              await ordersOfContracts(connection(), [
                { id: contractId, quotation: text(contract.quotation) },
              ])
            ).get(contractId) ?? [];
          const [open, priced] = await Promise.all([
            seen(caller, SALES_ORDER, all),
            seesMoney(caller),
          ]);
          const money = priced
            ? await salesOrdersMoney(connection(), all)
            : undefined;
          const rows = all.length
            ? await connection()
                .query.selectFrom('salesOrders')
                .select([
                  'id',
                  'number',
                  'transactionDate',
                  'status',
                  'progressDelivered',
                ])
                .where('id', 'in', [...all])
                .orderBy('transactionDate', 'desc')
                .orderBy('number', 'desc')
                .execute<Row>()
            : [];
          const counted = rows
            .filter((row) => COUNTED.includes(row.status))
            .flatMap((row) => money?.get(asString(row.id)) ?? []);
          return {
            orders: rows
              .filter((row) => open.has(asString(row.id)))
              .map((row) => ({
                id: asString(row.id),
                number: text(row.number),
                date: dateText(row.transactionDate),
                status: asString(row.status),
                delivered: roundTo(numberOf(row.progressDelivered), 1),
                ...(money && COUNTED.includes(row.status)
                  ? { money: money.get(asString(row.id)) }
                  : {}),
              })),
            hidden: all.length - open.size,
            ...(money
              ? {
                  money: contractMoney(
                    {
                      status: contract.status,
                      totalAmount: contract.totalAmount,
                    },
                    counted,
                  ),
                  ordered: roundTo(
                    counted.reduce((sum, { total }) => sum + total, 0),
                    2,
                  ),
                }
              : {}),
          };
        });
        return context.json({ data });
      },
    );

    /** The person made the order, may make orders, and nobody said yet which contract it is of. */
    const firstWord = async (
      caller: DocumentCaller,
      orderId: string,
    ): Promise<boolean> => {
      const { query } = connection();
      const said = await query
        .selectFrom(CONTRACT_ORDERS)
        .select(['id'])
        .where('id', '=', orderId)
        .executeTakeFirst<Row>();
      const order = await query
        .selectFrom('salesOrders')
        .select(['createdById'])
        .where('id', '=', orderId)
        .executeTakeFirst<Row>();
      return (
        !said &&
        order?.createdById === caller.userId &&
        (await documents().roleScope(
          caller,
          documents().type(SALES_ORDER),
          'create',
        )) !== false
      );
    };

    const ofOrder = async (
      caller: DocumentCaller,
      orderId: string,
    ): Promise<z.infer<typeof OfOrder>> => {
      const order: Row = await documents().get(caller, SALES_ORDER, orderId);
      const contractId = (await contractOfOrders(connection(), [orderId])).get(
        orderId,
      );
      const may = await mayWrite(caller);
      const rows = await connection()
        .query.selectFrom(CONTRACTS)
        .select(['id', 'number', 'title', 'status'])
        .where('customerId', '=', asString(order[CUSTOMER]))
        .orderBy('signDate', 'desc')
        .limit(200)
        .execute<Row>();
      const open = await seen(
        caller,
        DTV_CONTRACT,
        rows.map((row) => asString(row.id)),
      );
      const named = rows
        .filter((row) => open.has(asString(row.id)))
        .map((row) => ({
          id: asString(row.id),
          number: text(row.number),
          title: text(row.title) ?? '',
          cancelled: row.status === 'cancelled',
        }));
      const bare = ({ id: key, number, title }: (typeof named)[number]) => ({
        id: key,
        number,
        title,
      });
      const held = named.find((row) => row.id === contractId);
      return {
        contract: held ? bare(held) : null,
        canChange: may && named.some((row) => !row.cancelled),
        choices: may ? named.filter((row) => !row.cancelled).map(bare) : [],
      };
    };

    router.get(
      OF_ORDER,
      describeRoute({
        tags: ['Sales'],
        summary: 'The contract an order belongs to',
        description:
          'What somebody chose, else the contract of the quotation of the order. Needs view on the order; a contract the caller may not open is not named.',
        operationId: 'getDtvContractOfOrder',
        responses: { '200': dataResponse(OfOrder), ...errors },
      }),
      apiValidator('param', Params),
      async (context) =>
        context.json({
          data: await translate(() =>
            ofOrder(callerOf(context), context.req.valid('param').id),
          ),
        }),
    );

    router.put(
      OF_ORDER,
      describeRoute({
        tags: ['Sales'],
        summary: 'Says which contract an order belongs to',
        description:
          'A contract of the same customer that is not cancelled, or null for none. Needs view on the order and on the contract, and create on contracts; whoever made the order may say it once, as it is made, with create on orders alone.',
        operationId: 'setDtvContractOfOrder',
        responses: { '200': dataResponse(OfOrder), ...errors },
      }),
      apiValidator('param', Params),
      apiValidator('json', z.object({ contractId: id.nullable() }).strict()),
      async (context) => {
        const orderId = context.req.valid('param').id;
        const { contractId } = context.req.valid('json');
        const caller = callerOf(context);
        const data = await translate(async () => {
          const order: Row = await documents().get(
            caller,
            SALES_ORDER,
            orderId,
          );
          if (!(await mayWrite(caller)) && !(await firstWord(caller, orderId)))
            throw new DocumentError(
              'ACTION_DENIED',
              'You may not change the contract of an order.',
            );
          if (contractId) {
            const contract: Row = await documents().get(
              caller,
              DTV_CONTRACT,
              contractId,
            );
            if (contract.status === 'cancelled') missing();
            if (contract.customerId !== order[CUSTOMER])
              throw new DocumentError(
                'INVALID_VALUE',
                'The contract is of another customer.',
                'contractId',
              );
          }
          const values = {
            contractId,
            updatedById: caller.userId,
            updatedAt: new Date(),
          };
          await connection().transaction(async (tx) => {
            const held = await tx.query
              .selectFrom(CONTRACT_ORDERS)
              .select(['id'])
              .where('id', '=', orderId)
              .executeTakeFirst<Row>();
            if (held)
              await tx.query
                .updateTable(CONTRACT_ORDERS)
                .set(values)
                .where('id', '=', orderId)
                .execute();
            else
              await tx.query
                .insertInto(CONTRACT_ORDERS)
                .values({ id: orderId, ...values })
                .execute();
          });
          return ofOrder(caller, orderId);
        });
        return context.json({ data });
      },
    );
    return router;
  });

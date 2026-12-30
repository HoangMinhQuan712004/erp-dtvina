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

import { ASSET_REPAIR } from '../../../accounting/asset-adjust-names.js';
import { ASSET } from '../../../accounting/asset-types.js';
import { ASSET_MAINTENANCE } from '../../../accounting/maintenance-types.js';
import {
  documentServiceToken,
  type DocumentCaller,
} from '../../../documents/service.js';
import { WORK_ORDER } from '../../../manufacturing/work-order-types.js';
import { callerOf, translate } from '../../../routes/documents.js';
import {
  dueMachines,
  openRepairs,
  ordersAt,
  warningsOf,
  type OpenRepair,
} from './facts.js';

const Params = z.object({ id: z.string().min(1).max(64) }).strict();
/** `id` is null for who may not open the repair: they still read that the machine is broken. */
const Repair = z.object({
  id: z.string().nullable(),
  number: z.string().nullable(),
  since: z.string().nullable(),
  what: z.string().nullable(),
});
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};

const shown = (repair: OpenRepair, seen: ReadonlySet<string>) =>
  seen.has(repair.id)
    ? {
        id: repair.id,
        number: repair.number,
        since: repair.since,
        what: repair.what,
      }
    : { id: null, number: null, since: repair.since, what: null };

/** Which machine is broken and what waits for it. No money anywhere. */
export const machineRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const documents = () => app.container.resolve(documentServiceToken);
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();
    const seenOf = (
      caller: DocumentCaller,
      repairs: readonly OpenRepair[],
    ): Promise<Set<string>> =>
      documents().viewable(
        caller,
        ASSET_REPAIR,
        repairs.map((repair) => repair.id),
      );
    router.use('/dtv/machines/*', auth.required(), authz.middleware());
    router.use('/dtv/workOrders/*', auth.required(), authz.middleware());
    router.get(
      '/dtv/machines/due',
      describeRoute({
        tags: ['Fixed assets'],
        summary: 'The machines due for maintenance',
        description:
          'The day of the earliest task due today or before, by the id of the card. Only the cards the caller may open.',
        operationId: 'listDtvMachinesDue',
        responses: {
          '200': dataResponse(z.record(z.string(), z.string())),
          ...errors,
        },
      }),
      async (context) => {
        const caller = callerOf(context);
        const data = await translate(async () => {
          const due = await dueMachines(connection());
          const seen = await documents().viewable(caller, ASSET, [
            ...due.keys(),
          ]);
          return Object.fromEntries([...due].filter(([id]) => seen.has(id)));
        });
        return context.json({ data });
      },
    );
    router.get(
      '/dtv/machines/:id/state',
      describeRoute({
        tags: ['Fixed assets'],
        summary: 'What a machine is broken by and the orders that wait for it',
        description:
          'The repairs not finished, the orders with an operation left at the station of the machine (only while a repair is open, and only those the caller may open), and its maintenance. Needs view on the card.',
        operationId: 'getDtvMachineState',
        responses: {
          '200': dataResponse(
            z.object({
              repairs: z.array(Repair),
              orders: z.array(
                z.object({
                  id: z.string(),
                  number: z.string(),
                  itemName: z.string(),
                  due: z.string().nullable(),
                  status: z.string(),
                  operations: z.array(z.string()),
                }),
              ),
              due: z.string().nullable(),
              maintenanceId: z.string().nullable(),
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
          await documents().get(caller, ASSET, id);
          const repairs = await openRepairs(connection(), id);
          const orders = repairs.length ? await ordersAt(connection(), id) : [];
          const [seen, open, due, kept] = await Promise.all([
            seenOf(caller, repairs),
            documents().viewable(
              caller,
              WORK_ORDER,
              orders.map((order) => order.id),
            ),
            dueMachines(connection()),
            connection()
              .query.selectFrom('assetMaintenances')
              .select(['id'])
              .where('asset', '=', id)
              .executeTakeFirst<{ id: string }>(),
          ]);
          const maintenanceId =
            kept &&
            (await documents().canView(caller, ASSET_MAINTENANCE, kept.id))
              ? kept.id
              : null;
          return {
            repairs: repairs.map((repair) => shown(repair, seen)),
            orders: orders.filter((order) => open.has(order.id)),
            due: due.get(id) ?? null,
            maintenanceId,
          };
        });
        return context.json({ data });
      },
    );
    router.get(
      '/dtv/workOrders/:id/machineRepairs',
      describeRoute({
        tags: ['Manufacturing'],
        summary: 'The broken machines a work order still needs',
        description:
          'Each repair not finished of a machine whose station has an operation of the order left to do. A warning only: nothing is refused because of it. Needs view on the work order.',
        operationId: 'listDtvWorkOrderMachineRepairs',
        responses: {
          '200': dataResponse(
            z.array(
              z.object({
                machine: z.string(),
                operations: z.array(z.string()),
                repair: Repair,
              }),
            ),
          ),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await documents().get(caller, WORK_ORDER, id);
          const warnings = await warningsOf(connection(), id);
          const seen = await seenOf(
            caller,
            warnings.map(({ repair }) => repair),
          );
          return warnings.map(({ repair, operations }) => ({
            machine: repair.machine,
            operations,
            repair: shown(repair, seen),
          }));
        });
        return context.json({ data });
      },
    );
    return router;
  });

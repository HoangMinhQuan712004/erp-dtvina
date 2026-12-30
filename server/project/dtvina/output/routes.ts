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

import {
  documentServiceToken,
  type DocumentCaller,
} from '../../../documents/service.js';
import { DocumentError } from '../../../documents/values.js';
import { WORK_ORDER } from '../../../manufacturing/work-order-types.js';
import { callerOf, translate } from '../../../routes/documents.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../../../shared/operation-receipt.js';
import { receipted } from '../../../stock/receipted.js';
import { lastEnds, writeOutput } from './write.js';

const id = z.string().min(1).max(64);
const Params = z.object({ id }).strict();
const moment = z.iso.datetime({ offset: true });
const Body = z
  .object({
    rows: z
      .array(
        z
          .object({
            operationRowId: id,
            qty: z.number().finite().positive().max(1e9),
            employeeName: z.string().trim().max(140).nullable(),
            fromTime: moment,
            toTime: moment,
          })
          .strict()
          .refine(
            ({ fromTime, toTime }) => Date.parse(fromTime) < Date.parse(toTime),
            { path: ['toTime'], message: 'A run ends after it begins.' },
          ),
      )
      .min(1)
      .max(200)
      .refine(
        (rows) =>
          new Set(rows.map((row) => row.operationRowId)).size === rows.length,
        'An operation is written once in a sheet.',
      ),
  })
  .strict();

/** Names as a JSON list: one may hold a comma. */
const Names = z
  .object({
    names: z
      .string()
      .max(8000)
      .transform((value, context) => {
        try {
          return JSON.parse(value) as unknown;
        } catch {
          context.addIssue({ code: 'custom', message: 'Not a JSON list.' });
          return z.NEVER;
        }
      })
      .pipe(z.array(z.string().min(1).max(140)).max(50)),
  })
  .strict();
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};

export const outputRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const documents = () => app.container.resolve(documentServiceToken);
    const PATH = '/dtv/workOrders/:id/output';
    router.use('/dtv/workOrders/*', auth.required(), authz.middleware());
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();
    /** Writing output is changing the order; the job cards behind it are nobody's to ask for. */
    const need = async (
      caller: DocumentCaller,
      orderId: string,
    ): Promise<void> => {
      await documents().get(caller, WORK_ORDER, orderId);
      if (
        !(await documents().canAct(
          caller,
          documents().type(WORK_ORDER),
          orderId,
          'update',
        ))
      )
        throw new DocumentError(
          'ACTION_DENIED',
          'You may not write on this work order.',
        );
    };
    router.get(
      '/dtv/workOrders/:id/lastEnds',
      describeRoute({
        tags: ['Manufacturing'],
        summary: 'When people or teams were last written as working',
        description:
          'By name, over every work order, for the times the sheet of output proposes. A name never written is left out. Needs update on the work order.',
        operationId: 'getDtvLastEnds',
        responses: {
          '200': dataResponse(z.record(z.string(), z.string())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('query', Names),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const { names } = context.req.valid('query');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await need(caller, orderId);
          return lastEnds(connection(), names);
        });
        return context.json({ data });
      },
    );
    router.post(
      PATH,
      describeRoute({
        tags: ['Manufacturing'],
        summary: 'What was made at the operations of a work order',
        description: `One confirmed job card for each row, written by the server; all or nothing. An operation makes no more than it still has to, nor more than the one before it made. Needs update on the work order, and nothing on job cards. Refusals name \`rows.N\`.${RECEIPT_NOTE}`,
        operationId: 'writeDtvWorkOrderOutput',
        responses: {
          '200': dataResponse(z.object({ written: z.number() })),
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
            `dtv.workOrders.output:${orderId}`,
            body,
            (tx) => writeOutput(tx, documents, caller, orderId, body.rows),
            () => need(caller, orderId),
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );
    return router;
  });

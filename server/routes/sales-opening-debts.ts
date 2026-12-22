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
import { Hono } from 'hono';
import { z } from 'zod';

import {
  OPENING_BACKGROUND_FROM,
  openingInvoiceServiceToken,
} from '../accounting/opening-invoices.js';
import { asSystemWrite } from '../documents/system-write.js';
import { DocumentError } from '../documents/values.js';
import { SALES_SETTINGS } from '../sales/access.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
  receiptCall,
} from '../shared/operation-receipt.js';
import { callerOf, translate } from './documents.js';

const PATH = '/sales/openingDebts';
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);

/** What a person says of one invoice a customer still owed on the day the software starts being used. */
const OpeningDebts = z
  .object({
    invoices: z
      .array(
        z
          .object({
            party: z.string().min(1).max(64),
            outstandingAmount: z.number().finite().positive(),
            postingDate: day.nullish(),
            dueDate: day.nullish(),
            invoiceNumber: z.string().max(140).nullish(),
          })
          .strict(),
      )
      .min(1)
      // Longer lists are a run in the background, which the accounting tool follows.
      .max(OPENING_BACKGROUND_FROM - 1),
  })
  .strict();

/** Bán hàng's "Công nợ đầu kỳ", open with Kế toán off: the customer side of `POST /purchasing/openingDebts`. */
export const salesOpeningDebtRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);

    router.use(PATH, auth.required(), authz.middleware());
    router.post(
      PATH,
      describeRoute({
        tags: ['Sales'],
        summary: 'What customers still owed when the software was started',
        description:
          'Makes and approves one opening sales invoice for each row, with accounting on or off. Needs update on the sales settings, and create and submit on the sales invoice. Answers the outcome of each row; a row that fails does not undo the others.' +
          RECEIPT_NOTE,
        operationId: 'createCustomerOpeningDebts',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          '400': apiErrorResponse(400),
          '401': apiErrorResponse(401),
          '403': apiErrorResponse(403),
          '409': apiErrorResponse(409),
        },
      }),
      apiValidator('json', OpeningDebts),
      async (context) => {
        const caller = callerOf(context);
        const may = async () => {
          if (
            !(await caller.authz.can({
              resource: { type: 'settings', id: SALES_SETTINGS.id },
              action: 'update',
            }))
          )
            throw new DocumentError('ACTION_DENIED', 'You may not do this.');
        };
        const body = context.req.valid('json');
        const receipt = operationReceipt(context, app.appName, caller.userId);
        const made = await translate(async () => {
          await may();
          const input = { invoiceType: 'sales' as const, ...body };
          return asSystemWrite(['salesInvoice'], () =>
            app.container.resolve(openingInvoiceServiceToken).create(
              caller,
              input,
              receiptCall(receipt, {
                operation: 'sales.openingDebts.create',
                input,
                authorize: may,
              }),
            ),
          );
        });
        markReplayed(context, receipt);
        return context.json({
          data: made.mode === 'now' ? made.outcome : { runId: made.runId },
        });
      },
    );
    return router;
  });

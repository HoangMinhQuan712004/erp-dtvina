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

import { documentRegistryToken } from '../../../documents/registry.js';
import {
  documentServiceToken,
  type DocumentCaller,
} from '../../../documents/service.js';
import { DocumentError } from '../../../documents/values.js';
import { callerOf, translate } from '../../../routes/documents.js';
import { cashBook } from './book.js';
import { owedOf, OWING_TYPES } from './owed.js';

const id = z.string().min(1).max(64);
const OwedQuery = z.object({ type: z.enum(OWING_TYPES), id }).strict();
const BookQuery = z
  .object({ from: z.iso.date(), to: z.iso.date(), fund: id.optional() })
  .strict()
  .refine(({ from, to }) => from <= to, { path: ['to'] });

const Owed = z.object({
  side: z.enum(['collect', 'pay']),
  party: z.string().nullable(),
  invoice: z.string().nullable(),
  total: z.number().optional(),
  paid: z.number().optional(),
  owed: z.number().optional(),
});
const Book = z.object({
  from: z.string(),
  to: z.string(),
  currency: z.string(),
  funds: z.array(
    z.object({
      id: z.string(),
      name: z.string().nullable(),
      accountNo: z.string().nullable(),
      opening: z.number(),
      in: z.number(),
      out: z.number(),
      closing: z.number(),
    }),
  ),
  lines: z.array(
    z.object({
      key: z.string(),
      date: z.string(),
      fund: z.string(),
      voucherType: z.string(),
      voucherId: z.string(),
      number: z.string().nullable(),
      partyType: z.string().nullable(),
      party: z.string().nullable(),
      papers: z.array(z.string()),
      remarks: z.string().nullable(),
      in: z.number(),
      out: z.number(),
      balance: z.number(),
    }),
  ),
  more: z.boolean(),
});

const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};

export const cashRoutes: AppApiRouteContribution<Application> = defineApiRoutes(
  (app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const PATH = '/dtv/cash';
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);

    /** The balance of a fund tells every payment there is, so it takes both sides whole, and both kinds of price. */
    async function mayReadFunds(caller: DocumentCaller): Promise<void> {
      if (
        !(await documents().seesEveryPaymentOf(caller, 'collect')) ||
        !(await documents().seesEveryPaymentOf(caller, 'pay')) ||
        !(await documents().seesTotal(caller, 'paymentEntry'))
      )
        throw new DocumentError(
          'ACTION_DENIED',
          'The cash book takes the right to see every receipt and every payment, and prices.',
        );
    }

    router.use(`${PATH}/*`, auth.required(), authz.middleware());
    router.get(
      `${PATH}/owed`,
      describeRoute({
        tags: ['Sales'],
        summary: 'What a slip or an order still owes',
        description:
          'The party, the debt to open the form of money on (`invoice`, null when nothing is owed), and the total, paid and owed amounts. Needs view on the slip or the order; the amounts are left out without the right to its price. A voucher is answered by the right on its slip.',
        operationId: 'getDtvCashOwed',
        responses: { '200': dataResponse(Owed), ...errors },
      }),
      apiValidator('query', OwedQuery),
      async (context) =>
        context.json({
          data: await translate(() =>
            owedOf(
              connection(),
              documents(),
              app.container.resolve(documentRegistryToken),
              callerOf(context),
              context.req.valid('query'),
            ),
          ),
        }),
    );
    router.get(
      `${PATH}/book`,
      describeRoute({
        tags: ['Sales'],
        summary: 'The cash book',
        description:
          'Opening, in, out and closing of the cash and of each bank account between two days, with the papers that moved them, from the ledger. `fund` keeps the lines of one. Needs view on every receipt and every payment, and the right to selling and buying prices.',
        operationId: 'getDtvCashBook',
        responses: { '200': dataResponse(Book), ...errors },
      }),
      apiValidator('query', BookQuery),
      async (context) =>
        context.json({
          data: await translate(async () => {
            await mayReadFunds(callerOf(context));
            return cashBook(connection(), context.req.valid('query'));
          }),
        }),
    );
    return router;
  },
);

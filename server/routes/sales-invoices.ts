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

import {
  documentServiceToken,
  type DocumentCaller,
} from '../documents/service.js';
import { itemTaxRowsOf } from '../purchasing/money.js';
import { readCompany } from '../accounting/company.js';
import {
  readPartyAccount,
  readPartyGroup,
} from '../accounting/invoice-store.js';
import { specOfType } from '../accounting/invoice-types.js';
import { advanceEntries } from '../accounting/payments.js';
import { text } from '../accounting/records.js';
import { paySources } from '../purchasing/pay.js';
import { salesDeps } from '../sales/deps.js';
import { invoiceNotices } from '../sales/invoice-notices.js';
import { invoiceSources } from '../sales/invoice-sources.js';
import { callerOf, translate } from './documents.js';

const tags = ['Sales'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};
const Data = z.record(z.string(), z.unknown());
const Query = z
  .object({
    customer: z.string().min(1).max(64).optional(),
    /** One order or note to make the invoice from ("Tạo ▾"): the customer is its own. */
    from: z
      .string()
      .regex(/^(salesOrder|deliveryNote):[^:]{1,64}$/u)
      .optional(),
  })
  .refine((value) => value.customer || value.from, 'customer or from');

/** What the screens of the sales invoice read beyond the document routes: the orders and notes still to bill. */
export const salesInvoiceRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const database = () =>
      app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);

    router.use('/sales/invoiceSources', auth.required(), authz.middleware());
    router.use('/sales/invoiceNotices', auth.required(), authz.middleware());
    router.use(
      '/sales/invoicePaymentSources',
      auth.required(),
      authz.middleware(),
    );
    router.use('/sales/customerAdvances', auth.required(), authz.middleware());
    router.use('/sales/itemTaxRows', auth.required(), authz.middleware());

    /** Whether the person may read the money of a sales invoice (the "Giá" group, on the types that have it). */
    const seesMoney = async (caller: DocumentCaller): Promise<boolean> => {
      await documents().assertCanView(caller, 'salesInvoice');
      const type = documents().type('salesInvoice');
      return (
        (await documents().groupLevels(caller, type)).get('price') !== 'hidden'
      );
    };

    router.get(
      '/sales/itemTaxRows',
      describeRoute({
        tags,
        summary: 'The rows of an item tax template as a sale reads them',
        description:
          'For the figures of a sales invoice being typed: a template kept on the deductible VAT account is answered on the output VAT account, as saving reads it. Needs view on the sales invoice.',
        operationId: 'getSalesItemTaxRows',
        responses: { '200': dataResponse(z.array(Data)), ...errors },
      }),
      apiValidator('query', z.object({ template: z.string().min(1).max(64) })),
      async (context) => {
        const caller = callerOf(context);
        const { template } = context.req.valid('query');
        const data = await translate(async () => {
          await documents().assertCanView(caller, 'salesInvoice');
          return itemTaxRowsOf(database(), template, 'sales');
        });
        return context.json({ data });
      },
    );

    router.get(
      '/sales/customerAdvances',
      describeRoute({
        tags,
        summary: 'What a customer has paid ahead, before the invoice is saved',
        description:
          'The same rows as `GET /api/sales/invoices/{id}/advances`, for an invoice not saved yet: the approved receipts of `customer` with an unallocated amount, and those that name one of `orders`. Empty when the caller may not see prices. Needs view on the sales invoice.',
        operationId: 'listSalesCustomerAdvances',
        responses: { '200': dataResponse(z.array(Data)), ...errors },
      }),
      apiValidator(
        'query',
        z.object({
          customer: z.string().min(1).max(64),
          orders: z
            .string()
            .max(7_000)
            .transform((value) =>
              value.split(',').filter(Boolean).slice(0, 100),
            )
            .optional(),
        }),
      ),
      async (context) => {
        const caller = callerOf(context);
        const query = context.req.valid('query');
        const data = await translate(async () => {
          const spec = specOfType('salesInvoice');
          if (!spec || !(await seesMoney(caller))) return [];
          // Reading the customer is the check of the person's record scope.
          await documents().get(caller, 'customer', query.customer);
          const connection = database();
          const company = await readCompany(connection);
          const customer = await connection.query
            .selectFrom('customers')
            .select(['customerGroup'])
            .where('id', '=', query.customer)
            .executeTakeFirst<Record<string, unknown>>();
          const groupId = text(customer?.customerGroup);
          const account =
            (await readPartyAccount(connection, spec, query.customer)) ??
            (groupId
              ? (await readPartyGroup(connection, spec, groupId))?.account
              : null) ??
            company.defaultReceivableAccount;
          if (!account) return [];
          return advanceEntries(connection, spec, query.customer, account, {
            currency: company.defaultCurrency,
            orders: query.orders,
          });
        });
        return context.json({ data });
      },
    );

    /** The ids among `ids` of documents of `type` the caller's scope holds. */
    const visible = async (
      caller: DocumentCaller,
      type: string,
      ids: readonly string[],
    ): Promise<Set<string>> => {
      if (!ids.length) return new Set();
      const page = await documents().list(caller, type, {
        ids: ids.slice(0, 200),
        limit: 200,
      });
      return new Set(page.items.map((item) => String(item.id)));
    };

    router.get(
      '/sales/invoiceSources',
      describeRoute({
        tags,
        summary: 'What a customer was delivered or ordered and no invoice took',
        description:
          'Approved delivery notes and confirmed orders of `customer` (or of the customer of `from`, `salesOrder:<id>` or `deliveryNote:<id>`) with what is left to bill on each line. Needs view on the sales invoice; each note and order only within the caller’s view of it.',
        operationId: 'listSalesInvoiceSources',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('query', Query),
      async (context) => {
        const caller = callerOf(context);
        const query = context.req.valid('query');
        const data = await translate(async () => {
          await documents().assertCanView(caller, 'salesInvoice');
          const from = query.from
            ? {
                kind: query.from.split(':')[0] as 'salesOrder' | 'deliveryNote',
                id: query.from.split(':')[1] ?? '',
              }
            : undefined;
          let customer = query.customer ?? '';
          if (from) {
            const head = await documents().get(caller, from.kind, from.id);
            customer = typeof head.customer === 'string' ? head.customer : '';
          }
          if (!customer) return { notes: [], orders: [] };
          const found = await invoiceSources(database(), customer, from);
          const mayNotes = await visible(
            caller,
            'deliveryNote',
            found.notes.map((one) => one.id),
          ).catch(() => new Set<string>());
          const mayOrders = await visible(
            caller,
            'salesOrder',
            found.orders.map((one) => one.id),
          ).catch(() => new Set<string>());
          return {
            notes: found.notes.filter((one) => mayNotes.has(one.id)),
            orders: found.orders.filter((one) => mayOrders.has(one.id)),
            ...(found.stopped ? { stopped: found.stopped } : {}),
          };
        });
        return context.json({ data });
      },
    );

    router.get(
      '/sales/invoiceNotices',
      describeRoute({
        tags,
        summary: 'What a saved sales invoice warns about',
        description:
          'The warnings of the invoice chain rules (stock not moved, billed after the goods left, price changed from the order) and what the order still has to deliver, for the invoice `id` the caller may view.',
        operationId: 'getSalesInvoiceNotices',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('query', z.object({ id: z.string().min(1).max(64) })),
      async (context) => {
        const caller = callerOf(context);
        const { id } = context.req.valid('query');
        const data = await translate(async () => {
          const record = await documents().get(caller, 'salesInvoice', id);
          return invoiceNotices(
            database(),
            salesDeps(app.container),
            record,
            false,
          );
        });
        return context.json({ data });
      },
    );

    router.get(
      '/sales/invoicePaymentSources',
      describeRoute({
        tags,
        summary: 'Where the money of an invoice paid at once goes',
        description:
          'Cash and the company’s bank accounts by name, for "Thu tiền luôn". Needs view on the sales invoice.',
        operationId: 'listSalesInvoicePaymentSources',
        responses: { '200': dataResponse(z.array(Data)), ...errors },
      }),
      async (context) => {
        const caller = callerOf(context);
        const data = await translate(async () => {
          await documents().assertCanView(caller, 'salesInvoice');
          const connection = database();
          return paySources(
            connection,
            (await readCompany(connection)).defaultCurrency,
          );
        });
        return context.json({ data });
      },
    );

    return router;
  });

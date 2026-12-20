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
import { driveManagerToken } from '@nocobase/app-server/drive';
import { databaseManagerToken } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { accountingMailerToken } from '../accounting/accounting-mail.js';
import { creditLimitOf, customerOutstanding } from '../accounting/credit-limit.js';
import { readCompany } from '../accounting/company.js';
import { numberOf } from '../accounting/posting-math.js';
import { readSettings } from '../accounting/settings.js';
import { auditServiceToken } from '../audit/service.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { printServiceToken } from '../print/service.js';
import { processEngineToken } from '../process/engine.js';
import { SALES_SETTINGS } from '../sales/access.js';
import {
  assertMayCorrect,
  markLost,
  updateOrderItems,
  type CommandDeps,
} from '../sales/commands.js';
import { salesDeps } from '../sales/deps.js';
import { DELIVERY_NOTE, QUOTATION, SALES_ORDER } from '../sales/documents.js';
import { sellableQuantities } from '../sales/availability.js';
import { controllerNames, creditDetail } from '../sales/credit-detail.js';
import { settingsFigures } from '../sales/figures.js';
import { salesHome } from '../sales/home.js';
import { renderQuotationMail } from '../sales/quotation-mail.js';
import {
  quotationFile,
  quotationMailView,
  sendQuotation,
  type QuotationSendDeps,
} from '../sales/quotation-send.js';
import { deliveryLedger } from '../sales/delivery.js';
import { deliveryContext } from '../sales/delivery-context.js';
import { setLineLoaded, setLineSerials } from '../sales/delivery-load.js';
import { rightsOf } from '../sales/rules.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { receipted } from '../stock/receipted.js';
import { callerOf, translate } from './documents.js';

const tags = ['Sales'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '409': apiErrorResponse(409),
};
const Params = z.object({ id: z.string().min(1).max(64) });
const id = z.string().min(1).max(64);
const decimal = z.number().finite().min(0).max(1e12);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const UpdateItems = z
  .object({
    lines: z
      .array(
        z
          .object({
            id: id.optional(),
            itemCode: id.optional(),
            description: z.string().max(4000).nullable().optional(),
            qty: decimal.optional(),
            uom: id.optional(),
            deliveryDate: day.optional(),
            warehouse: id.nullable().optional(),
            itemTaxTemplate: id.nullable().optional(),
            priceListRate: decimal.optional(),
            discountPercentage: z.number().min(0).max(100).optional(),
            discountAmount: decimal.optional(),
            rate: decimal.optional(),
          })
          .strict(),
      )
      .min(1)
      .max(500),
  })
  .strict();
const Lost = z
  .object({
    reasons: z.array(z.string().min(1).max(255)).max(20),
    note: z.string().max(4000).nullable().optional(),
  })
  .strict();

const SendQuotation = z
  .object({
    to: z.array(z.string().trim().min(3).max(320)).min(1).max(20),
    subject: z.string().max(255).optional(),
    message: z.string().max(10_000).optional(),
  })
  .strict();

const forbidden = () =>
  new ApiError({
    status: 'PERMISSION_DENIED',
    reason: 'ACTION_DENIED',
    domain: 'sales',
    message: 'Not allowed.',
  });

const principalOf = (context: Context): string =>
  (context.get('authz' as never) as AuthorizationContext).identity.principal.id;

/**
 * The commands of the quotation and the sales order that the document routes do not have, and the figures Bán hàng reads
 * (docs/design/ban-hang-fields/dot-1-bao-gia-va-don.md). `sales/orders` closes with "Đặt hàng trước khi giao", `sales/quotations`
 * with "Báo giá" (features/manifest.ts); every route here owns its authentication and its own check.
 */
export const salesSellingRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const database = () =>
      app.container.resolve(databaseManagerToken).connection();
    const sales = salesDeps(app.container);
    const deps: CommandDeps = {
      sales,
      get registry() {
        return app.container.resolve(documentRegistryToken);
      },
      documents: () => app.container.resolve(documentServiceToken),
      engine: () => app.container.resolve(processEngineToken),
      audit: () =>
        app.container.has(auditServiceToken)
          ? app.container.resolve(auditServiceToken)
          : undefined,
    };
    const closed = async () => sales.closed(database());
    const mailer = () =>
      app.container.has(accountingMailerToken)
        ? app.container.resolve(accountingMailerToken)
        : undefined;
    const sendDeps: QuotationSendDeps = {
      connection: database,
      print: () => app.container.resolve(printServiceToken),
      mailer,
      disk: () => app.container.resolve(driveManagerToken).use(),
      audit: deps.audit,
      language: () => {
        const locale = mailer()?.locale;
        return locale === 'en-US' || locale === 'zh-CN' ? locale : 'vi-VN';
      },
      letter: async (values) => {
        const found = mailer();
        return found
          ? renderQuotationMail(values, await found.translator())
          : { subject: values.number, body: '' };
      },
    };
    const authzOf = (context: Context) =>
      context.get('authz' as never) as AuthorizationContext;

    router.use('/sales/orders/*', auth.required(), authz.middleware());
    router.use('/sales/quotations/*', auth.required(), authz.middleware());
    router.use('/sales/deliveryNotes/*', auth.required(), authz.middleware());
    router.use('/sales/home', auth.required(), authz.middleware());
    router.use('/sales/settingsFigures', auth.required(), authz.middleware());
    router.use('/sales/creditStatus', auth.required(), authz.middleware());

    router.get(
      '/sales/home',
      describeRoute({
        tags,
        summary: 'The figures of the home of Bán hàng',
        description:
          'Orders waiting to be delivered and invoiced, quotations open and about to end, orders on hold: each counted over the records the caller may see, and left out when its part is switched off or the caller may not see the type.',
        operationId: 'getSalesHome',
        responses: { '200': dataResponse(z.record(z.string(), z.unknown())), ...errors },
      }),
      async (context) => {
        const off = await closed();
        const data = await translate(async () => {
          const figures = await salesHome(
            deps.documents(),
            deps.registry,
            callerOf(context),
            {
              quotes: off.has('salesQuotes'),
              ordering: off.has('salesOrdering'),
              stock: off.has('stock'),
            },
          );
          return {
            currency: (await readCompany(database())).defaultCurrency,
            ...figures,
          };
        });
        return context.json({ data });
      },
    );

    router.get(
      '/sales/settingsFigures',
      describeRoute({
        tags,
        summary: 'The figures beside the sections of the selling settings',
        description:
          'One block each for the order numbers of invoices, quotations about to end, selling prices under cost and the credit limits. A block with nothing to say, or whose part is switched off, is left out. Needs `sales.settings` read.',
        operationId: 'getSalesSettingsFigures',
        responses: { '200': dataResponse(z.record(z.string(), z.unknown())), ...errors },
      }),
      async (context) => {
        if (
          !(await authzOf(context).can({
            resource: { type: 'settings', id: SALES_SETTINGS.id },
            action: 'read',
          }))
        )
          throw forbidden();
        const off = await closed();
        const data = await settingsFigures(database(), {
          quotes: off.has('salesQuotes'),
          ordering: off.has('salesOrdering'),
          stock: off.has('stock'),
        });
        return context.json({ data });
      },
    );

    router.use('/sales/availability', auth.required(), authz.middleware());
    router.get(
      '/sales/availability',
      describeRoute({
        tags,
        summary: 'What may still be sold of some items',
        description:
          'For each item: what the warehouse holds, less what the other confirmed orders still owe (their quantity not yet delivered), in stock units. Without a warehouse every warehouse counts. `exclude` is the order being looked at. Needs view on the sales order.',
        operationId: 'getSalesAvailability',
        responses: { '200': dataResponse(z.record(z.string(), z.unknown())), ...errors },
      }),
      apiValidator(
        'query',
        z.object({
          items: z.string().max(4000),
          warehouse: id.optional(),
          exclude: id.optional(),
        }),
      ),
      async (context) => {
        const query = context.req.valid('query');
        const caller = callerOf(context);
        const data = await translate(async () => {
          const type = deps.registry.get(SALES_ORDER);
          if (
            !type ||
            (await deps.documents().roleScope(caller, type, 'view')) === false
          )
            throw forbidden();
          const items = [...new Set(query.items.split(',').filter(Boolean))].slice(0, 200);
          return sellableQuantities(database(), items, query.warehouse, query.exclude);
        });
        return context.json({ data });
      },
    );

    router.use('/sales/deliveryLoad', auth.required(), authz.middleware());
    router.post(
      '/sales/deliveryLoad',
      describeRoute({
        tags,
        summary: 'Tick a line of a draft delivery note as loaded on the van',
        description:
          'Hàng lên xe: sets `loaded` on one line of a draft delivery note and answers how many lines are loaded of how many. Needs update on that very note; a note that is not a draft answers 400.',
        operationId: 'postSalesDeliveryLoad',
        responses: { '200': dataResponse(z.record(z.string(), z.unknown())), ...errors },
      }),
      apiValidator('json', z.object({ id, lineId: id, loaded: z.boolean() }).strict()),
      async (context) => {
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const data = await translate(async () => {
          const type = deps.registry.get(DELIVERY_NOTE);
          if (!type || !(await deps.documents().canAct(caller, type, body.id, 'update')))
            throw forbidden();
          const progress = await setLineLoaded(database(), body);
          if (!progress)
            throw new ApiError({
              status: 'FAILED_PRECONDITION',
              reason: 'NOT_A_DRAFT',
              domain: 'sales',
              message: 'The line is not on a draft delivery note.',
            });
          return progress;
        });
        return context.json({ data });
      },
    );

    router.use('/sales/deliverySerials', auth.required(), authz.middleware());
    router.post(
      '/sales/deliverySerials',
      describeRoute({
        tags,
        summary: 'Write the serial numbers of a line of a draft delivery note',
        description:
          'The scan screen of Hàng lên xe: replaces the serials of one line of a draft note; a line that holds as many as it takes out is loaded at once. Needs update on that very note; a note that is not a draft answers 400.',
        operationId: 'postSalesDeliverySerials',
        responses: { '200': dataResponse(z.record(z.string(), z.unknown())), ...errors },
      }),
      apiValidator(
        'json',
        z
          .object({ id, lineId: id, serials: z.array(z.string().max(140)).max(2000) })
          .strict(),
      ),
      async (context) => {
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const data = await translate(async () => {
          const type = deps.registry.get(DELIVERY_NOTE);
          if (!type || !(await deps.documents().canAct(caller, type, body.id, 'update')))
            throw forbidden();
          const kept = await setLineSerials(database(), body);
          if (!kept)
            throw new ApiError({
              status: 'FAILED_PRECONDITION',
              reason: 'NOT_A_DRAFT',
              domain: 'sales',
              message: 'The line is not on a draft delivery note.',
            });
          return kept;
        });
        return context.json({ data });
      },
    );

    router.use('/sales/deliveryContext', auth.required(), authz.middleware());
    router.post(
      '/sales/deliveryContext',
      describeRoute({
        tags,
        summary: 'Figures for the rows of a delivery note draft',
        description:
          'For each row: what the warehouse holds, the cost an issue is estimated at (`provisional` when the ledger settles it at posting), the quantity short, and what the order line still owes. One call per draft. Needs view on the delivery note.',
        operationId: 'postSalesDeliveryContext',
        responses: { '200': dataResponse(z.record(z.string(), z.unknown())), ...errors },
      }),
      apiValidator(
        'json',
        z
          .object({
            lines: z
              .array(
                z
                  .object({
                    itemCode: id,
                    warehouse: id.nullable().optional(),
                    qty: z.number().nullable().optional(),
                    soDetail: id.nullable().optional(),
                    batchNo: z.string().max(140).nullable().optional(),
                  })
                  .strict(),
              )
              .max(500),
          })
          .strict(),
      ),
      async (context) => {
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const data = await translate(async () => {
          const type = deps.registry.get(DELIVERY_NOTE);
          if (
            !type ||
            (await deps.documents().roleScope(caller, type, 'view')) === false
          )
            throw forbidden();
          return deliveryContext(database(), body);
        });
        return context.json({ data });
      },
    );

    router.get(
      '/sales/creditStatus',
      describeRoute({
        tags,
        summary: 'What a customer owes against the credit limit',
        description:
          'The limit, what is owed now (the books, the orders not invoiced and the deliveries not invoiced), what is left, and whether the caller holds the credit controller role (the button "Vẫn xác nhận"). Needs view on the sales order.',
        operationId: 'getSalesCreditStatus',
        responses: { '200': dataResponse(z.record(z.string(), z.unknown())), ...errors },
      }),
      apiValidator(
        'query',
        z.object({ customer: id, exclude: id.optional() }),
      ),
      async (context) => {
        const query = context.req.valid('query');
        const caller = callerOf(context);
        const data = await translate(async () => {
          const type = deps.registry.get(SALES_ORDER);
          if (
            !type ||
            (await deps.documents().roleScope(caller, type, 'view')) === false
          )
            throw forbidden();
          const connection = database();
          const limit = await creditLimitOf(connection, query.customer);
          const outstanding = await customerOutstanding(connection, query.customer, query.exclude
            ? { exclude: { type: 'salesOrder', id: query.exclude } }
            : {});
          const rights = await rightsOf(sales, principalOf(context));
          // The lines of the box, and who may still confirm: the people who hold the credit controller role.
          const role = (await readSettings(connection)).creditController;
          const holders = role && sales.holders ? await sales.holders(role) : [];
          return {
            detail: await creditDetail(connection, query.customer, query.exclude),
            controllers: await controllerNames(connection, holders),
            limit,
            outstanding,
            available: limit > 0 ? Math.max(limit - outstanding, 0) : null,
            over: limit > 0 && outstanding > limit ? numberOf(outstanding - limit) : 0,
            controller: rights.creditController,
          };
        });
        return context.json({ data });
      },
    );

    router.get(
      '/sales/deliveryNotes/:id/ledger',
      describeRoute({
        tags,
        summary: 'The stock ledger rows of a delivery note',
        description:
          'The rows the note wrote to the stock ledger, empty for a draft. Needs view on the note; the money needs the "Giá" group.',
        operationId: 'getSalesDeliveryNoteLedger',
        responses: { '200': dataResponse(z.record(z.string(), z.unknown())), ...errors },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: noteId } = context.req.valid('param');
        const data = await translate(() =>
          deliveryLedger(database(), deps.documents(), callerOf(context), noteId),
        );
        return context.json({ data });
      },
    );

    router.post(
      '/sales/orders/:id/updateItems',
      describeRoute({
        tags,
        summary: 'Correct the lines of an approved sales order',
        description: `\`lines\` is the whole new list: a kept line names its \`id\` (the fields left out stay), a line left out is removed, a line without id is added. The item and unit of a kept line cannot change; quantities not below what was delivered or invoiced; a delivered or invoiced line is not removed; the price of an invoiced line stays. Needs view and submit on the order. Refusals are \`SALES_*\`.${RECEIPT_NOTE}`,
        operationId: 'salesOrderUpdateItems',
        responses: { '200': dataResponse(z.record(z.string(), z.unknown())), ...errors },
      }),
      apiValidator('param', Params),
      apiValidator('json', UpdateItems),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const receipt = operationReceipt(context, app.appName, principalOf(context));
        const data = await translate(async () => {
          const rights = await rightsOf(sales, principalOf(context));
          await receipted(
            database(),
            receipt,
            `sales.order.updateItems:${orderId}`,
            body,
            (tx) => updateOrderItems(tx, deps, caller, orderId, body.lines, rights),
            () => assertMayCorrect(deps, caller, SALES_ORDER, orderId),
          );
          return deps.documents().get(caller, SALES_ORDER, orderId);
        });
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.post(
      '/sales/quotations/:id/markLost',
      describeRoute({
        tags,
        summary: 'Mark an open quotation lost',
        description: `\`reasons\` is at least one of the reasons the screen offers; \`note\` is free text. Only an approved quotation that no order was made from. Needs view and submit on the quotation. Refusals are \`SALES_QUOTATION_*\`.${RECEIPT_NOTE}`,
        operationId: 'salesQuotationMarkLost',
        responses: { '200': dataResponse(z.record(z.string(), z.unknown())), ...errors },
      }),
      apiValidator('param', Params),
      apiValidator('json', Lost),
      async (context) => {
        const { id: quotationId } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const receipt = operationReceipt(context, app.appName, principalOf(context));
        const data = await translate(async () => {
          await receipted(
            database(),
            receipt,
            `sales.quotation.markLost:${quotationId}`,
            body,
            (tx) => markLost(tx, deps, caller, quotationId, body),
            () => assertMayCorrect(deps, caller, QUOTATION, quotationId),
          );
          return deps.documents().get(caller, QUOTATION, quotationId);
        });
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.get(
      '/sales/quotations/:id/mail',
      describeRoute({
        tags,
        summary: 'What the box that sends a quotation to the customer shows',
        description:
          'The customer and the contact, the customer\'s email, the subject and the words of the letter, whether the mailbox is ready (`mail`: `notConfigured` or `switchedOff`, the PDF can still be taken) and whether the quotation may be sent now (`send`). Needs view and submit on the quotation.',
        operationId: 'getSalesQuotationMail',
        responses: { '200': dataResponse(z.record(z.string(), z.unknown())), ...errors },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: quotationId } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await assertMayCorrect(deps, caller, QUOTATION, quotationId);
          return quotationMailView(sendDeps, caller.userId, quotationId);
        });
        return context.json({ data });
      },
    );

    router.post(
      '/sales/quotations/:id/send',
      describeRoute({
        tags,
        summary: 'Email a quotation to the customer',
        description:
          'One email to each address in `to`, with the PDF of the default print template attached and the Reply-To set to the email of the person who sends. Only an approved quotation, not lost and not expired. Needs view and submit on the quotation. Requires an `Idempotency-Key` header: the same key emails once. Refusals are `SALES_MAIL_*`, `SALES_QUOTATION_*`.',
        operationId: 'sendSalesQuotation',
        responses: { '200': dataResponse(z.record(z.string(), z.unknown())), ...errors },
      }),
      apiValidator('param', Params),
      apiValidator('json', SendQuotation),
      async (context) => {
        const { id: quotationId } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        // Refuses a request without the header.
        operationReceipt(context, app.appName, principalOf(context));
        const key = `${principalOf(context)}:${context.req.header('Idempotency-Key')}`;
        const data = await translate(async () => {
          await assertMayCorrect(deps, caller, QUOTATION, quotationId);
          return sendQuotation(sendDeps, caller, quotationId, body, key);
        });
        return context.json({ data });
      },
    );

    router.get(
      '/sales/quotations/:id/pdf',
      describeRoute({
        tags,
        summary: 'The PDF of a quotation',
        description:
          'The file that would be emailed, to print and send by hand; it works with the mail not set up. Needs view and submit on the quotation, which must be approved, not lost and not expired.',
        operationId: 'getSalesQuotationFile',
        responses: {
          '200': { description: 'The PDF.', content: { 'application/pdf': {} } },
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: quotationId } = context.req.valid('param');
        const caller = callerOf(context);
        const file = await translate(async () => {
          await assertMayCorrect(deps, caller, QUOTATION, quotationId);
          return quotationFile(sendDeps, caller, quotationId);
        });
        return context.body(new Uint8Array(file.bytes), 200, {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${file.fileName}"`,
          'Cache-Control': 'private, no-store',
        });
      },
    );
    return router;
  });

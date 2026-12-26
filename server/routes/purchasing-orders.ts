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
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { auditServiceToken } from '../audit/service.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { serviceOrders } from '../purchasing/service-orders.js';
import { featuresServiceToken } from '../features/service.js';
import { processEngineToken } from '../process/engine.js';
import {
  assertMayCorrect,
  itemFacts,
  lineStock,
  pendingReceipts,
  receiptLedger,
  receiptRulesFor,
  returnsOf,
  returnToSupplier,
  updateOrderItems,
  type CommandDeps,
} from '../purchasing/commands.js';
import { itemTaxRowsOf } from '../purchasing/money.js';
import { orderTaxRows, supplierTaxMatches } from '../purchasing/order-form.js';
import { PURCHASE_ORDER, PURCHASE_RECEIPT } from '../purchasing/documents.js';
import { accountingServiceToken } from '../accounting/service.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { receipted } from '../stock/receipted.js';
import { purchasingDeps } from '../purchasing/deps.js';
import { callerOf, translate } from './documents.js';

const tags = ['Purchasing'];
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
            scheduleDate: z.string().max(10).optional(),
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
const Return = z
  .object({
    returnDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/u)
      .optional(),
    slipNumber: z.string().max(140).nullable().optional(),
    lines: z
      .array(z.object({ lineId: id, qty: decimal }).strict())
      .min(1)
      .max(500),
  })
  .strict();

const principalOf = (context: Context): string =>
  (context.get('authz' as never) as AuthorizationContext).identity.principal.id;

/**
 * The commands of the purchase order and the goods receipt that the document routes do not have. `purchasing/orders`
 * closes with "Đặt hàng trước khi nhận" and both close with Mua hàng (features/manifest.ts).
 */
export const purchasingOrderRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const database = () =>
      app.container.resolve(databaseManagerToken).connection();
    const deps: CommandDeps = {
      purchasing: {
        connection: database,
        closed: async (tx) =>
          app.container.has(featuresServiceToken)
            ? app.container.resolve(featuresServiceToken).closed(tx)
            : new Set(),
        holdsRole: (userId, role) =>
          app.container.resolve(accountingServiceToken).holdsRole(userId, role),
        canConfirm: (caller, type) =>
          purchasingDeps(app.container).canConfirm(caller, type),
      },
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

    router.use('/purchasing/orders/*', auth.required(), authz.middleware());
    router.use('/purchasing/receipts/*', auth.required(), authz.middleware());

    router.use('/purchasing/itemFacts', auth.required(), authz.middleware());

    router.get(
      '/purchasing/itemFacts',
      describeRoute({
        tags,
        summary: 'Stock on hand, goods on the way and the last price of items',
        description:
          'For the order form. `items` is a comma-separated list of item ids (at most 100). Needs view on the purchase order; the price needs the "Giá" group.',
        operationId: 'listPurchasingItemFacts',
        responses: {
          '200': dataResponse(z.array(z.record(z.string(), z.unknown()))),
          ...errors,
        },
      }),
      apiValidator(
        'query',
        z.object({
          items: z.string().min(1).max(6500),
          warehouse: id.optional(),
        }),
      ),
      async (context) => {
        const query = context.req.valid('query');
        const codes = query.items.split(',').filter(Boolean).slice(0, 100);
        const data = await translate(() =>
          itemFacts(
            database(),
            deps,
            callerOf(context),
            codes,
            query.warehouse,
          ),
        );
        return context.json({ data });
      },
    );

    router.use('/purchasing/lineStock', auth.required(), authz.middleware());

    router.get(
      '/purchasing/lineStock',
      describeRoute({
        tags,
        summary:
          'Stock beside the lines of a request, each in its own warehouse',
        description:
          "For the material request. `pairs` is a comma-separated list of `itemId@warehouseId` (the warehouse may be empty: all warehouses, or the item's default one with `itemDefault=true`), at most 100. Needs view on the purchase order.",
        operationId: 'listPurchasingLineStock',
        responses: {
          '200': dataResponse(z.array(z.record(z.string(), z.unknown()))),
          ...errors,
        },
      }),
      apiValidator(
        'query',
        z.object({
          pairs: z.string().min(1).max(13000),
          itemDefault: z.enum(['true', 'false']).optional(),
        }),
      ),
      async (context) => {
        const query = context.req.valid('query');
        const pairs = query.pairs
          .split(',')
          .slice(0, 100)
          .map((pair) => {
            const [itemCode = '', warehouse = ''] = pair.split('@');
            return { itemCode, warehouse };
          })
          .filter((pair) => pair.itemCode);
        const data = await translate(() =>
          lineStock(
            database(),
            deps,
            callerOf(context),
            pairs,
            query.itemDefault === 'true',
          ),
        );
        return context.json({ data });
      },
    );

    router.use('/purchasing/orderTaxRows', auth.required(), authz.middleware());
    router.use('/purchasing/itemTaxRows', auth.required(), authz.middleware());
    router.use(
      '/purchasing/supplierTaxMatches',
      auth.required(),
      authz.middleware(),
    );

    router.get(
      '/purchasing/itemTaxRows',
      describeRoute({
        tags,
        summary: 'The rows of an item tax template as a purchase reads them',
        description:
          'For the figures of a purchase invoice being typed: only the rows of the purchase side, as saving reads the template. Needs view on the purchase invoice.',
        operationId: 'getPurchasingItemTaxRows',
        responses: { '200': dataResponse(z.array(z.unknown())), ...errors },
      }),
      apiValidator('query', z.object({ template: id })),
      async (context) => {
        const { template } = context.req.valid('query');
        const data = await translate(async () => {
          await deps
            .documents()
            .assertCanView(callerOf(context), 'purchaseInvoice');
          return itemTaxRowsOf(database(), template, 'purchase');
        });
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/orderTaxRows',
      describeRoute({
        tags,
        summary: 'Tax rows the order form works its totals out with',
        description:
          'The rows of the purchase tax template `template` and of the item tax templates `itemTemplates` (comma-separated, at most 100). Accounts are opaque marks, equal for equal accounts. Needs view on the purchase order.',
        operationId: 'getPurchasingOrderTaxRows',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator(
        'query',
        z.object({
          template: id.optional(),
          itemTemplates: z.string().max(6500).optional(),
        }),
      ),
      async (context) => {
        const query = context.req.valid('query');
        const data = await translate(() =>
          orderTaxRows(
            database(),
            deps,
            callerOf(context),
            query.template,
            (query.itemTemplates ?? '')
              .split(',')
              .filter(Boolean)
              .slice(0, 100),
          ),
        );
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/supplierTaxMatches',
      describeRoute({
        tags,
        summary: 'Suppliers that already carry a tax code',
        description:
          'Compared without spaces and dashes. `exclude` leaves out the supplier being edited. At most five. Needs view on suppliers.',
        operationId: 'listPurchasingSupplierTaxMatches',
        responses: {
          '200': dataResponse(
            z.array(z.object({ id: z.string(), name: z.string() })),
          ),
          ...errors,
        },
      }),
      apiValidator(
        'query',
        z.object({
          taxId: z.string().min(1).max(64),
          exclude: id.optional(),
        }),
      ),
      async (context) => {
        const query = context.req.valid('query');
        const data = await translate(() =>
          supplierTaxMatches(
            database(),
            deps,
            callerOf(context),
            query.taxId,
            query.exclude,
          ),
        );
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/receipts/rules',
      describeRoute({
        tags,
        summary: 'The surplus rule of goods receipts',
        description:
          'The over-receipt allowance, the role that takes a surplus into stock and whether the caller holds it. Needs view on the purchase receipt.',
        operationId: 'getPurchaseReceiptRules',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      async (context) => {
        const data = await translate(() =>
          receiptRulesFor(database(), deps, callerOf(context)),
        );
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/receipts/:id/ledger',
      describeRoute({
        tags,
        summary: 'The stock ledger rows of a goods receipt',
        description:
          'The rows the receipt wrote to the stock ledger, empty for a draft. Needs view on the receipt; the money needs the "Giá mua, giá vốn" group.',
        operationId: 'getPurchaseReceiptLedger',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: receiptId } = context.req.valid('param');
        const data = await translate(() =>
          receiptLedger(database(), deps, callerOf(context), receiptId),
        );
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/orders/serviceOnly',
      describeRoute({
        tags,
        summary: 'Purchase orders that ask for services only',
        description:
          'The ids of the newest 500 such orders the caller may view: nothing of them is received into stock.',
        operationId: 'listServiceOnlyPurchaseOrders',
        responses: {
          '200': dataResponse(z.array(z.string())),
          ...errors,
        },
      }),
      async (context) => {
        const data = await translate(() =>
          serviceOrders(database(), deps.documents(), callerOf(context)),
        );
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/orders/:id/pendingReceipts',
      describeRoute({
        tags,
        summary: 'Receipts of an order written and not confirmed yet',
        operationId: 'listPurchaseOrderPendingReceipts',
        responses: {
          '200': dataResponse(z.array(z.record(z.string(), z.unknown()))),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const data = await translate(() =>
          pendingReceipts(database(), deps, callerOf(context), orderId),
        );
        return context.json({ data });
      },
    );

    router.post(
      '/purchasing/orders/:id/updateItems',
      describeRoute({
        tags,
        summary: 'Correct the lines of an approved purchase order',
        description: `\`lines\` is the whole new list: a kept line names its \`id\` (the fields left out stay), a line left out is removed, a line without id is added. The item and unit of a kept line cannot change; quantities not below what was received or invoiced; the price of an invoiced line stays. Needs view and submit on the order. Refusals are \`PURCHASING_PO_*\`.${RECEIPT_NOTE}`,
        operationId: 'purchaseOrderUpdateItems',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', UpdateItems),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const receipt = operationReceipt(
          context,
          app.appName,
          principalOf(context),
        );
        const data = await translate(async () => {
          await receipted(
            database(),
            receipt,
            `purchasing.order.updateItems:${orderId}`,
            body,
            (tx) => updateOrderItems(tx, deps, caller, orderId, body.lines),
            () => assertMayCorrect(deps, caller, PURCHASE_ORDER, orderId),
          );
          return deps.documents().get(caller, PURCHASE_ORDER, orderId);
        });
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.post(
      '/purchasing/receipts/:id/returnToSupplier',
      describeRoute({
        tags,
        summary: 'Note that rejected or held goods went back to the supplier',
        description: `Quantities in the unit of the line, at most what is still held. Nothing moves in stock or the books. Needs view and submit on the receipt.${RECEIPT_NOTE}`,
        operationId: 'purchaseReceiptReturnToSupplier',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', Return),
      async (context) => {
        const { id: receiptId } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const receipt = operationReceipt(
          context,
          app.appName,
          principalOf(context),
        );
        const data = await translate(async () => {
          await receipted(
            database(),
            receipt,
            `purchasing.receipt.returnToSupplier:${receiptId}`,
            body,
            (tx) => returnToSupplier(tx, deps, caller, receiptId, body),
            () => assertMayCorrect(deps, caller, PURCHASE_RECEIPT, receiptId),
          );
          return deps.documents().get(caller, PURCHASE_RECEIPT, receiptId);
        });
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/receipts/:id/returns',
      describeRoute({
        tags,
        summary: 'What went back to the supplier from a receipt',
        operationId: 'listPurchaseReceiptReturns',
        responses: {
          '200': dataResponse(z.array(z.record(z.string(), z.unknown()))),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: receiptId } = context.req.valid('param');
        const data = await translate(async () => {
          // Refuses, with its own reason and audit row, whoever may not open the receipt.
          await deps
            .documents()
            .get(callerOf(context), PURCHASE_RECEIPT, receiptId);
          return returnsOf(database(), receiptId);
        });
        return context.json({ data });
      },
    );
    return router;
  });

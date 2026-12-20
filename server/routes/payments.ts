import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import {
  ApiError,
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { chargeDebts } from '../accounting/charge-debts.js';
import { setPurchaseHold } from '../accounting/invoices.js';
import { auditServiceToken } from '../audit/service.js';
import { storedInvoice } from '../accounting/invoice-store.js';
import { specOfType } from '../accounting/invoice-types.js';
import { advanceEntries } from '../accounting/payments.js';
import { flag, text } from '../accounting/records.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { payableAccess } from '../purchasing/visibility.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
  receiptCall,
  transactionUnder,
} from '../shared/operation-receipt.js';
import { callerOf, translate } from './documents.js';

const tags = ['Accounting'];
const Params = z
  .object({
    type: z.enum(['salesInvoice', 'purchaseInvoice']),
    id: z.string().min(1).max(64),
  })
  .strict();
const AdvancesSchema = z.array(
  z.object({
    /** `paymentEntry`, or `journalEntry` with the `referenceRow` of the line marked as an advance. */
    referenceType: z.enum(['paymentEntry', 'journalEntry']),
    referenceRow: z.string().nullable(),
    id: z.string(),
    number: z.string().nullable(),
    postingDate: z.string().nullable(),
    remarks: z.string().nullable(),
    unallocatedAmount: z.number(),
  }),
);
const CostDebtQuery = z
  .object({
    supplier: z.string().min(1).max(64),
    all: z.enum(['true']).optional(),
  })
  .strict();
const CostDebtsSchema = z.object({
  items: z.array(
    z.object({
      type: z.enum(['buyingCharge', 'landedCostVoucher']),
      id: z.string(),
      number: z.string().nullable(),
      supplier: z.string(),
      account: z.string(),
      currency: z.string().nullable(),
      postingDate: z.string().nullable(),
      dueDate: z.string().nullable(),
      total: z.number(),
      outstanding: z.number(),
    }),
  ),
});
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const HoldParams = z.object({ id: z.string().min(1).max(64) }).strict();
const HoldBody = z
  .object({
    onHold: z.boolean(),
    releaseDate: day.nullable().optional(),
    holdComment: z.string().max(1000).nullable().optional(),
    changeRelease: z.boolean().optional(),
  })
  .strict();
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

/**
 * What a payment entry gives the invoice screens that the generic document routes do not. Mounting authenticates nothing: each
 * route installs `auth.required()` and its own check.
 *
 * `GET /api/accounting/invoices/:type/:id/advances`: the approved payments of the invoice's party that still have something
 * unallocated, on the invoice's own receivable or payable account, oldest first (`get_advance_entries`): what the "Lấy khoản trả
 * trước" button of a draft invoice offers. Needs view on the invoice type and a right to read this invoice.
 */
export const paymentRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);

    router.get(
      '/accounting/paymentCostDebts',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The buying costs a payment can settle',
        description:
          "A supplier's buying costs typed by hand and still owed, on a purchase receipt (`buyingCharge`) or a buying cost voucher (`landedCostVoucher`), oldest first; `all=true` adds the settled ones. Only those of receipts and vouchers the caller may read. Needs view on the payment entry type.",
        operationId: 'listPaymentCostDebts',
        responses: { '200': dataResponse(CostDebtsSchema), ...errors },
      }),
      apiValidator('query', CostDebtQuery),
      async (context) => {
        const query = context.req.valid('query');
        const registry = app.container.resolve(documentRegistryToken);
        const payment = registry.get('paymentEntry');
        const decision = payment
          ? await authzOf(context).authorize({
              resource: { type: 'composite', id: payment.compositeId },
              action: 'view',
            })
          : undefined;
        if (!decision || decision.effect === 'deny')
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: 'accounting',
            message: 'You may not view paymentEntry.',
          });
        const caller = callerOf(context);
        const { visible, prices } = await translate(() =>
          payableAccess(
            app.container.resolve(documentServiceToken),
            registry,
            caller,
          ),
        );
        const connection = app.container
          .resolve(databaseManagerToken)
          .connection();
        const debts = await chargeDebts(connection, {
          supplier: query.supplier,
          all: query.all === 'true',
        });
        const items = debts.filter((debt) => {
          if (debt.type === 'buyingCharge' && !prices) return false;
          const seen =
            visible[
              debt.type === 'buyingCharge'
                ? 'purchaseReceipt'
                : 'landedCostVoucher'
            ];
          return seen === true || seen.has(debt.id);
        });
        // Bounded as the invoices beside it: the oldest still owed, or the newest of every one.
        return context.json({
          data: {
            items:
              query.all === 'true' ? items.slice(-200) : items.slice(0, 200),
          },
        });
      },
    );

    // `books` is the Kế toán path of either invoice; `purchasing` and `sales` serve their own invoice alone and stay open
    // with Kế toán off.
    for (const side of ['books', 'purchasing', 'sales'] as const) {
      const purchasing = side === 'purchasing';
      const base = purchasing
        ? 'purchasing/invoices'
        : side === 'sales'
          ? 'sales/invoices'
          : 'accounting/invoices/:type';
      const holdPath = purchasing
        ? '/purchasing/invoices/:id/hold'
        : '/accounting/invoices/purchaseInvoice/:id/hold';
      router.get(
        `/${base}/:id/advances`,
        auth.required(),
        authz.middleware(),
        describeRoute({
          tags,
          summary: 'The advances an invoice can take',
          description:
            "The approved payments of the invoice's party with an unallocated amount (and the lines of approved journal entries marked as an advance and naming no voucher, `referenceType: journalEntry`), of the kind that pays this invoice (a receipt for a sales invoice, a payment for a purchase invoice), on the invoice's receivable or payable account, oldest first. Each is `{ referenceType, referenceRow, id, number, postingDate, remarks, unallocatedAmount }`. Needs view on the invoice type and a right to read the invoice.",
          operationId: purchasing
            ? 'listPurchasingInvoiceAdvances'
            : side === 'sales'
              ? 'listSalesInvoiceAdvances'
              : 'listInvoiceAdvances',
          responses: { '200': dataResponse(AdvancesSchema), ...errors },
        }),
        apiValidator('param', side === 'books' ? Params : HoldParams),
        async (context) => {
          const params = context.req.valid('param') as {
            type?: string;
            id: string;
          };
          const id = params.id;
          // The Purchasing and Sales paths serve their own invoice alone.
          const type = purchasing
            ? 'purchaseInvoice'
            : side === 'sales'
              ? 'salesInvoice'
              : (params.type ?? '');
          const caller = callerOf(context);
          const registered = app.container
            .resolve(documentRegistryToken)
            .get(type);
          if (!registered)
            throw new ApiError({
              status: 'NOT_FOUND',
              reason: 'TYPE_NOT_FOUND',
              domain: 'accounting',
              message: `The document type ${type} is not registered.`,
            });
          const decision = await authzOf(context).authorize({
            resource: { type: 'composite', id: registered.compositeId },
            action: 'view',
          });
          if (decision.effect === 'deny')
            throw new ApiError({
              status: 'PERMISSION_DENIED',
              reason: 'ACTION_DENIED',
              domain: 'accounting',
              message: `You may not view ${type}.`,
            });
          // Reading the invoice is the check of the person's record scope.
          await translate(() =>
            app.container.resolve(documentServiceToken).get(caller, type, id),
          );
          const spec = specOfType(type);
          const connection = app.container
            .resolve(databaseManagerToken)
            .connection();
          const invoice = spec
            ? await storedInvoice(connection, spec, id)
            : undefined;
          if (!spec || !invoice)
            throw new ApiError({
              status: 'NOT_FOUND',
              reason: 'RECORD_NOT_FOUND',
              domain: 'accounting',
              message: `The invoice ${id} does not exist.`,
            });
          const party = text(invoice[spec.party]);
          const account = text(invoice[spec.accountField]);
          const data =
            party && account
              ? await advanceEntries(connection, spec, party, account, {
                  onlyAllocated: flag(invoice.onlyIncludeAllocatedPayments),
                  currency: text(invoice.partyAccountCurrency),
                })
              : [];
          return context.json({ data });
        },
      );

      // Only a purchase invoice can be held from payment.
      if (side === 'sales') continue;
      router.post(
        holdPath,
        auth.required(),
        authz.middleware(),
        describeRoute({
          tags,
          summary: 'Hold a purchase invoice from payment, or release it',
          description:
            'Puts an approved purchase invoice that is not a return and still has something owed on hold (`block_invoice`), until `releaseDate` (after today; none holds it until someone releases it) with a `holdComment`, or releases it (`onHold: false`, `unblock_invoice`). `changeRelease: true` on an invoice already held moves only the date (`change_release_date`, 400 `ACCOUNTING_PI_HOLD_NOT_HELD` when it is not held). An approved invoice is not edited, so the hold is its own write. 400 `ACCOUNTING_PI_HOLD_*` (`HOLD_RELEASE_DATE` names `releaseDate`, the others `onHold`). Needs update on the purchase invoice type and a right to read this invoice.' +
            RECEIPT_NOTE,
          operationId: purchasing
            ? 'holdPurchasingInvoice'
            : 'holdPurchaseInvoice',
          responses: {
            '200': dataResponse(z.object({ id: z.string() })),
            '409': apiErrorResponse(409),
            ...errors,
          },
        }),
        apiValidator('param', HoldParams),
        apiValidator('json', HoldBody),
        async (context) => {
          const { id } = context.req.valid('param');
          const body = context.req.valid('json');
          const caller = callerOf(context);
          const registered = app.container
            .resolve(documentRegistryToken)
            .get('purchaseInvoice');
          if (!registered)
            throw new ApiError({
              status: 'NOT_FOUND',
              reason: 'TYPE_NOT_FOUND',
              domain: 'accounting',
              message: 'The document type purchaseInvoice is not registered.',
            });
          const may = async () => {
            const decision = await authzOf(context).authorize({
              resource: { type: 'composite', id: registered.compositeId },
              action: 'update',
            });
            if (decision.effect === 'deny')
              throw new ApiError({
                status: 'PERMISSION_DENIED',
                reason: 'ACTION_DENIED',
                domain: 'accounting',
                message: 'You may not update purchaseInvoice.',
              });
          };
          await may();
          // Reading the invoice is the check of the person's record scope.
          await translate(() =>
            app.container
              .resolve(documentServiceToken)
              .get(caller, 'purchaseInvoice', id),
          );
          const receipt = operationReceipt(context, app.appName, caller.userId);
          const connection = app.container
            .resolve(databaseManagerToken)
            .connection();
          await translate(() =>
            transactionUnder(
              connection,
              receiptCall(receipt, {
                operation: `accounting.purchaseInvoice.hold:${id}`,
                input: body,
                authorize: may,
              }),
              (tx) =>
                setPurchaseHold(
                  tx,
                  id,
                  body,
                  undefined,
                  app.container.has(auditServiceToken)
                    ? app.container.resolve(auditServiceToken)
                    : undefined,
                ),
            ),
          );
          markReplayed(context, receipt);
          return context.json({ data: { id } });
        },
      );
    }

    return router;
  });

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

import { autoReconcileServiceToken } from '../accounting/auto-reconcile.js';
import {
  allocateEntries,
  INVOICE_TARGET_TYPES,
  PAYMENT_SOURCE_TYPES,
  reconciliationServiceToken,
  type OutstandingInvoice,
  type UnreconciledPayment,
} from '../accounting/reconciliation.js';
import {
  linkedVouchers,
  RECONCILIATION_ACCESS,
  UNRECONCILE_REFERENCE_TYPES,
  UNRECONCILE_TYPE,
  UNRECONCILE_VOUCHER_TYPES,
} from '../accounting/unreconcile.js';
import { documentServiceToken } from '../documents/service.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
  receiptCall,
} from '../shared/operation-receipt.js';
import { callerOf, translate } from './documents.js';

const tags = ['Accounting'];
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const id = z.string().min(1).max(64);
const num = z.coerce.number().finite();
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};

/** 5.1: the party and the filters. Empty strings are no filter. */
const EntriesQuery = z
  .object({
    partyType: z.enum(['customer', 'supplier']),
    party: id,
    receivablePayableAccount: id,
    defaultAdvanceAccount: id.optional(),
    bankCashAccount: id.optional(),
    costCenter: id.optional(),
    fromInvoiceDate: day.optional(),
    toInvoiceDate: day.optional(),
    minimumInvoiceAmount: num.optional(),
    maximumInvoiceAmount: num.optional(),
    invoiceLimit: z.coerce.number().int().min(1).max(500).optional(),
    invoiceName: z.string().max(140).optional(),
    fromPaymentDate: day.optional(),
    toPaymentDate: day.optional(),
    minimumPaymentAmount: num.optional(),
    maximumPaymentAmount: num.optional(),
    paymentLimit: z.coerce.number().int().min(1).max(500).optional(),
    paymentName: z.string().max(140).optional(),
  })
  .strict();
const PaymentSchema = z.object({
  referenceType: z.enum(PAYMENT_SOURCE_TYPES),
  referenceName: z.string(),
  referenceNumber: z.string().nullable(),
  referenceRow: z.string().nullable(),
  postingDate: z.string().nullable(),
  isAdvance: z.boolean(),
  amount: z.number(),
  currency: z.string().nullable().optional(),
  costCenter: z.string().nullable(),
  remarks: z.string().nullable(),
});
const InvoiceSchema = z.object({
  invoiceType: z.enum(INVOICE_TARGET_TYPES),
  invoiceNumber: z.string(),
  invoiceLabel: z.string().nullable(),
  invoiceDate: z.string().nullable(),
  dueDate: z.string().nullable(),
  amount: z.number(),
  outstandingAmount: z.number(),
  currency: z.string().nullable().optional(),
  costCenter: z.string().nullable(),
});
/** How many matched a side of the tool (counted up to 1 000), how many it was cut to. */
const PageSchema = z.object({
  total: z.number(),
  totalCapped: z.boolean(),
  limit: z.number(),
});
const EntriesSchema = z.object({
  payments: z.array(PaymentSchema),
  invoices: z.array(InvoiceSchema),
  paymentsPage: PageSchema,
  invoicesPage: PageSchema,
});
const AllocationBody = z
  .object({
    referenceType: z.enum(PAYMENT_SOURCE_TYPES),
    referenceName: id,
    referenceRow: id.nullable().optional(),
    invoiceType: z.enum(INVOICE_TARGET_TYPES),
    invoiceNumber: id,
    allocatedAmount: z.number().positive(),
    unreconciledAmount: z.number().nullable().optional(),
    costCenter: id.nullable().optional(),
    debitOrCreditNotePostingDate: day.nullable().optional(),
  })
  .strict();
const AllocationSchema = z.object({
  referenceType: z.enum(PAYMENT_SOURCE_TYPES),
  referenceName: z.string(),
  referenceRow: z.string().nullable().optional(),
  invoiceType: z.enum(INVOICE_TARGET_TYPES),
  invoiceNumber: z.string(),
  allocatedAmount: z.number(),
  unreconciledAmount: z.number().nullable().optional(),
  costCenter: z.string().nullable().optional(),
});
const AllocateBody = z
  .object({
    payments: z.array(PaymentSchema).max(500),
    invoices: z.array(InvoiceSchema).max(500),
  })
  .strict();
const ReconcileBody = z
  .object({
    partyType: z.enum(['customer', 'supplier']),
    party: id,
    receivablePayableAccount: id,
    defaultAdvanceAccount: id.nullable().optional(),
    allocations: z.array(AllocationBody).min(1).max(500),
  })
  .strict();
const ReconcileSchema = z.object({
  allocations: z.number(),
  notes: z.array(z.object({ id: z.string(), number: z.string().nullable() })),
  vouchers: z.array(
    z.object({
      type: z.string(),
      id: z.string(),
      number: z.string().nullable(),
    }),
  ),
});
const LinkedQuery = z
  .object({ voucherType: z.enum(UNRECONCILE_VOUCHER_TYPES), voucherNo: id })
  .strict();
const LinkedSchema = z.array(
  z.object({
    referenceDoctype: z.string(),
    referenceName: z.string(),
    referenceNumber: z.string().nullable(),
    allocatedAmount: z.number(),
    account: z.string().nullable(),
    partyType: z.string().nullable(),
    party: z.string().nullable(),
    accountCurrency: z.string().nullable(),
  }),
);
const UnreconcileBody = z
  .object({
    voucherType: z.enum(UNRECONCILE_VOUCHER_TYPES),
    voucherNo: id,
    allocations: z
      .array(
        z
          .object({
            referenceDoctype: z.enum(UNRECONCILE_REFERENCE_TYPES),
            referenceName: id,
          })
          .strict(),
      )
      .min(1)
      .max(500),
  })
  .strict();

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

/**
 * The reconciliation tool and Unreconcile Payment of System settings › Kế toán, under the permission item
 * `accounting.reconciliation` (`reconcile`, `unreconcile`). Mounting authenticates nothing: each route installs `auth.required()` and
 * its own check of the item. What a pair does to the payment, the journal entry and the invoices, and the rows it writes to the
 * ledgers, are `server/accounting/reconciliation.ts`; the unreconcile is the document `unreconcilePayment`, also served by
 * `/api/documents`.
 */
export const reconciliationRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const service = () => app.container.resolve(reconciliationServiceToken);
    const may = async (
      context: Context,
      action: 'reconcile' | 'unreconcile',
    ) => {
      if (
        !(await authzOf(context).can({
          resource: { type: 'settings', id: RECONCILIATION_ACCESS.id },
          action,
        }))
      )
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACCOUNTING_RECONCILIATION_FORBIDDEN',
          domain: 'accounting',
          message: `Needs ${RECONCILIATION_ACCESS.id} ${action}.`,
        });
    };

    router.get(
      '/accounting/reconciliation/entries',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Unreconciled payments and outstanding invoices of a party',
        description:
          'The tool\'s "Lấy các khoản chưa đối trừ": the payments of the party that hold an unallocated amount (receipts or payments, journal entry lines on the party account that name no voucher, return invoices still holding a credit) and the invoices and journal entries it still owes, oldest first, each cut to its limit (default 50, at most 500); `paymentsPage` and `invoicesPage` say how many matched (counted up to 1 000, `totalCapped` when more) so the screen can say "showing 50 of N". Filters: dates, amounts, cost centre, bank or cash account, number, `defaultAdvanceAccount` (the account advances booked apart sit in; payments paid into it are taken as well, 400 `ACCOUNTING_RECON_ADVANCE_ACCOUNT_INVALID` when it is not a leaf receivable (customer, liability) or payable (supplier, asset) account). 400 `ACCOUNTING_RECON_*` when the party or account is missing or the account is not a receivable (customer) or payable (supplier) account. Needs `accounting.reconciliation` reconcile.',
        operationId: 'listUnreconciledEntries',
        responses: { '200': dataResponse(EntriesSchema), ...errors },
      }),
      apiValidator('query', EntriesQuery),
      async (context) => {
        await may(context, 'reconcile');
        const query = context.req.valid('query');
        const data = await translate(() => service().unreconciled(query));
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/reconciliation/advanceAccount',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The advance account the tool starts with for a party',
        description:
          'What "Tài khoản ứng trước mặc định" is filled with when a party is chosen (`get_party_account` with `include_advance`): the advance account of the party, else of its group, else the company\'s default for advances received (customer) or paid (supplier); `account` is null when none is set. Needs `accounting.reconciliation` reconcile.',
        operationId: 'getReconciliationAdvanceAccount',
        responses: {
          '200': dataResponse(z.object({ account: z.string().nullable() })),
          ...errors,
        },
      }),
      apiValidator(
        'query',
        z
          .object({ partyType: z.enum(['customer', 'supplier']), party: id })
          .strict(),
      ),
      async (context) => {
        await may(context, 'reconcile');
        const { partyType, party } = context.req.valid('query');
        const account = await translate(() =>
          service().advanceAccountOf(partyType, party),
        );
        return context.json({ data: { account } });
      },
    );

    router.post(
      '/accounting/reconciliation/allocate',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Pair payments with invoices',
        description:
          'The tool\'s "Ghép tự động" (`allocate_entries`): for each payment in order, each invoice in order, as much as both still hold. Nothing is written; the pairs go to `reconcile`. Needs `accounting.reconciliation` reconcile.',
        operationId: 'allocateUnreconciledEntries',
        responses: {
          '200': dataResponse(z.array(AllocationSchema)),
          ...errors,
        },
      }),
      apiValidator('json', AllocateBody),
      async (context) => {
        await may(context, 'reconcile');
        const body = context.req.valid('json');
        return context.json({
          data: allocateEntries(
            body.payments as UnreconciledPayment[],
            body.invoices as OutstandingInvoice[],
          ),
        });
      },
    );

    router.post(
      '/accounting/reconciliation/reconcile',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Reconcile payments with invoices',
        description:
          "Applies pairs: a payment entry gets a reference row, a journal entry line is split and names the invoice, a return invoice becomes an approved credit note (customer) or debit note (supplier) journal entry; the payment ledger rows of every voucher changed are made again, the invoices' outstanding amounts, statuses and payment schedules read again, and each voucher changed gets a row in the audit trail. Every voucher is locked in key order before the amounts are read again. 400/412 `ACCOUNTING_RECON_*` names the pair (`lines.allocations.<n>.<field>`); `ACCOUNTING_RECON_ENTRY_MODIFIED` when a payment is no longer what the list showed (`unreconciledAmount`). A return invoice needs create and submit on the journal entry type too. Needs `accounting.reconciliation` reconcile." +
          RECEIPT_NOTE,
        operationId: 'reconcileEntries',
        responses: {
          '200': dataResponse(ReconcileSchema),
          '409': apiErrorResponse(409),
          ...errors,
        },
      }),
      apiValidator('json', ReconcileBody),
      async (context) => {
        await may(context, 'reconcile');
        const body = context.req.valid('json');
        // B13 (payment_reconciliation.py:603): a job of the automatic reconciliation for the same party blocks the manual button.
        await translate(() =>
          app.container.resolve(autoReconcileServiceToken).assertNoJobFor(body),
        );
        const caller = callerOf(context);
        const receipt = operationReceipt(context, app.appName, caller.userId);
        const data = await translate(() =>
          service().reconcile(
            caller,
            body,
            receiptCall(receipt, {
              operation: 'accounting.reconciliation.reconcile',
              input: body,
              authorize: () => may(context, 'reconcile'),
            }),
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/unreconcile/linked',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The invoices a payment or journal entry has paid',
        description:
          'The tool\'s "Lấy các khoản đã đối trừ" (`get_linked_payments_for_doc`): what the payment ledger rows of the voucher still point at, with the amount paid. Needs `accounting.reconciliation` unreconcile.',
        operationId: 'listLinkedVouchers',
        responses: { '200': dataResponse(LinkedSchema), ...errors },
      }),
      apiValidator('query', LinkedQuery),
      async (context) => {
        await may(context, 'unreconcile');
        const query = context.req.valid('query');
        const connection = app.container
          .resolve(databaseManagerToken)
          .connection();
        return context.json({
          data: await linkedVouchers(
            connection,
            query.voucherType,
            query.voucherNo,
          ),
        });
      },
    );

    router.post(
      '/accounting/unreconcile',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Unreconcile a payment from invoices',
        description:
          'Makes and approves a "Gỡ đối trừ" document (`unreconcilePayment`) for a payment entry or journal entry and the invoices to let go of (`create_unreconcile_doc_for_selection`): the payment stops paying them, what it paid becomes an advance again, the invoices owe it back. 400 `ACCOUNTING_RECON_UNRECONCILE_*`. A draft that cannot be approved is deleted again. Needs `accounting.reconciliation` unreconcile and create and submit on the unreconcile type.' +
          RECEIPT_NOTE,
        operationId: 'unreconcilePayment',
        responses: {
          '201': dataResponse(
            z.object({ id: z.string(), number: z.string().nullable() }),
          ),
          '409': apiErrorResponse(409),
          ...errors,
        },
      }),
      apiValidator('json', UnreconcileBody),
      async (context) => {
        await may(context, 'unreconcile');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const receipt = operationReceipt(context, app.appName, caller.userId);
        const documents = app.container.resolve(documentServiceToken);
        const made = await translate(() =>
          documents.create(
            caller,
            UNRECONCILE_TYPE,
            {
              values: {
                voucherType: body.voucherType,
                voucherNo: body.voucherNo,
              },
              lines: {
                allocations: body.allocations.map((row) => ({ values: row })),
              },
            },
            undefined,
            undefined,
            receiptCall(receipt, {
              operation: 'accounting.unreconcile.create',
              input: body,
              authorize: () => may(context, 'unreconcile'),
            }),
          ),
        );
        markReplayed(context, receipt);
        let done;
        try {
          done = await translate(() =>
            documents.transition(
              caller,
              UNRECONCILE_TYPE,
              String(made.id),
              'submit',
            ),
          );
        } catch (error) {
          // A draft nobody can approve is noise in the list.
          await documents
            .remove(caller, UNRECONCILE_TYPE, String(made.id))
            .catch(() => undefined);
          throw error;
        }
        void done;
        const number =
          typeof made.number === 'string' && made.number ? made.number : null;
        return context.json({ data: { id: String(made.id), number } }, 201);
      },
    );

    return router;
  });

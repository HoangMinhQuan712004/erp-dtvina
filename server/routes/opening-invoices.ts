import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { isShortEntry } from '../features/short-entry.js';
import { creditKey } from '../sales/credit-override.js';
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

import { readCompany } from '../accounting/company.js';
import {
  creditCrossing,
  creditLimitError,
} from '../accounting/credit-limit.js';
import { dueDateFinding } from '../accounting/invoice-due-date.js';
import { readTermsTemplate, storedInvoice } from '../accounting/invoice-store.js';
import {
  OPENING_ACCESS,
  OPENING_BACKGROUND_FROM,
  OPENING_MAX_ROWS,
  openingInvoiceServiceToken,
  type OpeningInput,
} from '../accounting/opening-invoices.js';
import { numberOf, precisionOf } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import { accountingServiceToken } from '../accounting/service.js';
import { readSettings } from '../accounting/settings.js';
import { PURCHASE_INVOICE, SALES_INVOICE } from '../accounting/invoice-types.js';
import { documentRegistryToken } from '../documents/registry.js';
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
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};

const RowBody = z
  .object({
    party: id.nullish(),
    partyName: z.string().max(140).nullish(),
    temporaryOpeningAccount: id.nullish(),
    postingDate: day.nullish(),
    dueDate: day.nullish(),
    itemName: z.string().max(140).nullish(),
    outstandingAmount: z.number().finite().nullish(),
    qty: z.number().finite().nullish(),
    costCenter: id.nullish(),
    invoiceNumber: z.string().max(140).nullish(),
    supplierInvoiceDate: day.nullish(),
    project: id.nullish(),
    /** By the `fieldname` of the dimension. */
    dimensions: z
      .record(z.string().regex(/^[a-z][a-z0-9]{0,39}$/u), z.string().max(140).nullish())
      .optional(),
  })
  .strict();
const Body = z
  .object({
    invoiceType: z.enum(['sales', 'purchase']),
    createMissingParty: z.boolean().optional(),
    costCenter: id.nullish(),
    supplierGroup: id.nullish(),
    project: id.nullish(),
    /** By the `fieldname` of the dimension. */
    dimensions: z
      .record(z.string().regex(/^[a-z][a-z0-9]{0,39}$/u), z.string().max(140).nullish())
      .optional(),
    invoices: z.array(RowBody).min(1).max(OPENING_MAX_ROWS),
  })
  .strict();
const ResultSchema = z.object({
  row: z.number(),
  ok: z.boolean(),
  id: z.string().optional(),
  number: z.string().nullable().optional(),
  reason: z.string().optional(),
  message: z.string().optional(),
  location: z
    .object({
      field: z.string(),
      line: z.string().optional(),
      row: z.number().optional(),
    })
    .optional(),
  draftId: z.string().optional(),
});
const MadeSchema = z.object({
  mode: z.enum(['now', 'background']),
  total: z.number(),
  created: z.number().optional(),
  failed: z.number().optional(),
  results: z.array(ResultSchema).optional(),
  runId: z.string().optional(),
});
const RunSchema = z.object({
  id: z.string(),
  status: z.enum(['queued', 'running', 'done']),
  invoiceType: z.enum(['sales', 'purchase']),
  total: z.number(),
  done: z.number(),
  failed: z.number(),
  results: z.array(ResultSchema),
});
const SummarySchema = z.object({
  temporaryOpeningAccount: z
    .object({ id: z.string(), number: z.string().nullable(), name: z.string() })
    .nullable(),
  sales: z.object({ invoices: z.number(), outstanding: z.number() }),
  purchase: z.object({ invoices: z.number(), outstanding: z.number() }),
  temporaryBalance: z
    .object({ debit: z.number(), credit: z.number(), balance: z.number() })
    .nullable(),
});
const WarningsSchema = z.object({
  warnings: z.array(
    z.object({
      reason: z.string(),
      message: z.string(),
      metadata: z.record(z.string(), z.unknown()).optional(),
    }),
  ),
});
const InvoiceParams = z.object({ id }).strict();
const ControlsSchema = z.object({
  frozenTillDate: z.string().nullable(),
  mayWriteFrozen: z.boolean(),
  isCreditController: z.boolean(),
});
/** The document types whose forms show the frozen date: whoever may view one of them may read what it says about them. */
const CONTROLLED_TYPES = [
  'salesInvoice',
  'purchaseInvoice',
  'paymentEntry',
  'journalEntry',
] as const;

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

/**
 * The opening invoice tool and the credit warning of a draft sales invoice. Mounting authenticates nothing: each route installs
 * `auth.required()` and its own check.
 *
 * - `GET /api/accounting/openingInvoices/summary`, `POST /api/accounting/openingInvoices` and `GET .../runs/:id` are the tool
 *   (`accounting.openingInvoices` create, also create and submit on the invoice type it makes: the document service checks those
 *   as it makes each invoice).
 * - `GET /api/accounting/invoices/salesInvoice/:id/warnings` is the warning of `pre_submit_validation`: saving a draft only warns.
 */
export const openingInvoiceRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const service = () => app.container.resolve(openingInvoiceServiceToken);
    const may = async (context: Context) => {
      if (
        !(await authzOf(context).can({
          resource: { type: 'settings', id: OPENING_ACCESS.id },
          action: 'create',
        }))
      )
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACCOUNTING_OPENING_FORBIDDEN',
          domain: 'accounting',
          message: `Needs ${OPENING_ACCESS.id} create.`,
        });
    };

    router.get(
      '/accounting/openingInvoices/summary',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'What the opening invoice tool shows when it opens',
        description:
          'The temporary opening account the tool would use (the first ledger account of type Temporary, or null) and how many approved opening invoices there are, with what they still owe, for sales and for purchases (`onload` of the ERPNext tool), and `temporaryBalance`, what still hangs on the temporary account (debit, credit, debit minus credit), which has to be 0 once every opening balance is entered. Needs `accounting.openingInvoices` create.',
        operationId: 'openingInvoicesSummary',
        responses: { '200': dataResponse(SummarySchema), ...errors },
      }),
      async (context) => {
        await may(context);
        return context.json({ data: await translate(() => service().summary()) });
      },
    );

    router.post(
      '/accounting/openingInvoices',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Create opening invoices',
        description:
          `Makes one sales or purchase invoice with \`isOpening\` on for each row (one item row on the temporary opening account, the whole amount as rate; a row whose amount does not divide by its quantity gets quantity 1) and approves it, which posts it. Fewer than ${OPENING_BACKGROUND_FROM} rows are made in the request and answered with \`mode: now\` and the outcome of each row (\`ok\`, the invoice \`id\` and \`number\`, or the \`reason\` and \`message\` of its refusal with the cell \`location\`); a row that fails does not undo the others, and a draft that cannot be approved is deleted again. ${OPENING_BACKGROUND_FROM} rows or more are queued (202, \`mode: background\`, \`runId\`) and read from \`GET /accounting/openingInvoices/runs/{id}\`. At most ${OPENING_MAX_ROWS} rows. Needs \`accounting.openingInvoices\` create, and create and submit on the invoice type.` +
          ' Sending the same `Idempotency-Key` again answers the first outcome (a run id for the queued branch) and makes no more invoices.' +
          RECEIPT_NOTE,
        operationId: 'createOpeningInvoices',
        responses: {
          '200': dataResponse(MadeSchema),
          '202': dataResponse(MadeSchema),
          '409': apiErrorResponse(409),
          ...errors,
        },
      }),
      apiValidator('json', Body),
      async (context) => {
        await may(context);
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const receipt = operationReceipt(context, app.appName, caller.userId);
        const made = await translate(() =>
          service().create(
            caller,
            body as OpeningInput,
            receiptCall(receipt, {
              operation: 'accounting.openingInvoices.create',
              input: body,
              authorize: () => may(context),
            }),
          ),
        );
        markReplayed(context, receipt);
        if (made.mode === 'background')
          return context.json(
            {
              data: {
                mode: 'background' as const,
                total: made.total,
                runId: made.runId,
              },
            },
            202,
          );
        return context.json({
          data: {
            mode: 'now' as const,
            total: made.outcome.total,
            created: made.outcome.created,
            failed: made.outcome.failed,
            results: made.outcome.results,
          },
        });
      },
    );

    router.get(
      '/accounting/openingInvoices/runs/:id',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The progress and result of a queued opening invoice run',
        description:
          'The status (`queued`, `running`, `done`), how many rows are done and failed, and the outcome of each row finished so far. Only the person who started the run reads it. 400 `ACCOUNTING_OPENING_RUN_NOT_FOUND`. Needs `accounting.openingInvoices` create.',
        operationId: 'openingInvoicesRun',
        responses: { '200': dataResponse(RunSchema), ...errors },
      }),
      apiValidator('param', InvoiceParams),
      async (context) => {
        await may(context);
        const { id: runId } = context.req.valid('param');
        const caller = callerOf(context);
        return context.json({
          data: await translate(() => service().run(caller.userId, runId)),
        });
      },
    );

    for (const spec of [SALES_INVOICE, PURCHASE_INVOICE]) {
      router.get(
        `/accounting/invoices/${spec.type}/:id/warnings`,
        auth.required(),
        authz.middleware(),
        describeRoute({
          tags,
          summary: `The warnings of a draft ${spec.kind === 'sales' ? 'sales' : 'purchase'} invoice`,
          description:
            'What saving a draft only warns about, as ERPNext\'s pre-submit warning does (`pre_submit_validation`, accounts/utils.py): when Accounts Settings turn `previewMode` on and the invoice is a draft that is not a return, the credit limit of its customer counted with the grand total of this invoice. Each warning is `{ reason, message, metadata }` (`ACCOUNTING_CREDIT_LIMIT_EXCEEDED` with the customer, `outstanding` and `limit`). Empty when the setting is off, when the person holds the credit controller role, or when there is nothing to say. Approving the invoice refuses instead. Needs view on the invoice type and a right to read this invoice.',
          operationId: `${spec.type}Warnings`,
          responses: { '200': dataResponse(WarningsSchema), ...errors },
        }),
        apiValidator('param', InvoiceParams),
        async (context) => {
          const { id: invoiceId } = context.req.valid('param');
          const caller = callerOf(context);
          const registered = app.container
            .resolve(documentRegistryToken)
            .get(spec.type);
          if (!registered)
            throw new ApiError({
              status: 'NOT_FOUND',
              reason: 'TYPE_NOT_FOUND',
              domain: 'accounting',
              message: `The document type ${spec.type} is not registered.`,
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
              message: `You may not view ${spec.type}.`,
            });
          // Reading the invoice is the check of the person's record scope.
          await translate(() =>
            app.container
              .resolve(documentServiceToken)
              .get(caller, spec.type, invoiceId),
          );
          const connection = app.container
            .resolve(databaseManagerToken)
            .connection();
          const invoice = await storedInvoice(connection, spec, invoiceId);
          if (!invoice)
            throw new ApiError({
              status: 'NOT_FOUND',
              reason: 'RECORD_NOT_FOUND',
              domain: 'accounting',
              message: `The invoice ${invoiceId} does not exist.`,
            });
          const warnings: {
            reason: string;
            message: string;
            metadata?: Record<string, unknown>;
          }[] = [];
          const settings = await readSettings(connection);
          const customer =
            spec.kind === 'sales' ? text(invoice.customer) : null;
          if (
            settings.previewMode &&
            customer &&
            text(invoice.status) === 'draft' &&
            !flag(invoice.isReturn) &&
            !flag(invoice.isOpening)
          ) {
            const controller = await app.container
              .resolve(accountingServiceToken)
              .holdsRole(caller.userId, creditKey(settings.creditController));
            if (!controller) {
              const company = await readCompany(connection);
              const crossing = await creditCrossing(
                connection,
                customer,
                precisionOf(company.defaultCurrency),
                numberOf(invoice.baseGrandTotal),
              );
              if (crossing) {
                const error = creditLimitError(
                  text(invoice.customerName) ?? customer,
                  crossing,
                  await isShortEntry(connection),
                );
                warnings.push({
                  reason: error.reason,
                  message: error.message,
                  ...(error.metadata ? { metadata: { ...error.metadata } } : {}),
                });
              }
            }
          }
          // What the credit controller is told when the due date goes beyond the payment terms: others were refused when saving.
          const templateId = text(invoice.paymentTermsTemplate);
          if (
            templateId &&
            text(invoice.status) === 'draft' &&
            !flag(invoice.isReturn) &&
            !flag(invoice.isOpening) &&
            !flag(invoice.ignoreDefaultPaymentTermsTemplate) &&
            text(invoice.dueDate)
          ) {
            const template = await readTermsTemplate(connection, templateId);
            const basis =
              (spec.kind === 'purchase' ? dateText(invoice.billDate) : null) ??
              dateText(invoice.postingDate);
            const finding =
              template && basis
                ? dueDateFinding({
                    dueDate: dateText(invoice.dueDate) ?? basis,
                    basis,
                    templateRows: template.rows,
                  })
                : null;
            if (finding?.kind === 'beyondTerms')
              warnings.push({
                reason: `ACCOUNTING_${spec.prefix}_DUE_DATE_BEYOND_TERMS`,
                message: `Due date exceeds the allowed credit days by ${finding.days} day(s).`,
                metadata: {
                  allowedDate: finding.allowedDate,
                  daysOver: finding.days,
                },
              });
          }
          return context.json({ data: { warnings } });
        },
      );
    }

    router.get(
      '/accounting/controls',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'What the books are closed up to, and what the viewer may do about it',
        description:
          'For the date fields of the accounting forms: `frozenTillDate` (`accountsFrozenTillDate`, or null), whether the person holds the role allowed to write frozen entries (`mayWriteFrozen`) and whether they hold the credit controller role. To anyone who may view an invoice, a payment or a journal entry, or use the opening invoice tool; the answer is about the person asking, nothing else. Writing still checks on the server.',
        operationId: 'accountingControls',
        responses: { '200': dataResponse(ControlsSchema), ...errors },
      }),
      async (context) => {
        const caller = callerOf(context);
        const registry = app.container.resolve(documentRegistryToken);
        let allowed = await authzOf(context).can({
          resource: { type: 'settings', id: OPENING_ACCESS.id },
          action: 'create',
        });
        for (const type of CONTROLLED_TYPES) {
          if (allowed) break;
          const registered = registry.get(type);
          if (!registered) continue;
          const decision = await authzOf(context).authorize({
            resource: { type: 'composite', id: registered.compositeId },
            action: 'view',
          });
          allowed = decision.effect !== 'deny';
        }
        if (!allowed)
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: 'accounting',
            message: 'You may not view an accounting document.',
          });
        const connection = app.container
          .resolve(databaseManagerToken)
          .connection();
        const [company, settings] = await Promise.all([
          readCompany(connection),
          readSettings(connection),
        ]);
        const service = app.container.resolve(accountingServiceToken);
        const holds = async (role: string | null): Promise<boolean> =>
          role ? service.holdsRole(caller.userId, role) : false;
        return context.json({
          data: {
            frozenTillDate: company.accountsFrozenTillDate ?? null,
            mayWriteFrozen: await holds(company.roleAllowedForFrozenEntries),
            isCreditController: await holds(
              creditKey(settings.creditController),
            ),
          },
        });
      },
    );

    return router;
  });

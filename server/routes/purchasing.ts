import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  partyReach,
  reachedLines,
  reportParties,
} from '../documents/party-reach.js';
import { approvalServiceToken } from '../approval/service.js';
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
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { autoReconcileServiceToken } from '../accounting/auto-reconcile.js';
import { readCompany } from '../accounting/company.js';
import { getDatedExchangeRate } from '../accounting/fx.js';
import { todayOf } from '../accounting/invoice-build.js';
import {
  readParty,
  readPartyAccount,
  readPartyGroup,
} from '../accounting/invoice-store.js';
import { specOfType } from '../accounting/invoice-types.js';
import {
  availablePaymentSchedules,
  PAYMENT_REQUEST,
  paymentEntryOfRequest,
} from '../accounting/payment-request.js';
import {
  allocateEntries,
  INVOICE_TARGET_TYPES,
  PAYMENT_SOURCE_TYPES,
  reconciliationServiceToken,
  type OutstandingInvoice,
  type UnreconciledPayment,
} from '../accounting/reconciliation.js';
import { accountingReportServiceToken } from '../accounting/reports/service.js';
import { ReportError } from '../accounting/reports/shared.js';
import { readSettings } from '../accounting/settings.js';
import { getTaxTemplate, partyTaxCategory } from '../accounting/tax-rules.js';
import {
  linkedVouchers,
  UNRECONCILE_REFERENCE_TYPES,
  UNRECONCILE_TYPE,
} from '../accounting/unreconcile.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import {
  PURCHASE_ORDER,
  PURCHASE_RECEIPT,
} from '../purchasing/documents.js';
import { buyingLinePrices } from '../purchasing/list-price.js';
import { asSystemWrite } from '../documents/system-write.js';
import { DocumentError } from '../documents/values.js';
import { isBookRefusal } from '../features/book-refusals.js';
import { withoutHidden } from '../features/hidden.js';
import { featuresServiceToken } from '../features/service.js';
import {
  PURCHASING_RECONCILIATION,
  PURCHASING_REPORTS,
} from '../purchasing/access.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
  receiptCall,
} from '../shared/operation-receipt.js';
import { draftPaymentRequest } from './accounting-requests.js';
import { callerOf, translate } from './documents.js';

const tags = ['Purchasing'];
const DOMAIN = 'purchasing';
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const id = z.string().min(1).max(64);
const num = z.coerce.number().finite();
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '409': apiErrorResponse(409),
};
const anyData = z.record(z.string(), z.unknown());
const Draft = z.object({
  values: anyData,
  lines: z.record(z.string(), z.array(anyData)),
});

const flag = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((value) => value === true || value === 'true');
const list = z
  .union([z.string(), z.array(z.string())])
  .transform((value) =>
    (Array.isArray(value) ? value : [value])
      .flatMap((item) => item.split(','))
      .map((item) => item.trim())
      .filter(Boolean),
  )
  .pipe(z.array(z.string().max(64)).max(200));
const pageNumber = z.coerce.number().int().min(1).max(100_000);
const pageSize = z.coerce.number().int().min(1).max(1000);

/** The reconciliation tool's filters without the party type (always a supplier) and without any account or cost centre. */
const EntriesQuery = z
  .object({
    party: id,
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
const PaymentRow = z
  .object({
    referenceType: z.enum(PAYMENT_SOURCE_TYPES),
    referenceName: z.string(),
    referenceNumber: z.string().nullable(),
    referenceRow: z.string().nullable(),
    postingDate: z.string().nullable(),
    isAdvance: z.boolean(),
    amount: z.number(),
    currency: z.string().nullable().optional(),
    costCenter: z.string().nullable().optional(),
    remarks: z.string().nullable(),
  })
  .strict();
const InvoiceRow = z
  .object({
    invoiceType: z.enum(INVOICE_TARGET_TYPES),
    invoiceNumber: z.string(),
    invoiceLabel: z.string().nullable(),
    invoiceDate: z.string().nullable(),
    dueDate: z.string().nullable(),
    amount: z.number(),
    outstandingAmount: z.number(),
    currency: z.string().nullable().optional(),
    costCenter: z.string().nullable().optional(),
  })
  .strict();
const AllocateBody = z
  .object({
    payments: z.array(PaymentRow).max(500),
    invoices: z.array(InvoiceRow).max(500),
  })
  .strict();
const ReconcileBody = z
  .object({
    party: id,
    allocations: z
      .array(
        z
          .object({
            referenceType: z.enum(PAYMENT_SOURCE_TYPES),
            referenceName: id,
            referenceRow: id.nullable().optional(),
            invoiceType: z.enum(INVOICE_TARGET_TYPES),
            invoiceNumber: id,
            allocatedAmount: z.number().positive(),
            unreconciledAmount: z.number().nullable().optional(),
            debitOrCreditNotePostingDate: day.nullable().optional(),
          })
          .strict(),
      )
      .min(1)
      .max(500),
  })
  .strict();
const LinkedQuery = z.object({ voucherNo: id }).strict();
const UnreconcileBody = z
  .object({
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

const RequestBody = z
  .object({
    referenceName: id,
    schedules: z.array(id).max(200).optional(),
    modeOfPayment: id.optional(),
    recipient: z.string().max(255).optional(),
    muteEmail: z.boolean().optional(),
    phoneNumber: z.string().max(64).optional(),
  })
  .strict();
const RequestQuery = z
  .object({
    referenceName: id,
    schedules: z.string().max(2000).optional(),
    modeOfPayment: id.optional(),
    recipient: z.string().max(255).optional(),
    muteEmail: z.enum(['true', 'false']).optional(),
    phoneNumber: z.string().max(64).optional(),
  })
  .strict();

const TaxQuery = z
  .object({
    party: id,
    postingDate: day.optional(),
    taxCategory: z.string().max(64).optional(),
  })
  .strict();
const RateQuery = z
  .object({
    from: z.string().min(1).max(16),
    to: z.string().min(1).max(16),
    date: day.optional(),
  })
  .strict();

const AgingQuery = z
  .object({
    mode: z.enum(['detail', 'summary']).optional(),
    reportDate: day,
    ageingBasedOn: z
      .enum(['dueDate', 'postingDate', 'supplierInvoiceDate'])
      .optional(),
    ageAsOn: z.enum(['reportDate', 'today']).optional(),
    ranges: list
      .transform((values) => values.map(Number))
      .pipe(z.array(z.number().int().min(1).max(100_000)).max(10))
      .optional(),
    parties: list.optional(),
    supplierGroup: id.optional(),
    paymentTermsTemplate: id.optional(),
    page: pageNumber.optional(),
    slice: z
      .string()
      .regex(/^(notDue|\d{1,2})$/u)
      .transform((value): 'notDue' | number =>
        value === 'notDue' ? value : Number(value),
      )
      .optional(),
    groupBy: z.enum(['party']).optional(),
    limit: pageSize.optional(),
    showFuturePayments: flag.optional(),
    inPartyCurrency: flag.optional(),
  })
  .strict();
const LedgerQuery = z
  .object({
    from: day,
    to: day,
    parties: list.optional(),
    voucher: id.optional(),
    showCancelled: flag.optional(),
    showOpeningEntries: flag.optional(),
    cursor: z.string().max(2000).optional(),
    page: pageNumber.optional(),
    limit: pageSize.optional(),
  })
  .strict();

const clean = <T extends Record<string, unknown>>(value: T): T =>
  Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined),
  ) as T;

/** What a report or the tool names of the books: left out of every answer while Kế toán is off. */
export const BOOK_KEYS: ReadonlySet<string> = new Set([
  'account',
  'accountNumber',
  'accountName',
  'accountCurrency',
  'costCenter',
  'costCenterName',
  'against',
  'dimensions',
  'glBalance',
  'difference',
]);

export function withoutBooks<T>(value: T): T {
  if (Array.isArray(value)) return value.map(withoutBooks) as T;
  if (!value || typeof value !== 'object' || value instanceof Date)
    return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !BOOK_KEYS.has(key))
      .map(([key, item]) => [key, withoutBooks(item)]),
  ) as T;
}

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

const forbidden = (message: string) =>
  new ApiError({
    status: 'PERMISSION_DENIED',
    reason: 'ACTION_DENIED',
    domain: DOMAIN,
    message,
  });

/**
 * What Mua hàng needs of Kế toán's screens, under `/api/purchasing/…` so it stays open when Kế toán is switched off
 * (docs/design/mua-hang-fields/dot-0-nen.md 2.3). Each route calls the same service as its `/api/accounting/…` twin, takes a
 * supplier only, checks a permission of Mua hàng (or of the document type) and, while Kế toán is off, answers no account or
 * cost centre. The advances and the hold of a purchase invoice are in `payments.ts`. Mounting authenticates nothing: each
 * route installs `auth.required()` and its own check.
 */
export const purchasingRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const connection = (): DatabaseConnection =>
      app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);
    const closed = () => app.container.resolve(featuresServiceToken).closed();
    const booksOff = async () => (await closed()).has('accounting');
    /** The answer as it may leave: without the books while they are switched off. */
    const answer = async <T>(data: T): Promise<T> =>
      (await booksOff()) ? withoutBooks(data) : data;

    /** A refusal that names the books reads as one sentence about the setup while nobody can open them. */
    async function quietly<T>(work: () => Promise<T>): Promise<T> {
      return translate(async () => {
        try {
          return await work();
        } catch (caught) {
          const off = await closed();
          if (
            off.has('accounting') &&
            isBookRefusal('paymentEntry', caught, off.hiddenFields.paymentEntry)
          )
            throw new DocumentError(
              'PURCHASING_SETUP_INCOMPLETE',
              'The setup of Mua hàng is not complete.',
            );
          throw caught;
        }
      });
    }

    const need = async (
      context: Context,
      item: typeof PURCHASING_REPORTS | typeof PURCHASING_RECONCILIATION,
      action: 'view' | 'reconcile' | 'unreconcile',
    ): Promise<void> => {
      if (
        !(await authzOf(context).can({
          resource: { type: 'settings', id: item.id },
          action,
        }))
      )
        throw forbidden(`Needs ${item.id} ${action}.`);
    };

    const mayType = async (
      context: Context,
      typeKey: string,
      action: 'view' | 'create',
    ): Promise<void> => {
      const type = app.container.resolve(documentRegistryToken).get(typeKey);
      if (
        !type ||
        (await documents().roleScope(callerOf(context), type, action)) === false
      )
        throw forbidden(`You may not ${action} ${typeKey}.`);
    };

    /** The supplier's payable account: its own, its group's, the company's default. */
    const payableAccountOf = async (party: string): Promise<string> => {
      const spec = specOfType('purchaseInvoice')!;
      const tx = connection();
      const row = await readParty(tx, spec, party);
      if (!row)
        throw new ApiError({
          status: 'INVALID_ARGUMENT',
          reason: 'ACCOUNTING_TAX_PARTY_NOT_FOUND',
          domain: DOMAIN,
          message: 'The supplier does not exist.',
          fieldViolations: [
            { field: 'party', description: 'No such supplier.' },
          ],
        });
      const account =
        (await readPartyAccount(tx, spec, party)) ??
        (row.groupId
          ? (await readPartyGroup(tx, spec, row.groupId))?.account
          : undefined) ??
        (await readCompany(tx)).defaultPayableAccount;
      if (!account)
        await translate(() =>
          Promise.reject(
            new DocumentError(
              'PURCHASING_SETUP_INCOMPLETE',
              'The setup of Mua hàng is not complete.',
            ),
          ),
        );
      return account as string;
    };

    /** A payment of a supplier, for the unreconcile: any other voucher behaves as one that does not exist. */
    const supplierPayment = async (voucherNo: string): Promise<void> => {
      const row = await connection()
        .query.selectFrom('paymentEntries')
        .select(['partyType'])
        .where('id', '=', voucherNo)
        .executeTakeFirst<{ partyType: string | null }>();
      if (row?.partyType !== 'supplier')
        throw new ApiError({
          status: 'NOT_FOUND',
          reason: 'RECORD_NOT_FOUND',
          domain: DOMAIN,
          message: 'No such supplier payment.',
        });
    };

    // ------------------------------------------------------------------------------------------------ what the forms read

    router.get(
      '/purchasing/linePrices',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The buying rates the save would put on new lines',
        description:
          'For each `item:unit` pair of `lines` (comma-separated, at most 200; the unit may be left empty for the unit the item is bought in): the price of the document’s price list, else the supplier’s, else the default, else the last buying price when Buying Settings fill it, read as the save of an order or a receipt reads it (a purchase invoice asks the same while it is written). Needs view or create on the document of `type`; without sight of its cost the answer is empty.',
        operationId: 'getPurchasingLinePrices',
        responses: {
          '200': dataResponse(
            z.record(
              z.string(),
              z.object({ rate: z.number(), listed: z.boolean() }),
            ),
          ),
          ...errors,
        },
      }),
      apiValidator(
        'query',
        z.object({
          type: z.enum(['order', 'invoice', 'receipt']),
          supplier: z.string().min(1).max(64),
          priceList: z.string().min(1).max(64).optional(),
          currency: z.string().max(8).optional(),
          conversionRate: z.coerce.number().positive().optional(),
          lines: z.string().max(14000),
        }),
      ),
      async (context) => {
        const query = context.req.valid('query');
        const caller = callerOf(context);
        const data = await translate(async () => {
          const type = app.container
            .resolve(documentRegistryToken)
            .get(
              { order: PURCHASE_ORDER, receipt: PURCHASE_RECEIPT, invoice: 'purchaseInvoice' }[
                query.type
              ],
            );
          if (
            !type ||
            ((await documents().roleScope(caller, type, 'view')) === false &&
              (await documents().roleScope(caller, type, 'create')) === false)
          )
            throw forbidden('You may not read purchase prices.');
          const level = (await documents().groupLevels(caller, type)).get(
            'cost',
          );
          if (
            level === 'hidden' ||
            (level === undefined &&
              !(await documents().seesMoney(caller, 'cost')))
          )
            return {};
          return buyingLinePrices(connection(), {
            supplier: query.supplier,
            priceList: query.priceList,
            currency: query.currency,
            conversionRate: query.conversionRate,
            lines: query.lines
              .split(',')
              .filter(Boolean)
              .slice(0, 200)
              .map((pair) => {
                const [item = '', uom = ''] = pair.split(':');
                return { item, uom };
              }),
          });
        });
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/formSettings',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'What the purchase forms read of the settings and the company',
        description:
          'The rounding method, the two discount switches, whether a stale exchange rate is allowed, the company currency and, while Kế toán is on, its default payable account, and whether a new purchase invoice is submitted or confirmed. Needs a signed-in person.',
        operationId: 'getPurchasingFormSettings',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      async (context) => {
        const tx = connection();
        const settings = await readSettings(tx);
        const company = await readCompany(tx);
        const off = await booksOff();
        const submitLabel = await app.container
          .resolve(approvalServiceToken)
          .submitLabel('purchaseInvoice');
        return context.json({
          data: {
            // What the head button of a new purchase invoice reads: "Gửi duyệt" while a flow takes it.
            submitLabel,
            settings: {
              roundingMethod: settings.roundingMethod,
              allowStale: settings.allowStale,
              enableDiscountsAndMargin: settings.enableDiscountsAndMargin,
              addTaxesFromItemTaxTemplate: settings.addTaxesFromItemTaxTemplate,
              enableDiscountAccounting:
                !off && settings.enableDiscountAccounting,
            },
            company: {
              defaultCurrency: company.defaultCurrency,
              defaultWarehouse: company.defaultWarehouse,
              // With Kế toán on the form shows the payable account and needs it filled, as ERPNext fills `credit_to` for a
              // Purchase User; off, the form has no such field and the answer names no account.
              ...(off
                ? {}
                : { defaultPayableAccount: company.defaultPayableAccount }),
            },
          },
        });
      },
    );

    router.get(
      '/purchasing/exchangeRate',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The buying exchange rate of a day',
        description:
          'As `GET /api/accounting/exchangeRate` with the buying side: the rate of the pair on `date` (today when left out), 0 when none is found. `rateDate` is the day of the rate used (null with no rate). Needs a signed-in person.',
        operationId: 'getPurchasingExchangeRate',
        responses: {
          '200': dataResponse(
            z.object({ rate: z.number(), rateDate: z.string().nullable() }),
          ),
          ...errors,
        },
      }),
      apiValidator('query', RateQuery),
      async (context) => {
        const query = context.req.valid('query');
        const found = await translate(() =>
          getDatedExchangeRate(
            connection(),
            query.from,
            query.to,
            query.date ?? todayOf(),
            'forBuying',
          ),
        );
        return context.json({ data: found });
      },
    );

    router.get(
      '/purchasing/taxTemplate',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The purchase tax template a tax rule picks for a supplier',
        description:
          'As `GET /api/accounting/taxTemplate` for a supplier. Needs view on the purchase invoice.',
        operationId: 'getPurchasingTaxTemplate',
        responses: {
          '200': dataResponse(
            z.object({
              taxesAndCharges: z.string().nullable(),
              taxCategory: z.string().nullable(),
              rule: z.string().nullable(),
              keysMatched: z.number(),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('query', TaxQuery),
      async (context) => {
        await mayType(context, 'purchaseInvoice', 'view');
        const query = context.req.valid('query');
        const party = await partyTaxCategory(
          connection(),
          'purchase',
          query.party,
        );
        if (!party.found)
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'ACCOUNTING_TAX_PARTY_NOT_FOUND',
            domain: DOMAIN,
            message: 'The supplier does not exist.',
            fieldViolations: [
              { field: 'party', description: 'No such supplier.' },
            ],
          });
        const taxCategory =
          query.taxCategory === undefined
            ? party.taxCategory
            : query.taxCategory || null;
        const choice = await getTaxTemplate(connection(), {
          type: 'purchase',
          party: query.party,
          partyGroup: party.group,
          taxCategory,
          postingDate: query.postingDate ?? null,
        });
        return context.json({
          data: {
            taxesAndCharges: choice.template,
            taxCategory,
            rule: choice.rule,
            keysMatched: choice.keysMatched,
          },
        });
      },
    );

    // ---------------------------------------------------------------------------------------------------- payment requests

    const requestOf = (body: {
      referenceName: string;
      schedules: readonly string[];
      modeOfPayment?: string | undefined;
      recipient?: string | undefined;
      muteEmail?: boolean;
      phoneNumber?: string | undefined;
    }) =>
      draftPaymentRequest(app, {
        ...body,
        referenceDoctype: 'purchaseInvoice',
      });

    /** A draft made for the form, without what a switched-off part hides from its type. */
    const shownDraft = async <
      T extends {
        values: Record<string, unknown>;
        lines: Record<string, unknown>;
      },
    >(
      typeKey: string,
      made: T,
    ): Promise<T> => {
      const hidden = (await closed()).hiddenFields[typeKey];
      const { lines, ...values } = withoutHidden(hidden, {
        ...made.values,
        lines: made.lines,
      });
      return { ...made, values, lines };
    };

    router.get(
      '/purchasing/paymentRequests/fromInvoice',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The values of a payment request for a purchase invoice',
        description:
          'As `GET /api/accounting/paymentRequests/fromInvoice`, for a purchase invoice. Needs create on the payment request.',
        operationId: 'getPurchasingPaymentRequestFromInvoice',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', RequestQuery),
      async (context) => {
        await mayType(context, PAYMENT_REQUEST, 'create');
        const query = context.req.valid('query');
        const made = await quietly(() =>
          requestOf({
            referenceName: query.referenceName,
            schedules: (query.schedules ?? '')
              .split(',')
              .map((value) => value.trim())
              .filter(Boolean),
            modeOfPayment: query.modeOfPayment,
            recipient: query.recipient,
            muteEmail: query.muteEmail === 'true',
            phoneNumber: query.phoneNumber,
          }),
        );
        return context.json({ data: await shownDraft(PAYMENT_REQUEST, made) });
      },
    );

    router.post(
      '/purchasing/paymentRequests/fromInvoice',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Make a draft payment request for a purchase invoice',
        description:
          'As `POST /api/accounting/paymentRequests/fromInvoice`, for a purchase invoice. Needs create on the payment request.' +
          RECEIPT_NOTE,
        operationId: 'createPurchasingPaymentRequestFromInvoice',
        responses: {
          '201': dataResponse(
            z.object({ id: z.string(), existing: z.boolean() }).passthrough(),
          ),
          ...errors,
        },
      }),
      apiValidator('json', RequestBody),
      async (context) => {
        await mayType(context, PAYMENT_REQUEST, 'create');
        const body = context.req.valid('json');
        const made = await quietly(() =>
          requestOf({ ...body, schedules: body.schedules ?? [] }),
        );
        if (made.draft)
          return context.json(
            { data: { id: made.draft, existing: true } },
            201,
          );
        // The draft names what the books fill in; the write may not, and the rules fill it again.
        const draft = await shownDraft(PAYMENT_REQUEST, made);
        const caller = callerOf(context);
        const receipt = operationReceipt(context, app.appName, caller.userId);
        const created = await quietly(() =>
          documents().create(
            caller,
            PAYMENT_REQUEST,
            {
              values: draft.values,
              lines: Object.fromEntries(
                Object.entries(draft.lines).map(([key, rows]) => [
                  key,
                  rows.map((values) => ({ values })),
                ]),
              ),
            },
            undefined,
            undefined,
            receiptCall(receipt, {
              operation: `purchasing.paymentRequest.fromInvoice:${body.referenceName}`,
              input: body,
              authorize: () => mayType(context, PAYMENT_REQUEST, 'create'),
            }),
          ),
        );
        markReplayed(context, receipt);
        const hidden = (await closed()).hiddenFields[PAYMENT_REQUEST];
        return context.json(
          { data: { ...withoutHidden(hidden, created), existing: false } },
          201,
        );
      },
    );

    router.get(
      '/purchasing/paymentRequests/availableSchedules',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The schedule rows of a purchase invoice not requested yet',
        description:
          'As `GET /api/accounting/paymentRequests/availableSchedules`, for a purchase invoice. Needs create on the payment request.',
        operationId: 'listPurchasingPaymentRequestAvailableSchedules',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', z.object({ referenceName: id }).strict()),
      async (context) => {
        await mayType(context, PAYMENT_REQUEST, 'create');
        const { referenceName } = context.req.valid('query');
        const items = await quietly(() =>
          availablePaymentSchedules(
            connection(),
            'purchaseInvoice',
            referenceName,
          ),
        );
        const settings = await readSettings(connection());
        return context.json({
          data: {
            items,
            askWhich: settings.fetchPaymentScheduleInPaymentRequest,
            saveAsDraft: settings.createPrInDraftStatus,
          },
        });
      },
    );

    router.get(
      '/purchasing/paymentRequests/:id/paymentEntry',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The values of a payment for a purchase payment request',
        description:
          'As `GET /api/accounting/paymentRequests/:id/paymentEntry`, for a request of a purchase invoice (any other is 404). Needs create on the payment entry.',
        operationId: 'getPurchasingPaymentRequestPaymentEntry',
        responses: { '200': dataResponse(Draft), ...errors },
      }),
      apiValidator('param', z.object({ id }).strict()),
      async (context) => {
        await mayType(context, 'paymentEntry', 'create');
        const requestId = context.req.valid('param').id;
        const row = await connection()
          .query.selectFrom('paymentRequests')
          .select(['referenceDoctype'])
          .where('id', '=', requestId)
          .executeTakeFirst<{ referenceDoctype: string | null }>();
        if (row?.referenceDoctype !== 'purchaseInvoice')
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'RECORD_NOT_FOUND',
            domain: DOMAIN,
            message: 'No such payment request.',
          });
        const made = await quietly(() =>
          paymentEntryOfRequest(connection(), requestId),
        );
        return context.json({
          data: await shownDraft('paymentEntry', made),
        });
      },
    );

    // ------------------------------------------------------------------------------------------------------ reconciliation

    const service = () => app.container.resolve(reconciliationServiceToken);

    router.get(
      '/purchasing/reconciliation/entries',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Unreconciled payments and unpaid invoices of a supplier',
        description:
          "As `GET /api/accounting/reconciliation/entries` for a supplier, on the supplier's own payable account. Needs `purchasing.reconciliation` reconcile.",
        operationId: 'listPurchasingUnreconciledEntries',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', EntriesQuery),
      async (context) => {
        await need(context, PURCHASING_RECONCILIATION, 'reconcile');
        const query = context.req.valid('query');
        const receivablePayableAccount = await payableAccountOf(query.party);
        const data = await quietly(() =>
          service().unreconciled({
            ...query,
            partyType: 'supplier',
            receivablePayableAccount,
          }),
        );
        return context.json({ data: await answer(data) });
      },
    );

    router.post(
      '/purchasing/reconciliation/allocate',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Pair supplier payments with purchase invoices',
        description:
          'As `POST /api/accounting/reconciliation/allocate`; nothing is written. Needs `purchasing.reconciliation` reconcile.',
        operationId: 'allocatePurchasingUnreconciledEntries',
        responses: { '200': dataResponse(z.array(anyData)), ...errors },
      }),
      apiValidator('json', AllocateBody),
      async (context) => {
        await need(context, PURCHASING_RECONCILIATION, 'reconcile');
        const body = context.req.valid('json');
        const data = allocateEntries(
          body.payments as UnreconciledPayment[],
          body.invoices as OutstandingInvoice[],
        );
        return context.json({ data: await answer(data) });
      },
    );

    router.post(
      '/purchasing/reconciliation/reconcile',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Reconcile supplier payments with purchase invoices',
        description:
          'As `POST /api/accounting/reconciliation/reconcile` for a supplier; the debit note of a returned purchase is made by the server. Needs `purchasing.reconciliation` reconcile.' +
          RECEIPT_NOTE,
        operationId: 'reconcilePurchasingEntries',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', ReconcileBody),
      async (context) => {
        await need(context, PURCHASING_RECONCILIATION, 'reconcile');
        const body = context.req.valid('json');
        const input = {
          ...body,
          partyType: 'supplier' as const,
          receivablePayableAccount: await payableAccountOf(body.party),
        };
        await quietly(() =>
          app.container
            .resolve(autoReconcileServiceToken)
            .assertNoJobFor(input),
        );
        const caller = callerOf(context);
        const receipt = operationReceipt(context, app.appName, caller.userId);
        const data = await quietly(() =>
          asSystemWrite(['journalEntry'], () =>
            service().reconcile(
              caller,
              input,
              receiptCall(receipt, {
                operation: 'purchasing.reconciliation.reconcile',
                input: body,
                authorize: () =>
                  need(context, PURCHASING_RECONCILIATION, 'reconcile'),
              }),
            ),
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data: await answer(data) });
      },
    );

    router.get(
      '/purchasing/unreconcile/linked',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The purchase invoices a supplier payment has paid',
        description:
          'As `GET /api/accounting/unreconcile/linked`, for a supplier payment. Needs `purchasing.reconciliation` unreconcile.',
        operationId: 'listPurchasingLinkedVouchers',
        responses: { '200': dataResponse(z.array(anyData)), ...errors },
      }),
      apiValidator('query', LinkedQuery),
      async (context) => {
        await need(context, PURCHASING_RECONCILIATION, 'unreconcile');
        const { voucherNo } = context.req.valid('query');
        await supplierPayment(voucherNo);
        const data = await linkedVouchers(
          connection(),
          'paymentEntry',
          voucherNo,
        );
        return context.json({ data: await answer(data) });
      },
    );

    router.post(
      '/purchasing/unreconcile',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Unreconcile a supplier payment from purchase invoices',
        description:
          'As `POST /api/accounting/unreconcile`, for a supplier payment. Needs `purchasing.reconciliation` unreconcile.' +
          RECEIPT_NOTE,
        operationId: 'unreconcilePurchasingPayment',
        responses: {
          '201': dataResponse(
            z.object({ id: z.string(), number: z.string().nullable() }),
          ),
          ...errors,
        },
      }),
      apiValidator('json', UnreconcileBody),
      async (context) => {
        await need(context, PURCHASING_RECONCILIATION, 'unreconcile');
        const body = context.req.valid('json');
        await supplierPayment(body.voucherNo);
        const caller = callerOf(context);
        const receipt = operationReceipt(context, app.appName, caller.userId);
        const data = await asSystemWrite([UNRECONCILE_TYPE], async () => {
          const made = await quietly(() =>
            documents().create(
              caller,
              UNRECONCILE_TYPE,
              {
                values: {
                  voucherType: 'paymentEntry',
                  voucherNo: body.voucherNo,
                },
                lines: {
                  allocations: body.allocations.map((row) => ({ values: row })),
                },
              },
              undefined,
              undefined,
              receiptCall(receipt, {
                operation: 'purchasing.unreconcile.create',
                input: body,
                authorize: () =>
                  need(context, PURCHASING_RECONCILIATION, 'unreconcile'),
              }),
            ),
          );
          try {
            await quietly(() =>
              documents().transition(
                caller,
                UNRECONCILE_TYPE,
                String(made.id),
                'submit',
              ),
            );
          } catch (error) {
            // A draft nobody can approve is noise in the list.
            await documents()
              .remove(caller, UNRECONCILE_TYPE, String(made.id))
              .catch(() => undefined);
            throw error;
          }
          return {
            id: String(made.id),
            number:
              typeof made.number === 'string' && made.number
                ? made.number
                : null,
          };
        });
        markReplayed(context, receipt);
        return context.json({ data }, 201);
      },
    );

    // ------------------------------------------------------------------------------------------------------------- reports

    async function report<T>(work: () => Promise<T>): Promise<T> {
      try {
        return await work();
      } catch (caught) {
        if (caught instanceof ReportError)
          throw new ApiError({
            status: caught.status === 404 ? 'NOT_FOUND' : 'INVALID_ARGUMENT',
            reason: caught.reason,
            domain: DOMAIN,
            message: caught.message,
          });
        throw caught;
      }
    }
    const reports = () => app.container.resolve(accountingReportServiceToken);
    /** Whose debts the person reads: the report is run for those suppliers and lists their documents in scope. */
    const reachOf = (context: Context) =>
      partyReach(
        app.container.resolve(databaseManagerToken).connection(),
        app.container.resolve(documentServiceToken),
        callerOf(context),
        'supplier',
      );

    router.get(
      '/purchasing/reports/aging',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Supplier debt by age',
        description:
          'The payable side of the accounting aging report (`mode` detail or summary). Needs `purchasing.reports` view.',
        operationId: 'getPurchasingAging',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', AgingQuery),
      async (context) => {
        await need(context, PURCHASING_REPORTS, 'view');
        const { mode, page, slice, groupBy, limit, ...query } =
          context.req.valid('query');
        const reach = await reachOf(context);
        const parties = reportParties(reach, query.parties);
        const filters = clean({
          ...query,
          parties: parties ? [...parties] : undefined,
          accountType: 'payable' as const,
        });
        const paging = clean({ page, slice, groupBy, limit });
        const data = await report<unknown>(() =>
          mode === 'summary'
            ? reports().agingSummary(filters, paging)
            : reports().agingDetail(filters, paging),
        );
        return context.json({
          data: await answer(
            mode === 'summary' ? data : reachedLines(reach, data),
          ),
        });
      },
    );

    router.get(
      '/purchasing/reports/supplierLedger',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The ledger of each supplier',
        description:
          'The supplier side of the accounting party ledger, grouped by supplier. Needs `purchasing.reports` view.',
        operationId: 'getPurchasingSupplierLedger',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', LedgerQuery),
      async (context) => {
        await need(context, PURCHASING_REPORTS, 'view');
        const { cursor, page, limit, ...query } = context.req.valid('query');
        const reach = await reachOf(context);
        const parties = reportParties(reach, query.parties);
        const data = await report(() =>
          reports().partyLedger(
            clean({
              ...query,
              parties: parties ? [...parties] : undefined,
              partyType: 'supplier' as const,
            }),
            { cursor, page, limit },
          ),
        );
        return context.json({
          data: await answer(reachedLines(reach, data)),
        });
      },
    );

    router.get(
      '/purchasing/accounts/:id',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The name of an account a purchase invoice carries',
        description:
          'The number, name and tax rate of one account, for someone who reads purchase invoices and has no access to the chart of accounts. Needs view on the purchase invoice; not found while Kế toán is off.',
        operationId: 'getPurchasingAccount',
        responses: {
          '200': dataResponse(
            z.object({
              id: z.string(),
              name: z.string(),
              accountNumber: z.string().nullable(),
              taxRate: z.number().nullable(),
            }),
          ),
          ...errors,
        },
      }),
      async (context) => {
        await mayType(context, 'purchaseInvoice', 'view');
        const row = (await booksOff())
          ? undefined
          : await connection()
              .query.selectFrom('accounts')
              .select(['id', 'name', 'accountNumber', 'taxRate'])
              .where('id', '=', context.req.param('id'))
              .executeTakeFirst<Record<string, unknown>>();
        if (!row)
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'RECORD_NOT_FOUND',
            domain: DOMAIN,
            message: 'No such account.',
          });
        return context.json({
          data: {
            id: String(row.id),
            name: String(row.name),
            accountNumber: (row.accountNumber as string | null) ?? null,
            taxRate:
              row.taxRate === null || row.taxRate === undefined
                ? null
                : Number(row.taxRate),
          },
        });
      },
    );

    return router;
  });

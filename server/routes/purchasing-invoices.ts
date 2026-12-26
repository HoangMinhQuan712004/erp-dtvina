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
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import { Hono } from 'hono';
import { z } from 'zod';

import {
  OPENING_BACKGROUND_FROM,
  openingInvoiceServiceToken,
} from '../accounting/opening-invoices.js';
import { postingServiceToken } from '../accounting/posting.js';
import {
  markReplayed,
  operationReceipt,
  receiptCall,
} from '../shared/operation-receipt.js';
import { documentRegistryToken } from '../documents/registry.js';
import {
  documentServiceToken,
  type DocumentCaller,
} from '../documents/service.js';
import { asSystemWrite } from '../documents/system-write.js';
import { DocumentError } from '../documents/values.js';
import { readCompany } from '../accounting/company.js';
import {
  readPartyAccount,
  readPartyGroup,
} from '../accounting/invoice-store.js';
import { specOfType } from '../accounting/invoice-types.js';
import { advanceEntries } from '../accounting/payments.js';
import { dateText, flag, text } from '../accounting/records.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import { PURCHASING_SETTINGS } from '../purchasing/access.js';
import { planCash } from '../purchasing/cash-rule.js';
import { purchasingDeps } from '../purchasing/deps.js';
import {
  awaitMissing,
  createAdjustment,
  createArrivalReceipt,
} from '../purchasing/invoice-commands.js';
import {
  goodsOnTheirWay,
  invoiceGoods,
  invoiceSources,
  orderSources,
} from '../purchasing/invoice-views.js';
import { lostVatOf } from '../purchasing/returns.js';
import { paySources } from '../purchasing/pay.js';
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
const Data = z.record(z.string(), z.unknown());
const Adjustment = z
  .object({
    billNo: z.string().max(140).nullable().optional(),
    billDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/u)
      .nullable()
      .optional(),
    postingDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/u)
      .optional(),
  })
  .strict();

const INVOICE = 'purchaseInvoice';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
/** What a person says of one supplier invoice still unpaid on the day the software starts being used. */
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
            supplierInvoiceDate: day.nullish(),
          })
          .strict(),
      )
      .min(1)
      // Longer lists are a run in the background, which the accounting tool follows.
      .max(OPENING_BACKGROUND_FROM - 1),
  })
  .strict();

/** Rolls a preview's transaction back. */
class Preview extends Error {}

/** What the screens of the purchase invoice read and do beyond the document routes. Each answers to the caller's roles. */
export const purchasingInvoiceRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const database = () =>
      app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);
    const posting = () => app.container.resolve(postingServiceToken);
    const deps = purchasingDeps(app.container);

    router.use('/purchasing/invoices/*', auth.required(), authz.middleware());
    router.use(
      '/purchasing/supplierAdvances',
      auth.required(),
      authz.middleware(),
    );
    router.use(
      '/purchasing/goodsInTransit',
      auth.required(),
      authz.middleware(),
    );
    router.use('/purchasing/openingDebts', auth.required(), authz.middleware());

    /** The record as the caller may see it; prices are theirs only when the total is. */
    const seen = async (caller: DocumentCaller, id: string) => {
      const record = await documents().get(caller, INVOICE, id);
      return { record, prices: record.grandTotal !== undefined };
    };
    const mayAct = async (
      caller: DocumentCaller,
      type: string,
      id: string,
      action: string,
    ) => {
      const found = app.container.resolve(documentRegistryToken).get(type);
      if (!found || !(await documents().canAct(caller, found, id, action)))
        throw new DocumentError('ACTION_DENIED', 'You may not do this.');
    };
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

    /** Whether the caller sees the prices of documents of `type`; asked on one the scope holds. */
    const seesPrices = async (
      caller: DocumentCaller,
      type: string,
      ids: Iterable<string>,
    ): Promise<boolean> => {
      const [id] = ids;
      if (!id) return false;
      const record = await documents().get(caller, type, id);
      return record.grandTotal !== undefined;
    };
    const unpriced = <T extends { lines: readonly { rate: number }[] }>(
      one: T,
      prices: boolean,
    ) =>
      prices
        ? one
        : {
            ...one,
            discountAmount: 0,
            additionalDiscountPercentage: 0,
            lines: one.lines.map(
              ({
                rate: _rate,
                priceListRate: _list,
                discountPercentage: _percent,
                discountAmount: _amount,
                ...line
              }: (typeof one.lines)[number] & {
                priceListRate?: number;
                discountPercentage?: number;
                discountAmount?: number;
              }) => line,
            ),
          };

    /** What the draft's "Trả tiền luôn" in cash loses (the rule from 5 million); null when nothing. */
    const paidNowLoss = async (connection: DatabaseConnection, id: string) => {
      const invoice = await connection.query
        .selectFrom('purchaseInvoices')
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst<Record<string, unknown>>();
      if (!invoice || invoice.status !== 'draft' || !flag(invoice.isPaid))
        return null;
      const supplier = String(invoice.supplier);
      const [found] = await planCash(connection, supplier, [id], {
        approving: [id],
      });
      const losses = (found?.losses ?? []).filter((one) => !one.paymentId);
      if (!losses.length) return null;
      const places = precisionOf(
        (await readCompany(connection)).defaultCurrency,
      );
      const day = dateText(invoice.billDate) ?? dateText(invoice.postingDate);
      return {
        lostVat: roundTo(
          losses.reduce((sum, one) => sum + one.lostVat, 0),
          places,
        ),
        disallowed: roundTo(
          losses.reduce((sum, one) => sum + one.amount, 0),
          places,
        ),
        paid: numberOf(invoice.paidAmount),
        supplier: text(invoice.supplierName) ?? '',
        date: day ?? '',
      };
    };


    router.get(
      '/purchasing/supplierAdvances',
      describeRoute({
        tags,
        summary: 'What was paid to a supplier ahead, before the invoice is saved',
        description:
          'The same rows as `GET /api/purchasing/invoices/{id}/advances`, for an invoice not saved yet: the approved payments to `supplier` with an unallocated amount, and those that name one of `orders`. Empty when the caller may not see prices. Needs view on the purchase invoice.',
        operationId: 'listPurchasingSupplierAdvances',
        responses: { '200': dataResponse(z.array(Data)), ...errors },
      }),
      apiValidator(
        'query',
        z.object({
          supplier: z.string().min(1).max(64),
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
          await documents().assertCanView(caller, INVOICE);
          const spec = specOfType(INVOICE);
          const type = documents().type(INVOICE);
          if (
            !spec ||
            (await documents().groupLevels(caller, type)).get('price') ===
              'hidden'
          )
            return [];
          // Reading the supplier is the check of the person's record scope.
          await documents().get(caller, 'supplier', query.supplier);
          const connection = database();
          const company = await readCompany(connection);
          const supplier = await connection.query
            .selectFrom('suppliers')
            .select(['supplierGroup'])
            .where('id', '=', query.supplier)
            .executeTakeFirst<Record<string, unknown>>();
          const groupId = text(supplier?.supplierGroup);
          const account =
            (await readPartyAccount(connection, spec, query.supplier)) ??
            (groupId
              ? (await readPartyGroup(connection, spec, groupId))?.account
              : null) ??
            company.defaultPayableAccount;
          if (!account) return [];
          return advanceEntries(connection, spec, query.supplier, account, {
            currency: company.defaultCurrency,
            orders: query.orders,
          });
        });
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/invoices/billCheck',
      describeRoute({
        tags,
        summary:
          'Whether a supplier’s invoice number is already on another invoice',
        description:
          'Looks among the supplier’s draft and approved invoices (returns aside) for the same number, whatever its case or surrounding spaces. A warning for the form: nothing is refused. Needs view on the purchase invoice; the other invoice’s id and number are given only when the caller’s scope holds it.',
        operationId: 'checkPurchaseInvoiceBillNo',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator(
        'query',
        z.object({
          supplier: z.string().min(1).max(64),
          billNo: z.string().max(140),
          except: z.string().max(64).optional(),
        }),
      ),
      async (context) => {
        const caller = callerOf(context);
        const { supplier, billNo, except } = context.req.valid('query');
        const data = await translate(async () => {
          await documents().assertCanView(caller, INVOICE);
          const wanted = billNo.trim().toLowerCase();
          if (!wanted) return { duplicate: null };
          // The supplier's own invoices are few (index on `supplier`), so the numbers are compared here: the database's
          // `lower` does not fold Vietnamese letters on every dialect.
          const rows = await database()
            .query.selectFrom('purchaseInvoices')
            .select(['id', 'number', 'billNo', 'status', 'isReturn'])
            .where('supplier', '=', supplier)
            .where('billNo', 'is not', null)
            .execute<Record<string, unknown>>();
          const same = rows.filter(
            (row) =>
              String(row.id) !== except &&
              row.status !== 'cancelled' &&
              !flag(row.isReturn) &&
              String(row.billNo).trim().toLowerCase() === wanted,
          );
          if (!same.length) return { duplicate: null };
          const open = await visible(
            caller,
            INVOICE,
            same.map((row) => String(row.id)),
          );
          const shown = same.find((row) => open.has(String(row.id)));
          return {
            duplicate: shown
              ? { id: String(shown.id), number: text(shown.number) ?? '' }
              : {},
          };
        });
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/invoices/paymentSources',
      describeRoute({
        tags,
        summary: 'Where money for an invoice paid at once can come from',
        description:
          'Cash and the company’s bank accounts by name. Needs view on the purchase invoice.',
        operationId: 'listPurchaseInvoicePaymentSources',
        responses: { '200': dataResponse(z.array(Data)), ...errors },
      }),
      async (context) => {
        const caller = callerOf(context);
        const data = await translate(async () => {
          await documents().assertCanView(caller, INVOICE);
          const connection = database();
          return paySources(
            connection,
            (await readCompany(connection)).defaultCurrency,
          );
        });
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/invoices/sources',
      describeRoute({
        tags,
        summary: 'What a supplier delivered or was ordered and no invoice took',
        description:
          'Approved receipts and order lines of `supplier` with what is left to invoice. Needs view on the purchase invoice; each receipt and order only within the caller’s view of it.',
        operationId: 'listPurchaseInvoiceSources',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('query', z.object({ supplier: z.string().min(1).max(64) })),
      async (context) => {
        const caller = callerOf(context);
        const { supplier } = context.req.valid('query');
        const data = await translate(async () => {
          await documents().assertCanView(caller, INVOICE);
          const connection = database();
          const receipts = await invoiceSources(connection, supplier);
          const orders = await orderSources(connection, supplier);
          const mayReceipts = await visible(
            caller,
            'purchaseReceipt',
            receipts.map((one) => one.id),
          ).catch(() => new Set<string>());
          const mayOrders = await visible(
            caller,
            'purchaseOrder',
            orders.map((one) => one.id),
          ).catch(() => new Set<string>());
          const receiptPrices = await seesPrices(
            caller,
            'purchaseReceipt',
            mayReceipts,
          );
          const orderPrices = await seesPrices(
            caller,
            'purchaseOrder',
            mayOrders,
          );
          return {
            receipts: receipts
              .filter((one) => mayReceipts.has(one.id) && one.lines.length)
              .map((one) => unpriced(one, receiptPrices)),
            orders: orders
              .filter((one) => mayOrders.has(one.id) && one.lines.length)
              .map((one) => unpriced(one, orderPrices)),
          };
        });
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/invoices/:id/goods',
      describeRoute({
        tags,
        summary: 'What each row of an invoice was ordered at and received',
        description:
          'Ordered price and difference, received and missing quantity, and what each way of handling the missing part leaves owed. Needs view on the invoice; amounts need its price group.',
        operationId: 'getPurchaseInvoiceGoods',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('param', Params),
      async (context) => {
        const caller = callerOf(context);
        const { id } = context.req.valid('param');
        const data = await translate(async () => {
          const { prices } = await seen(caller, id);
          const goods = await invoiceGoods(database(), deps, id, prices);
          const orders = new Set(
            goods?.lines.flatMap((line) => line.order?.id ?? []),
          );
          const cashLoss =
            goods && prices ? await paidNowLoss(database(), id) : null;
          if (goods && cashLoss) Object.assign(goods, { cashLoss });
          // The deductible tax its cash payments made a cost, as returns and reports count it.
          const vatLost =
            goods && prices ? await lostVatOf(database(), id) : null;
          if (goods && vatLost?.lost) Object.assign(goods, { vatLost });
          if (!goods || !orders.size) return goods;
          // The ordered price is the order's: it needs the price group there too.
          const may = await visible(caller, 'purchaseOrder', [...orders]).catch(
            () => new Set<string>(),
          );
          if (await seesPrices(caller, 'purchaseOrder', may)) return goods;
          return {
            ...goods,
            lines: goods.lines.map((line) => {
              const {
                orderRate: _orderRate,
                rateDifference: _difference,
                ...rest
              } = line as typeof line & {
                orderRate?: unknown;
                rateDifference?: unknown;
              };
              return rest;
            }),
          };
        });
        return context.json({ data: data ?? {} });
      },
    );

    router.get(
      '/purchasing/invoices/:id/preview',
      describeRoute({
        tags,
        summary: 'The entries approving the invoice would write',
        description:
          'Runs the approval in a transaction that is rolled back, so the refusals are the approval’s own. Empty with accounting off. Needs the approving right and the price group.',
        operationId: 'previewPurchaseInvoiceEntries',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('param', Params),
      async (context) => {
        const caller = callerOf(context);
        const { id } = context.req.valid('param');
        const data = await translate(async () => {
          const { prices, record } = await seen(caller, id);
          await mayAct(caller, INVOICE, id, 'submit');
          if (
            !prices ||
            record.status !== 'draft' ||
            (await deps.closed(database())).has('accounting')
          )
            return { lines: [] };
          let result: unknown;
          try {
            await database().transaction(async (tx: DatabaseConnection) => {
              await tx.query
                .updateTable('purchaseInvoices')
                .set({ status: 'approved' })
                .where('id', '=', id)
                .execute();
              result = await posting().preview(tx, {
                type: INVOICE,
                id,
                actorId: caller.userId,
              });
              throw new Preview();
            });
          } catch (error) {
            if (!(error instanceof Preview)) throw error;
          }
          return result as Record<string, unknown>;
        });
        return context.json({ data });
      },
    );

    router.post(
      '/purchasing/invoices/:id/awaitMissing',
      describeRoute({
        tags,
        summary: 'Wait for the goods the supplier was to correct',
        description:
          'For an approved invoice with rows "the supplier will correct": the goods are awaited instead and owed again. Needs the approving right.',
        operationId: 'awaitPurchaseInvoiceMissing',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('param', Params),
      async (context) => {
        const caller = callerOf(context);
        const { id } = context.req.valid('param');
        await translate(async () => {
          await seen(caller, id);
          await mayAct(caller, INVOICE, id, 'submit');
          await database().transaction((tx: DatabaseConnection) =>
            awaitMissing(tx, posting(), id, caller.userId),
          );
        });
        return context.json({ data: { id } });
      },
    );

    router.post(
      '/purchasing/invoices/:id/adjustment',
      describeRoute({
        tags,
        summary: 'Draft the supplier’s adjusting invoice',
        description:
          'A return draft that takes off the short quantities at the invoice’s price and tax; approving it enters the tax only. Needs create on the purchase invoice.',
        operationId: 'createPurchaseInvoiceAdjustment',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('param', Params),
      apiValidator('json', Adjustment),
      async (context) => {
        const caller = callerOf(context);
        const { id } = context.req.valid('param');
        const created = await translate(async () => {
          await seen(caller, id);
          return createAdjustment(
            database(),
            documents(),
            caller,
            id,
            context.req.valid('json'),
          );
        });
        return context.json({ data: { id: created } });
      },
    );

    router.post(
      '/purchasing/invoices/:id/receipt',
      describeRoute({
        tags,
        summary: 'Draft the receipt of goods an invoice still waits for',
        description:
          'A goods receipt draft with the waiting quantities at the invoice’s price; `setWarehouse` for rows that name no warehouse. Needs create on the purchase receipt.',
        operationId: 'createPurchaseInvoiceReceipt',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('param', Params),
      apiValidator(
        'json',
        z
          .object({ setWarehouse: z.string().min(1).max(64).optional() })
          .strict(),
      ),
      async (context) => {
        const caller = callerOf(context);
        const { id } = context.req.valid('param');
        const { setWarehouse } = context.req.valid('json');
        const created = await translate(async () => {
          await seen(caller, id);
          return createArrivalReceipt(
            database(),
            documents(),
            caller,
            id,
            setWarehouse,
          );
        });
        return context.json({ data: { id: created } });
      },
    );

    router.post(
      '/purchasing/openingDebts',
      describeRoute({
        tags,
        summary:
          'What was still owed to suppliers when the software was started',
        description:
          'Makes and approves one opening purchase invoice for each row, with accounting on or off. Needs update on the purchasing settings, and create and submit on the purchase invoice. Answers the outcome of each row; a row that fails does not undo the others. Sending the same `Idempotency-Key` again answers the first outcome.',
        operationId: 'createSupplierOpeningDebts',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('json', OpeningDebts),
      async (context) => {
        const caller = callerOf(context);
        const may = async () => {
          if (
            !(await caller.authz.can({
              resource: { type: 'settings', id: PURCHASING_SETTINGS.id },
              action: 'update',
            }))
          )
            throw new DocumentError('ACTION_DENIED', 'You may not do this.');
        };
        const body = context.req.valid('json');
        const receipt = operationReceipt(context, app.appName, caller.userId);
        const made = await translate(async () => {
          await may();
          const input = { invoiceType: 'purchase' as const, ...body };
          return asSystemWrite([INVOICE], () =>
            app.container.resolve(openingInvoiceServiceToken).create(
              caller,
              input,
              receiptCall(receipt, {
                operation: 'purchasing.openingDebts.create',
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

    router.get(
      '/purchasing/goodsInTransit',
      describeRoute({
        tags,
        summary: 'Goods billed and not arrived',
        description:
          'The rows of approved invoices whose goods are on their way, with what of them is on the books. Needs view on the purchase invoice; only invoices in the caller’s view; amounts need their price group.',
        operationId: 'listGoodsInTransit',
        responses: {
          '200': dataResponse(z.array(Data)),
          ...errors,
        },
      }),
      async (context) => {
        const caller = callerOf(context);
        const data = await translate(async () => {
          await documents().assertCanView(caller, INVOICE);
          const all = await goodsOnTheirWay(database(), true);
          const ids = [...new Set(all.map((one) => one.invoice.id))];
          const may = await visible(caller, INVOICE, ids);
          const first = all.find((one) => may.has(one.invoice.id));
          const prices = first
            ? (await seen(caller, first.invoice.id)).prices
            : false;
          return all
            .filter((one) => may.has(one.invoice.id))
            .map((one) => {
              if (prices) return one;
              const { amount: _amount, ...rest } = one;
              return rest;
            });
        });
        return context.json({ data });
      },
    );

    return router;
  });

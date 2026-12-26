import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { quotationOrderBlock } from '../sales/rules.js';
import { creditKey } from '../sales/credit-override.js';
import type { Knex } from 'knex';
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
import { notificationServiceToken } from '@nocobase/app-plugin-notification/server';
import { type DatabaseConnection, databaseManagerToken } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { partyReach, reachesParty } from '../documents/party-reach.js';
import { accountingMailerToken } from '../accounting/accounting-mail.js';
import { sendStoredFile } from '../shared/file-transfer.js';
import {
  bypassesOrderCheck,
  creditLimitOf,
  customerOutstanding,
} from '../accounting/credit-limit.js';
import { readCompany } from '../accounting/company.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import { readSettings } from '../accounting/settings.js';
import { auditServiceToken } from '../audit/service.js';
import { documentRegistryToken } from '../documents/registry.js';
import {
  assertSeen,
  SentMarkInput,
  takeMark,
} from '../documents/content-mark.js';
import { documentServiceToken } from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import { featuresServiceToken } from '../features/service.js';
import { todayOf } from '../accounting/invoice-build.js';
import { receivableEntries } from '../sales/receivables.js';
import { buildBoard } from '../home-board/board.js';
import { registerBoardReader } from '../home-board/readers.js';
import type { BoardOptions } from '../home-board/board.js';
import { salesSteps } from '../sales/board.js';
import { withStoreHas } from '../stock/board.js';
import { reachFor } from '../stock/reports-reach.js';
import { partyTaxMatches } from '../documents/tax-matches.js';
import { inheritedCreditLimit } from '../accounting/credit-limit.js';
import { printServiceToken } from '../print/service.js';
import { processEngineToken } from '../process/engine.js';
import { SALES_SETTINGS } from '../sales/access.js';
import {
  assertMayCorrect,
  markLost,
  type CommandDeps,
} from '../sales/commands.js';
import {
  endOrderWithWork,
  linesWaiting,
  orderImpact,
  updateOrderWithWork,
} from '../sales/order-work.js';
import type { OrderWorkNotice } from '../sales/work-notify.js';
import { noticeOutboxToken } from '../approval/outbox.js';
import { salesDeps } from '../sales/deps.js';
import { DELIVERY_NOTE, QUOTATION, SALES_ORDER } from '../sales/documents.js';
import { sellableQuantities } from '../sales/availability.js';
import { linePrices } from '../sales/list-price.js';
import { orderViewMoney } from '../sales/view-figures.js';
import { customerPapers, soldItems } from '../sales/customer-history.js';
import { waitingGoods } from '../sales/waiting-goods.js';
import { controllerNames, creditDetail } from '../sales/credit-detail.js';
import { settingsFigures } from '../sales/figures.js';
import { salesHome } from '../sales/home.js';
import { renderQuotationMail } from '../sales/quotation-mail.js';
import {
  markMailRead,
  readQuotationMail,
  attachmentsOf,
  mailFile,
} from '../sales/quotation-mails.js';
import {
  mailContent,
  quotationConversation,
  REPLY_MAX_BYTES,
  REPLY_MAX_FILES,
  replyToCustomer,
  type ReplyDeps,
} from '../sales/quotation-conversation.js';
import { configuredInbox } from '../sales/mail-inbox.js';
import {
  quotationFile,
  quotationMailView,
  sendQuotation,
  type QuotationSendDeps,
} from '../sales/quotation-send.js';
import {
  makeRequote,
  requoteDraft,
  requotePreview,
  type RequoteDeps,
} from '../sales/requote.js';
import { accountingServiceToken } from '../accounting/service.js';
import { deliveryLedger } from '../sales/delivery.js';
import { deliveryContext, deliveryLots } from '../sales/delivery-context.js';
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
const WorkChoices = z
  .object({
    lines: z
      .array(
        z
          .object({
            lineId: id,
            action: z.enum(['reduce', 'keep', 'stop', 'add', 'later']),
          })
          .strict(),
      )
      .max(500)
      .optional(),
    requests: z.array(id).max(50).optional(),
  })
  .strict();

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
    work: WorkChoices.optional(),
  })
  .strict();

const WorkImpact = z
  .object({ lines: UpdateItems.shape.lines.optional() })
  .strict();

const EndWithWork = z
  .object({
    step: z.enum(['cancel', 'close']),
    reason: z.string().trim().min(1).max(500),
    work: z.enum(['stop', 'keep']),
    requests: z.array(id).max(50).optional(),
    mark: SentMarkInput.optional(),
  })
  .strict();

const Lost = z
  .object({
    reasons: z.array(z.string().min(1).max(255)).max(20),
    note: z.string().max(4000).nullable().optional(),
  })
  .strict();

const MailParams = z.object({
  id: z.string().min(1).max(64),
  mailId: z.string().min(1).max(64),
});

const MailFileParams = MailParams.extend({
  index: z.coerce.number().int().min(0).max(99),
});

const ConversationQuery = z.object({
  mail: z.string().min(1).max(64).optional(),
});

const SendQuotation = z
  .object({
    to: z.array(z.string().trim().min(3).max(320)).min(1).max(20),
    subject: z.string().max(255).optional(),
    message: z.string().max(10_000).optional(),
  })
  .strict();

const Requote = z
  .object({
    rates: z.array(z.number().nonnegative().finite()).min(1).max(500),
    validTill: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u),
  })
  .strict();
/** What is really quoted again: no line given away (#238); the preview alone works out a price of nothing. */
const RequoteMade = Requote.extend({
  rates: z.array(z.number().positive().finite()).min(1).max(500),
});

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
const BOARD_STEPS = [
  'late',
  'quotations',
  'orders',
  'deliveries',
  'invoices',
  'collect',
  'deposits',
  'returns',
  'refunds',
] as const;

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
    /** Writes the notices to work order owners with the change itself. */
    const tellWorkOwners =
      (tx: DatabaseConnection) =>
      async (notices: OrderWorkNotice[]): Promise<void> => {
        if (!notices.length || !app.container.has(noticeOutboxToken)) return;
        await app.container
          .resolve(noticeOutboxToken)
          .write(
            tx,
            'salesOrderWork',
            `salesWork:${notices[0].orderId}`,
            notices,
          );
      };
    const mailer = () =>
      app.container.has(accountingMailerToken)
        ? app.container.resolve(accountingMailerToken)
        : undefined;
    const sendDeps: QuotationSendDeps = {
      connection: database,
      print: () => app.container.resolve(printServiceToken),
      mailer,
      disk: () => app.container.resolve(driveManagerToken).use(),
      inboxAddress: () => configuredInbox(app.config)?.address ?? null,
      delivery: () =>
        app.container.has(notificationServiceToken)
          ? app.container.resolve(notificationServiceToken)
          : undefined,
      audit: deps.audit,
      documents: deps.documents,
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
      replaces: async (number) => {
        const found = mailer();
        return found
          ? (await found.translator())('salesDocs.quotationMail.replaces', {
              number,
            })
          : '';
      },
    };
    const replyDeps: ReplyDeps = {
      ...sendDeps,
      // The last three lines of the letter of a quotation, in the company's own wording, sign an answer too.
      signature: async (senderName) => {
        const found = mailer();
        if (!found) return senderName;
        const company = await database()
          .query.selectFrom('companies')
          .select(['companyName'])
          .executeTakeFirst<{ companyName: string | null }>();
        const letter = renderQuotationMail(
          {
            number: '',
            company: company?.companyName ?? '',
            customer: '',
            date: '',
            total: '',
            taxed: false,
            validTill: '',
            sender: senderName,
          },
          await found.translator(),
        );
        return letter.body
          .split('\n')
          .filter((line) => line.trim() !== '')
          .slice(-3)
          .join('\n');
      },
    };
    const authzOf = (context: Context) =>
      context.get('authz' as never) as AuthorizationContext;

    router.use('/sales/orders/*', auth.required(), authz.middleware());
    router.use('/sales/quotations/*', auth.required(), authz.middleware());
    router.use('/sales/deliveryNotes/*', auth.required(), authz.middleware());
    router.use('/sales/home', auth.required(), authz.middleware());
    router.use('/sales/home/board', auth.required(), authz.middleware());
    router.use('/sales/customers/*', auth.required(), authz.middleware());
    router.use('/sales/settingsFigures', auth.required(), authz.middleware());
    router.use('/sales/creditStatus', auth.required(), authz.middleware());

    router.get(
      '/sales/customers/taxMatches',
      describeRoute({
        tags,
        summary: 'Customers that already carry a tax code',
        description:
          'Compared without spaces and dashes. `exclude` leaves out the customer being edited. At most five, only those the caller may see. Needs view on customers.',
        operationId: 'listSalesCustomerTaxMatches',
        responses: {
          '200': dataResponse(
            z.array(z.object({ id: z.string(), name: z.string() })),
          ),
          ...errors,
        },
      }),
      apiValidator(
        'query',
        z.object({ taxId: z.string().min(1).max(64), exclude: id.optional() }),
      ),
      async (context) => {
        const query = context.req.valid('query');
        const data = await translate(() =>
          partyTaxMatches(
            database(),
            deps.documents(),
            callerOf(context),
            { type: 'customer', table: 'customers' },
            query.taxId,
            query.exclude,
          ),
        );
        return context.json({ data });
      },
    );

    router.get(
      '/sales/customers/creditDefault',
      describeRoute({
        tags,
        summary:
          'The credit limit a customer of a group has without one of their own',
        description:
          "The limit of the customer group `group`, else the company's, in the order the approval check reads them; `null` when neither sets one. Needs create or update on customers.",
        operationId: 'getSalesCustomerCreditDefault',
        responses: {
          '200': dataResponse(z.object({ limit: z.number().nullable() })),
          ...errors,
        },
      }),
      apiValidator('query', z.object({ group: id.optional() })),
      async (context) => {
        const query = context.req.valid('query');
        const caller = callerOf(context);
        const data = await translate(async () => {
          const type = deps.registry.get('customer');
          if (
            !type ||
            ((await deps.documents().roleScope(caller, type, 'create')) ===
              false &&
              (await deps.documents().roleScope(caller, type, 'update')) ===
                false)
          )
            throw forbidden();
          const limit = await inheritedCreditLimit(
            database(),
            query.group ?? null,
          );
          return { limit: limit || null };
        });
        return context.json({ data });
      },
    );

    /** The board, as the route answers it and as the home page reads it (`server/home-board/readers.ts`). */
    const readBoard = async (
      context: Context,
      step: string | undefined,
      options?: BoardOptions,
    ) => {
      const today = todayOf();
      const closed = await app.container
        .resolve(featuresServiceToken)
        .closed();
      const board = await buildBoard(
        {
          documents: app.container.resolve(documentServiceToken),
          registry: app.container.resolve(documentRegistryToken),
          connection: app.container
            .resolve(databaseManagerToken)
            .connection(),
        },
        callerOf(context),
        salesSteps(today).filter(
          (def) => !def.features.some((key) => closed.has(key as never)),
        ),
        today,
        step,
        [],
        options,
      );
      if (!board)
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACTION_DENIED',
          domain: 'sales',
          message: 'You may not view any sales document.',
        });
      // A company that has sold nothing yet is shown its first steps under the board.
      const knex = await app.container
        .resolve(databaseManagerToken)
        .connection()
        .client<Knex>();
      let sold = board.total > 0;
      for (const table of [
        'quotations',
        'sales_orders',
        'delivery_notes',
        'sales_invoices',
      ])
        sold ||= (await knex(table).select('id').limit(1)).length > 0;
      // Whether the store has what each order waits for, for whoever may see the stores.
      const reach = await reachFor(
        app.container.resolve(documentServiceToken),
        callerOf(context),
      );
      const shown = reach
        ? await withStoreHas(
            app.container.resolve(databaseManagerToken).connection(),
            reach,
            board.rows,
            'orders',
          )
        : board.rows;
      return { ...board, rows: shown, start: sold ? null : [] };
    };
    registerBoardReader('sales', readBoard);

    router.get(
      '/sales/home/board',
      apiValidator('query', z.object({ step: z.enum(BOARD_STEPS).optional() })),
      describeRoute({
        tags,
        summary: 'The overview of Bán hàng: what waits at each step',
        description:
          'Each step counts exactly the list and filter it names, by the view scope of the person; a step they may not see is left out and money follows their price level.',
        operationId: 'getSalesHomeBoard',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      async (context) =>
        context.json({
          data: await readBoard(context, context.req.valid('query').step),
        }),
    );

    router.get(
      '/sales/home',
      describeRoute({
        tags,
        summary: 'The figures of the home of Bán hàng',
        description:
          'Orders waiting to be delivered and invoiced, quotations open and about to end, orders on hold: each counted over the records the caller may see, and left out when its part is switched off or the caller may not see the type.',
        operationId: 'getSalesHome',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      async (context) => {
        if (
          !(await deps
            .documents()
            .viewsAny(callerOf(context), [
              'quotation',
              'salesOrder',
              'deliveryNote',
              'salesInvoice',
              'customer',
              'priceList',
            ]))
        )
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: 'documents',
            message: 'You do not work in Bán hàng.',
          });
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
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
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

    router.use('/sales/linePrices', auth.required(), authz.middleware());
    router.get(
      '/sales/linePrices',
      describeRoute({
        tags,
        summary: 'The selling prices the save would put on new lines',
        description:
          'For each `item:unit` pair of `lines` (comma-separated, at most 200; the unit may be left empty for the stock unit): the price of the customer’s price list, read as the save of a quotation or an order reads it (a sales invoice asks the same while it is written). `priceList` and `currency` are the document’s own, when it has them. Needs view or create on the document of `type`; without view of its "price" group the answer is empty.',
        operationId: 'getSalesLinePrices',
        responses: {
          '200': dataResponse(z.record(z.string(), z.number())),
          ...errors,
        },
      }),
      apiValidator(
        'query',
        z.object({
          type: z.enum(['quotation', 'order', 'invoice']),
          customer: id,
          priceList: id.optional(),
          currency: z.string().max(8).optional(),
          lines: z.string().max(14000),
        }),
      ),
      async (context) => {
        const query = context.req.valid('query');
        const caller = callerOf(context);
        const data = await translate(async () => {
          const type = deps.registry.get(
            query.type === 'order'
              ? SALES_ORDER
              : query.type === 'invoice'
                ? 'salesInvoice'
                : QUOTATION,
          );
          const documents = deps.documents();
          if (
            !type ||
            ((await documents.roleScope(caller, type, 'view')) === false &&
              (await documents.roleScope(caller, type, 'create')) === false)
          )
            throw forbidden();
          if (
            (await documents.groupLevels(caller, type)).get('price') ===
            'hidden'
          )
            return {};
          const lines = query.lines
            .split(',')
            .filter(Boolean)
            .slice(0, 200)
            .map((pair) => {
              const [item = '', uom = ''] = pair.split(':');
              return { item, uom };
            });
          return linePrices(database(), {
            customer: query.customer,
            priceList: query.priceList,
            currency: query.currency,
            lines,
          });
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
          'For each item: what is usable of it (on hand, on the way and being made, less what the other confirmed orders are still owed and the confirmed work orders still have to take), never below nothing, in stock units. Without a warehouse every warehouse counts. `exclude` is the order being looked at; what is due after `needBy` (else that order’s delivery date) does not count. The parts of the figure are `GET /stock/usable`. Needs view on the sales order.',
        operationId: 'getSalesAvailability',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator(
        'query',
        z.object({
          items: z.string().max(4000),
          warehouse: id.optional(),
          exclude: id.optional(),
          needBy: day.optional(),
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
          const items = [
            ...new Set(query.items.split(',').filter(Boolean)),
          ].slice(0, 200);
          return sellableQuantities(
            database(),
            items,
            query.warehouse,
            query.exclude,
            query.needBy,
          );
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
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator(
        'json',
        z.object({ id, lineId: id, loaded: z.boolean() }).strict(),
      ),
      async (context) => {
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const data = await translate(async () => {
          const type = deps.registry.get(DELIVERY_NOTE);
          if (
            !type ||
            !(await deps.documents().canAct(caller, type, body.id, 'update'))
          )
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
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator(
        'json',
        z
          .object({
            id,
            lineId: id,
            serials: z.array(z.string().max(140)).max(2000),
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
            !(await deps.documents().canAct(caller, type, body.id, 'update'))
          )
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
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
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
          return deliveryContext(database(), body, (role) =>
            app.container
              .resolve(accountingServiceToken)
              .holdsRole(caller.userId, role),
          );
        });
        return context.json({ data });
      },
    );

    router.use('/sales/deliveryLots', auth.required(), authz.middleware());
    router.get(
      '/sales/deliveryLots',
      describeRoute({
        tags,
        summary: 'The lots a line of a delivery note may take',
        description:
          'The lots of `item` with stock in `warehouse`, the one that expires first on top, expired lots left out; quantities in the stock unit, no cost. Needs create or update on the delivery note.',
        operationId: 'getSalesDeliveryLots',
        responses: {
          '200': dataResponse(z.array(z.record(z.string(), z.unknown()))),
          ...errors,
        },
      }),
      apiValidator('query', z.object({ item: id, warehouse: id })),
      async (context) => {
        const query = context.req.valid('query');
        const caller = callerOf(context);
        const data = await translate(async () => {
          const type = deps.registry.get(DELIVERY_NOTE);
          const documents = deps.documents();
          if (
            !type ||
            ((await documents.roleScope(caller, type, 'create')) === false &&
              (await documents.roleScope(caller, type, 'update')) === false)
          )
            throw forbidden();
          return deliveryLots(database(), query.item, query.warehouse);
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
          'The limit, what is owed now (the books, the orders not invoiced and the deliveries not invoiced), what is left, what the customer owes on confirmed papers (`owed`: the total of "Công nợ phải thu"), and whether the caller holds the credit controller role (the button "Vẫn xác nhận"). Needs view on the sales order and the right to the selling price (no price, no debt).',
        operationId: 'getSalesCreditStatus',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('query', z.object({ customer: id, exclude: id.optional() })),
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
          const documents = deps.documents();
          const reach = await partyReach(
            connection,
            documents,
            caller,
            'customer',
          );
          if (!reachesParty(reach, query.customer)) throw forbidden();
          const limit = await creditLimitOf(connection, query.customer);
          const outstanding = await customerOutstanding(
            connection,
            query.customer,
            query.exclude
              ? { exclude: { type: 'salesOrder', id: query.exclude } }
              : {},
          );
          const rights = await rightsOf(sales, principalOf(context));
          // Confirmed papers only, net of returns and money paid ahead: the figure of the receivables list and of the
          // customer's page. `outstanding` above also counts what is ordered or delivered and not yet invoiced.
          const company = await readCompany(connection);
          const owed = (
            await receivableEntries(connection, {
              today: todayOf(),
              companyCurrency: company.defaultCurrency,
              customer: query.customer,
              visible: true,
              reach,
            })
          ).reduce((sum, entry) => sum + entry.outstandingBase, 0);
          // The lines of the box, and who may still confirm: the people who hold the credit controller role.
          const role = creditKey(
            (await readSettings(connection)).creditController,
          );
          const holders = sales.holders ? await sales.holders(role) : [];
          const detail = await creditDetail(
            connection,
            query.customer,
            query.exclude,
          );
          // The figures are the whole debt; the orders named are those the person may open.
          const opened =
            detail.orders.length &&
            (await documents.roleScope(caller, type, 'view')) !== true
              ? await documents.list(
                  caller,
                  SALES_ORDER,
                  { ids: detail.orders.map((order) => order.id) },
                  { idsOnly: true },
                )
              : undefined;
          return {
            detail: opened
              ? {
                  ...detail,
                  orders: detail.orders.filter((order) =>
                    opened.items.some((item) => item.id === order.id),
                  ),
                }
              : detail,
            // Counted at delivery and invoice, not at the order (`bypass_credit_limit_check`).
            bypass: await bypassesOrderCheck(connection, query.customer),
            controllers: await controllerNames(connection, holders),
            limit,
            outstanding,
            owed: roundTo(owed, precisionOf(company.defaultCurrency)),
            available: limit > 0 ? Math.max(limit - outstanding, 0) : null,
            over:
              limit > 0 && outstanding > limit
                ? numberOf(outstanding - limit)
                : 0,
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
          'The rows the note wrote to the stock ledger, empty for a draft. Needs view on the note; the money needs the "Giá mua, giá vốn" group.',
        operationId: 'getSalesDeliveryNoteLedger',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: noteId } = context.req.valid('param');
        const data = await translate(() =>
          deliveryLedger(
            database(),
            deps.documents(),
            callerOf(context),
            noteId,
          ),
        );
        return context.json({ data });
      },
    );

    for (const [path, key, operationId] of [
      ['/sales/orders/:id/recipient', SALES_ORDER, 'getSalesOrderRecipient'],
      [
        '/sales/deliveryNotes/:id/recipient',
        'deliveryNote',
        'getDeliveryNoteRecipient',
      ],
    ] as const)
      router.get(
        path,
        describeRoute({
          tags,
          summary: 'Who and where the goods of a document go to',
          description:
            'The customer name and the delivery address of an order or a delivery note: the address written on it, else the address of the customer. Needs view on the document only, not on the customer catalog.',
          operationId,
          responses: {
            '200': dataResponse(
              z.object({
                name: z.string(),
                address: z.string(),
                ordered: z.array(
                  z.object({ qty: z.number(), delivered: z.number() }),
                ),
              }),
            ),
            ...errors,
          },
        }),
        apiValidator('param', Params),
        async (context) => {
          const { id } = context.req.valid('param');
          const caller = callerOf(context);
          const data = await translate(async () => {
            const record = await deps.documents().get(caller, key, id);
            const said = (value: unknown): string =>
              typeof value === 'string' ? value : '';
            const customer = said(record.customer)
              ? await database()
                  .query.selectFrom('customers')
                  .select(['name', 'address'])
                  .where('id', '=', said(record.customer))
                  .executeTakeFirst<{ name: unknown; address: unknown }>()
              : undefined;
            // How far the order lines this note takes from have gone: a part delivery must not read as the whole.
            const lines =
              (
                record.lines as
                  Record<string, Record<string, unknown>[]> | undefined
              )?.items ?? [];
            const sources = [
              ...new Set(lines.flatMap((line) => said(line.soDetail) || [])),
            ];
            const ordered = sources.length
              ? await database()
                  .query.selectFrom('salesOrderItems')
                  .select(['qty', 'deliveredQty'])
                  .where('id', 'in', sources)
                  .execute<{ qty: unknown; deliveredQty: unknown }>()
              : [];
            return {
              name: said(record.customerName) || said(customer?.name),
              address: said(record.shippingAddress) || said(customer?.address),
              ordered: ordered.map((row) => ({
                qty: Number(row.qty) || 0,
                delivered: Number(row.deliveredQty) || 0,
              })),
            };
          });
          return context.json({ data });
        },
      );

    router.get(
      '/sales/orders/:id/viewFigures',
      describeRoute({
        tags,
        summary: 'The money of the progress strip of a sales order',
        description:
          'Billed, still to bill, collected and due, and the lines that wait on a work order or are short of stock. Needs view on the order; the figures are left out without view of its "price" group or of sales invoices.',
        operationId: 'getSalesOrderViewFigures',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          const documents = deps.documents();
          await documents.get(caller, SALES_ORDER, orderId);
          const type = deps.registry.get(SALES_ORDER);
          const priced =
            type !== undefined &&
            (await documents.groupLevels(caller, type)).get('price') !==
              'hidden' &&
            (await documents.viewsAny(caller, ['salesInvoice']));
          // Where its goods stand in the workshop is the same for everyone who opens the order (#223): of a work
          // order only the number and the step go out, nothing else.
          return {
            ...(priced ? await orderViewMoney(database(), orderId) : {}),
            ...(await linesWaiting(database(), orderId)),
          };
        });
        return context.json({ data });
      },
    );

    router.get(
      '/sales/customers/:id/soldItems',
      describeRoute({
        tags,
        summary: 'What was sold to a customer, by item',
        description:
          'Approved invoices net of returns, the latest sale first. Needs view on the customer; only invoices the caller may open, and prices only with view of the invoice price group.',
        operationId: 'getSalesCustomerSoldItems',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator(
        'query',
        z.object({ limit: z.coerce.number().int().min(1).max(200).optional() }),
      ),
      async (context) => {
        const { id: customer } = context.req.valid('param');
        const { limit } = context.req.valid('query');
        const caller = callerOf(context);
        const data = await translate(async () => {
          const documents = deps.documents();
          await documents.get(caller, 'customer', customer);
          const pricedOf = async (
            key: string,
          ): Promise<boolean | undefined> => {
            const type = deps.registry.get(key);
            return type
              ? (await documents.groupLevels(caller, type)).get('price') !==
                  'hidden'
              : undefined;
          };
          return soldItems(
            database(),
            documents,
            caller,
            customer,
            (await pricedOf('salesInvoice')) === true,
            limit ?? 20,
          );
        });
        return context.json({ data });
      },
    );

    router.get(
      '/sales/customers/:id/papers',
      describeRoute({
        tags,
        summary: 'The documents made for a customer',
        description:
          'Quotations, orders, deliveries, invoices and payments, newest first, cancelled ones left out. Needs view on the customer; only documents the caller may open, and `amount` only with view of that type price group.',
        operationId: 'getSalesCustomerPapers',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator(
        'query',
        z.object({ limit: z.coerce.number().int().min(1).max(200).optional() }),
      ),
      async (context) => {
        const { id: customer } = context.req.valid('param');
        const { limit } = context.req.valid('query');
        const caller = callerOf(context);
        const data = await translate(async () => {
          const documents = deps.documents();
          await documents.get(caller, 'customer', customer);
          const pricedOf = async (
            key: string,
          ): Promise<boolean | undefined> => {
            const type = deps.registry.get(key);
            return type
              ? (await documents.groupLevels(caller, type)).get('price') !==
                  'hidden'
              : undefined;
          };
          return customerPapers(
            database(),
            documents,
            caller,
            customer,
            pricedOf,
            limit ?? 20,
          );
        });
        return context.json({ data });
      },
    );

    router.get(
      '/sales/customers/:id/waitingGoods',
      describeRoute({
        tags,
        summary: 'The goods a customer is still waiting for',
        description:
          'Lines of their confirmed orders not delivered yet, earliest delivery day first. Needs view on the customer; only orders the caller may open, and `value` only with view of the order\'s "price" group.',
        operationId: 'getSalesCustomerWaitingGoods',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator(
        'query',
        z.object({ limit: z.coerce.number().int().min(1).max(200).optional() }),
      ),
      async (context) => {
        const { id: customer } = context.req.valid('param');
        const { limit } = context.req.valid('query');
        const caller = callerOf(context);
        const data = await translate(async () => {
          const documents = deps.documents();
          await documents.get(caller, 'customer', customer);
          const type = deps.registry.get(SALES_ORDER);
          const priced =
            type !== undefined &&
            (await documents.groupLevels(caller, type)).get('price') !==
              'hidden';
          return waitingGoods(
            database(),
            documents,
            caller,
            customer,
            priced,
            limit ?? 20,
          );
        });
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
          const rights = await rightsOf(sales, principalOf(context));
          await receipted(
            database(),
            receipt,
            `sales.order.updateItems:${orderId}`,
            body,
            async (tx) => {
              await updateOrderWithWork(
                tx,
                deps,
                caller,
                orderId,
                body.lines,
                rights,
                body.work ?? {},
                tellWorkOwners(tx),
              );
              // A step pressed on a page read before these new lines is refused (#283).
              await takeMark(tx, SALES_ORDER, orderId, caller.userId, undefined);
            },
            () => assertMayCorrect(deps, caller, SALES_ORDER, orderId),
          );
          return deps.documents().get(caller, SALES_ORDER, orderId);
        });
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.post(
      '/sales/orders/:id/workImpact',
      describeRoute({
        tags,
        summary:
          'What a change of an approved sales order does to its work orders',
        description:
          'With `lines` (as for updateItems): the work orders and draft material requests the new quantities concern. Without: what cancelling or closing the order concerns. Writes nothing. Needs view and submit on the order.',
        operationId: 'salesOrderWorkImpact',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', WorkImpact),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const { lines } = context.req.valid('json');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await assertMayCorrect(deps, caller, SALES_ORDER, orderId);
          return database().transaction((tx) =>
            orderImpact(tx, deps, caller, orderId, lines ?? null),
          );
        });
        return context.json({ data });
      },
    );

    router.post(
      '/sales/orders/:id/endWithWork',
      describeRoute({
        tags,
        summary: 'Cancel or close a sales order that has work orders',
        description: `\`work\`: "stop" deletes, cancels or closes its work orders, "keep" lets them run without the order; \`requests\` are its draft material requests to delete. One transaction with the step. Needs the rights of each step taken.${RECEIPT_NOTE}`,
        operationId: 'salesOrderEndWithWork',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', EndWithWork),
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
            `sales.order.endWithWork:${orderId}`,
            body,
            async (tx) => {
              if (body.mark)
                await assertSeen(
                  tx,
                  SALES_ORDER,
                  orderId,
                  caller.userId,
                  body.mark,
                );
              return endOrderWithWork(
                tx,
                deps,
                caller,
                orderId,
                body.step,
                body.reason,
                body.work,
                body.requests ?? [],
                tellWorkOwners(tx),
              );
            },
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
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', Lost),
      async (context) => {
        const { id: quotationId } = context.req.valid('param');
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

    const requoteDeps: RequoteDeps = {
      sales,
      connection: database,
      documents: () => deps.documents(),
    };

    router.get(
      '/sales/quotations/:id/requote',
      describeRoute({
        tags,
        summary: 'What "Báo giá lại" starts from',
        description:
          'The item lines with their prices, the total, the last day filled in, the latest words of the customer and the whole new paper (`draft`). Needs view and submit on the quotation and its price group; only a confirmed quotation, not lost, not replaced, with no order. Refusals are `SALES_QUOTATION_*`.',
        operationId: 'getSalesQuotationRequote',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: quotationId } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await assertMayCorrect(deps, caller, QUOTATION, quotationId);
          return requoteDraft(requoteDeps, caller, quotationId);
        });
        return context.json({ data });
      },
    );

    router.post(
      '/sales/quotations/:id/requote/preview',
      describeRoute({
        tags,
        summary: 'The money of the new prices',
        description:
          '`rates` is one new price per item line, in order. Answers the new total and line amounts as saving would work them out; writes nothing. Needs view and submit on the quotation and its price group.',
        operationId: 'previewSalesQuotationRequote',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', Requote),
      async (context) => {
        const { id: quotationId } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await assertMayCorrect(deps, caller, QUOTATION, quotationId);
          return requotePreview(requoteDeps, caller, quotationId, body);
        });
        return context.json({ data });
      },
    );

    router.post(
      '/sales/quotations/:id/requote',
      describeRoute({
        tags,
        summary: 'Quote again',
        description: `Makes a new quotation from this one with the prices in \`rates\` and \`validTill\`, and submits it; one that needs approval waits. This one is marked replaced once the new one is confirmed. Answers the new id, number and status. Needs view and submit on the quotation and the right to create one. Refusals are \`SALES_QUOTATION_*\`.${RECEIPT_NOTE}`,
        operationId: 'requoteSalesQuotation',
        responses: {
          '200': dataResponse(
            z.object({
              id: z.string(),
              number: z.string(),
              status: z.string(),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', RequoteMade),
      async (context) => {
        const { id: quotationId } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const receipt = operationReceipt(
          context,
          app.appName,
          principalOf(context),
        );
        const data = await translate(() =>
          receipted(
            database(),
            receipt,
            `sales.quotation.requote:${quotationId}`,
            body,
            (tx) => makeRequote(tx, requoteDeps, caller, quotationId, body),
            () => assertMayCorrect(deps, caller, QUOTATION, quotationId),
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.get(
      '/sales/quotations/:id/orderable',
      describeRoute({
        tags,
        summary: 'Whether an order can be made from a quotation now',
        description:
          '`expired` is null, or the last day that has passed while the setting does not let an expired quotation through; `canChangeValidTill` says whether the caller may move that day. Needs view on the quotation.',
        operationId: 'getSalesQuotationOrderable',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: quotationId } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          // Reading it refuses whoever may not see it.
          await deps.documents().get(caller, QUOTATION, quotationId);
          const block = await quotationOrderBlock(
            sendDeps.connection(),
            quotationId,
          );
          const documents = deps.documents();
          return {
            expired: block ? { since: block.since } : null,
            canChangeValidTill:
              block?.status === 'approved' &&
              (await documents.canAct(
                caller,
                documents.type(QUOTATION),
                quotationId,
                'update',
              )),
          };
        });
        return context.json({ data });
      },
    );

    /** May the caller write to the customer of this quotation? */
    const maySend = async (context: Context, quotationId: string) => {
      try {
        await assertMayCorrect(deps, callerOf(context), QUOTATION, quotationId);
        return true;
      } catch {
        return false;
      }
    };

    router.get(
      '/sales/quotations/:id/conversation',
      describeRoute({
        tags,
        summary: 'The conversation with the customer of a quotation',
        description:
          'Every letter, oldest first, with the words of the newest (or of `mail`); what the caller may do next. Needs view on the quotation; for who is not sent prices `priced` is false and no words are sent.',
        operationId: 'getSalesQuotationConversation',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('query', ConversationQuery),
      async (context) => {
        const { id: quotationId } = context.req.valid('param');
        const { mail } = context.req.valid('query');
        const caller = callerOf(context);
        const data = await translate(async () => {
          const record = await deps.documents().get(caller, QUOTATION, quotationId);
          const total = record.grandTotal;
          return quotationConversation(
            database(),
            caller.userId,
            quotationId,
            {
              priced: total !== undefined,
              total: total === undefined ? null : Number(total),
              maySend: await maySend(context, quotationId),
            },
            mail,
          );
        });
        return context.json({ data });
      },
    );

    router.post(
      '/sales/quotations/:id/reply',
      describeRoute({
        tags,
        summary: 'Answer the customer of a quotation',
        description:
          "`multipart/form-data` with `text` and up to 10 `files` (10 MB each, 20 MB together). Leaves from the company mailbox to the address the customer last wrote from, in the same thread, signed like the letter of a quotation. Needs view and submit on the quotation and its price group. Requires an `Idempotency-Key` header: the same words on the same key are sent once. Refusals are `SALES_REPLY_*`, `SALES_MAIL_*`, `SALES_QUOTATION_NO_EMAIL`.",
        operationId: 'replySalesQuotationCustomer',
        responses: {
          '200': dataResponse(z.object({ sent: z.boolean() })),
          '413': apiErrorResponse(413, 'The body is too large.'),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: quotationId } = context.req.valid('param');
        const caller = callerOf(context);
        const key = context.req.header('Idempotency-Key')?.trim();
        if (!key || key.length > 200)
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'IDEMPOTENCY_KEY_REQUIRED',
            domain: 'sales',
            message: 'An Idempotency-Key header is required.',
          });
        await translate(async () => {
          await assertMayCorrect(deps, caller, QUOTATION, quotationId);
          const record = await deps.documents().get(caller, QUOTATION, quotationId);
          if (record.grandTotal === undefined) throw forbidden();
        });
        // Refused before a byte of an oversized body is read.
        const length = Number(context.req.header('Content-Length') ?? NaN);
        if (!(length <= REPLY_MAX_BYTES + 1024 * 1024))
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'SALES_REPLY_FILES_TOO_LARGE',
            domain: 'sales',
            message: 'The files are too large.',
          });
        const form = await context.req.formData().catch(() => null);
        const words = form?.get('text');
        const files = await Promise.all(
          (form?.getAll('files') ?? [])
            .filter((part): part is File => typeof part !== 'string')
            .slice(0, REPLY_MAX_FILES + 1)
            .map(async (file) => ({
              name: file.name,
              contentType: file.type,
              bytes: new Uint8Array(await file.arrayBuffer()),
            })),
        );
        const data = await translate(() =>
          replyToCustomer(
            replyDeps,
            caller,
            quotationId,
            {
              text: typeof words === 'string' ? words.slice(0, 20_000) : '',
              files,
            },
            key,
          ),
        );
        return context.json({ data });
      },
    );

    /** A letter of a quotation the caller may see; `priced` false leaves its words and files with the server. */
    const openedMail = async (context: Context, quotationId: string, mailId: string) => {
      const record = await deps.documents().get(callerOf(context), QUOTATION, quotationId);
      const row = await readQuotationMail(database(), quotationId, mailId);
      return { row, priced: record.grandTotal !== undefined };
    };

    router.get(
      '/sales/quotations/:id/mails/:mailId',
      describeRoute({
        tags,
        summary: 'One letter of a quotation',
        description:
          'The subject, the words and the files of a letter sent to the customer or answered by them. Needs view on the quotation; for who is not sent prices `priced` is false and the words and the files are left out.',
        operationId: 'getSalesQuotationMailContent',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', MailParams),
      async (context) => {
        const { id: quotationId, mailId } = context.req.valid('param');
        const data = await translate(async () => {
          const { row, priced } = await openedMail(context, quotationId, mailId);
          if (!priced) return { id: mailId, priced, subject: null, body: null, full: null, fileName: null, attachments: [] };
          return { priced, ...(await mailContent(database(), row)) };
        });
        return context.json({ data });
      },
    );

    router.get(
      '/sales/quotations/:id/mails/:mailId/pdf',
      describeRoute({
        tags,
        summary: 'The file the customer received with a letter',
        description:
          'The very file sent; for an answer, that of the letter before it. Needs view on the quotation and its price group.',
        operationId: 'getSalesQuotationMailFile',
        responses: {
          '200': { description: 'The PDF.', content: { 'application/pdf': {} } },
          ...errors,
        },
      }),
      apiValidator('param', MailParams),
      async (context) => {
        const { id: quotationId, mailId } = context.req.valid('param');
        const found = await translate(async () => {
          const { row, priced } = await openedMail(context, quotationId, mailId);
          if (!priced) throw forbidden();
          const file = await mailFile(database(), row);
          const drive = app.container.resolve(driveManagerToken);
          const disk = drive.use();
          if (!file || !(await disk.exists(file.key)))
            throw new DocumentError('DOC_NOT_FOUND', 'The file does not exist.');
          const name =
            Object.keys(drive.limits).find((one) => drive.use(one) === disk) ??
            'local';
          return { file, disk, name, meta: await disk.getMetaData(file.key) };
        });
        return sendStoredFile(
          context,
          {
            disk: found.name,
            key: found.file.key,
            size: found.meta.contentLength,
            // A letter's file never changes: the letter and the length name it.
            version: `${mailId}-${found.meta.contentLength}`,
            lastModified: found.meta.lastModified ?? new Date(0),
            filename: found.file.name,
            contentType: 'application/pdf',
          },
          found.disk,
        );
      },
    );

    router.get(
      '/sales/quotations/:id/mails/:mailId/files/:index',
      describeRoute({
        tags,
        summary: 'A file the customer attached to an answer',
        description:
          'Always downloaded, never shown in the page. Needs view on the quotation and its price group.',
        operationId: 'getSalesQuotationMailAttachment',
        responses: {
          '200': {
            description: 'The file.',
            content: { 'application/octet-stream': {} },
          },
          ...errors,
        },
      }),
      apiValidator('param', MailFileParams),
      async (context) => {
        const { id: quotationId, mailId, index } = context.req.valid('param');
        const found = await translate(async () => {
          const { row, priced } = await openedMail(context, quotationId, mailId);
          if (!priced) throw forbidden();
          const file = attachmentsOf(row)[index];
          const drive = app.container.resolve(driveManagerToken);
          const disk = drive.use();
          if (!file?.key || !(await disk.exists(file.key)))
            throw new DocumentError('DOC_NOT_FOUND', 'The file does not exist.');
          const name =
            Object.keys(drive.limits).find((one) => drive.use(one) === disk) ??
            'local';
          return {
            key: file.key,
            filename: file.name,
            disk,
            name,
            meta: await disk.getMetaData(file.key),
          };
        });
        return sendStoredFile(
          context,
          {
            disk: found.name,
            key: found.key,
            size: found.meta.contentLength,
            version: `${mailId}-${index}`,
            lastModified: found.meta.lastModified ?? new Date(0),
            filename: found.filename,
            // Whatever the customer's file says it is, the browser only saves it.
            contentType: 'application/octet-stream',
          },
          found.disk,
        );
      },
    );

    router.post(
      '/sales/quotations/:id/mails/:mailId/read',
      describeRoute({
        tags,
        summary: 'Mark an answer of the customer read',
        description:
          'The first person who reads it marks it; setting it again changes nothing. Needs view on the quotation.',
        operationId: 'readSalesQuotationMail',
        responses: {
          '200': dataResponse(z.object({ changed: z.boolean() })),
          ...errors,
        },
      }),
      apiValidator('param', MailParams),
      async (context) => {
        const { id: quotationId, mailId } = context.req.valid('param');
        const changed = await translate(async () => {
          await deps.documents().get(callerOf(context), QUOTATION, quotationId);
          return markMailRead(database(), quotationId, mailId);
        });
        return context.json({ data: { changed } });
      },
    );

    router.get(
      '/sales/quotations/:id/mail',
      describeRoute({
        tags,
        summary: 'What the box that sends a quotation to the customer shows',
        description:
          "The customer and the contact, the customer's email, the subject and the words of the letter, whether the mailbox is ready (`mail`: `notConfigured` or `switchedOff`, the PDF can still be taken) and whether the quotation may be sent now (`send`). Needs view and submit on the quotation.",
        operationId: 'getSalesQuotationMail',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: quotationId } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await assertMayCorrect(deps, caller, QUOTATION, quotationId);
          return quotationMailView(sendDeps, caller, quotationId);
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
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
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
          'The file that would be emailed, to print and send by hand; it works with the mail not set up. Needs view and submit on the quotation, which must be approved and not lost; an expired one is still printed.',
        operationId: 'getSalesQuotationFile',
        responses: {
          '200': {
            description: 'The PDF.',
            content: { 'application/pdf': {} },
          },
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

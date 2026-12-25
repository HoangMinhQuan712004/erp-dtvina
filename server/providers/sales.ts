import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { notificationServiceToken } from '@nocobase/app-plugin-notification/server';
import type { Application } from '@nocobase/app-server/application';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { databaseManagerToken } from '@nocobase/db';
import type { ScheduleExecutor } from '@nocobase/jobs';
import { ServiceProvider } from '@nocobase/service-provider';

import { useInvoicePostingHooks } from '../accounting/invoice-build.js';
import { postingServiceToken } from '../accounting/posting.js';
import { registerStockVoucherType, useStockGlComposer } from '../stock/gl.js';
import { stockLedgerServiceToken } from '../stock/ledger.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { featuresServiceToken } from '../features/service.js';
import { NUMBERING_TIME_ZONE } from '../numbering/service.js';
import { processEngineToken } from '../process/engine.js';
import { recordPageServiceToken } from '../record-page/service.js';
import { SALES_ITEMS } from '../sales/access.js';
import { expireQuotations } from '../sales/commands.js';
import {
  listQuotationMails,
  sweepQuotationMails,
  readQuotationMail,
} from '../sales/quotation-mails.js';
import { salesDeps } from '../sales/deps.js';
import {
  afterDeliveryStep,
  beforeDeliveryCancel,
  deliveryAccounting,
  deliveryApproval,
  deliveryComposer,
  deliveryRules,
  deliveryVoucher,
} from '../sales/delivery.js';
import {
  DELIVERY_NOTE,
  QUOTATION,
  SALES_ORDER,
  salesDocumentTypes,
} from '../sales/documents.js';
import {
  orderRules,
  orderStep,
  quotationRules,
  quotationStep,
} from '../sales/rules.js';
import { einvoiceSaveCheck } from '../sales/einvoice.js';
import {
  salesInvoiceApproval,
  salesInvoiceComposer,
  salesStockHooks,
} from '../sales/invoice-stock.js';
import { journalReferencesToken } from '../accounting/journal-references.js';
import {
  SALES_ORDER_TYPE,
  salesOrderReference,
  writeSalesAdvancePaid,
} from '../sales/advance.js';
import {
  cancelPairedNotes,
  guardPairedNote,
  pairedNotesRelated,
  pairReturnNotes,
} from '../sales/return-pair.js';
import { webPushServiceToken } from '@nocobase/app-plugin-notification-web-push/server';
import type { AppIdentityConfig } from '@nocobase/app-server/config';
import { loggingToken } from '@nocobase/app-server/logging';
import { driveManagerToken } from '@nocobase/app-server/drive';
import { auditServiceToken } from '../audit/service.js';
import { noticeOutboxToken } from '../approval/outbox.js';
import { keepingOwner } from '../sales/kept-owner.js';
import { todoServiceToken } from '../todo/service.js';
import { approvalServiceToken } from '../approval/service.js';
import {
  configuredInbox,
  runInboxPass,
  type InboxDeps,
} from '../sales/mail-inbox.js';
import {
  deliverReplyNotices,
  type CustomerReplyNotice,
} from '../sales/reply-notify.js';
import { ownWords } from '../sales/mail-text.js';
import { appText } from './audit.js';

/**
 * Bán hàng's permission items (`sales.reports`, `sales.settings`): the receivable reports and the selling settings stay
 * grantable with Kế toán off. The customer catalogs and the sales invoice are registered with the accounting types; the quotation,
 * the order and the delivery note are registered here (their shells, dot 0 of docs/design/ban-hang.md).
 */
export default class SalesProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/sales';
  private readonly releases: (() => void)[] = [];
  private expiryJob?: ScheduleExecutor;

  override async shutdown(): Promise<void> {
    for (const release of this.releases.splice(0).reverse()) release();
    await this.expiryJob?.shutdown();
  }

  /** Once a day an open quotation past its last day is marked expired (quotation.py `set_expired_status`); a second run finds nothing more. */
  override async start(): Promise<void> {
    const container = this.app.container;
    if (!container.has(jobExecutorServiceToken)) return;
    const database = container.resolve(databaseManagerToken);
    this.expiryJob = container
      .resolve(jobExecutorServiceToken)
      .getScheduleExecutor('erp2.sales');
    await this.expiryJob.addJob({
      name: 'quotationExpiry',
      options: { cron: '10 0 * * *', tz: NUMBERING_TIME_ZONE },
      payload: {},
      execute: async () => {
        if (
          container.has(featuresServiceToken) &&
          (await container
            .resolve(featuresServiceToken)
            .isOff('quotationExpiry'))
        )
          return;
        await expireQuotations(database.connection());
      },
    });
    if (container.has(notificationServiceToken))
      await this.expiryJob.addJob({
        // The end of a letter nobody heard: delivered by another process, or across a restart. One read of one index.
        name: 'quotationMailSweep',
        options: { every: 60_000 },
        payload: {},
        execute: async () => {
          await sweepQuotationMails(
            database.connection(),
            container.resolve(notificationServiceToken),
          );
        },
      });
    if (container.has(notificationServiceToken))
      await this.expiryJob.addJob({
        // The customers' answers (server/sales/mail-inbox.ts). Nothing sent lately: one read of an index, no connection.
        name: 'quotationInbox',
        options: { every: 120_000 },
        payload: {},
        execute: async () => {
          await runInboxPass(this.inboxDeps());
        },
      });
    await this.expiryJob.setup();
  }

  private inboxDeps(): InboxDeps {
    const container = this.app.container;
    const config = this.app.config;
    const logger = container.has(loggingToken)
      ? container.resolve(loggingToken).getLogger('sales')
      : undefined;
    return {
      connection: () => container.resolve(databaseManagerToken).connection(),
      account: () => configuredInbox(config),
      disk: () => container.resolve(driveManagerToken).use(),
      audit: () =>
        container.has(auditServiceToken)
          ? container.resolve(auditServiceToken)
          : undefined,
      outbox: () =>
        container.has(noticeOutboxToken)
          ? container.resolve(noticeOutboxToken)
          : undefined,
      ...(logger
        ? {
            warn: (bindings: object, message: string) =>
              logger.warn(bindings, message),
          }
        : {}),
    };
  }

  override async boot(): Promise<void> {
    const container = this.app.container;
    const registry = container.resolve(documentRegistryToken);
    const documents = container.resolve(documentServiceToken);
    if (container.has(recordPageServiceToken))
      this.releases.push(
        container
          .resolve(recordPageServiceToken)
          .useExtra(QUOTATION, async (_caller, id, record) => ({
            mails: await listQuotationMails(
              container.resolve(databaseManagerToken).connection(),
              id,
              record.grandTotal !== undefined,
            ),
          })),
      );
    if (
      container.has(noticeOutboxToken) &&
      container.has(approvalServiceToken)
    ) {
      const app = this.app.config.get<AppIdentityConfig>('app');
      this.releases.push(
        container
          .resolve(noticeOutboxToken)
          .register('customerReply', (notices) =>
            deliverReplyNotices(
              {
                connection: () =>
                  container.resolve(databaseManagerToken).connection(),
                base: () => container.resolve(approvalServiceToken).notifier,
                notifications: () =>
                  container.has(notificationServiceToken)
                    ? container.resolve(notificationServiceToken)
                    : undefined,
                webPush: () =>
                  container.has(webPushServiceToken)
                    ? container.resolve(webPushServiceToken)
                    : undefined,
                basePath: app?.publicBasePath ?? '',
                words: async (userId, quotationId, mailId) => {
                  if (!container.has(authorizationToken)) return null;
                  const record = await container
                    .resolve(documentServiceToken)
                    .get(
                      {
                        authz: container
                          .resolve(authorizationToken)
                          .for({ principal: { type: 'user', id: userId } }),
                        userId,
                      },
                      QUOTATION,
                      quotationId,
                    );
                  if (record.grandTotal === undefined) return null;
                  const row = await readQuotationMail(
                    container.resolve(databaseManagerToken).connection(),
                    quotationId,
                    mailId,
                  );
                  return ownWords(typeof row.body === 'string' ? row.body : '')
                    .replace(/\s+/gu, ' ')
                    .trim()
                    .slice(0, 200);
                },
              },
              notices as unknown as readonly CustomerReplyNotice[],
            ),
          ),
      );
    }
    const posting = container.resolve(postingServiceToken);
    const deps = salesDeps(container);
    const engine = () =>
      container.has(processEngineToken)
        ? container.resolve(processEngineToken)
        : null;
    const stock = container.resolve(stockLedgerServiceToken);
    const invoiceDeps = { ...deps, stock: () => stock };
    const pairDeps = { connection: deps.connection, documents: () => documents };
    // With the stock off nothing is delivered, so a line is done when it is invoiced.
    const stockOff = async (tx: Parameters<typeof deps.closed>[0]) =>
      (await deps.closed(tx)).has('stock');
    for (const type of salesDocumentTypes(
      { quotation: (tx, step) => quotationStep(tx, step, deps.audit?.()) },
      stockOff,
      deliveryAccounting,
    ))
      this.releases.push(registry.add(type));
    // The owner of a paper made for them by somebody else is told; a notice that fails never fails the paper.
    const tellOwner: Parameters<typeof keepingOwner>[2] = async (caller, made) => {
      if (container.has(todoServiceToken))
        await container
          .resolve(todoServiceToken)
          .announceMadeFor(caller, made)
          .catch(() => undefined);
    };
    this.releases.push(
      documents.useRules(
        QUOTATION,
        keepingOwner(
          'quotation',
          quotationRules(deps, (tx, caller, id) =>
            documents.join(
              tx,
              async () =>
                (await documents.canView(caller, QUOTATION, id)) &&
                (await documents.canAct(
                  caller,
                  documents.type(QUOTATION),
                  id,
                  'submit',
                )),
            ),
          ),
          tellOwner,
        ),
      ),
      documents.useRules(
        SALES_ORDER,
        keepingOwner('salesOrder', orderRules(deps), tellOwner),
      ),
      documents.useRules(DELIVERY_NOTE, deliveryRules(deps)),
      // The checks of a delivery before it is approved, by a person or by the last approver of a flow.
      documents.useBeforeApproval(DELIVERY_NOTE, deliveryApproval(deps)),
      documents.useBeforeFlowApproval(DELIVERY_NOTE, deliveryApproval(deps)),
      useStockGlComposer(DELIVERY_NOTE, deliveryComposer()),
      // What leaves the warehouse is written to the stock ledger when the note is approved (Nợ 632 / Có 155, 156 with perpetual).
      registerStockVoucherType(
        posting,
        container.resolve(stockLedgerServiceToken),
        {
          type: DELIVERY_NOTE,
          load: (tx, id) => deliveryVoucher(tx, id),
          beforeCancel: (tx, id) => beforeDeliveryCancel(tx, id),
          after: (tx, step) => afterDeliveryStep(tx, engine(), step),
        },
      ),
      // The sales invoice that takes the goods out itself (dot 3): the stock rows are written when it is approved, by the approver, and the
      // cost of goods joins the invoice's own entries (`extraLines`).
      documents.useBeforeApproval(
        'salesInvoice',
        salesInvoiceApproval(invoiceDeps),
      ),
      documents.useBeforeFlowApproval(
        'salesInvoice',
        salesInvoiceApproval(invoiceDeps),
      ),
      // A return invoice brings the goods back with it, and the pair is cancelled together (return-pair.ts).
      documents.useBeforeApproval('salesInvoice', pairReturnNotes(pairDeps)),
      documents.useBeforeFlowApproval('salesInvoice', pairReturnNotes(pairDeps)),
      documents.useAfterCancel('salesInvoice', cancelPairedNotes(pairDeps)),
      documents.useAfterCancel(DELIVERY_NOTE, guardPairedNote(pairDeps)),
      documents.useRelated('salesInvoice', pairedNotesRelated('invoice')),
      documents.useRelated(DELIVERY_NOTE, pairedNotesRelated('note')),
      useStockGlComposer('salesInvoice', salesInvoiceComposer()),
      useInvoicePostingHooks(salesStockHooks(invoiceDeps, engine)),
      // Every step of an order: the credit limit needs `plan.bypassCredit`, which only the posting path reads before the transaction.
      posting.useStepHandler(SALES_ORDER, (tx, step, plan) =>
        orderStep(tx, engine(), step, plan),
      ),
    );
    // Money paid ahead against an order (dot 5): a receipt may name the order, and its `advancePaid` follows the receipts.
    if (container.has(journalReferencesToken))
      this.releases.push(
        container
          .resolve(journalReferencesToken)
          .register(SALES_ORDER_TYPE, salesOrderReference),
      );
    this.releases.push(
      posting.usePostListener((tx, voucher) =>
        writeSalesAdvancePaid(tx, voucher),
      ),
      posting.useCancelListener((tx, voucher) =>
        writeSalesAdvancePaid(tx, voucher),
      ),
    );
    // The boxes of the electronic invoice a person types on a sales invoice (dot 0): the template code, series and number have a form.
    this.releases.push(
      container.resolve(documentServiceToken).useSaveCheck(einvoiceSaveCheck),
    );
    if (!container.has(authorizationToken)) return;
    const authz = container.resolve(authorizationToken);
    authz.ui.sections.add({
      name: 'erp2.sales',
      title: appText('sales.permissions.section'),
      parent: 'administration',
    });
    for (const item of SALES_ITEMS) {
      authz.settings.add({
        id: item.id,
        title: appText(`sales.permissions.${item.title}`),
        actions: item.actions.map((name) => ({
          name,
          title: appText(`sales.permissions.actions.${name}`),
        })),
      });
      authz.ui.place(
        { type: 'settings', id: item.id },
        { section: 'erp2.sales' },
      );
    }
  }
}

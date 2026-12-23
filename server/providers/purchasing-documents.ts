import { loggingToken } from '@nocobase/app-server/logging';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import type { ScheduleExecutor } from '@nocobase/jobs';
import type { Application } from '@nocobase/app-server/application';
import { ServiceProvider } from '@nocobase/service-provider';

import { journalReferencesToken } from '../accounting/journal-references.js';
import { advancePaidOf, ADVANCE_TABLE } from '../accounting/ledger-sql.js';
import { numberOf } from '../accounting/posting-math.js';
import { postingServiceToken } from '../accounting/posting.js';
import { text } from '../accounting/records.js';
import { useInvoicePostingHooks } from '../accounting/invoice-build.js';
import { useAllocationListener } from '../accounting/payments.js';
import {
  cashLossHooks,
  cashLossReceipts,
  syncChargeSuppliers,
  syncPaymentSuppliers,
} from '../purchasing/cash-hooks.js';
import { releaseChargePayments } from '../purchasing/charge-release.js';
import { slipNumberTaken } from '../purchasing/payment-slips.js';
import { DocumentChain } from '../documents/chain.js';
import { documentRegistryToken } from '../documents/registry.js';
import {
  documentServiceToken,
  type DocumentCaller,
} from '../documents/service.js';
import { purchasingDeps } from '../purchasing/deps.js';
import {
  takeAdvancesBeforeApproval,
  takeAdvancesBeforeFlowApproval,
} from '../purchasing/invoice-advances.js';
import { goodsHooks } from '../purchasing/invoice-hooks.js';
import { enteredByReturn } from '../purchasing/invoice-return.js';
import { settleReturnedOrders } from '../purchasing/return-orders.js';
import { runTransit } from '../purchasing/transit.js';
import {
  joinWaitsBeforeApproval,
  joinWaitsBeforeFlowApproval,
} from '../purchasing/order-arrivals.js';
import {
  NUMBERING_TIME_ZONE,
  numberingServiceToken,
} from '../numbering/service.js';
import {
  buildLandedLines,
  landedRules,
  landedStepHandler,
} from '../purchasing/landed.js';
import {
  refuseInvoiceCancel,
  refuseReceiptCancel,
} from '../purchasing/landed-links.js';
import { LANDED_COST, landedCostType } from '../purchasing/landed-types.js';
import { processEngineToken } from '../process/engine.js';
import {
  PURCHASE_ORDER,
  PURCHASE_RECEIPT,
  purchasingDocumentTypes,
} from '../purchasing/documents.js';
import { orderRules, orderStep } from '../purchasing/order.js';
import { syncRequestChain } from '../purchasing/request-chain.js';
import { orderQuotationStep } from '../purchasing/quote-links.js';
import {
  orderRequestStep,
  refreshRequestsOfReceipt,
} from '../purchasing/request-links.js';
import {
  afterReceiptStep,
  beforeReceiptCancel,
  buildReceiptLines,
  receiptComposer,
  receiptRules,
  receiptVoucher,
} from '../purchasing/receipt.js';
import { registerStockVoucherType, useStockGlComposer } from '../stock/gl.js';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { stockLedgerServiceToken } from '../stock/ledger.js';
import { booksSwitch } from '../features/books.js';
import { featuresServiceToken } from '../features/service.js';
import { receiptAssetsAfterStep } from '../assets/receipt-assets.js';

type Row = Record<string, unknown>;

/** The approved states of an order, as a payment against it reads them. */
const APPROVED = ['approved', 'active', 'paused', 'completed', 'closed'];

/**
 * Registers the purchase order and the goods receipt (docs/design/mua-hang-fields/dot-1-don-va-nhan.md) with their
 * rules, the receipt's ledger and books, and the order as something a payment can be made against. After the stock
 * provider: a receipt writes the stock ledger.
 */
export default class PurchasingDocumentsProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/purchasing-documents';
  private readonly releases: (() => void)[] = [];
  private transitJob?: ScheduleExecutor;

  /**
   * Its own job, not one of the accounting jobs: goods on their way are entered with Kế toán off too. A second run, or a
   * second process, finds them entered.
   */
  override async start(): Promise<void> {
    const container = this.app.container;
    if (!container.has(jobExecutorServiceToken)) return;
    const database = container.resolve(databaseManagerToken);
    const posting = container.resolve(postingServiceToken);
    this.transitJob = container
      .resolve(jobExecutorServiceToken)
      .getScheduleExecutor('erp2.purchasing');
    await this.transitJob.addJob({
      name: 'goodsInTransit',
      options: { cron: '30 0 * * *', tz: NUMBERING_TIME_ZONE },
      payload: {},
      execute: async () => {
        const result = await runTransit(database.connection(), posting);
        if (!container.has(loggingToken)) return;
        const logger = container.resolve(loggingToken).getLogger('purchasing');
        for (const one of result.refused)
          logger.warn(
            { invoice: one.invoice, error: (one.error as Error).message },
            'goods in transit not entered',
          );
      },
    });
    await this.transitJob.setup();
  }

  override async boot(): Promise<void> {
    const container = this.app.container;
    const registry = container.resolve(documentRegistryToken);
    const documents = container.resolve(documentServiceToken);
    const posting = container.resolve(postingServiceToken);
    const stock = container.resolve(stockLedgerServiceToken);
    const deps = purchasingDeps(container);
    const chain = new DocumentChain(registry);
    const cash = { posting: () => posting, stock: () => stock };
    const numbering = () => container.resolve(numberingServiceToken);
    // Money is recorded as paid at once by whoever may make a payment.
    const canPay = async (caller: DocumentCaller) => {
      const payment = registry.get('paymentEntry');
      return (
        !!payment &&
        (await documents.roleScope(caller, payment, 'create')) !== false
      );
    };
    numbering().useReserved('paymentEntry', slipNumberTaken);
    const losses = cashLossHooks(cash);
    const receipts = cashLossReceipts(cash);
    const landedSteps = landedStepHandler(posting, {
      stock: () => stock,
      numbering,
    });
    // The request figures follow every step of an order, after the order's own checks.
    const orderSteps: typeof orderStep = async (tx, step) => {
      await orderStep(tx, step);
      if (!container.has(processEngineToken)) return;
      const off = await deps.closed(tx);
      // The quotations first: the locks are always taken quotation, then material request.
      await orderQuotationStep(
        tx,
        container.resolve(processEngineToken),
        step,
        !off.has('quotations'),
      );
      await orderRequestStep(
        tx,
        container.resolve(processEngineToken),
        step,
        !off.has('materialRequests'),
      );
    };
    for (const type of purchasingDocumentTypes(orderSteps, {
      postingDate: 'postingDate',
      // A difference of half a unit is the round-off of the money, as the invoices say.
      balanceAllowance: 'half',
      party: (record) => {
        const id = text(record.supplier);
        return id ? { type: 'supplier', id } : null;
      },
      build: buildReceiptLines,
    }))
      this.releases.push(registry.add(type));
    this.releases.push(
      registry.add(
        landedCostType({
          postingDate: 'postingDate',
          remarks: 'remarks',
          build: buildLandedLines,
        }),
      ),
      documents.useRules(
        LANDED_COST,
        // Money is recorded as paid by whoever may make a payment.
        landedRules(canPay),
      ),
      posting.useStepHandler(LANDED_COST, async (tx, step, plan) => {
        await landedSteps(tx, step, plan);
        // Cash paid for a cost is a purchase of that day from that seller (the 5.000.000 rule).
        await syncChargeSuppliers(tx, cash, 'landedCostCharges', step.id);
      }),
      useInvoicePostingHooks({
        afterCancel: (tx, invoice) =>
          refuseInvoiceCancel(tx, String(invoice.id)),
      }),
    );
    const receiptWaitDeps = {
      database: () => container.resolve(databaseManagerToken).connection(),
      documents: () => documents,
      registry: () => registry,
    };
    this.releases.push(
      // The invoice of an order takes what was paid ahead for it when it is confirmed (ERPNext's `validate` on submit).
      documents.useBeforeApproval(
        'purchaseInvoice',
        takeAdvancesBeforeApproval({
          database: () => container.resolve(databaseManagerToken).connection(),
          documents: () => documents,
          registry: () => registry,
        }),
      ),
      documents.useBeforeFlowApproval(
        'purchaseInvoice',
        takeAdvancesBeforeFlowApproval({
          database: () => container.resolve(databaseManagerToken).connection(),
          documents: () => documents,
          registry: () => registry,
        }),
      ),
      documents.useRules(
        PURCHASE_ORDER,
        orderRules(deps, (context, id) =>
          syncRequestChain(context, { chain, documents }, id),
        ),
      ),
      documents.useRules(PURCHASE_RECEIPT, receiptRules(deps, canPay)),
      // A receipt of an order takes the goods an invoice approved since then waits for (`order-arrivals.ts`).
      documents.useBeforeApproval(
        PURCHASE_RECEIPT,
        joinWaitsBeforeApproval(receiptWaitDeps),
      ),
      documents.useBeforeFlowApproval(
        PURCHASE_RECEIPT,
        joinWaitsBeforeFlowApproval(receiptWaitDeps),
      ),
      useStockGlComposer(PURCHASE_RECEIPT, receiptComposer()),
      useStockGlComposer('purchaseInvoice', {
        ownEntries: true,
        entered: (tx, voucher, row) =>
          enteredByReturn(tx, voucher.id, String(row.voucherDetailNo)),
      }),
      // Before the goods are taken back the rows of value standing on them go.
      useInvoicePostingHooks(losses.before),
      useInvoicePostingHooks(
        goodsHooks(
          { ...deps, stock: () => stock },
          () =>
            container.has(processEngineToken)
              ? container.resolve(processEngineToken)
              : null,
          () => posting,
        ),
      ),
      // After the goods are in: what cash takes from this invoice, and from others of its day.
      useInvoicePostingHooks(losses.after),
      registerStockVoucherType(posting, stock, {
        type: PURCHASE_RECEIPT,
        load: (tx, id) => receiptVoucher(tx, id, posting, numbering),
        beforeCancel: async (tx, id) => {
          await receipts.beforeCancel(tx, id);
          await beforeReceiptCancel(tx, id);
          await refuseReceiptCancel(tx, id);
          await releaseChargePayments(tx, posting, 'buyingCharge', id);
        },
        after: async (tx, step) => {
          await afterReceiptStep(tx, step, posting);
          // K57d: the draft cards of a receipt's fixed-asset rows (made when it is approved, let go of when it is cancelled).
          await receiptAssetsAfterStep(
            {
              documents: () => documents,
              booksOff: booksSwitch(container).booksOff,
              shortForms: async (tx) =>
                container.has(featuresServiceToken) &&
                (await container.resolve(featuresServiceToken).closed(tx)).has(
                  'fullEntry',
                ),
              callerFor: (userId) =>
                container.has(authorizationToken)
                  ? {
                      authz: container
                        .resolve(authorizationToken)
                        .for({
                          principal: { type: 'user' as const, id: userId },
                        }),
                      userId,
                    }
                  : undefined,
            },
            tx,
            step,
          );
          await receipts.after(tx, step.id);
          await syncChargeSuppliers(
            tx,
            cash,
            'purchaseReceiptCharges',
            step.id,
          );
          if (container.has(processEngineToken))
            // A return changes what the order has received, and no source link says so.
            await settleReturnedOrders(
              tx,
              container.resolve(processEngineToken),
              'purchaseReceiptItems',
              step.id,
            );
          if (container.has(processEngineToken))
            await refreshRequestsOfReceipt(
              tx,
              container.resolve(processEngineToken),
              step.id,
            );
        },
      }),
    );
    if (container.has(journalReferencesToken))
      this.releases.push(
        container.resolve(journalReferencesToken).register(PURCHASE_ORDER, {
          read: readOrderReference,
        }),
      );
    // What was paid in advance against an order follows the payments as they are approved and cancelled.
    this.releases.push(
      posting.usePostListener((tx, voucher) => writeAdvancePaid(tx, voucher)),
      posting.useCancelListener((tx, voucher) => writeAdvancePaid(tx, voucher)),
      // Paying in cash, cancelling such a payment, or moving one onto an invoice by hand.
      posting.usePostListener((tx, voucher) =>
        voucher.type === 'paymentEntry'
          ? syncPaymentSuppliers(tx, cash, [voucher.id], voucher.actorId)
          : Promise.resolve(),
      ),
      posting.useCancelListener((tx, voucher) =>
        voucher.type === 'paymentEntry'
          ? syncPaymentSuppliers(tx, cash, [voucher.id], voucher.actorId)
          : Promise.resolve(),
      ),
      useAllocationListener((tx, ids) =>
        syncPaymentSuppliers(tx, cash, ids, null),
      ),
    );
  }

  override async shutdown(): Promise<void> {
    await this.transitJob?.shutdown();
    for (const release of this.releases.splice(0).reverse()) release();
  }
}

async function readOrderReference(tx: DatabaseConnection, id: string) {
  const row = await tx.query
    .selectFrom('purchaseOrders')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!row) return null;
  return {
    kind: 'order' as const,
    number: text(row.number),
    approved: APPROVED.includes(String(row.status)),
    party: text(row.supplier),
    fullyBilled: numberOf(row.progressInvoiced) >= 100,
    closed: row.status === 'closed',
    total: numberOf(row.baseGrandTotal),
    advancePaid: numberOf(row.advancePaid),
  };
}

async function writeAdvancePaid(
  tx: DatabaseConnection,
  voucher: { readonly type: string; readonly id: string },
): Promise<void> {
  if (voucher.type !== 'paymentEntry' && voucher.type !== 'journalEntry')
    return;
  const knex = await tx.client();
  const rows = (await (knex as import('knex').Knex)(ADVANCE_TABLE)
    .distinct('against_voucher_no')
    .where({
      voucher_type: voucher.type,
      voucher_no: voucher.id,
      against_voucher_type: PURCHASE_ORDER,
    })) as Row[];
  for (const row of rows) {
    const id = String(row.against_voucher_no);
    await tx.query
      .updateTable('purchaseOrders')
      .set({ advancePaid: await advancePaidOf(tx, PURCHASE_ORDER, id) })
      .where('id', '=', id)
      .execute();
  }
}

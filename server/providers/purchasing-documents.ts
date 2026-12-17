import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import type { Application } from '@nocobase/app-server/application';
import { ServiceProvider } from '@nocobase/service-provider';

import { journalReferencesToken } from '../accounting/journal-references.js';
import { advancePaidOf, ADVANCE_TABLE } from '../accounting/ledger-sql.js';
import { numberOf } from '../accounting/posting-math.js';
import { postingServiceToken } from '../accounting/posting.js';
import { text } from '../accounting/records.js';
import { accountingServiceToken } from '../accounting/service.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { featuresServiceToken } from '../features/service.js';
import {
  PURCHASE_ORDER,
  PURCHASE_RECEIPT,
  purchasingDocumentTypes,
} from '../purchasing/documents.js';
import { orderRules, orderStep } from '../purchasing/order.js';
import {
  afterReceiptStep,
  beforeReceiptCancel,
  buildReceiptLines,
  receiptComposer,
  receiptRules,
  receiptVoucher,
} from '../purchasing/receipt.js';
import type { PurchasingDeps } from '../purchasing/shared.js';
import { registerStockVoucherType, useStockGlComposer } from '../stock/gl.js';
import { stockLedgerServiceToken } from '../stock/ledger.js';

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

  override async boot(): Promise<void> {
    const container = this.app.container;
    const registry = container.resolve(documentRegistryToken);
    const documents = container.resolve(documentServiceToken);
    const posting = container.resolve(postingServiceToken);
    const stock = container.resolve(stockLedgerServiceToken);
    const deps: PurchasingDeps = {
      connection: () => container.resolve(databaseManagerToken).connection(),
      closed: async (tx) =>
        container.has(featuresServiceToken)
          ? container.resolve(featuresServiceToken).closed(tx)
          : new Set(),
      holdsRole: (userId, role) =>
        container.resolve(accountingServiceToken).holdsRole(userId, role),
    };
    for (const type of purchasingDocumentTypes(orderStep, {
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
      documents.useRules(PURCHASE_ORDER, orderRules(deps)),
      documents.useRules(PURCHASE_RECEIPT, receiptRules(deps)),
      useStockGlComposer(PURCHASE_RECEIPT, receiptComposer()),
      registerStockVoucherType(posting, stock, {
        type: PURCHASE_RECEIPT,
        load: (tx, id) => receiptVoucher(tx, id),
        beforeCancel: beforeReceiptCancel,
        after: afterReceiptStep,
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
    );
  }

  override async shutdown(): Promise<void> {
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

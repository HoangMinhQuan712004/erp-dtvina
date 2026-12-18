import type { DatabaseConnection } from '@nocobase/db';

import type { InvoicePostingHooks } from '../accounting/invoice-build.js';
import { flag, text } from '../accounting/records.js';
import {
  dropInvoiceLosses,
  invoicesOfReceipt,
  syncCashLosses,
  type CashDeps,
} from './cash-loss.js';
import { planCash } from './cash-rule.js';
import { refuse, type Row } from './shared.js';

/** When the cash rule of buying is worked out again (`cash-loss.ts`). */

export async function syncPaymentSuppliers(
  tx: DatabaseConnection,
  deps: CashDeps,
  paymentIds: readonly string[],
  actorId: string | null | undefined,
): Promise<void> {
  if (!paymentIds.length) return;
  const rows = await tx.query
    .selectFrom('paymentEntries')
    .select(['party', 'partyType', 'paymentType'])
    .where('id', 'in', [...paymentIds])
    .execute<Row>();
  const suppliers = rows
    .filter((row) => row.partyType === 'supplier' && row.paymentType === 'pay')
    .map((row) => String(row.party));
  for (const supplier of [...new Set(suppliers)].sort())
    await syncCashLosses(tx, deps, supplier, actorId ?? null);
}

/**
 * After a voucher with costs paid in cash is confirmed or cancelled: what was bought from those sellers that day changed,
 * so the tax of their other invoices of the day is worked out again.
 */
export async function syncChargeSuppliers(
  tx: DatabaseConnection,
  deps: CashDeps,
  table: 'purchaseReceiptCharges' | 'landedCostCharges',
  documentId: string,
): Promise<void> {
  const rows = await tx.query
    .selectFrom(table)
    .select(['supplier'])
    .where('documentId', '=', documentId)
    .where('paymentSource', '=', 'cash')
    .execute<Row>();
  const suppliers = rows.flatMap((row) => text(row.supplier) ?? []);
  for (const supplier of [...new Set(suppliers)].sort())
    await syncCashLosses(tx, deps, supplier, null);
}

export function cashLossHooks(deps: CashDeps): {
  before: InvoicePostingHooks;
  after: InvoicePostingHooks;
} {
  return {
    before: {
      // "Trả tiền luôn" in cash that loses tax asks the person first.
      beforePost: async (context, invoice, spec) => {
        if (spec.kind !== 'purchase' || !flag(invoice.isPaid)) return;
        if (flag(invoice.cashConfirmed)) return;
        const id = String(invoice.id);
        const supplier = text(invoice.supplier);
        if (!supplier) return;
        const [found] = await planCash(context.connection, supplier, [id], {
          approving: [id],
        });
        const own = found?.losses.filter((loss) => !loss.paymentId) ?? [];
        if (!own.length) return;
        refuse(
          'PURCHASING_PAY_CASH_CONFIRM',
          'Paying 5 million or more in cash loses the VAT deduction and the expense: confirm it.',
          'cashConfirmed',
          {
            lostVat: own.reduce((sum, loss) => sum + loss.lostVat, 0),
            disallowed: own.reduce((sum, loss) => sum + loss.amount, 0),
          },
        );
      },
      afterCancel: async (tx, invoice, spec, step) => {
        if (spec.kind !== 'purchase') return;
        await dropInvoiceLosses(
          tx,
          deps,
          String(invoice.id),
          step?.actorId ?? null,
        );
      },
    },
    after: {
      afterPost: async (tx, invoice, spec, step) => {
        const supplier = text(invoice.supplier);
        if (spec.kind === 'purchase' && supplier)
          await syncCashLosses(tx, deps, supplier, step?.actorId ?? null);
      },
      // The day's total drops: other invoices of that day may get their tax back.
      afterCancel: async (tx, invoice, spec, step) => {
        const supplier = text(invoice.supplier);
        if (spec.kind === 'purchase' && supplier)
          await syncCashLosses(tx, deps, supplier, step?.actorId ?? null);
      },
    },
  };
}

export function cashLossReceipts(deps: CashDeps): {
  beforeCancel: (tx: DatabaseConnection, receiptId: string) => Promise<void>;
  after: (tx: DatabaseConnection, receiptId: string) => Promise<void>;
} {
  const suppliersOf = async (tx: DatabaseConnection, receiptId: string) => {
    const row = await tx.query
      .selectFrom('purchaseReceipts')
      .select(['supplier'])
      .where('id', '=', receiptId)
      .executeTakeFirst<Row>();
    return text(row?.supplier);
  };
  return {
    beforeCancel: async (tx, receiptId) => {
      for (const one of await invoicesOfReceipt(tx, receiptId))
        await dropInvoiceLosses(tx, deps, one.invoice, null);
    },
    // More has arrived, or less: the tax of goods on their way follows them.
    after: async (tx, receiptId) => {
      const supplier = await suppliersOf(tx, receiptId);
      if (supplier) await syncCashLosses(tx, deps, supplier, null);
    },
  };
}

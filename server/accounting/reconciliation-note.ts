import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { AccountingError } from './errors.js';
import { flag, text } from './records.js';

type Row = Record<string, unknown>;

/**
 * The credit or debit note that the reconciliation tool makes for a return invoice (`reconcile_dr_cr_note`) skips the check of an
 * invoice's outstanding amount, as every credit and debit note does. Two reconciliations of the same invoice at once would then each
 * pass the tool's own check and both be approved; the approval of the second runs after the posting path has locked the invoice and
 * read its outstanding amount back, so it is here that the invoice is found to owe less than nothing and the approval is refused.
 */
export async function assertNoteWithinOutstanding(
  tx: DatabaseConnection,
  entryId: string,
): Promise<void> {
  const knex = await tx.client<Knex>();
  const entry = (await knex('journal_entries')
    .select('is_system_generated', 'voucher_type')
    .where('id', entryId)
    .first()) as Row | undefined;
  if (
    !entry ||
    !flag(entry.is_system_generated) ||
    (text(entry.voucher_type) !== 'creditNote' &&
      text(entry.voucher_type) !== 'debitNote')
  )
    return;
  const lines = (await knex('journal_entry_accounts')
    .select('reference_type', 'reference_name')
    .where('document_id', entryId)) as Row[];
  for (const line of lines) {
    const type = text(line.reference_type);
    const table =
      type === 'salesInvoice'
        ? 'sales_invoices'
        : type === 'purchaseInvoice'
          ? 'purchase_invoices'
          : null;
    if (!table || !text(line.reference_name)) continue;
    const invoice = (await knex(table)
      .select('number', 'is_return', 'outstanding_amount')
      .where('id', String(line.reference_name))
      .first()) as Row | undefined;
    if (!invoice || flag(invoice.is_return)) continue;
    if (Number(invoice.outstanding_amount) < -0.009)
      throw new AccountingError(
        'ACCOUNTING_RECON_NOTE_OUTSTANDING',
        `The invoice ${text(invoice.number) ?? String(line.reference_name)} owes less than the note pays: it was reconciled at the same time by someone else.`,
        'referenceName',
        { outstanding: Number(invoice.outstanding_amount) },
      );
  }
}

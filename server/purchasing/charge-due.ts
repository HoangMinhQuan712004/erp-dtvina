import type { DatabaseConnection } from '@nocobase/db';

import { templateDueDate } from '../accounting/invoice-due-date.js';
import {
  readParty,
  readPartyGroup,
  readTermsTemplate,
} from '../accounting/invoice-store.js';
import { PURCHASE_INVOICE } from '../accounting/invoice-types.js';
import { readCompany } from '../accounting/company.js';
import { text } from '../accounting/records.js';
import type { Row } from './shared.js';

/**
 * When an owed charge is due: by the payment terms an invoice of that supplier would take (the supplier's, else its
 * group's, else the company's: the same readers `invoice-rules.ts` uses), counted from the posting date; the posting date
 * itself without terms in use (as ERPNext). Kept on the charge line, so that a repost gives the same entries.
 */
export async function assignChargeDueDates(
  tx: DatabaseConnection,
  table: 'landedCostCharges' | 'purchaseReceiptCharges',
  rows: readonly Row[],
  date: string,
): Promise<void> {
  const company = await readCompany(tx);
  for (const row of rows) {
    const supplier = text(row.supplier);
    const owed =
      row.sourceKind !== 'invoice' && !text(row.paymentSource) && supplier;
    let due: string | null = null;
    if (owed) {
      const party = await readParty(tx, PURCHASE_INVOICE, supplier);
      const group = party?.groupId
        ? await readPartyGroup(tx, PURCHASE_INVOICE, party.groupId)
        : undefined;
      const terms =
        party?.paymentTerms ?? group?.paymentTerms ?? company.paymentTerms;
      const template = terms ? await readTermsTemplate(tx, terms) : undefined;
      due = template?.active ? templateDueDate(template.rows, date) : date;
    }
    await tx.query
      .updateTable(table)
      .set({ dueDate: due })
      .where('id', '=', String(row.id))
      .execute();
  }
}

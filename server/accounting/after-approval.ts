import type { DocumentTypeDefinition } from '../documents/registry.js';
import { postingInUse } from './posting.js';

/**
 * What an approved voucher may still be edited in, as ERPNext's `allow_on_submit` fields say it
 * (`accounts/doctype/*.json`, the fields of stage 1 that erp2 has), and what an edit of them does to the ledgers
 * (`on_update_after_submit`: `check_if_fields_updated` then `repost_accounting_entries`, controllers/accounts_controller.py:1577):
 * the cost centre, the account heads and the other fields the entries are made from write the entries again; the others (the
 * title, the party's name, the customer's order number) change the row and nothing else.
 *
 * `repost` names the fields (and `lines.<key>.<column>`) whose change writes the entries again.
 */
export function afterApprovalOf(
  type: string,
  config: {
    readonly fields: readonly string[];
    readonly lines?: Readonly<Record<string, readonly string[]>>;
    readonly repost: readonly string[];
  },
): NonNullable<DocumentTypeDefinition['afterApproval']> {
  return {
    fields: config.fields,
    ...(config.lines ? { lines: config.lines } : {}),
    onChange: async (tx, change) => {
      if (!change.changed.some((name) => config.repost.includes(name))) return;
      await postingInUse().repost(tx, {
        type,
        id: change.id,
        actorId: change.actorId,
      });
    },
  };
}

/** The `allow_on_submit` fields of the sales invoice, the purchase invoice, the payment entry and the journal entry. */
export const AFTER_APPROVAL = {
  salesInvoice: {
    fields: ['costCenter', 'poNo', 'poDate', 'additionalDiscountAccount'],
    lines: {
      items: ['incomeAccount', 'costCenter', 'discountAccount'],
      taxes: ['accountHead', 'costCenter'],
    },
    repost: [
      'costCenter',
      'additionalDiscountAccount',
      'lines.items.incomeAccount',
      'lines.items.costCenter',
      'lines.items.discountAccount',
      'lines.taxes.accountHead',
      'lines.taxes.costCenter',
    ],
  },
  purchaseInvoice: {
    fields: ['costCenter', 'cashBankAccount', 'writeOffAccount', 'isOpening'],
    lines: {
      items: ['expenseAccount', 'costCenter'],
      taxes: ['accountHead', 'costCenter'],
    },
    repost: [
      'costCenter',
      'cashBankAccount',
      'writeOffAccount',
      'isOpening',
      'lines.items.expenseAccount',
      'lines.items.costCenter',
      'lines.taxes.accountHead',
      'lines.taxes.costCenter',
    ],
  },
  paymentEntry: {
    fields: ['costCenter', 'partyName'],
    lines: { deductions: ['costCenter'] },
    repost: ['costCenter', 'lines.deductions.costCenter'],
  },
  journalEntry: {
    fields: ['title', 'payToRecdFrom'],
    lines: { accounts: ['costCenter'] },
    repost: ['lines.accounts.costCenter'],
  },
} as const;

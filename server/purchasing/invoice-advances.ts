import type { DatabaseConnection } from '@nocobase/db';

import { flag } from '../accounting/records.js';
import type {
  BeforeApprovalHook,
  DocumentService,
} from '../documents/service.js';
import type { DocumentRegistry } from '../documents/registry.js';

/**
 * What was paid ahead for an order is taken by its invoice at the moment the invoice is confirmed, not only when the draft
 * was saved. ERPNext runs `validate` again on submit (`AccountsController.validate`: with `allocate_advances_automatically`
 * and no paying at once it calls `set_advances`), so a payment made against the order after the draft was written still
 * reduces what the invoice owes. The save of the draft already does that work (`checkInvoice`, mode `save`): confirming
 * saves it once more, in the step's own transaction, so the advance rows, the totals and the payment ledger agree.
 */
export function takeAdvancesBeforeApproval(deps: {
  readonly database: () => DatabaseConnection;
  readonly documents: () => DocumentService;
  readonly registry: () => DocumentRegistry;
}): BeforeApprovalHook {
  return refreshAdvances(deps, ['draft', 'returned']);
}

/**
 * The same, for an invoice an approval flow approves: the flow ended after the person who sent it chose their advances, so the
 * last approver's decision takes what was paid meanwhile (ERPNext runs `validate` again on submit whoever submits). The
 * invoice waits for approval (`review`), which cannot be edited: it is opened as a returned one for the re-save, in the same
 * transaction, and put back as it was.
 */
export function takeAdvancesBeforeFlowApproval(deps: {
  readonly database: () => DatabaseConnection;
  readonly documents: () => DocumentService;
  readonly registry: () => DocumentRegistry;
}): BeforeApprovalHook {
  return refreshAdvances(deps, ['review']);
}

function refreshAdvances(
  deps: {
    readonly database: () => DatabaseConnection;
    readonly documents: () => DocumentService;
    readonly registry: () => DocumentRegistry;
  },
  statuses: readonly string[],
): BeforeApprovalHook {
  return async (caller, step) => {
    const row = await deps
      .database()
      .query.selectFrom('purchaseInvoices')
      .select(['status', 'allocateAdvancesAutomatically', 'isPaid', 'isReturn'])
      .where('id', '=', step.id)
      .executeTakeFirst<Record<string, unknown>>();
    if (
      !row ||
      !statuses.includes(String(row.status)) ||
      !flag(row.allocateAdvancesAutomatically) ||
      flag(row.isPaid) ||
      flag(row.isReturn)
    )
      return;
    const type = deps.registry().get('purchaseInvoice');
    const documents = deps.documents();
    // Someone who may confirm but not edit leaves the rows as they were saved.
    if (!type || (await documents.roleScope(caller, type, 'update')) === false)
      return;
    const reopen = String(row.status) === 'review';
    if (reopen)
      await deps
        .database()
        .query.updateTable('purchaseInvoices')
        .set({ status: 'returned' })
        .where('id', '=', step.id)
        .execute();
    try {
      await documents.update(caller, 'purchaseInvoice', step.id, {
        allocateAdvancesAutomatically: true,
      });
    } finally {
      if (reopen)
        await deps
          .database()
          .query.updateTable('purchaseInvoices')
          .set({ status: 'review' })
          .where('id', '=', step.id)
          .execute();
    }
  };
}

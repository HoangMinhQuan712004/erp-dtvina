import { AccountingError } from './errors.js';

/**
 * The immutable ledger's refusal of a repost that deletes cancelled entries (`delete_cancelled_entries` of repost_accounting_ledger:
 * ERPNext lets it, which defeats the setting; decision 6 of the coordinator, 2026-11-28, and 8.3 of docs/design/accounting-fields/
 * gd2-so-ky-chieu.md refuse it while `enable_immutable_ledger` is on). The repost tool is step B12; it calls this before it
 * deletes. A cancelled document is never deleted, whatever the setting, because `DocumentService.remove` only deletes drafts.
 */
export function assertCanDeleteCancelledEntries(settings: {
  readonly enableImmutableLedger: boolean;
}): void {
  if (!settings.enableImmutableLedger) return;
  throw new AccountingError(
    'ACCOUNTING_IMMUTABLE_REPOST_DELETE',
    'Cancelled entries cannot be deleted while the immutable ledger is on.',
  );
}

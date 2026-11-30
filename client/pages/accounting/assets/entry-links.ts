/**
 * Two buttons of an approved card that open another screen (asset.js `refresh`, :100-215): "Create > Depreciation Entry" and
 * "View > Accounting Ledger". Names and rules with no component in them, so a test can read them.
 */

/** The statuses `refresh` offers the entry in: an approved card, depreciating or fully depreciated. */
const ENTRY_STATUSES = [
  'submitted',
  'partiallyDepreciated',
  'fullyDepreciated',
] as const;

/**
 * "Depreciation Entry" shows when the card does not work its depreciation out itself (`!frm.doc.calculate_depreciation`): the person
 * books it by hand in a journal entry, and the screen opens that entry with its two lines filled.
 */
export function showsDepreciationEntry(card: {
  readonly approved: boolean;
  readonly assetStatus: string;
  readonly calculateDepreciation: unknown;
  readonly canCreateEntry: boolean;
}): boolean {
  return (
    card.approved &&
    card.canCreateEntry &&
    card.calculateDepreciation !== true &&
    card.calculateDepreciation !== 'true' &&
    (ENTRY_STATUSES as readonly string[]).includes(card.assetStatus)
  );
}

/** Where "Depreciation Entry" leads: the journal entry form, filled from this card and not saved (`?fromAsset=<id>`). */
export const depreciationEntryTo = (createPath: string, assetId: string): string =>
  `${createPath}?fromAsset=${encodeURIComponent(assetId)}`;

/**
 * `should_show_accounting_ledger`: not for a capitalized card; not for an existing or composite-component card that has no purchase
 * invoice (it never made an entry); otherwise only when its category keeps capital work in progress (`enable_cwip_accounting`).
 */
export function showsAccountingLedger(card: {
  readonly approved: boolean;
  readonly assetStatus: string;
  readonly assetType: string;
  readonly hasPurchaseInvoice: boolean;
  readonly enableCwipAccounting: boolean;
  readonly canOpenLedger: boolean;
}): boolean {
  if (!card.approved || !card.canOpenLedger) return false;
  if (card.assetStatus === 'capitalized') return false;
  if (
    !card.hasPurchaseInvoice &&
    (card.assetType === 'existingAsset' ||
      card.assetType === 'compositeComponent')
  )
    return false;
  return card.enableCwipAccounting;
}

/**
 * Where "Accounting Ledger" leads: the general ledger on this card's voucher, from and to the day it is available for use
 * (`frappe.route_options = { voucher_no, from_date, to_date: available_for_use_date }`).
 */
export function assetLedgerTo(
  ledgerPath: string,
  asset: { readonly id: string; readonly availableForUseDate: string | null },
): string {
  const query = new URLSearchParams({ voucher: asset.id });
  if (asset.availableForUseDate) {
    query.set('from', asset.availableForUseDate);
    query.set('to', asset.availableForUseDate);
  }
  return `${ledgerPath}?${query}`;
}

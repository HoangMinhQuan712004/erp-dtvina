import type { DatabaseConnection } from '@nocobase/db';

import { dateText, flag, text } from '../accounting/records.js';
import type { FeatureKey } from '../features/manifest.js';
import { refuseInvoice } from './invoice-errors.js';
import { headLocation } from './locations.js';
import { lineField, type Row } from './shared.js';

/**
 * What the sales invoice takes from the tax industry groups and the business locations (docs/design/ban-hang-fields/
 * dot-6-nganh-thue-dia-diem.md, 1.4 and 2): the location defaults to the head office, a line's group to its item's; a location is used
 * only between its opening and closing day; an invoice that does not split tax (`taxMode = plain`) needs a group on every line, or the
 * direct tax cannot be worked out. Plain rows, so a save, an approval and a test run the same code.
 */

/** Fills what the person left empty: the location (head office) and each line's group (the item's). Returns the header values it set. */
export async function fillTaxAndLocation(
  tx: DatabaseConnection,
  header: Row,
  rows: Row[],
  closed?: { has(key: FeatureKey): boolean },
): Promise<Row> {
  const set: Row = {};
  // `salesTaxLocations` off: neither the place nor the group exists on the invoice (features.md), so nothing is filled.
  if (closed?.has('salesTaxLocations')) return set;
  if (!text(header.businessLocation)) {
    const head = await headLocation(tx);
    if (head) {
      header.businessLocation = head;
      set.businessLocation = head;
    }
  }
  const missing = rows.filter((row) => !text(row.taxIndustryGroup) && text(row.itemCode));
  if (missing.length) {
    const items = await tx.query
      .selectFrom('items')
      .select(['id', 'taxIndustryGroup'])
      .where(
        'id',
        'in',
        [...new Set(missing.map((row) => String(text(row.itemCode))))],
      )
      .execute<{ id: string; taxIndustryGroup: string | null }>();
    const groups = new Map(items.map((item) => [item.id, item.taxIndustryGroup]));
    for (const row of missing) {
      const group = groups.get(String(text(row.itemCode)));
      if (group) row.taxIndustryGroup = group;
    }
  }
  return set;
}

/** The refusals: `SALES_LOCATION_CLOSED` (400) and, for `taxMode = plain`, `SALES_TAX_GROUP_REQUIRED` (400). */
export async function checkTaxAndLocation(
  tx: DatabaseConnection,
  header: Row,
  rows: readonly Row[],
  closed?: { has(key: FeatureKey): boolean },
): Promise<void> {
  if (closed?.has('salesTaxLocations')) return;
  const location = text(header.businessLocation);
  const day = dateText(header.postingDate);
  if (location && day) {
    const place = await tx.query
      .selectFrom('businessLocations')
      .select(['name', 'openedOn', 'closedOn'])
      .where('id', '=', location)
      .executeTakeFirst<Row>();
    const opened = dateText(place?.openedOn);
    const closed = dateText(place?.closedOn);
    if (place && ((opened && day < opened) || (closed && day > closed)))
      refuseInvoice(
        'SALES_LOCATION_CLOSED',
        'The location is not open on the day of this invoice.',
        'businessLocation',
        { location: String(place.name) },
      );
  }
  if (text(header.taxMode) !== 'plain' || flag(header.isReturn)) return;
  for (const [index, row] of rows.entries())
    if (!text(row.taxIndustryGroup))
      refuseInvoice(
        'SALES_TAX_GROUP_REQUIRED',
        'An invoice that does not split tax needs a tax industry group on every line.',
        lineField(index, 'taxIndustryGroup'),
        { item: text(row.itemName) ?? text(row.itemCode) ?? '' },
      );
}

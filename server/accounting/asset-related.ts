import type { DatabaseConnection } from '@nocobase/db';

import type { RelatedHook } from '../documents/service.js';
import { JOURNAL_TYPE } from './journal-types.js';
import { SCHEDULE_ROWS_TABLE, SCHEDULE_TABLE } from './asset-schedule.js';

import { dateText } from './records.js';

type Row = Record<string, unknown>;

const text = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null;

/**
 * "Liên quan" of a fixed-asset card (record-page.md): the purchase invoice that made it, the sales invoice that sold it, the depreciation
 * entry booked up to the sale (or the scrap) and the scrap entry. Each is linked by a field of the card or of a row, not by a chain link, so
 * they are shown only (`DocumentService.useRelated`): they never stop the card being cancelled, the invoice and the entries have their
 * own rules for that (B20-3).
 */
export function assetRelated(): RelatedHook {
  return async (tx: DatabaseConnection, id: string) => {
    const card = await tx.query
      .selectFrom('assets')
      .select(['purchaseInvoice', 'journalEntryForScrap', 'disposalDate'])
      .where('id', '=', id)
      .executeTakeFirst<Row>();
    if (!card) return {};
    const ancestors: { type: string; id: string }[] = [];
    const descendants: { type: string; id: string }[] = [];
    const bought = text(card.purchaseInvoice);
    if (bought) ancestors.push({ type: 'purchaseInvoice', id: bought });

    const sales = await tx.query
      .selectFrom('salesInvoiceItems')
      .innerJoin(
        'salesInvoices',
        'salesInvoices.id',
        'salesInvoiceItems.documentId',
      )
      .select(['salesInvoices.id as id'])
      .where('salesInvoiceItems.asset', '=', id)
      .where('salesInvoices.status', '!=', 'cancelled')
      .execute<Row>();
    for (const row of sales)
      if (text(row.id))
        descendants.push({ type: 'salesInvoice', id: String(row.id) });

    // The depreciation entry made on the day of the sale or the scrap (`depreciate_asset`): the row of the live schedule that falls on
    // the disposal date and is booked. The entries of the ordinary periods are the schedule's own and are read in its tab.
    const disposal = dateText(card.disposalDate);
    if (disposal) {
      const booked = await tx.query
        .selectFrom(SCHEDULE_ROWS_TABLE)
        .innerJoin(
          SCHEDULE_TABLE,
          `${SCHEDULE_TABLE}.id`,
          `${SCHEDULE_ROWS_TABLE}.documentId`,
        )
        .select([`${SCHEDULE_ROWS_TABLE}.journalEntry as journalEntry`])
        .where(`${SCHEDULE_TABLE}.asset`, '=', id)
        .where(`${SCHEDULE_TABLE}.status`, '=', 'active')
        .where(`${SCHEDULE_ROWS_TABLE}.scheduleDate`, '=', disposal)
        .execute<Row>();
      for (const row of booked)
        if (text(row.journalEntry))
          descendants.push({
            type: JOURNAL_TYPE,
            id: String(row.journalEntry),
          });
    }
    const scrap = text(card.journalEntryForScrap);
    if (scrap) descendants.push({ type: JOURNAL_TYPE, id: scrap });
    return { ancestors, descendants };
  };
}

/** "Liên quan" of a purchase invoice: the cards it made (asset.json `purchase_invoice`). Shown only, as the card's own is. */
export function purchaseInvoiceCards(): RelatedHook {
  return async (tx: DatabaseConnection, id: string) => {
    const cards = await tx.query
      .selectFrom('assets')
      .select(['id'])
      .where('purchaseInvoice', '=', id)
      .where('status', '!=', 'cancelled')
      .orderBy('createdAt')
      .limit(100)
      .execute<Row>();
    return {
      descendants: cards.map((row) => ({ type: 'asset', id: String(row.id) })),
    };
  };
}

/** "Liên quan" of a sales invoice: the cards its rows sell (`sales_invoice_item.asset`). */
export function salesInvoiceCards(): RelatedHook {
  return async (tx: DatabaseConnection, id: string) => {
    const rows = await tx.query
      .selectFrom('salesInvoiceItems')
      .select(['asset'])
      .where('documentId', '=', id)
      .where('asset', 'is not', null)
      .execute<Row>();
    return {
      ancestors: [
        ...new Set(rows.map((row) => text(row.asset)).filter(Boolean)),
      ].map((asset) => ({ type: 'asset', id: String(asset) })),
    };
  };
}

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type { DocumentTrashHook } from '../documents/service.js';
import { AccountingError } from './errors.js';
import { JOURNAL_COLLECTION, JOURNAL_LINES_COLLECTION, JOURNAL_TYPE } from './journal-types.js';
import { ADVANCE_TABLE, GL_TABLE, PLE_TABLE } from './ledger-sql.js';
import { clearResultCache } from './reports/result-cache.js';
import { readSettings } from './settings.js';
import { UNRECONCILE_TYPE } from './unreconcile.js';

/**
 * What happens when a cancelled document is deleted, as Frappe and ERPNext do it (`.agents/rules/accounting.md`, "Xoá chứng từ đã huỷ").
 * Registered as a `DocumentService.onTrash` hook, so it runs inside the deleting transaction before the row goes:
 *
 * 1. Frappe's link check (`delete_doc.py` `check_if_doc_is_linked`): a document that another document names, and that is not itself
 *    cancelled, keeps it. Cancelled documents that name it are ignored. The known links are `LINKS` below.
 * 2. `AccountsController.on_trash` (accounts_controller.py:530), for a document that posts to the ledger: the immutable ledger refuses;
 *    the repost items and the unreconcile rows that name the voucher go (a cancelled repost document that names it refuses); the
 *    unreconcile documents made for it go; and, when Accounts Settings `delete_linked_ledger_entries` is on, the exchange gain or loss
 *    journals of the voucher, its general ledger, payment ledger and advance ledger rows go too. Off, the cancelled rows stay.
 * 3. The leftovers of the asset card (its depreciation schedules and their rows; `Asset.after_delete` removes its activity).
 */

/** A column of another table that names a document: `typeColumn` holds its type (or `type` is fixed), `nameColumn` its id. */
interface Link {
  readonly table: string;
  /** The table of the document the row belongs to (a line table), by `document_id`; absent: the table is the document. */
  readonly parent?: string;
  readonly typeColumn?: string;
  readonly type?: string;
  readonly nameColumn: string;
}

const LINKS: readonly Link[] = [
  { table: 'payment_entry_references', parent: 'payment_entries', typeColumn: 'reference_doctype', nameColumn: 'reference_name' },
  { table: 'journal_entry_accounts', parent: 'journal_entries', typeColumn: 'reference_type', nameColumn: 'reference_name' },
  { table: 'sales_invoice_advances', parent: 'sales_invoices', typeColumn: 'reference_type', nameColumn: 'reference_name' },
  { table: 'purchase_invoice_advances', parent: 'purchase_invoices', typeColumn: 'reference_type', nameColumn: 'reference_name' },
  { table: 'sales_invoices', type: 'salesInvoice', nameColumn: 'return_against' },
  { table: 'purchase_invoices', type: 'purchaseInvoice', nameColumn: 'return_against' },
  { table: 'payment_requests', typeColumn: 'reference_doctype', nameColumn: 'reference_name' },
  { table: 'sales_invoice_items', parent: 'sales_invoices', type: 'asset', nameColumn: 'asset' },
  { table: 'asset_movement_items', parent: 'asset_movements', type: 'asset', nameColumn: 'asset' },
  { table: 'asset_capitalization_asset_items', parent: 'asset_capitalizations', type: 'asset', nameColumn: 'asset' },
  { table: 'asset_capitalizations', type: 'asset', nameColumn: 'target_asset' },
  { table: 'asset_repairs', type: 'asset', nameColumn: 'asset' },
  { table: 'asset_value_adjustments', type: 'asset', nameColumn: 'asset' },
];

/** The first document that names `type:id` and is not cancelled, or `undefined` (`get_linked_docs`, method Delete). */
async function livingLinkTo(
  knex: Knex,
  type: string,
  id: string,
): Promise<{ readonly table: string; readonly id: string } | undefined> {
  for (const link of LINKS) {
    if (link.type !== undefined && link.type !== type) continue;
    const owner = link.parent ?? link.table;
    const query = knex(link.table).where(`${link.table}.${link.nameColumn}`, id);
    if (link.typeColumn) query.where(`${link.table}.${link.typeColumn}`, type);
    if (link.parent)
      query.join(owner, `${owner}.id`, `${link.table}.document_id`);
    query.whereNot(`${owner}.status`, 'cancelled');
    // A voucher naming itself is not a link (a credit note's own row).
    query.whereNot(`${owner}.id`, id);
    const row = (await query.select(`${owner}.id as owner`).first()) as
      | { owner: string }
      | undefined;
    if (row) return { table: owner, id: String(row.owner) };
  }
  return undefined;
}

/** `_remove_references_in_repost_doctypes` (accounts_controller.py:473). */
async function releaseRepostRows(
  knex: Knex,
  type: string,
  id: string,
): Promise<void> {
  for (const [items, parents, label] of [
    ['repost_payment_ledger_items', 'repost_payment_ledgers', 'repostPaymentLedger'],
    ['repost_accounting_ledger_items', 'repost_accounting_ledgers', 'repostAccountingLedger'],
  ] as const) {
    const rows = await knex(items)
      .join(parents, `${parents}.id`, `${items}.document_id`)
      .where({ [`${items}.voucher_type`]: type, [`${items}.voucher_no`]: id })
      .select<{ row: string; parent: string; status: string }[]>(
        `${items}.id as row`,
        `${parents}.id as parent`,
        `${parents}.status as status`,
      );
    // "The following cancelled repost entries exist ... Kindly delete these entries before continuing."
    const cancelled = rows.find((row) => row.status === 'cancelled');
    if (cancelled)
      throw new AccountingError(
        'ACCOUNTING_VOUCHER_LINKED',
        'A cancelled repost document still names this voucher; delete it first.',
        undefined,
        { linkedType: label, linkedId: cancelled.parent },
      );
    if (rows.length)
      await knex(items)
        .whereIn(
          'id',
          rows.map((row) => row.row),
        )
        .delete();
  }
}

/**
 * `_remove_references_in_unreconcile` (accounts_controller.py:442): the rows of other unreconcile documents that name the voucher go,
 * and the unreconcile documents made for it are deleted with it (ERPNext cancels an approved one first; cancelling links nothing again).
 */
async function releaseUnreconcile(
  knex: Knex,
  type: string,
  id: string,
): Promise<{ type: string; id: string }[]> {
  await knex('unreconcile_payment_entries')
    .where({ reference_doctype: type, reference_name: id })
    .delete();
  const own = await knex('unreconcile_payments')
    .where({ voucher_type: type, voucher_no: id })
    .select<{ id: string }[]>('id');
  return own.map((row) => ({ type: UNRECONCILE_TYPE, id: String(row.id) }));
}

/** `delete_exchange_gain_loss_journal` (utils.py:875): the cancelled exchange gain or loss journals that name the voucher. */
async function exchangeJournalsOf(
  tx: DatabaseConnection,
  type: string,
  id: string,
): Promise<{ type: string; id: string }[]> {
  if (!['salesInvoice', 'purchaseInvoice', 'paymentEntry', 'journalEntry'].includes(type))
    return [];
  const lines = await tx.query
    .selectFrom(JOURNAL_LINES_COLLECTION)
    .select(['documentId'])
    .where('referenceType', '=', type)
    .where('referenceName', '=', id)
    .execute<{ documentId: string }>();
  const ids = [...new Set(lines.map((line) => String(line.documentId)))].filter(
    (value) => value !== id,
  );
  if (!ids.length) return [];
  const journals = await tx.query
    .selectFrom(JOURNAL_COLLECTION)
    .select(['id'])
    .where('id', 'in', ids)
    .where('status', '=', 'cancelled')
    .where('voucherType', '=', 'exchangeGainOrLoss')
    .where('isSystemGenerated', '=', true)
    .execute<{ id: string }>();
  return journals.map((row) => ({ type: JOURNAL_TYPE, id: String(row.id) }));
}

/** The hook the accounting provider registers on `DocumentService.onTrash`. */
export function accountingTrash(): DocumentTrashHook {
  return async (tx, { type, id }) => {
    const knex = await tx.client<Knex>();
    const living = await livingLinkTo(knex, type.key, id);
    if (living)
      throw new AccountingError(
        'ACCOUNTING_VOUCHER_LINKED',
        'Another document that is not cancelled names this one; cancel or delete it first.',
        undefined,
        { linkedTable: living.table, linkedId: living.id },
      );
    const also: { type: string; id: string }[] = [];
    if (type.key === 'asset') {
      await knex('depreciation_schedule_rows')
        .whereIn('document_id', knex('asset_depreciation_schedules').where('asset', id).select('id'))
        .delete();
      await knex('asset_depreciation_schedules').where('asset', id).delete();
    }
    if (!type.accounting) return also;
    const settings = await readSettings(tx);
    // "Cancelled transactions cannot be deleted when Immutable Ledger is enabled."
    if (settings.enableImmutableLedger)
      throw new AccountingError(
        'ACCOUNTING_IMMUTABLE_DELETE',
        'A cancelled document cannot be deleted while the ledger is immutable.',
      );
    await releaseRepostRows(knex, type.key, id);
    also.push(...(await releaseUnreconcile(knex, type.key, id)));
    if (settings.deleteLinkedLedgerEntries) {
      also.push(...(await exchangeJournalsOf(tx, type.key, id)));
      clearResultCache();
      // Payment ledger: the voucher's own rows, and the delinked rows of other vouchers that were paid against it.
      await knex(PLE_TABLE)
        .where({ voucher_type: type.key, voucher_no: id })
        .orWhere((rows) => {
          rows
            .where({ against_voucher_type: type.key, against_voucher_no: id })
            .where('delinked', true);
        })
        .delete();
      await knex(GL_TABLE).where({ voucher_type: type.key, voucher_no: id }).delete();
      // `_remove_advance_payment_ledger_entries`: the rows of the voucher, and the rows of an advance paid against it.
      await knex(ADVANCE_TABLE)
        .where({ voucher_type: type.key, voucher_no: id })
        .orWhere({ against_voucher_type: type.key, against_voucher_no: id })
        .delete();
    }
    return also;
  };
}

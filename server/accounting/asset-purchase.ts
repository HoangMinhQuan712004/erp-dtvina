import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { readCategory } from './asset-rules.js';
import { ASSET } from './asset-types.js';
import { readCompany } from './company.js';
import { AccountingError } from './errors.js';
import type { InvoicePostingHooks } from './invoice-build.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import { flag, text } from './records.js';

/**
 * The purchase side of the fixed assets (docs/design/accounting-fields/gd3-tai-san.md 2.3), ported from ERPNext:
 * `purchase_invoice/services/expense_account.py` (the account a fixed-asset row books to), `stock/get_item_details.py:579` (what an
 * item fills in a row), `controllers/buying_controller.py` (`auto_make_assets`, `make_asset`, `update_fixed_asset`,
 * `validate_asset_return`) and `assets/doctype/asset/asset.py` (`get_asset_account`).
 *
 * erp2 has no stock, so an approved purchase invoice stands where ERPNext's "Update Stock" invoice or purchase receipt stands: it is the
 * document that makes the cards (ERPNext skips `process_fixed_asset` for an invoice that does not update stock) and the one the cards
 * of a category with capital work in progress must name (decision 15 of the coordinator).
 */

type Row = Record<string, unknown>;

const fail = (
  reason: ConstructorParameters<typeof AccountingError>[0],
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never => {
  throw new AccountingError(reason, message, field, metadata);
};

/**
 * The most cards one purchase row makes by itself when its item is not grouped. ERPNext has no such limit (`auto_make_assets` loops
 * `cint(d.qty)` times), but its worker dies slowly on a typing slip; erp2 made ten million cards from a row of 10,000,000 and the server
 * hung at 2.6 GB. Each card is a document with its finance books and schedule, 500 is far above any real purchase of single units,
 * and a bigger lot is what the item's "Create Grouped Asset" (`is_grouped_asset`) is for.
 */
export const MAX_AUTO_ASSET_CARDS = 500;

/**
 * The quantity a row of a non-grouped, auto-creating item may have, as `cint(d.qty)` of ERPNext reads it (a fraction counts as its whole
 * part): no more than `MAX_AUTO_ASSET_CARDS`. Refused before anything is made, naming the quantity cell of the row. The only refusal here
 * that ERPNext does not have; it is there so that a typing slip cannot hang the server.
 */
export function checkAutoCardQuantity(qty: number, index: number): void {
  const cards = Math.trunc(qty);
  if (cards > MAX_AUTO_ASSET_CARDS)
    fail(
      'ACCOUNTING_ASSET_AUTO_QTY_TOO_MANY',
      `Row ${index + 1}: ${cards} units would make ${cards} assets, more than ${MAX_AUTO_ASSET_CARDS}; turn on "Create Grouped Asset" in the item to make one asset for the lot.`,
      `lines.items.${index}.qty`,
      { max: MAX_AUTO_ASSET_CARDS },
    );
}

// ------------------------------------------------------------------------------------------------------------------ the row

/**
 * `get_asset_account` (asset.py:1308) for the capital-work-in-progress account: the category's row, else the company's column.
 */
export async function cwipAccountOf(
  tx: DatabaseConnection,
  categoryId: string,
): Promise<string> {
  const category = await readCategory(tx, categoryId);
  const company = await readCompany(tx);
  const account =
    text(category?.accounts?.capitalWorkInProgressAccount) ??
    company.capitalWorkInProgressAccount;
  if (!account)
    return fail(
      'ACCOUNTING_ASSET_CWIP_ACCOUNT_MISSING',
      `Set Capital Work In Progress Account in asset category ${categoryId} or in the company.`,
      'assetCategory',
    );
  return account;
}

/** `get_asset_category_account('fixed_asset_account', item=...)`: the category's own row, nothing from the company. */
export async function fixedAssetAccountOf(
  tx: DatabaseConnection,
  categoryId: string,
): Promise<string> {
  const category = await readCategory(tx, categoryId);
  const account = text(category?.accounts?.fixedAssetAccount);
  if (!account)
    return fail(
      'ACCOUNTING_ASSET_CATEGORY_FIXED_ACCOUNT_MISSING',
      `Please set Fixed Asset Account in Asset Category ${categoryId} against the company.`,
      'assetCategory',
    );
  return account;
}

/**
 * The asset part of a purchase invoice row, in place (`fetch_from` of `is_fixed_asset` and `asset_category`, and
 * `set_expense_account`, expense_account.py:103). The flag and the category are the item's (the row cannot say otherwise); a fixed-asset row
 * books to the capital-work-in-progress account when the category keeps one (`is_cwip_accounting_enabled`) and to the category's
 * fixed-asset account when not. Returns the account to book to, or null for an ordinary row.
 */
export async function applyPurchaseAssetRow(input: {
  readonly tx: DatabaseConnection;
  readonly row: Row;
  readonly item: Row | undefined;
  readonly index: number;
  readonly isReturn: boolean;
}): Promise<string | null> {
  const { tx, row, item, index, isReturn } = input;
  const fixed = !!item && flag(item.isFixedAsset);
  row.isFixedAsset = fixed;
  if (!fixed) {
    row.assetCategory = null;
    row.assetLocation = null;
    return null;
  }
  const categoryId = text(item.assetCategory);
  row.assetCategory = categoryId;
  if (!categoryId)
    return fail(
      'ACCOUNTING_ASSET_CATEGORY_MISSING',
      `Item ${text(item.name) ?? ''} has no asset category.`,
      'itemCode',
    );
  // The cap is checked when the row is saved, not when the cards are made: the person sees it on the cell, nothing is half made.
  if (!isReturn && flag(item.autoCreateAssets) && !flag(item.isGroupedAsset))
    checkAutoCardQuantity(numberOf(row.qty), index);
  const category = await readCategory(tx, categoryId);
  return category?.enableCwipAccounting
    ? cwipAccountOf(tx, categoryId)
    : fixedAssetAccountOf(tx, categoryId);
}

// ---------------------------------------------------------------------------------------------------------------- the cards

export interface AssetPurchaseDeps {
  readonly database: () => DatabaseConnection;
  readonly documents: () => DocumentService;
  readonly callerFor: (userId: string) => DocumentCaller | undefined;
  readonly log: (message: string, error: unknown) => void;
}

interface Planned {
  readonly values: Record<string, unknown>;
}

const DIMENSIONS = ['dimension1', 'dimension2', 'dimension3', 'dimension4', 'dimension5'] as const;

/** The rows of an invoice that buy an asset, with the item each names. */
async function assetRowsOf(
  conn: DatabaseConnection,
  invoiceId: string,
): Promise<{ row: Row; item: Row | undefined }[]> {
  const rows = await conn.query
    .selectFrom('purchaseInvoiceItems')
    .selectAll()
    .where('documentId', '=', invoiceId)
    .where('isFixedAsset', '=', true)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
  const out: { row: Row; item: Row | undefined }[] = [];
  for (const row of rows) {
    const code = text(row.itemCode);
    const item = code
      ? await conn.query
          .selectFrom('items')
          .selectAll()
          .where('id', '=', code)
          .executeTakeFirst<Row>()
      : undefined;
    out.push({ row, item });
  }
  return out;
}

/**
 * `auto_make_assets` and `make_asset` (buying_controller.py:1437, 1501): for each row whose item makes its cards by itself, one draft card
 * for each unit (one for the whole quantity when the item is grouped), counting what the row already made so a second run adds only
 * what is missing. The naming series and the location are mandatory, as in ERPNext. Refuses by throwing; plans nothing for a row
 * whose item does not auto-create.
 */
export async function planAssets(
  conn: DatabaseConnection,
  invoiceId: string,
): Promise<Planned[]> {
  const head = await conn.query
    .selectFrom('purchaseInvoices')
    .selectAll()
    .where('id', '=', invoiceId)
    .executeTakeFirst<Row>();
  if (!head) return [];
  const company = await readCompany(conn);
  const precision = precisionOf(company.defaultCurrency);
  const planned: Planned[] = [];
  for (const [index, { row, item }] of (await assetRowsOf(conn, invoiceId)).entries()) {
    if (!item || !flag(item.autoCreateAssets)) continue;
    const name = text(item.name) ?? text(row.itemCode) ?? '';
    if (!text(item.assetNamingSeries))
      fail(
        'ACCOUNTING_ASSET_AUTO_NAMING_SERIES_REQUIRED',
        `Row ${index + 1}: Asset Naming Series is mandatory for the auto creation of assets for item ${name}.`,
        `lines.items.${index}.itemCode`,
      );
    if (!text(row.assetLocation))
      fail(
        'ACCOUNTING_ASSET_AUTO_LOCATION_REQUIRED',
        `Row #${index + 1}: Please enter a location for the asset item ${name}.`,
        `lines.items.${index}.assetLocation`,
      );
    const grouped = flag(item.isGroupedAsset);
    const qty = numberOf(row.qty);
    if (!grouped) checkAutoCardQuantity(qty, index);
    const wanted = grouped ? 1 : Math.trunc(qty);
    const made = await conn.query
      .selectFrom('assets')
      .select(['id'])
      .where('purchaseInvoiceItem', '=', String(row.id))
      .where('status', '!=', 'cancelled')
      .execute<Row>();
    const per = grouped ? qty : 1;
    // valuation_rate x conversion_factor x asset_quantity: the row's net amount over its quantity, for each unit.
    const amount = roundTo(
      qty ? (numberOf(row.baseNetAmount) / qty) * per : 0,
      precision,
    );
    for (let unit = made.length; unit < wanted; unit += 1) {
      const values: Record<string, unknown> = {
        assetName: text(row.itemName) ?? name,
        itemCode: text(row.itemCode),
        location: text(row.assetLocation),
        purchaseDate: head.postingDate,
        // The draft of ERPNext has no such date and is not checked; erp2 checks a draft, and the date of the purchase is where a
        // person starts from (they change it before approving).
        availableForUseDate: head.postingDate,
        calculateDepreciation: false,
        netPurchaseAmount: amount,
        purchaseAmount: amount,
        assetQuantity: grouped ? Math.trunc(qty) : 1,
        purchaseInvoice: invoiceId,
        purchaseInvoiceItem: String(row.id),
        costCenter: text(row.costCenter),
      };
      for (const dimension of DIMENSIONS) {
        const value = text(row[dimension]) ?? text(head[dimension]);
        if (value) values[dimension] = value;
      }
      planned.push({ values });
    }
  }
  return planned;
}

/** Makes the planned draft cards in the name of `actorId`; a card that cannot be made is logged and the rest go on. */
export async function makeAssets(
  deps: AssetPurchaseDeps,
  invoiceId: string,
  actorId: string,
): Promise<string[]> {
  const caller = deps.callerFor(actorId);
  if (!caller) return [];
  const ids: string[] = [];
  for (const card of await planAssets(deps.database(), invoiceId)) {
    try {
      const made = await deps.documents().create(caller, ASSET, {
        values: card.values,
      });
      ids.push(String(made.id));
    } catch (error) {
      deps.log(`A card of purchase invoice ${invoiceId} was not made.`, error);
    }
  }
  return ids;
}

// ------------------------------------------------------------------------------------------------------------------- the hooks

/** `validate_asset_return` (buying_controller.py:507): a return of an invoice that has approved cards is refused. */
export async function checkPurchaseReturn(
  tx: DatabaseConnection,
  against: string | null,
): Promise<void> {
  if (!against) return;
  const card = await tx.query
    .selectFrom('assets')
    .select(['id'])
    .where('purchaseInvoice', '=', against)
    .where('status', '=', 'approved')
    .limit(1)
    .executeTakeFirst<Row>();
  if (card)
    fail(
      'ACCOUNTING_ASSET_PURCHASE_RETURN_LINKED',
      'The invoice has submitted assets linked to it. You need to cancel the assets to create purchase return.',
      'returnAgainst',
    );
}

/**
 * What approving and cancelling a purchase invoice do to the cards:
 *
 * - Approved: a row whose item makes its cards must have the naming series and the location (refused here, in the step), and the
 *   cards are made as drafts after the commit, in the name of the person who approved (the document service makes a document in its
 *   own transaction, so it cannot be made inside the invoice's; a card that failed is made by `POST /accounting/purchaseInvoices/:id/makeAssets`).
 * - Cancelled (`update_fixed_asset(delete_asset=True)`, buying_controller.py:1551): an approved card linked to the invoice stops the
 *   cancellation. A draft card is let go of (`purchase_invoice` emptied), and, when the item makes its cards by itself, removed after the commit.
 */
export function assetPurchaseHooks(deps: AssetPurchaseDeps): InvoicePostingHooks {
  return {
    async afterPost(tx, invoice, spec, step) {
      if (spec.kind !== 'purchase' || flag(invoice.isReturn)) return;
      const invoiceId = String(invoice.id);
      if (!(await assetRowsOf(tx, invoiceId)).length) return;
      await planAssets(tx, invoiceId);
      const actor = step?.actorId ?? text(invoice.updatedById);
      if (!actor) return;
      tx.afterCommit(async () => {
        try {
          await makeAssets(deps, invoiceId, actor);
        } catch (error) {
          deps.log(`The cards of purchase invoice ${invoiceId} were not made.`, error);
        }
      });
    },
    async afterCancel(tx, invoice, spec) {
      if (spec.kind !== 'purchase') return;
      const invoiceId = String(invoice.id);
      const cards = await tx.query
        .selectFrom('assets')
        .select(['id', 'status', 'itemCode', 'number'])
        .where('purchaseInvoice', '=', invoiceId)
        .execute<Row>();
      const live = cards.filter((card) => card.status !== 'cancelled');
      const approved = live.find((card) => card.status === 'approved');
      if (approved)
        fail(
          'ACCOUNTING_ASSET_PURCHASE_CANCEL_LINKED',
          `Cannot cancel this document as it is linked with the submitted asset ${text(approved.number) ?? String(approved.id)}. Please cancel the asset to continue.`,
          undefined,
          { asset: approved.id },
        );
      const drafts = live.filter((card) => card.status === 'draft');
      if (!drafts.length) return;
      const removable: string[] = [];
      for (const card of drafts) {
        const item = text(card.itemCode)
          ? await tx.query
              .selectFrom('items')
              .select(['autoCreateAssets'])
              .where('id', '=', String(card.itemCode))
              .executeTakeFirst<Row>()
          : undefined;
        if (item && flag(item.autoCreateAssets)) removable.push(String(card.id));
        await tx.query
          .updateTable('assets')
          .set({ purchaseInvoice: null, purchaseInvoiceItem: null })
          .where('id', '=', String(card.id))
          .execute();
      }
      if (!removable.length) return;
      const actor = text(invoice.updatedById);
      const caller = actor ? deps.callerFor(actor) : undefined;
      if (!caller) return;
      tx.afterCommit(async () => {
        for (const id of removable)
          try {
            await deps.documents().remove(caller, ASSET, id);
          } catch (error) {
            deps.log(`The draft card ${id} of a cancelled purchase invoice was not removed.`, error);
          }
      });
    },
  };
}

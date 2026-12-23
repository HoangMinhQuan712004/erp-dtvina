import {
  receiptCardsOfLine,
  receiptLineAssetAccount,
  spreadReceiptCardCost,
} from '../assets/receipt-assets.js';
import type { DatabaseConnection } from '@nocobase/db';

import { dimensionFieldnames } from './dimension-schema.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { readCategory } from './asset-rules.js';
import { ASSET } from './asset-types.js';
import { readCompany } from './company.js';
import { AccountingError } from './errors.js';
import { importCostOfRow } from './import-purchase.js';
import type { InvoicePostingHooks } from './invoice-build.js';
import { advanceRateBookingOf } from './advance-rate.js';
import { INVOICE_SPECS } from './invoice-types.js';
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
  /** Kế toán off: a machine has no asset category and nothing is booked. */
  readonly booksOff?: boolean;
}): Promise<string | null> {
  const { tx, row, item } = input;
  const fixed = !!item && flag(item.isFixedAsset);
  row.isFixedAsset = fixed;
  if (!fixed) {
    row.assetCategory = null;
    row.assetLocation = null;
    return null;
  }
  const categoryId = text(item.assetCategory);
  row.assetCategory = categoryId;
  if (!categoryId && input.booksOff) return null;
  if (!categoryId)
    return fail(
      'ACCOUNTING_ASSET_CATEGORY_MISSING',
      `Item ${text(item.name) ?? ''} has no asset category.`,
      'itemCode',
    );
  const category = await readCategory(tx, categoryId);
  return category?.enableCwipAccounting
    ? cwipAccountOf(tx, categoryId)
    : fixedAssetAccountOf(tx, categoryId);
}

// ---------------------------------------------------------------------------------------------------------------- the cards

/**
 * K57d: what an invoice that follows the receipt of a fixed asset adds to (or, cancelled, takes from) the cost the receipt entered: the part of
 * `stockSpread` on the card's account, spread over the cards of the receipt line.
 */
async function followReceiptPrice(
  tx: DatabaseConnection,
  invoiceId: string,
  sign: 1 | -1,
): Promise<void> {
  const rows = await tx.query
    .selectFrom('purchaseInvoiceItems')
    .selectAll()
    .where('documentId', '=', invoiceId)
    .where('isFixedAsset', '=', true)
    .execute<Row>();
  for (const row of rows) {
    const lineId = text(row.purchaseReceiptItem);
    if (!lineId) continue;
    const line = await tx.query
      .selectFrom('purchaseReceiptItems')
      .selectAll()
      .where('id', '=', lineId)
      .executeTakeFirst<Row>();
    const account = line ? await receiptLineAssetAccount(tx, line) : null;
    if (!account) continue;
    let parts: { account: string; amount: number }[];
    try {
      const parsed: unknown = JSON.parse(
        typeof row.stockSpread === 'string' ? row.stockSpread : '[]',
      );
      parts = Array.isArray(parsed) ? (parsed as typeof parts) : [];
    } catch {
      parts = [];
    }
    const diff = parts
      .filter((part) => part.account === account)
      .reduce((sum, part) => sum + numberOf(part.amount), 0);
    await spreadReceiptCardCost(tx, lineId, diff, sign);
  }
}

export interface AssetPurchaseDeps {
  readonly database: () => DatabaseConnection;
  readonly documents: () => DocumentService;
  readonly callerFor: (userId: string) => DocumentCaller | undefined;
  readonly log: (message: string, error: unknown) => void;
  /** Kế toán off: a card carries no value, and the fields about value are not there to write. */
  readonly booksOff?: (tx: DatabaseConnection) => Promise<boolean>;
  /** `fullEntry` closed: a card names its machine itself, so its item is not there to write through the document. */
  readonly shortForms?: (tx: DatabaseConnection) => Promise<boolean>;
  /** `assetStock` closed with the books off: a purchase makes no card there. */
  readonly noCards?: (tx: DatabaseConnection) => Promise<boolean>;
}

/**
 * One draft card of a purchase, made as `caller`. What the project closed is left out of the write (the document refuses
 * a hidden field): the values and accounts with Kế toán off, the item and the day it was bought in the short edition,
 * which the card still keeps (returns and cancelling read them).
 */
export async function createCard(
  deps: Pick<AssetPurchaseDeps, 'documents' | 'booksOff' | 'shortForms'>,
  tx: DatabaseConnection,
  caller: DocumentCaller,
  planned: Readonly<Record<string, unknown>>,
): Promise<string> {
  const values = { ...planned };
  if ((await deps.booksOff?.(tx)) === true)
    for (const hidden of [
      'calculateDepreciation',
      'netPurchaseAmount',
      'purchaseAmount',
      'assetQuantity',
      'costCenter',
      ...dimensionFieldnames(),
    ])
      delete values[hidden];
  const kept: Record<string, unknown> = {};
  if ((await deps.shortForms?.(tx)) === true)
    for (const hidden of ['itemCode', 'purchaseDate']) {
      kept[hidden] = values[hidden];
      delete values[hidden];
    }
  const made = await deps.documents().create(caller, ASSET, { values });
  if (Object.keys(kept).length)
    await tx.query
      .updateTable('assets')
      .set(kept)
      .where('id', '=', String(made.id))
      .execute();
  return String(made.id);
}

interface Planned {
  readonly values: Record<string, unknown>;
}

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
  // The row's share of what money paid in advance at another rate moved (`advance-rate.ts`): part of the cost, as the ledger has it.
  const advanced = await advanceRateBookingOf(
    conn,
    INVOICE_SPECS.find((spec) => spec.kind === 'purchase')!,
    invoiceId,
  );
  const planned: Planned[] = [];
  for (const [index, { row, item }] of (
    await assetRowsOf(conn, invoiceId)
  ).entries()) {
    if (!item || !flag(item.autoCreateAssets)) continue;
    const name = text(item.name) ?? text(row.itemCode) ?? '';
    // No category: the item was made with Kế toán off, and its cards take their number from "Đánh số chứng từ".
    if (!text(item.assetNamingSeries) && text(item.assetCategory))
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
    const wanted = grouped ? 1 : Math.trunc(qty);
    const made = await conn.query
      .selectFrom('assets')
      .select(['id'])
      .where('purchaseInvoiceItem', '=', String(row.id))
      .where('status', '!=', 'cancelled')
      .execute<Row>();
    const per = grouped ? qty : 1;
    // valuation_rate x conversion_factor x asset_quantity: the row's net amount over its quantity, for each unit. Imported
    // goods add the taxes that are part of their cost (docs/design/nhap-khau.md, 6.2).
    const amount = roundTo(
      qty
        ? ((numberOf(row.baseNetAmount) +
            (advanced?.shares.get(String(row.id)) ?? 0) +
            importCostOfRow(row)) /
            qty) *
            per
        : 0,
      precision,
    );
    // K57d: the cards the goods receipt of this row made are cards of this row too (ERPNext reads `purchase_receipt_item` of the card).
    const done =
      made.length +
      (await receiptCardsOfLine(conn, text(row.purchaseReceiptItem)));
    for (let unit = done; unit < wanted; unit += 1) {
      const values: Record<string, unknown> = {
        assetName: text(row.itemName) ?? name,
        itemCode: text(row.itemCode),
        location: text(row.assetLocation),
        purchaseDate: head.postingDate,
        calculateDepreciation: false,
        netPurchaseAmount: amount,
        purchaseAmount: amount,
        assetQuantity: grouped ? Math.trunc(qty) : 1,
        purchaseInvoice: invoiceId,
        purchaseInvoiceItem: String(row.id),
        costCenter: text(row.costCenter),
      };
      for (const dimension of dimensionFieldnames()) {
        if (!(dimension in row) && !(dimension in head)) continue;
        const value = text(row[dimension]) ?? text(head[dimension]);
        if (value) values[dimension] = value;
      }
      planned.push({ values });
    }
  }
  return planned;
}

/** Makes the planned draft cards in the name of `actorId` (`make_asset`); a card that cannot be made fails the call. */
export async function makeAssets(
  deps: AssetPurchaseDeps,
  tx: DatabaseConnection,
  invoiceId: string,
  actorId: string,
): Promise<string[]> {
  const caller = deps.callerFor(actorId);
  if (!caller) return [];
  const ids: string[] = [];
  for (const card of await planAssets(tx, invoiceId))
    ids.push(await createCard(deps, tx, caller, card.values));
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
 *   cards are made as drafts in the invoice's own transaction, in the name of the person who approved (`auto_make_assets`).
 * - Cancelled (`update_fixed_asset(delete_asset=True)`, buying_controller.py:1551): an approved card linked to the invoice stops the
 *   cancellation. A draft card is let go of (`purchase_invoice` emptied), and, when the item makes its cards by itself, removed in the same transaction.
 */
export function assetPurchaseHooks(
  deps: AssetPurchaseDeps,
): InvoicePostingHooks {
  return {
    booksOff: deps.booksOff,
    async afterPost(tx, invoice, spec, step) {
      if (spec.kind !== 'purchase' || flag(invoice.isReturn)) return;
      const invoiceId = String(invoice.id);
      if (!(await assetRowsOf(tx, invoiceId)).length) return;
      await followReceiptPrice(tx, invoiceId, 1);
      if ((await deps.noCards?.(tx)) === true) return;
      await planAssets(tx, invoiceId);
      const actor = step?.actorId ?? text(invoice.updatedById);
      if (!actor) return;
      // `auto_make_assets` (buying_controller.py:1437, in `on_submit`): the cards are made in the invoice's transaction; a card that
      // cannot be made fails the approval.
      await deps
        .documents()
        .join(tx, () => makeAssets(deps, tx, invoiceId, actor));
    },
    async afterCancel(tx, invoice, spec) {
      if (spec.kind !== 'purchase') return;
      const invoiceId = String(invoice.id);
      await followReceiptPrice(tx, invoiceId, -1);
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
        if (item && flag(item.autoCreateAssets))
          removable.push(String(card.id));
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
      // `delete_doc("Asset")` (buying_controller.py:1569): in the cancellation's own transaction.
      await deps.documents().join(tx, async () => {
        for (const id of removable)
          await deps.documents().remove(caller, ASSET, id);
      });
    },
  };
}

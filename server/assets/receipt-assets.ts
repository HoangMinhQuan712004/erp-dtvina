import type { DatabaseConnection } from '@nocobase/db';

import {
  applyPurchaseAssetRow,
  type AssetPurchaseDeps,
} from '../accounting/asset-purchase.js';
import { ASSET } from '../accounting/asset-types.js';
import { readCompany } from '../accounting/company.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import type { PostingLine } from '../accounting/posting-types.js';
import { flag, text } from '../accounting/records.js';
import { dimensionFieldnames } from '../accounting/dimension-schema.js';
import { assetStockError } from './stock-link-errors.js';

type Row = Record<string, unknown>;

/**
 * A goods receipt that takes in an item that is a fixed asset (docs/design/kho-fields/k57d-noi-kho-tai-san.md, 5): ERPNext
 * `buying_controller.py` `auto_make_assets` (:1437), `make_asset` (:1501), `validate_asset_return` (:507), `update_fixed_asset` (:1551) and the asset
 * part of `purchase_receipt/services/gl_composer.py` (:286).
 *
 * The line takes nothing into stock (the item is not kept in stock, `item.py:433`): it makes one draft card for each unit, and its value is entered
 * on the card's account against the payable of the supplier, as the goods of a receipt are (decision 7 of 18/12/2026: the app's own 331 tạm, not
 * the company column `assetReceivedButNotBilled`). Written so the receipt calls it; the receipt itself is not changed by this file.
 *
 * With Kế toán off a card holds no value (`asset-rules.ts`, books off): the card is made all the same, the amount below is ignored by the card's
 * rules, and the entries are not built (nothing posts).
 */

/** The rows of a receipt that take in a fixed asset, each with its item. */
export async function receiptAssetRows(
  tx: DatabaseConnection,
  receiptId: string,
): Promise<{ row: Row; item: Row | undefined }[]> {
  const rows = await tx.query
    .selectFrom('purchaseReceiptItems')
    .selectAll()
    .where('documentId', '=', receiptId)
    .where('isFixedAsset', '=', true)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
  const out: { row: Row; item: Row | undefined }[] = [];
  for (const row of rows) {
    const code = text(row.itemCode);
    out.push({
      row,
      item: code
        ? await tx.query
            .selectFrom('items')
            .selectAll()
            .where('id', '=', code)
            .executeTakeFirst<Row>()
        : undefined,
    });
  }
  return out;
}

/**
 * The asset part of a receipt line, in place (what `fetch_from` of `is_fixed_asset` and `asset_category` do): the flag and the category are the
 * item's. Refuses what ERPNext refuses when the cards are made: no category, a quantity that is not whole (`cint(qty)` of an ungrouped item),
 * no location, and no naming series for an item that makes its cards by itself. `index` is the row's place in the receipt, for the message.
 * Returns the account the line is entered on (the card's capital work in progress, or its fixed-asset account).
 */
export async function applyReceiptAssetRow(
  tx: DatabaseConnection,
  row: Row,
  item: Row | undefined,
  index: number,
  booksOff = false,
): Promise<string | null> {
  const account = await applyPurchaseAssetRow({ tx, row, item, booksOff });
  if (!item || !flag(item.isFixedAsset)) return null;
  const at = `lines.items.${index}`;
  const name = text(item.name) ?? text(row.itemCode) ?? '';
  const qty = numberOf(row.qty);
  if (!flag(item.isGroupedAsset) && qty !== Math.trunc(qty))
    throw assetStockError(
      'ACCOUNTING_ASSET_RECEIPT_QTY',
      `Row #${index + 1}: ${name} makes one card for each unit, so the quantity must be a whole number.`,
      `${at}.qty`,
    );
  if (flag(item.autoCreateAssets)) {
    // No category: the item was made with Kế toán off, and its cards take their number from "Đánh số chứng từ".
    if (!text(item.assetNamingSeries) && text(item.assetCategory))
      throw assetStockError(
        'ACCOUNTING_ASSET_RECEIPT_NAMING_SERIES',
        `Row ${index + 1}: Asset Naming Series is mandatory for the auto creation of assets for item ${name}.`,
        `${at}.itemCode`,
      );
    if (!text(row.assetLocation))
      throw assetStockError(
        'ACCOUNTING_ASSET_RECEIPT_LOCATION',
        `Row #${index + 1}: Please enter a location for the asset item ${name}.`,
        `${at}.assetLocation`,
      );
  }
  return account;
}

interface Planned {
  readonly values: Record<string, unknown>;
}

/**
 * The draft cards the receipt still has to make (`auto_make_assets`): for each row whose item makes its cards by itself, one for each unit
 * (one for the whole quantity of a grouped item), counting what the row already made so that a second run adds only what is missing. The
 * amount of a card is the net amount of its row over the quantity, in the company's money.
 */
export async function planReceiptAssets(
  tx: DatabaseConnection,
  receiptId: string,
  booksOff = false,
): Promise<Planned[]> {
  const head = await tx.query
    .selectFrom('purchaseReceipts')
    .selectAll()
    .where('id', '=', receiptId)
    .executeTakeFirst<Row>();
  if (!head) return [];
  const precision = precisionOf((await readCompany(tx)).defaultCurrency);
  const planned: Planned[] = [];
  for (const [index, { row, item }] of (
    await receiptAssetRows(tx, receiptId)
  ).entries()) {
    if (!item || !flag(item.autoCreateAssets)) continue;
    await applyReceiptAssetRow(
      tx,
      { ...row },
      item,
      index,
      !text(item.assetCategory),
    );
    const name = text(item.name) ?? text(row.itemCode) ?? '';
    const grouped = flag(item.isGroupedAsset);
    const qty = numberOf(row.qty);
    const wanted = grouped ? 1 : Math.trunc(qty);
    const made = await tx.query
      .selectFrom('assets')
      .select(['id'])
      .where('purchaseReceiptItem', '=', String(row.id))
      .where('status', '!=', 'cancelled')
      .execute<Row>();
    const per = grouped ? qty : 1;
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
        calculateDepreciation: false,
        netPurchaseAmount: amount,
        purchaseAmount: amount,
        assetQuantity: grouped ? Math.trunc(qty) : 1,
        purchaseReceipt: receiptId,
        purchaseReceiptItem: String(row.id),
        costCenter: text(row.costCenter) ?? text(head.costCenter),
      };
      // Those fields are hidden with the books off: writing one is refused.
      if (booksOff)
        for (const hidden of [
          'calculateDepreciation',
          'netPurchaseAmount',
          'purchaseAmount',
          'assetQuantity',
          'costCenter',
        ])
          delete values[hidden];
      for (const dimension of booksOff ? [] : dimensionFieldnames()) {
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
export async function makeReceiptAssets(
  deps: AssetPurchaseDeps,
  tx: DatabaseConnection,
  receiptId: string,
  actorId: string,
): Promise<string[]> {
  const caller = deps.callerFor(actorId);
  if (!caller) return [];
  const ids: string[] = [];
  const booksOff = (await deps.booksOff?.(tx)) === true;
  for (const card of await planReceiptAssets(tx, receiptId, booksOff)) {
    const made = await deps.documents().create(caller, ASSET, {
      values: card.values,
    });
    ids.push(String(made.id));
  }
  return ids;
}

/**
 * The entries of the asset lines of a receipt (`purchase_receipt/services/gl_composer.py:286`): Nợ the account of the card (its capital work in
 * progress when the category keeps one, else its fixed-asset account), Có the payable of the supplier, by the net amount of the row in the
 * company's money. The payable line carries the party and points at the receipt, as the other lines of a receipt do (`buildReceiptLines`), and
 * in a foreign currency keeps the amount of the row in that currency beside the company's.
 */
export async function receiptAssetLines(
  tx: DatabaseConnection,
  input: {
    readonly receiptId: string;
    readonly supplier: string;
    readonly payable: string;
    readonly currency: string;
    readonly companyCurrency: string;
    readonly rate: number;
    readonly costCenter: string | null;
  },
): Promise<PostingLine[]> {
  const out: PostingLine[] = [];
  const foreignCurrency = input.currency !== input.companyCurrency;
  for (const [index, { row, item }] of (
    await receiptAssetRows(tx, input.receiptId)
  ).entries()) {
    // Without a category nothing is booked (Kế toán off); with the books on the receipt refused such a row when saved.
    if (!text(item?.assetCategory)) continue;
    const account = await applyReceiptAssetRow(tx, { ...row }, item, index);
    if (!account) continue;
    const base = roundTo(numberOf(row.baseNetAmount), 9);
    if (!base) continue;
    const costCenter = text(row.costCenter) ?? input.costCenter;
    const foreign = foreignCurrency
      ? roundTo(
          numberOf(row.netRate) * numberOf(row.qty),
          precisionOf(input.currency),
        )
      : undefined;
    const detail = String(row.id);
    out.push({
      account,
      debit: base,
      credit: 0,
      voucherDetailNo: detail,
      costCenter,
      againstVoucherType: 'asset',
      ...(foreign === undefined
        ? {}
        : {
            transactionCurrency: input.currency,
            transactionExchangeRate: input.rate,
            debitInTransactionCurrency: foreign,
            creditInTransactionCurrency: 0,
          }),
    });
    out.push({
      account: input.payable,
      debit: 0,
      credit: base,
      voucherDetailNo: detail,
      costCenter,
      partyType: 'supplier',
      party: input.supplier,
      againstVoucherType: 'purchaseReceipt',
      againstVoucher: input.receiptId,
      ...(foreign === undefined
        ? {}
        : {
            transactionCurrency: input.currency,
            transactionExchangeRate: input.rate,
            debitInTransactionCurrency: 0,
            creditInTransactionCurrency: foreign,
            accountCurrency: input.currency,
            debitInAccountCurrency: 0,
            creditInAccountCurrency: foreign,
          }),
    });
  }
  return out;
}

/** `validate_asset_return` (buying_controller.py:507): a receipt that has approved cards is not returned. */
export async function checkReceiptAssetReturn(
  tx: DatabaseConnection,
  against: string | null,
): Promise<void> {
  if (!against) return;
  const card = await tx.query
    .selectFrom('assets')
    .select(['id'])
    .where('purchaseReceipt', '=', against)
    .where('status', '=', 'approved')
    .limit(1)
    .executeTakeFirst<Row>();
  if (card)
    throw assetStockError(
      'ACCOUNTING_ASSET_RECEIPT_RETURN_LINKED',
      'The receipt has submitted assets linked to it. You need to cancel the assets to create a return.',
      'returnAgainst',
    );
}

/**
 * What cancelling a receipt does to its cards (`update_fixed_asset(delete_asset=True)`, buying_controller.py:1551): an approved card stops the
 * cancellation; a draft card is let go of, and removed when its item makes its cards by itself. Returns the ids to remove, which the caller
 * removes in the cancellation's own transaction (it holds the document service).
 */
export async function receiptCardsOnCancel(
  tx: DatabaseConnection,
  receiptId: string,
): Promise<string[]> {
  const cards = await tx.query
    .selectFrom('assets')
    .select(['id', 'status', 'itemCode', 'number'])
    .where('purchaseReceipt', '=', receiptId)
    .execute<Row>();
  const live = cards.filter((card) => card.status !== 'cancelled');
  const approved = live.find((card) => card.status === 'approved');
  if (approved)
    throw assetStockError(
      'ACCOUNTING_ASSET_RECEIPT_CANCEL_LINKED',
      `Cannot cancel this document as it is linked with the submitted asset ${text(approved.number) ?? String(approved.id)}. Please cancel the asset to continue.`,
      undefined,
      { asset: approved.id },
    );
  const removable: string[] = [];
  for (const card of live) {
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
      .set({ purchaseReceipt: null, purchaseReceiptItem: null })
      .where('id', '=', String(card.id))
      .execute();
  }
  return removable;
}

/**
 * The cards a receipt line made, so the purchase invoice that follows makes none of its own (ERPNext checks `purchase_receipt_item` of the card
 * before `auto_make_assets` of the invoice). Counts the live cards of the receipt line a row of the invoice points at.
 */
export async function receiptCardsOfLine(
  tx: DatabaseConnection,
  purchaseReceiptItem: string | null,
): Promise<number> {
  if (!purchaseReceiptItem) return 0;
  const made = await tx.query
    .selectFrom('assets')
    .select(['id'])
    .where('purchaseReceiptItem', '=', purchaseReceiptItem)
    .where('status', '!=', 'cancelled')
    .execute<Row>();
  return made.length;
}

/**
 * What a step of the receipt does to its cards, in the step's own transaction (`after` of the stock voucher type): approving makes the
 * draft cards, in the name of the one who approved it (`make_asset`, buying_controller.py:1501); cancelling lets the approved ones stop it and
 * removes the draft cards its items made by themselves (`update_fixed_asset(delete_asset=True)`, :1551). A receipt without asset rows does nothing.
 */
export async function receiptAssetsAfterStep(
  deps: Pick<AssetPurchaseDeps, 'documents' | 'callerFor' | 'booksOff'>,
  tx: DatabaseConnection,
  step: { readonly id: string; readonly cancelling: boolean },
): Promise<void> {
  const head = await tx.query
    .selectFrom('purchaseReceipts')
    .select(['updatedById', 'createdById', 'isReturn'])
    .where('id', '=', step.id)
    .executeTakeFirst<Row>();
  if (!head || flag(head.isReturn)) return;
  const userId = text(head.updatedById) ?? text(head.createdById);
  const caller = userId ? deps.callerFor(userId) : undefined;
  if (step.cancelling) {
    const gone = await receiptCardsOnCancel(tx, step.id);
    if (caller && gone.length)
      await deps.documents().join(tx, async () => {
        for (const id of gone) await deps.documents().remove(caller, ASSET, id);
      });
    return;
  }
  if (!(await receiptAssetRows(tx, step.id)).length) return;
  if (!userId)
    throw assetStockError(
      'ACCOUNTING_ASSET_RECEIPT_LOCATION',
      'The receipt has no person to make its cards in the name of.',
    );
  // In the step's own transaction: a card that cannot be made fails the approval of the receipt.
  await deps
    .documents()
    .join(tx, () =>
      makeReceiptAssets(deps as AssetPurchaseDeps, tx, step.id, userId),
    );
}

/** The account a receipt line of a fixed asset was entered on (its card's capital work in progress, else its fixed-asset account); `null` for any other line. */
export async function receiptLineAssetAccount(
  tx: DatabaseConnection,
  line: Row,
): Promise<string | null> {
  if (!flag(line.isFixedAsset)) return null;
  const code = text(line.itemCode);
  const item = code
    ? await tx.query
        .selectFrom('items')
        .selectAll()
        .where('id', '=', code)
        .executeTakeFirst<Row>()
    : undefined;
  return applyPurchaseAssetRow({
    tx,
    row: { ...line },
    item,
    booksOff: !text(item?.assetCategory),
  });
}

/**
 * The price of an invoice that follows the receipt differs from the one the receipt entered at: the difference is spread over the live cards of
 * the receipt line, `sign` +1 when the invoice is approved and -1 when it is cancelled. A draft card takes it in its purchase amount; an approved
 * card without depreciation takes it as added cost (`additionalAssetCost`, as a capitalised repair does); an approved card that already
 * depreciates is refused, its schedule is not rewritten here.
 */
export async function spreadReceiptCardCost(
  tx: DatabaseConnection,
  receiptItem: string,
  amount: number,
  sign: 1 | -1,
): Promise<void> {
  if (!amount) return;
  const cards = await tx.query
    .selectFrom('assets')
    .selectAll()
    .where('purchaseReceiptItem', '=', receiptItem)
    .where('status', '!=', 'cancelled')
    .orderBy('id')
    .execute<Row>();
  if (!cards.length) return;
  const precision = precisionOf((await readCompany(tx)).defaultCurrency);
  let left = roundTo(amount * sign, precision);
  for (const [index, card] of cards.entries()) {
    const share =
      index === cards.length - 1
        ? left
        : roundTo((amount * sign) / cards.length, precision);
    left = roundTo(left - share, precision);
    if (card.status === 'approved') {
      if (flag(card.calculateDepreciation))
        throw assetStockError(
          'ACCOUNTING_ASSET_RECEIPT_PRICE_DEPRECIATING',
          'The asset made from the receipt already depreciates, so the price of the invoice cannot change its cost here.',
        );
      await tx.query
        .updateTable('assets')
        .set({
          totalAssetCost: roundTo(
            numberOf(card.totalAssetCost) + share,
            precision,
          ),
          additionalAssetCost: roundTo(
            numberOf(card.additionalAssetCost) + share,
            precision,
          ),
          valueAfterDepreciation: roundTo(
            numberOf(card.valueAfterDepreciation) + share,
            precision,
          ),
        })
        .where('id', '=', String(card.id))
        .execute();
    } else
      await tx.query
        .updateTable('assets')
        .set({
          netPurchaseAmount: roundTo(
            numberOf(card.netPurchaseAmount) + share,
            precision,
          ),
          purchaseAmount: roundTo(
            numberOf(card.purchaseAmount) + share,
            precision,
          ),
        })
        .where('id', '=', String(card.id))
        .execute();
  }
}

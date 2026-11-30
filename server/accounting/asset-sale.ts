import type { DatabaseConnection } from '@nocobase/db';

import { depreciationAccounts } from './asset-depreciation.js';
import {
  assetFactsOf,
  bookIndexOf,
  readAsset,
  readBooks,
  isSold,
  readSchedules,
  refreshAsset,
  rescheduleDepreciation,
  type AssetFacts,
} from './asset-schedule.js';
import { fixedAssetAccountOf } from './asset-purchase.js';
import { readCompany } from './company.js';
import { AccountingError } from './errors.js';
import type { InvoicePostingHooks } from './invoice-build.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import type { PostingService } from './posting.js';
import type { PostingLine } from './posting-types.js';
import { dateText, flag, text } from './records.js';

/**
 * The sale of a card by a sales invoice (docs/design/accounting-fields/gd3-tai-san.md 10.1), ported from ERPNext
 * `sales_invoice/services/fixed_assets.py` (`validate_fixed_asset`, `process_asset_depreciation`, `set_asset_disposal_values`, `_update_asset`),
 * `sales_invoice/services/gl_composer.py:408` and `assets/doctype/asset/depreciation.py` (`get_gl_entries_on_asset_disposal`,
 * `get_gl_entries_on_asset_regain`, `depreciate_asset`, `reverse_depreciation_entry_made_on_disposal`).
 *
 * Where it differs (each is also in `.agents/rules/accounting.md`):
 * - The entries of the disposal follow TT99 (coordinator's decision 1): the card's cost is credited to the fixed-asset account, the
 *   depreciation so far is debited to the accumulated-depreciation account, the value left is debited to 811 and the price (net of
 *   tax) is credited to 711. ERPNext books only the difference (`get_profit_gl_entries`) to one `disposal_account`.
 * - The depreciation up to the day of the sale is not a journal entry of its own (erp2 cannot make a document inside the invoice's
 *   transaction): its entries are written under the invoice's voucher the way the deferral runs of B19 are (`postDeferredEntries`),
 *   each on the date of its schedule row, and are reversed with the invoice. The schedule row's `journalEntry` holds the invoice and
 *   `bookedVoucherType` says so.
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

export const SALES_BOOKED = 'salesInvoice';

// ------------------------------------------------------------------------------------------------------------------ helpers

/** `get_last_depreciation_date` (depreciation.py:414): the date of the last row of the live schedules that has an entry. */
export async function lastDepreciationDate(
  tx: DatabaseConnection,
  assetId: string,
): Promise<string | null> {
  let last: string | null = null;
  for (const schedule of await readSchedules(tx, assetId, ['active']))
    for (const row of schedule.rows)
      if (row.journalEntry && (!last || row.scheduleDate > last))
        last = row.scheduleDate;
  return last;
}

/** The finance book row of a card that a sale row names (the first when none does): `get_value_after_depreciation(finance_book)`. */
async function bookOf(
  tx: DatabaseConnection,
  asset: AssetFacts,
  financeBook: string | null,
) {
  const books = await readBooks(tx, asset.id);
  const at = financeBook
    ? books.findIndex((book) => book.financeBook === financeBook)
    : 0;
  return books[at >= 0 ? at : 0];
}

interface Pending {
  readonly rowId: string;
  readonly scheduleId: string;
  readonly bookId: string;
  readonly scheduleDate: string;
  readonly amount: number;
}

/** The rows of the live schedules that a disposal on `date` books (`_make_depreciation_entry(schedule, date)`): not booked, due by then. */
export async function pendingRows(
  tx: DatabaseConnection,
  assetId: string,
  date: string,
): Promise<Pending[]> {
  const books = await readBooks(tx, assetId);
  const out: Pending[] = [];
  for (const schedule of await readSchedules(tx, assetId, ['active'])) {
    const book = books.find((item) => item.idx === schedule.financeBookId);
    if (!book) continue;
    for (const row of schedule.rows)
      if (!row.journalEntry && row.scheduleDate <= date && numberOf(row.depreciationAmount) > 0)
        out.push({
          rowId: String(row.id),
          scheduleId: schedule.id,
          bookId: book.id,
          scheduleDate: row.scheduleDate,
          amount: numberOf(row.depreciationAmount),
        });
  }
  return out.sort((a, b) => a.scheduleDate.localeCompare(b.scheduleDate));
}

/** `get_gross_asset_value` (depreciation.py:761): what the fixed-asset account holds for the card. */
function grossOf(asset: AssetFacts, bookAdjustment: number): number {
  return asset.netPurchaseAmount + asset.additionalAssetCost + bookAdjustment;
}

// ---------------------------------------------------------------------------------------------------------------------- the row

/**
 * The asset part of a sales invoice row (`fetch_from` of `is_fixed_asset`, `validate_fixed_asset`, `set_income_account_for_fixed_asset`):
 * the flag is the item's; a fixed-asset row names an approved card that can still be sold, not before its last depreciation entry; the
 * row's income account is the company's gain account and its cost centre the depreciation cost centre.
 */
export async function applySalesAssetRow(input: {
  readonly tx: DatabaseConnection;
  readonly row: Row;
  readonly index: number;
  readonly item: Row | undefined;
  readonly isReturn: boolean;
  readonly returnAgainst: string | null;
  readonly postingDate: string;
  readonly updateOwn: boolean;
}): Promise<void> {
  const { tx, row, index, item } = input;
  const fixed = !!item && flag(item.isFixedAsset);
  row.isFixedAsset = fixed;
  if (!fixed) {
    row.asset = null;
    row.assetGrossValue = null;
    row.assetValueAfterDepreciation = null;
    return;
  }
  const at = `lines.items.${index}.asset`;
  const assetId = text(row.asset);
  if (!assetId)
    fail(
      'ACCOUNTING_ASSET_SALE_ASSET_REQUIRED',
      `Row #${index + 1}: You must select an Asset for Item ${text(row.itemCode) ?? ''}.`,
      at,
    );
  const company = await readCompany(tx);
  // `get_disposal_account_and_cost_center`: the two accounts of the split (decision 1) and the cost centre.
  if (!company.disposalGainAccount || !company.disposalLossAccount || !company.depreciationCostCenter)
    fail(
      'ACCOUNTING_ASSET_DISPOSAL_ACCOUNTS_MISSING',
      'Please set the gain and the loss account on asset disposal and the asset depreciation cost center in the company.',
    );
  row.incomeAccount = company.disposalGainAccount;
  if (!text(row.costCenter)) row.costCenter = company.depreciationCostCenter;
  if (input.isReturn) {
    if (!input.returnAgainst)
      fail(
        'ACCOUNTING_ASSET_SALE_RETURN_AGAINST_REQUIRED',
        `Row #${index + 1}: Return Against is required for returning asset.`,
        'returnAgainst',
      );
    return;
  }
  const asset = await readAsset(tx, assetId!);
  if (!asset)
    return fail('ACCOUNTING_ASSET_SALE_NOT_APPROVED', `Row #${index + 1}: Asset ${assetId} must be submitted.`, at);
  if (asset.status !== 'approved')
    fail(
      'ACCOUNTING_ASSET_SALE_NOT_APPROVED',
      `Row #${index + 1}: Asset ${asset.number ?? assetId} must be submitted.`,
      at,
    );
  if (['scrapped', 'cancelled', 'capitalized'].includes(asset.assetStatus))
    fail(
      'ACCOUNTING_ASSET_SALE_STATUS',
      `Row #${index + 1}: Asset ${asset.number ?? assetId} cannot be sold, it is already ${asset.assetStatus}.`,
      at,
      { status: asset.assetStatus },
    );
  if (asset.assetStatus === 'sold')
    fail(
      'ACCOUNTING_ASSET_SALE_ALREADY_SOLD',
      `Row #${index + 1}: Asset ${asset.number ?? assetId} is already sold.`,
      at,
    );
  // `split_asset_based_on_sale_qty` (fixed_assets.py:105): more than the card holds is refused. Fewer is split by ERPNext inside the
  // submit; erp2 cannot make a card inside the invoice's transaction, so the part that stays is split off first
  // (`POST /accounting/assets/:id/split`) and the sale then takes the whole card.
  const sold = numberOf(row.qty ?? 1);
  const held = numberOf(asset.row.assetQuantity ?? 1) || 1;
  if (sold > held)
    fail(
      'ACCOUNTING_ASSET_SALE_QTY',
      `Sell quantity cannot exceed the asset quantity. Asset ${asset.number ?? assetId} has only ${held} item(s).`,
      `lines.items.${index}.qty`,
    );
  if (sold < held)
    fail(
      'ACCOUNTING_ASSET_SALE_SPLIT_FIRST',
      `Row #${index + 1}: Asset ${asset.number ?? assetId} holds ${held} item(s) and ${sold} are sold: split the asset first.`,
      `lines.items.${index}.qty`,
      { held, sold },
    );
  // `_validate_sale_date`: not before the last depreciation entry.
  const last = await lastDepreciationDate(tx, assetId!);
  if (last && input.postingDate < last)
    fail(
      'ACCOUNTING_ASSET_SALE_BEFORE_DEPRECIATION',
      `Row #${index + 1}: Asset ${asset.number ?? assetId} cannot be sold before its last depreciation entry dated ${last}.`,
      at,
      { last },
    );
  // validate_disposal_date (depreciation.py:914): not before the day the card is available for use.
  if (asset.availableForUseDate && input.postingDate < asset.availableForUseDate)
    fail(
      'ACCOUNTING_ASSET_DISPOSAL_DATE_BEFORE_AVAILABLE',
      `Row #${index + 1}: Disposal date ${input.postingDate} cannot be before available for use date ${asset.availableForUseDate} of the asset.`,
      'postingDate',
    );
}

// ----------------------------------------------------------------------------------------------------------- the entries

export interface DisposalAmounts {
  readonly gross: number;
  readonly value: number;
}

/** The values a sale stores on its row: the cost, and the value after the depreciation the sale books (`get_asset_disposal_values`). */
export async function disposalValues(
  tx: DatabaseConnection,
  asset: AssetFacts,
  financeBook: string | null,
  stub: number,
): Promise<DisposalAmounts> {
  const company = await readCompany(tx);
  const precision = precisionOf(company.defaultCurrency);
  if (!asset.calculateDepreciation)
    return {
      gross: roundTo(grossOf(asset, numberOf(asset.row.valueAdjustmentAmount)), precision),
      value: roundTo(asset.valueAfterDepreciation, precision),
    };
  const book = await bookOf(tx, asset, financeBook);
  return {
    gross: roundTo(grossOf(asset, numberOf(book?.raw.valueAdjustmentAmount)), precision),
    value: roundTo(numberOf(book?.raw.valueAfterDepreciation) - stub, precision),
  };
}

/**
 * The lines of a sold card (`get_gl_entries_on_asset_disposal`) or a returned one (`get_gl_entries_on_asset_regain`) in the split TT99
 * asks for. A sale: Có the fixed-asset account (the cost), Nợ the accumulated depreciation (cost less the value left), Nợ 811 (the value
 * left), Có 711 (the price, net of tax). A return is the mirror image.
 */
export async function assetSaleLines(input: {
  readonly tx: DatabaseConnection;
  readonly row: Row;
  readonly isReturn: boolean;
  readonly remarks: string | null;
  readonly dimensions: (row: Row) => Partial<PostingLine>;
}): Promise<PostingLine[]> {
  const { tx, row } = input;
  const asset = await readAsset(tx, String(row.asset));
  if (!asset) return [];
  const company = await readCompany(tx);
  const precision = precisionOf(company.defaultCurrency);
  let gross = numberOf(row.assetGrossValue);
  let value = numberOf(row.assetValueAfterDepreciation);
  if (!gross) ({ gross, value } = await disposalValues(tx, asset, text(row.financeBook), 0));
  const accumulated = roundTo(gross - value, precision);
  const selling = Math.abs(roundTo(numberOf(row.baseNetAmount), precision));
  const fixed = await fixedAssetAccountOf(tx, asset.assetCategory ?? '');
  const centre = asset.costCenter ?? company.depreciationCostCenter;
  const base: Partial<PostingLine> = {
    costCenter: centre,
    voucherDetailNo: text(row.id),
    remarks: input.remarks,
    ...input.dimensions(row),
  };
  const out: PostingLine[] = [];
  const side = (debit: boolean, amount: number) =>
    debit ? { debit: amount } : { credit: amount };
  // A sale credits the cost; a return debits it back.
  out.push({ account: fixed, ...side(input.isReturn, gross), ...base });
  if (accumulated) {
    const accounts = await depreciationAccounts(tx, asset);
    out.push({ account: accounts.credit, ...side(!input.isReturn, accumulated), ...base });
  }
  if (value) {
    if (!company.disposalLossAccount)
      fail('ACCOUNTING_ASSET_DISPOSAL_ACCOUNTS_MISSING', 'Please set the loss account on asset disposal in the company.');
    out.push({ account: company.disposalLossAccount!, ...side(!input.isReturn, value), ...base });
  }
  if (selling) {
    if (!company.disposalGainAccount)
      fail('ACCOUNTING_ASSET_DISPOSAL_ACCOUNTS_MISSING', 'Please set the gain account on asset disposal in the company.');
    out.push({ account: company.disposalGainAccount!, ...side(input.isReturn, selling), ...base });
  }
  return out;
}

// ----------------------------------------------------------------------------------------------------------------- the hooks

export interface AssetSaleDeps {
  readonly posting: () => PostingService;
}

async function saleRows(
  conn: DatabaseConnection,
  invoiceId: string,
): Promise<Row[]> {
  return conn.query
    .selectFrom('salesInvoiceItems')
    .selectAll()
    .where('documentId', '=', invoiceId)
    .where('isFixedAsset', '=', true)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
}

/** The day the card leaves: the invoice's, or, for a return, that of the invoice it returns (`get_disposal_date`). */
async function disposalDateOf(
  tx: DatabaseConnection,
  invoice: Row,
): Promise<string> {
  if (flag(invoice.isReturn) && text(invoice.returnAgainst)) {
    const original = await tx.query
      .selectFrom('salesInvoices')
      .select(['postingDate'])
      .where('id', '=', String(invoice.returnAgainst))
      .executeTakeFirst<Row>();
    const date = dateText(original?.postingDate);
    if (date) return date;
  }
  return dateText(invoice.postingDate) ?? '';
}

/**
 * Before the entries of a sale are built (`process_asset_depreciation` then `set_asset_disposal_values`, sales_invoice.py:476): the
 * schedule of each card is planned again up to the day of the sale (`depreciate_asset`), and the cost and the value left, after the
 * depreciation the sale books, are stored on the row. The depreciation itself is booked after the entries (`afterPost`).
 */
export async function prepareSale(
  tx: DatabaseConnection,
  header: Row,
  rows: readonly Row[],
): Promise<void> {
  const date = await disposalDateOf(tx, header);
  const done = new Set<string>();
  for (const row of rows) {
    if (!flag(row.isFixedAsset) || !text(row.asset)) continue;
    const assetId = String(row.asset);
    const asset = await readAsset(tx, assetId);
    if (!asset) continue;
    // Several rows of one card: the card is planned once.
    if (!flag(header.isReturn) && asset.calculateDepreciation && asset.assetStatus !== 'fullyDepreciated' && !done.has(assetId)) {
      await rescheduleDepreciation(
        tx,
        assetId,
        `This schedule was created when Asset ${asset.number ?? assetId} was sold through Sales Invoice ${text(header.number) ?? String(header.id)}.`,
        date,
      );
      done.add(assetId);
    }
    const fresh = (await readAsset(tx, assetId))!;
    const book = fresh.calculateDepreciation
      ? await bookOf(tx, fresh, text(row.financeBook))
      : undefined;
    const bookStub = book
      ? (await pendingRows(tx, assetId, date))
          .filter((item) => item.bookId === book.id)
          .reduce((sum, item) => sum + item.amount, 0)
      : 0;
    const values = await disposalValues(
      tx,
      fresh,
      text(row.financeBook),
      flag(header.isReturn) ? 0 : bookStub,
    );
    await tx.query
      .updateTable('salesInvoiceItems')
      .set({
        assetGrossValue: values.gross,
        assetValueAfterDepreciation: values.value,
      })
      .where('id', '=', String(row.id))
      .execute();
    row.assetGrossValue = values.gross;
    row.assetValueAfterDepreciation = values.value;
  }
}

/**
 * After the entries of a sale (`_depreciate_asset_on_sale`, `_update_asset`): the depreciation up to the day of the sale is written under
 * the invoice's voucher, one entry of each schedule row on its own date; the rows and the books take it; the card gets its disposal
 * date and, from it, the status Sold.
 */
async function bookStub(
  deps: AssetSaleDeps,
  tx: DatabaseConnection,
  invoice: Row,
  step: { readonly actorId: string | null; readonly plan?: unknown } | undefined,
  assetId: string,
  date: string,
): Promise<void> {
  const asset = await readAsset(tx, assetId);
  if (!asset || !asset.calculateDepreciation) return;
  const pending = await pendingRows(tx, assetId, date);
  if (!pending.length) return;
  const accounts = await depreciationAccounts(tx, asset);
  const company = await readCompany(tx);
  const centre = asset.costCenter ?? company.depreciationCostCenter;
  const dimensions = ['dimension1', 'dimension2', 'dimension3', 'dimension4', 'dimension5'].map(
    (name) => text(asset.row[name]),
  );
  const invoiceId = String(invoice.id);
  for (const item of pending) {
    const line = { costCenter: centre, voucherDetailNo: item.rowId, dimensions, remarks: `Depreciation up to the sale of ${asset.number ?? assetId}` };
    await deps.posting().postDeferredEntries(tx, {
      type: 'salesInvoice',
      id: invoiceId,
      bookingDate: item.scheduleDate,
      lines: [
        { account: accounts.debit, debit: item.amount, ...line },
        { account: accounts.credit, credit: item.amount, ...line },
      ],
      actorId: step?.actorId ?? null,
      plan: step?.plan as never,
    });
    await tx.query
      .updateTable('depreciationScheduleRows')
      .set({ journalEntry: invoiceId, bookedVoucherType: SALES_BOOKED })
      .where('id', '=', item.rowId)
      .execute();
    const book = (await readBooks(tx, assetId)).find((candidate) => candidate.id === item.bookId);
    if (book)
      await tx.query
        .updateTable('assetFinanceBooks')
        .set({ valueAfterDepreciation: roundTo(numberOf(book.raw.valueAfterDepreciation) - item.amount, precisionOf(company.defaultCurrency)) })
        .where('id', '=', item.bookId)
        .execute();
  }
}

/** The rows a sale booked, given back (`reverse_depreciation_entry_made_on_disposal`): the entries went with the invoice's own reversal. */
async function giveBackStub(
  tx: DatabaseConnection,
  invoiceId: string,
  assetId: string,
): Promise<void> {
  const books = await readBooks(tx, assetId);
  const company = await readCompany(tx);
  const precision = precisionOf(company.defaultCurrency);
  for (const schedule of await readSchedules(tx, assetId, ['active'])) {
    const book = books.find((item) => item.idx === schedule.financeBookId);
    for (const row of schedule.rows) {
      if (row.journalEntry !== invoiceId) continue;
      await tx.query
        .updateTable('depreciationScheduleRows')
        .set({ journalEntry: null, bookedVoucherType: null })
        .where('id', '=', String(row.id))
        .execute();
      if (book)
        await tx.query
          .updateTable('assetFinanceBooks')
          .set({
            valueAfterDepreciation: roundTo(
              numberOf(
                (await readBooks(tx, assetId)).find((item) => item.id === book.id)?.raw.valueAfterDepreciation,
              ) + numberOf(row.depreciationAmount),
              precision,
            ),
          })
          .where('id', '=', book.id)
          .execute();
    }
  }
}

/**
 * What approving and cancelling an invoice that sells a card do to the card.
 *
 * - Approved sale: the depreciation up to the sale is booked, the card gets its disposal date, so its status is Sold.
 * - Cancelled sale (`_restore_asset`, `_update_asset`): the rows the sale booked are given back, the schedule is planned again as it
 *   was (`reset_depreciation_schedule`), the disposal date goes, and the status is worked out again. The invoice's own reversal took the
 *   entries.
 * - A return of a sale is the same restoration, on its approval; cancelling a return is not supported.
 */
export function assetSaleHooks(deps: AssetSaleDeps): InvoicePostingHooks {
  return {
    async prepareLines(context, spec) {
      if (spec.kind !== 'sales') return;
      // Only the approval that posts: a preview of a draft, and the posting again of a posted invoice, change nothing.
      const record = context.record;
      if (
        record.status !== 'approved' ||
        ['posted', 'reversed'].includes(text(record.postingStatus) ?? '')
      )
        return;
      const rows = (context.lines.items ?? []) as Row[];
      if (!rows.some((row) => flag(row.isFixedAsset) && text(row.asset))) return;
      await prepareSale(context.connection, record, rows);
    },
    async afterPost(tx, invoice, spec, step) {
      if (spec.kind !== 'sales') return;
      const rows = await saleRows(tx, String(invoice.id));
      if (!rows.length) return;
      const date = await disposalDateOf(tx, invoice);
      const isReturn = flag(invoice.isReturn);
      const seen = new Set<string>();
      for (const row of rows) {
        const assetId = text(row.asset);
        if (!assetId || seen.has(assetId)) continue;
        seen.add(assetId);
        if (isReturn) {
          await restore(tx, assetId, date, `Asset ${assetId} was returned through Sales Invoice ${text(invoice.number) ?? String(invoice.id)}.`);
          continue;
        }
        await bookStub(deps, tx, invoice, step ?? undefined, assetId, date);
        await tx.query.updateTable('assets').set({ disposalDate: date }).where('id', '=', assetId).execute();
        await refreshAsset(tx, assetId);
      }
    },
    async afterCancel(tx, invoice, spec) {
      if (spec.kind !== 'sales') return;
      const rows = await saleRows(tx, String(invoice.id));
      if (!rows.length) return;
      if (flag(invoice.isReturn))
        fail(
          'ACCOUNTING_ASSET_SALE_STATUS',
          'A return invoice of a sold asset cannot be cancelled.',
        );
      const seen = new Set<string>();
      for (const row of rows) {
        const assetId = text(row.asset);
        if (!assetId || seen.has(assetId)) continue;
        seen.add(assetId);
        await giveBackStub(tx, String(invoice.id), assetId);
        await restore(
          tx,
          assetId,
          null,
          `This schedule was created when Asset ${assetId} was restored due to Sales Invoice ${text(invoice.number) ?? String(invoice.id)} cancellation.`,
        );
      }
    },
  };
}

/** `reset_depreciation_schedule` and the status again: the schedule is planned as the card is, with no disposal date. */
async function restore(
  tx: DatabaseConnection,
  assetId: string,
  _date: string | null,
  note: string,
): Promise<void> {
  const asset = await readAsset(tx, assetId);
  if (!asset) return;
  if (asset.calculateDepreciation) await rescheduleDepreciation(tx, assetId, note, null);
  await tx.query.updateTable('assets').set({ disposalDate: null }).where('id', '=', assetId).execute();
  await refreshAsset(tx, assetId);
}

export { assetFactsOf, bookIndexOf, isSold };

/**
 * `validate_docs_for_deferred_accounting` for the sale of a card: an invoice that booked the depreciation of a card up to the day of
 * the sale is not posted again, because the posting again would drop those entries (they are written under the invoice's voucher).
 */
export async function assertNotAssetSaleInvoice(
  tx: DatabaseConnection,
  type: string,
  id: string,
): Promise<void> {
  if (type !== 'salesInvoice') return;
  const booked = await tx.query
    .selectFrom('depreciationScheduleRows')
    .select(['id'])
    .where('journalEntry', '=', id)
    .where('bookedVoucherType', '=', SALES_BOOKED)
    .limit(1)
    .executeTakeFirst<Row>();
  if (booked)
    throw new AccountingError(
      'ACCOUNTING_DEFERRED_REPOST_BLOCKED',
      'An invoice that sold an asset cannot be posted again.',
    );
}

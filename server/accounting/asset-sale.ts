import type { DatabaseConnection } from '@nocobase/db';

import { bookByHand, depreciationAccounts, type DepreciationDeps } from './asset-depreciation.js';
import { splitAsset } from './asset-split.js';
import { lastDayOfMonth } from './asset-math.js';
import { addMonths } from './date-math.js';
import { companyToday } from './company-today.js';
import { JOURNAL_COLLECTION, JOURNAL_TYPE } from './journal-types.js';
import type { DocumentType } from '../documents/registry.js';
import type { BeforeApprovalHook, DocumentCaller } from '../documents/service.js';
import type { ProcessEngine } from '../process/engine.js';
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
 * - The depreciation up to the day of the sale is booked, as in ERPNext, as depreciation entries of their own (each row of the schedule
 *   points to its entry; cancelling the invoice cancels the entry of the day of the sale). erp2 cannot make a document inside the
 *   invoice's transaction, so they are made just before the step (`saleBeforeApproval`, `DocumentService.useBeforeApproval`).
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
  // `split_asset_based_on_sale_qty` (fixed_assets.py:105): more than the card holds is refused; fewer is split when the invoice is
  // approved (`saleBeforeApproval`).
  const sold = numberOf(row.qty ?? 1);
  const held = numberOf(asset.row.assetQuantity ?? 1) || 1;
  if (sold > held)
    fail(
      'ACCOUNTING_ASSET_SALE_QTY',
      `Sell quantity cannot exceed the asset quantity. Asset ${asset.number ?? assetId} has only ${held} item(s).`,
      `lines.items.${index}.qty`,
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
 * Before the entries of a sale are built (`set_asset_disposal_values`, sales_invoice.py:476): the cost and the value left, after the
 * depreciation up to the sale, are stored on the row. The part that stays and the depreciation up to the day were made before the step
 * (`saleBeforeApproval`); an invoice that reaches here without them (approved by another path than "Gửi duyệt") is refused.
 */
export async function prepareSale(
  tx: DatabaseConnection,
  header: Row,
  rows: readonly Row[],
): Promise<void> {
  const date = await disposalDateOf(tx, header);
  const isReturn = flag(header.isReturn);
  for (const row of rows) {
    if (!flag(row.isFixedAsset) || !text(row.asset)) continue;
    const assetId = String(row.asset);
    const asset = await readAsset(tx, assetId);
    if (!asset) continue;
    if (!isReturn) {
      const held = numberOf(asset.row.assetQuantity ?? 1) || 1;
      const pending = asset.calculateDepreciation && asset.assetStatus !== 'fullyDepreciated'
        ? await pendingRows(tx, assetId, date)
        : [];
      if (numberOf(row.qty ?? 1) < held || pending.length)
        fail(
          'ACCOUNTING_ASSET_SALE_NOT_PREPARED',
          `Asset ${asset.number ?? assetId} must be split and depreciated up to ${date} before the sale.`,
          undefined,
          { held, pending: pending.length },
        );
    }
    const values = await disposalValues(tx, asset, text(row.financeBook), 0);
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

export interface AssetSaleDeps {
  readonly engine: () => ProcessEngine;
  readonly journalType: () => DocumentType;
}

export interface SaleApprovalDeps extends DepreciationDeps {
  readonly posting: () => Pick<PostingService, 'repostVoucher'>;
}

/**
 * `depreciate_asset` (depreciation.py, called by a sale and by a capitalisation): the schedule is planned again up to `date`, then the
 * depreciation up to it is booked as depreciation entries of their own in the name of `caller` (`bookByHand`). Returns what undoes it
 * (the entries cancelled, the schedule planned as the card is), for a step that fails afterwards.
 */
export async function depreciateUpTo(
  deps: SaleApprovalDeps & { readonly asCaller: DocumentCaller },
  caller: DocumentCaller,
  assetId: string,
  date: string,
  note: string,
  reason: string,
): Promise<(() => Promise<void>)[]> {
  const connection = deps.database();
  const asset = await readAsset(connection, assetId);
  if (!asset?.calculateDepreciation || asset.assetStatus === 'fullyDepreciated') return [];
  const undo: (() => Promise<void>)[] = [];
  await connection.transaction((tx: DatabaseConnection) =>
    rescheduleDepreciation(tx, assetId, note, date),
  );
  undo.push(() =>
    connection.transaction((tx: DatabaseConnection) =>
      rescheduleDepreciation(tx, assetId, reason, null),
    ),
  );
  try {
    const { booked } = await bookByHand(deps, { asset: assetId, date });
    for (const entry of booked)
      undo.push(() =>
        deps
          .documents()
          .transition(caller, JOURNAL_TYPE, entry.journalEntry, 'cancel', { reason })
          .then(() => undefined),
      );
  } catch (error) {
    for (const action of undo.splice(0).reverse()) await action().catch(() => undefined);
    throw error;
  }
  return undo;
}

/**
 * What approving an invoice that sells a card needs before its step (`split_asset_based_on_sale_qty`, fixed_assets.py:105, and
 * `depreciate_asset` calling `make_depreciation_entry`, depreciation.py:~230), in the name of the person who approves:
 *
 * - a card sold in part is split: the part that stays becomes a new approved card, the sold part is the card of the invoice;
 * - the schedule is planned again up to the day of the sale and the depreciation up to it is booked as depreciation entries of their
 *   own (each row of the schedule points to its entry), exactly as scrapping does.
 *
 * ERPNext does it inside the invoice's transaction. erp2's document service cannot make a document inside another transaction (it opens
 * its own and reads through the root connection first: the entry made inside waits for the connection the invoice holds, and a
 * pool of one stalls for the connection timeout), so it is made before the step. The function returned undoes the schedule and the
 * entries when the step then fails; the split of a card is not undone (the card stays split, as after "Tách tài sản").
 */
export function saleBeforeApproval(deps: SaleApprovalDeps): BeforeApprovalHook {
  return async (caller, step) => {
    const connection = deps.database();
    const invoice = await connection.query
      .selectFrom('salesInvoices')
      .selectAll()
      .where('id', '=', step.id)
      .executeTakeFirst<Row>();
    if (!invoice || flag(invoice.isReturn)) return;
    const rows = await saleRows(connection, step.id);
    if (!rows.length) return;
    const date = dateText(invoice.postingDate) ?? '';
    const undo: (() => Promise<void>)[] = [];
    const back = async (): Promise<void> => {
      for (const action of undo.splice(0).reverse()) await action().catch(() => undefined);
    };
    const own = { ...deps, asCaller: caller };
    const reason = `Sales Invoice ${text(invoice.number) ?? step.id} did not complete.`;
    try {
      const seen = new Set<string>();
      for (const row of rows) {
        const assetId = text(row.asset);
        if (!assetId || seen.has(assetId)) continue;
        seen.add(assetId);
        let asset = await readAsset(connection, assetId);
        if (!asset || asset.status !== 'approved' || asset.assetStatus === 'sold') continue;
        const sold = rows
          .filter((item) => text(item.asset) === assetId)
          .reduce((sum, item) => sum + numberOf(item.qty ?? 1), 0);
        const held = numberOf(asset.row.assetQuantity ?? 1) || 1;
        if (sold > held) continue;
        if (sold < held)
          await splitAsset(
            { database: deps.database, documents: deps.documents, posting: deps.posting, caller },
            assetId,
            held - sold,
          );
        asset = (await readAsset(connection, assetId))!;
        if (!asset.calculateDepreciation || asset.assetStatus === 'fullyDepreciated') continue;
        undo.push(
          ...(await depreciateUpTo(
            own,
            caller,
            assetId,
            date,
            `This schedule was created when Asset ${asset.number ?? assetId} was sold through Sales Invoice ${text(invoice.number) ?? step.id}.`,
            reason,
          )),
        );
      }
    } catch (error) {
      await back();
      throw error;
    }
    return back;
  };
}

/**
 * `reverse_depreciation_entry_made_on_disposal` (depreciation.py:~500): the depreciation entry of the schedule row that falls on the day
 * of the disposal goes (unless the disposal was made on that row's own date and it is not in the future), then the schedule is planned
 * again as the card is. ERPNext makes a reversing entry; cancelling the entry gives the same ledger and hands the row back.
 */
export async function giveBackDepreciation(
  deps: AssetSaleDeps,
  tx: DatabaseConnection,
  assetId: string,
  disposal: string | null,
  actorId: string | null,
  reason: string,
): Promise<void> {
  const asset = await readAsset(tx, assetId);
  if (!asset || !disposal || !asset.calculateDepreciation) return;
  const books = await readBooks(tx, assetId);
  for (const schedule of await readSchedules(tx, assetId, ['active'])) {
    const book = books.find((item) => item.idx === schedule.financeBookId) ?? books[0];
    const frequency = numberOf(book?.raw.frequencyOfDepreciation) || 1;
    for (const [index, row] of schedule.rows.entries()) {
      if (row.scheduleDate !== disposal || !row.journalEntry) continue;
      if (
        onOriginalDate(index, dateText(book?.raw.depreciationStartDate), frequency, disposal) &&
        disposal <= companyToday()
      )
        continue;
      const journal = await tx.query
        .selectFrom(JOURNAL_COLLECTION)
        .selectAll()
        .where('id', '=', String(row.journalEntry))
        .executeTakeFirst<Row>();
      if (!journal || journal.status !== 'approved') continue;
      await deps.engine().fire(tx, deps.journalType(), journal, 'cancel', {
        actor: { id: actorId ?? '', system: true },
        input: { reason },
      });
    }
  }
}

/** `disposal_was_made_on_original_schedule_date` (depreciation.py:539). */
export function onOriginalDate(
  index: number,
  start: string | null,
  frequency: number,
  disposal: string,
): boolean {
  if (!start) return false;
  let original = addMonths(start, index * frequency);
  if (lastDayOfMonth(start) === start) original = lastDayOfMonth(original);
  return original === disposal;
}

/**
 * What approving and cancelling an invoice that sells a card do to the card.
 *
 * - Approved sale: the card gets its disposal date, so its status is Sold (the depreciation up to the sale was booked before the step).
 * - Cancelled sale (`_restore_asset`, `_update_asset`): the depreciation entry of the day of the sale is cancelled, the schedule is
 *   planned again as it was (`reset_depreciation_schedule`), the disposal date goes, and the status is worked out again.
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
          const number = text(invoice.number) ?? String(invoice.id);
          await giveBackDepreciation(deps, tx, assetId, date, step?.actorId ?? null, `Return of Sales Invoice ${number}`);
          await restore(tx, assetId, `Asset ${assetId} was returned through Sales Invoice ${number}.`);
          continue;
        }
        await tx.query.updateTable('assets').set({ disposalDate: date }).where('id', '=', assetId).execute();
        await refreshAsset(tx, assetId);
      }
    },
    async afterCancel(tx, invoice, spec, step) {
      if (spec.kind !== 'sales') return;
      const rows = await saleRows(tx, String(invoice.id));
      if (!rows.length) return;
      if (flag(invoice.isReturn))
        fail(
          'ACCOUNTING_ASSET_SALE_STATUS',
          'A return invoice of a sold asset cannot be cancelled.',
        );
      const number = text(invoice.number) ?? String(invoice.id);
      const seen = new Set<string>();
      for (const row of rows) {
        const assetId = text(row.asset);
        if (!assetId || seen.has(assetId)) continue;
        seen.add(assetId);
        const asset = await readAsset(tx, assetId);
        await giveBackDepreciation(
          deps,
          tx,
          assetId,
          dateText(asset?.row.disposalDate),
          step?.actorId ?? null,
          `Cancellation of Sales Invoice ${number}`,
        );
        await restore(
          tx,
          assetId,
          `This schedule was created when Asset ${assetId} was restored due to Sales Invoice ${number} cancellation.`,
        );
      }
    },
  };
}

/** `reset_depreciation_schedule` and the status again: the schedule is planned as the card is, with no disposal date. */
async function restore(
  tx: DatabaseConnection,
  assetId: string,
  note: string,
): Promise<void> {
  const asset = await readAsset(tx, assetId);
  if (!asset) return;
  if (asset.calculateDepreciation) await rescheduleDepreciation(tx, assetId, note, null);
  await tx.query.updateTable('assets').set({ disposalDate: null }).where('id', '=', assetId).execute();
  await refreshAsset(tx, assetId);
}

export { assetFactsOf, bookIndexOf, isSold };

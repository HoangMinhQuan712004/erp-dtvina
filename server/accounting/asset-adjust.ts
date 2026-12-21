import type { BooksSwitch } from '../features/books.js';
import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentType } from '../documents/registry.js';
import type { DocumentRules } from '../documents/rules.js';
import type { BeforeApprovalHook, DocumentCaller, DocumentService } from '../documents/service.js';
import {
  ASSET_CAPITALIZATION,
  ASSET_CAPITALIZATION_ASSET_ITEMS,
  ASSET_CAPITALIZATION_ASSET_ITEMS_COLLECTION,
  ASSET_CAPITALIZATION_COLLECTION,
  ASSET_CAPITALIZATION_SERVICE_ITEMS,
  ASSET_CAPITALIZATION_SERVICE_ITEMS_COLLECTION,
  ASSET_REPAIR,
  ASSET_REPAIR_COLLECTION,
  ASSET_REPAIR_INVOICES,
  ASSET_REPAIR_INVOICES_COLLECTION,
  ASSET_VALUE_ADJUSTMENT_COLLECTION,
} from './asset-adjust-names.js';
import { capitalizationTargetAccount } from './asset-adjust-posting.js';
import { fixedAssetAccountOf } from './asset-purchase.js';
import {
  depreciateUpTo,
  disposalValues,
  giveBackDepreciation,
  type AssetSaleDeps,
  type SaleApprovalDeps,
} from './asset-sale.js';
import {
  readAsset,
  readBooks,
  readSchedules,
  refreshAsset,
  rescheduleDepreciation,
  type AssetFacts,
} from './asset-schedule.js';
import { CAPITALIZATION_STOCK_COLLECTION } from '../assets/stock-link-names.js';
import { ASSET_COLLECTION } from './asset-types.js';
import { JOURNAL_COLLECTION, JOURNAL_TYPE } from './journal-types.js';
import { readCompany } from './company.js';
import { AccountingError } from './errors.js';
import { GL_TABLE } from './ledger-sql.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import { dateText, flag, text } from './records.js';

/**
 * The value adjustment, the repair and the capitalisation of a card (B20-4; docs/design/accounting-fields/gd3-tai-san.md 6, 7, 8; ERPNext
 * `asset_value_adjustment.py`, `asset_repair.py` with `services/gl_composer.py`, `asset_capitalization.py` with `services/gl_composer.py`,
 * and `asset.py` for the composite card). The rules are `DocumentRules` (what a save derives and refuses), the before-approval hooks work
 * out again what the lifecycle step needs (ERPNext's `validate` runs again on submit) and make what a document cannot make inside the
 * step's transaction (the depreciation entries of the cards a capitalisation consumes), the steps are `onStep` (what `on_submit` and
 * `on_cancel` do to the cards, after the ledger lines were posted).
 */

type Row = Record<string, unknown>;

function refuse(
  reason: ConstructorParameters<typeof AccountingError>[0],
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never {
  throw new AccountingError(reason, message, field, metadata);
}

const DISPOSED = ['sold', 'scrapped', 'capitalized'];

/** The rows a document keeps in a line table, in order. */
async function storedLines(
  tx: DatabaseConnection,
  collection: string,
  documentId: string,
): Promise<Row[]> {
  return tx.query
    .selectFrom(collection)
    .selectAll()
    .where('documentId', '=', documentId)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
}

async function readDocument(
  tx: DatabaseConnection,
  collection: string,
  id: string,
): Promise<Row | undefined> {
  return tx.query
    .selectFrom(collection)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
}

/** The value of the book the document names, or of the card when it keeps none (`get_asset_value_after_depreciation`). */
async function currentValueOf(
  tx: DatabaseConnection,
  asset: AssetFacts,
  financeBook: string | null,
): Promise<number> {
  if (!asset.calculateDepreciation) return asset.valueAfterDepreciation;
  const books = await readBooks(tx, asset.id);
  const at = books.findIndex((book) => book.financeBook === financeBook);
  const book = books[at >= 0 ? at : 0];
  return numberOf(book?.raw.valueAfterDepreciation ?? asset.valueAfterDepreciation);
}

/** `get_last_depreciation_date(asset, finance_book)` (depreciation.py:414): the last row with an entry in the schedule of the book. */
async function lastDepreciationOf(
  tx: DatabaseConnection,
  assetId: string,
  financeBook: string | null,
): Promise<string | null> {
  let last: string | null = null;
  for (const schedule of await readSchedules(tx, assetId, ['active'])) {
    if (financeBook !== null && schedule.financeBook !== financeBook) continue;
    for (const row of schedule.rows)
      if (row.journalEntry && (!last || row.scheduleDate > last)) last = row.scheduleDate;
  }
  return last;
}

const isDisposed = (asset: AssetFacts): boolean =>
  DISPOSED.includes(asset.assetStatus) || Boolean(dateText(asset.row.disposalDate));

// ================================================================================================== the value adjustment

/**
 * `validate` of asset_value_adjustment.py:47: the card is not disposed of; the date is not before the purchase date or the last depreciation
 * entry of the book; the new value is not negative; the finance book is the card's; the current value and the difference are worked out
 * from the card and are not zero. Returns what the document stores.
 */
export async function deriveAdjustment(
  tx: DatabaseConnection,
  header: Row,
): Promise<Row> {
  const assetId = text(header.asset);
  const asset = assetId ? await readAsset(tx, assetId) : undefined;
  if (!asset) return refuse('ACCOUNTING_ASSET_NOT_FOUND', 'The asset does not exist.', 'asset');
  if (asset.status !== 'approved')
    refuse('ACCOUNTING_ASSET_ADJUST_NOT_APPROVED', `Asset ${asset.number ?? asset.id} must be submitted.`, 'asset');
  if (isDisposed(asset))
    refuse('ACCOUNTING_ASSET_ADJUST_DISPOSED', `Asset ${asset.number ?? asset.id} is disposed, its value cannot be adjusted.`, 'asset');
  const financeBook = text(header.financeBook);
  const date = dateText(header.date);
  const purchased = dateText(asset.row.purchaseDate);
  if (date && purchased && date < purchased)
    refuse('ACCOUNTING_ASSET_ADJUST_BEFORE_PURCHASE', `Asset Value Adjustment cannot be posted before Asset's purchase date ${purchased}.`, 'date');
  const last = await lastDepreciationOf(tx, asset.id, financeBook);
  if (date && last && date < last)
    refuse('ACCOUNTING_ASSET_ADJUST_BEFORE_DEPRECIATION', `Asset Value Adjustment cannot be posted before the last depreciation entry dated ${last}`, 'date', { last });
  const company = await readCompany(tx);
  const precision = precisionOf(company.defaultCurrency);
  const next = roundTo(numberOf(header.newAssetValue), precision);
  if (next < 0)
    refuse('ACCOUNTING_ASSET_ADJUST_NEGATIVE', 'New Asset Value cannot be negative', 'newAssetValue');
  if (asset.calculateDepreciation) {
    const books = await readBooks(tx, asset.id);
    if (financeBook) {
      if (!books.some((book) => book.financeBook === financeBook))
        refuse('ACCOUNTING_ASSET_ADJUST_BOOK_NOT_ON_ASSET', `Finance Book ${financeBook} is not set on Asset ${asset.number ?? asset.id}`, 'financeBook');
    } else if (books.some((book) => book.financeBook))
      refuse('ACCOUNTING_ASSET_ADJUST_BOOK_REQUIRED', `Select a Finance Book, as Asset ${asset.number ?? asset.id} has named finance books`, 'financeBook');
  }
  const current = roundTo(await currentValueOf(tx, asset, financeBook), precision);
  const difference = roundTo(next - current, precision);
  if (!difference)
    refuse('ACCOUNTING_ASSET_ADJUST_NO_DIFFERENCE', 'New Asset Value is the same as the current asset value', 'newAssetValue');
  const account = text(header.differenceAccount);
  if (account) {
    const found = await tx.query
      .selectFrom('accounts')
      .select(['id', 'isGroup'])
      .where('id', '=', account)
      .executeTakeFirst<Row>();
    if (!found || flag(found.isGroup))
      refuse('ACCOUNTING_ASSET_ADJUST_ACCOUNT', 'The difference account must be a ledger account.', 'differenceAccount');
  }
  return {
    assetCategory: asset.assetCategory,
    currentAssetValue: current,
    newAssetValue: next,
    differenceAmount: difference,
    costCenter: text(header.costCenter) ?? company.depreciationCostCenter,
  };
}

export function assetValueAdjustmentRules(): DocumentRules {
  return {
    lines: async (context, change) => {
      if (change.before && change.before.status !== 'draft') return;
      const header: Row = { ...(change.before ?? {}), ...change.values };
      Object.assign(change.values, await deriveAdjustment(context.tx, header));
    },
  };
}

/** Before the step: what `validate` works out is worked out again from the card as it is now (the value may have moved since the save). */
export function assetValueAdjustmentBefore(deps: {
  readonly database: () => DatabaseConnection;
}): BeforeApprovalHook {
  return async (_caller, step) => {
    const connection = deps.database();
    const record = await readDocument(connection, ASSET_VALUE_ADJUSTMENT_COLLECTION, step.id);
    if (!record || record.status !== 'draft') return;
    const derived = await deriveAdjustment(connection, record);
    await connection.query
      .updateTable(ASSET_VALUE_ADJUSTMENT_COLLECTION)
      .set(derived)
      .where('id', '=', step.id)
      .execute();
  };
}

/**
 * `update_asset` (asset_value_adjustment.py:272): the difference (taken back when the document is cancelled) goes to the value of the
 * book the document names, to its value adjustment and, by the salvage percentage, to its expected value after the useful life; a card
 * that does not depreciate takes it itself; the schedule is planned again.
 */
async function applyAdjustment(
  tx: DatabaseConnection,
  record: Row,
  sign: 1 | -1,
  note: string,
): Promise<void> {
  const asset = await readAsset(tx, String(record.asset));
  if (!asset) return;
  const company = await readCompany(tx);
  const precision = precisionOf(company.defaultCurrency);
  const difference = sign * numberOf(record.differenceAmount);
  const financeBook = text(record.financeBook);
  if (asset.calculateDepreciation) {
    for (const book of await readBooks(tx, asset.id)) {
      if (book.financeBook !== financeBook) continue;
      const salvage = roundTo((difference * numberOf(book.raw.salvageValuePercentage)) / 100, precision);
      await tx.query
        .updateTable('assetFinanceBooks')
        .set({
          expectedValueAfterUsefulLife: roundTo(numberOf(book.raw.expectedValueAfterUsefulLife) + salvage, precision),
          valueAfterDepreciation: roundTo(numberOf(book.raw.valueAfterDepreciation) + difference, precision),
          valueAdjustmentAmount: roundTo(numberOf(book.raw.valueAdjustmentAmount) + difference, precision),
        })
        .where('id', '=', book.id)
        .execute();
    }
  } else
    await tx.query
      .updateTable(ASSET_COLLECTION)
      .set({ valueAdjustmentAmount: roundTo(numberOf(asset.row.valueAdjustmentAmount) + difference, precision) })
      .where('id', '=', asset.id)
      .execute();
  await tx.query
    .updateTable(ASSET_COLLECTION)
    .set({ valueAfterDepreciation: roundTo(asset.valueAfterDepreciation + difference, precision) })
    .where('id', '=', asset.id)
    .execute();
  if (asset.calculateDepreciation) await rescheduleDepreciation(tx, asset.id, note, null);
  await refreshAsset(tx, asset.id);
}

export interface ValueAdjustmentDeps {
  readonly documents: () => DocumentService;
  readonly callerFor: (userId: string) => DocumentCaller | undefined;
}

/**
 * `make_asset_revaluation_entry` (asset_value_adjustment.py:170): the journal entry that moves the difference between the card's
 * fixed-asset account and the difference account, dated the adjustment's date and made and approved in the adjustment's own transaction;
 * the adjustment keeps its id (`journal_entry`).
 */
async function makeRevaluationEntry(
  deps: ValueAdjustmentDeps,
  tx: DatabaseConnection,
  record: Row,
  asset: AssetFacts,
  actorId: string,
): Promise<void> {
  const caller = deps.callerFor(actorId);
  if (!caller) throw new Error('No person to make the revaluation entry for.');
  const difference = numberOf(record.differenceAmount);
  if (!difference || !asset.assetCategory) return;
  const fixed = await fixedAssetAccountOf(tx, asset.assetCategory);
  const company = await readCompany(tx);
  const amount = Math.abs(difference);
  const common = {
    costCenter: text(record.costCenter) ?? company.depreciationCostCenter,
    referenceType: 'asset',
    referenceName: asset.id,
    exchangeRate: 1,
    accountCurrency: company.defaultCurrency,
  };
  const line = (account: string, debit: boolean) => ({
    values: {
      account,
      ...common,
      [debit ? 'debit' : 'credit']: amount,
      [debit ? 'debitInAccountCurrency' : 'creditInAccountCurrency']: amount,
    },
  });
  const decrease = difference < 0;
  const documents = deps.documents();
  await documents.join(tx, async () => {
    const created = await documents.create(caller, JOURNAL_TYPE, {
      values: {
        voucherType: 'journalEntry',
        postingDate: dateText(record.date),
        financeBook: text(record.financeBook),
        multiCurrency: false,
        customRemark: true,
        remark: `Đánh giá lại tài sản ${asset.number ?? asset.id}, chênh lệch ${difference}`,
      },
      lines: {
        accounts: [
          // The credit entry first, as ERPNext appends it.
          decrease
            ? line(fixed, false)
            : line(String(record.differenceAccount), false),
          decrease
            ? line(String(record.differenceAccount), true)
            : line(fixed, true),
        ],
      },
    });
    const id = String(created.id);
    await documents.transition(caller, JOURNAL_TYPE, id, 'submit');
    await tx.query
      .updateTable(ASSET_VALUE_ADJUSTMENT_COLLECTION)
      .set({ journalEntry: id })
      .where('id', '=', String(record.id))
      .execute();
  });
}

/** `cancel_asset_revaluation_entry` (asset_value_adjustment.py:257): the entry goes with the adjustment, in its transaction. */
async function cancelRevaluationEntry(
  deps: ValueAdjustmentDeps,
  tx: DatabaseConnection,
  record: Row,
  actorId: string,
): Promise<void> {
  const id = text(record.journalEntry);
  if (!id) return;
  const caller = deps.callerFor(actorId);
  if (!caller) throw new Error('No person to cancel the revaluation entry for.');
  const entry = await tx.query
    .selectFrom(JOURNAL_COLLECTION)
    .select(['status'])
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (entry?.status !== 'approved') return;
  const documents = deps.documents();
  await documents.join(tx, () =>
    documents.transition(caller, JOURNAL_TYPE, id, 'cancel', {
      reason: `Asset Value Adjustment ${text(record.number) ?? String(record.id)} was cancelled.`,
    }),
  );
}

/** `on_submit` and `on_cancel` of the value adjustment: the revaluation entry, then the card (`update_asset`). */
export function assetValueAdjustmentOnStep(deps: ValueAdjustmentDeps) {
  return async (
    tx: DatabaseConnection,
    step: { readonly id: string; readonly to: string; readonly actorId: string },
  ): Promise<void> => {
    if (step.to !== 'approved' && step.to !== 'cancelled') return;
    const record = await readDocument(tx, ASSET_VALUE_ADJUSTMENT_COLLECTION, step.id);
    if (!record) return;
    const asset = await readAsset(tx, String(record.asset));
    if (!asset) return;
    const number = text(record.number) ?? step.id;
    if (step.to === 'approved') {
      await makeRevaluationEntry(deps, tx, record, asset, step.actorId);
      await applyAdjustment(
        tx,
        record,
        1,
        `This schedule was created when Asset ${asset.number ?? asset.id} was adjusted through Asset Value Adjustment ${number}.`,
      );
      return;
    }
    // before_cancel (asset_value_adjustment.py:56): not a disposed card, and not one that was split after the adjustment.
    if (isDisposed(asset))
      refuse('ACCOUNTING_ASSET_ADJUST_DISPOSED', `Asset ${asset.number ?? asset.id} is disposed, its value cannot be adjusted.`);
    const split = await tx.query
      .selectFrom(ASSET_COLLECTION)
      .select(['id'])
      .where('splitFrom', '=', asset.id)
      .where('createdAt', '>', record.createdAt as Date)
      .executeTakeFirst<Row>();
    if (split)
      refuse('ACCOUNTING_ASSET_ADJUST_SPLIT_AFTER', `Asset ${asset.number ?? asset.id} was split after this adjustment, so it cannot be cancelled.`);
    await cancelRevaluationEntry(deps, tx, record, step.actorId);
    await applyAdjustment(
      tx,
      record,
      -1,
      `This schedule was created when Asset ${asset.number ?? asset.id}'s Asset Value Adjustment ${number} was cancelled.`,
    );
  };
}

// ============================================================================================================ the repair

/**
 * `get_total_expense_amount` less `get_allocated_repair_cost` (asset_repair.py:631, :607): what the purchase invoice booked to the
 * account, less what the other approved repairs took of it.
 */
export async function unallocatedRepairCost(
  tx: DatabaseConnection,
  purchaseInvoice: string,
  expenseAccount: string,
  exclude: string | null,
): Promise<number> {
  const posted = await tx.query
    .selectFrom(GL_TABLE_NAME)
    .select(['debit', 'credit'])
    .where('voucherType', '=', 'purchaseInvoice')
    .where('voucherNo', '=', purchaseInvoice)
    .where('account', '=', expenseAccount)
    .where('isCancelled', '=', false)
    .execute<Row>();
  const total = posted.reduce((sum, line) => sum + numberOf(line.debit) - numberOf(line.credit), 0);
  const used = await tx.query
    .selectFrom(ASSET_REPAIR_INVOICES_COLLECTION)
    .innerJoin(ASSET_REPAIR_COLLECTION, `${ASSET_REPAIR_COLLECTION}.id`, `${ASSET_REPAIR_INVOICES_COLLECTION}.documentId`)
    .select([`${ASSET_REPAIR_INVOICES_COLLECTION}.repairCost as repairCost`, `${ASSET_REPAIR_COLLECTION}.id as repair`])
    .where(`${ASSET_REPAIR_INVOICES_COLLECTION}.purchaseInvoice`, '=', purchaseInvoice)
    .where(`${ASSET_REPAIR_INVOICES_COLLECTION}.expenseAccount`, '=', expenseAccount)
    .where(`${ASSET_REPAIR_COLLECTION}.status`, '=', 'approved')
    .execute<Row>();
  const taken = used
    .filter((row) => !exclude || row.repair !== exclude)
    .reduce((sum, row) => sum + numberOf(row.repairCost), 0);
  const company = await readCompany(tx);
  return roundTo(total - taken, precisionOf(company.defaultCurrency));
}
const GL_TABLE_NAME = 'glEntries';
void GL_TABLE;

/** `_get_expense_accounts_for_purchase_invoice` (asset_repair.py:503): the expense accounts of the rows of the invoice that are neither stock nor a card. */
export async function repairExpenseAccounts(
  tx: DatabaseConnection,
  purchaseInvoice: string,
): Promise<string[]> {
  const rows = await tx.query
    .selectFrom('purchaseInvoiceItems')
    .selectAll()
    .where('documentId', '=', purchaseInvoice)
    .execute<Row>();
  const out = new Set<string>();
  for (const row of rows) {
    if (flag(row.isFixedAsset)) continue;
    const account = text(row.expenseAccount);
    if (!account) continue;
    const itemId = text(row.itemCode);
    if (itemId) {
      const item = await tx.query
        .selectFrom('items')
        .select(['itemType'])
        .where('id', '=', itemId)
        .executeTakeFirst<Row>();
      if (item?.itemType === 'goods') continue;
    }
    out.add(account);
  }
  return [...out];
}

/** `validate` of asset_repair.py:69 on the header and the invoice rows. Returns what the document stores; edits the rows in place. */
export async function deriveRepair(
  tx: DatabaseConnection,
  header: Row,
  invoices: Row[],
  repairId: string | null,
  /** Kế toán off: the cost is what the person typed, for tracking only; no invoice, no capitalising (tai-san-khong-ke-toan.md, 4.3). */
  manualCost = false,
): Promise<Row> {
  const assetId = text(header.asset);
  const asset = assetId ? await readAsset(tx, assetId) : undefined;
  if (!asset) return refuse('ACCOUNTING_ASSET_NOT_FOUND', 'The asset does not exist.', 'asset');
  if (DISPOSED.includes(asset.assetStatus) || asset.status !== 'approved')
    refuse('ACCOUNTING_ASSET_REPAIR_STATUS', `Asset ${asset.number ?? asset.id} is in ${asset.assetStatus} status and cannot be repaired.`, 'asset');
  let capitalize = manualCost ? false : flag(header.capitalizeRepairCost);
  let increase = Math.trunc(numberOf(header.increaseInAssetLife));
  // `get_status() == "Fully Depreciated"`: the cost is not added to a card with nothing left to depreciate.
  if (asset.assetStatus === 'fullyDepreciated') {
    capitalize = false;
    increase = 0;
  }
  if (!capitalize) increase = 0;
  const failure = header.failureDate ? new Date(header.failureDate as string) : null;
  const completion = header.completionDate ? new Date(header.completionDate as string) : null;
  const status = text(header.repairStatus) ?? 'pending';
  if (status === 'completed' && !completion)
    refuse('ACCOUNTING_ASSET_REPAIR_COMPLETION_REQUIRED', 'Completion Date is mandatory for a completed Asset Repair', 'completionDate');
  if (failure && completion && failure.getTime() > completion.getTime())
    refuse('ACCOUNTING_ASSET_REPAIR_DATES', 'Completion Date can not be before Failure Date.', 'completionDate');
  const available = asset.availableForUseDate;
  if (failure && available && dateText(failure) !== null && dateText(failure)! < available)
    refuse('ACCOUNTING_ASSET_REPAIR_BEFORE_AVAILABLE', `Failure date cannot be before the available-for-use date ${available}.`, 'failureDate');
  const company = await readCompany(tx);
  const precision = precisionOf(company.defaultCurrency);
  const seen = new Set<string>();
  let cost = 0;
  for (const [index, row] of manualCost ? [] : invoices.entries()) {
    const at = `lines.invoices.${index}`;
    const key = `${text(row.purchaseInvoice)}|${text(row.expenseAccount)}`;
    if (seen.has(key))
      refuse('ACCOUNTING_ASSET_REPAIR_DUPLICATE', `Row #${index + 1}: duplicate purchase invoice and expense account.`, `${at}.purchaseInvoice`);
    seen.add(key);
    const invoiceId = String(row.purchaseInvoice);
    const invoice = await tx.query
      .selectFrom('purchaseInvoices')
      .select(['status'])
      .where('id', '=', invoiceId)
      .executeTakeFirst<Row>();
    if (invoice?.status !== 'approved')
      refuse('ACCOUNTING_ASSET_REPAIR_INVOICE_NOT_APPROVED', `Row #${index + 1}: Purchase Invoice ${invoiceId} is not submitted.`, `${at}.purchaseInvoice`);
    const account = String(row.expenseAccount);
    if (!(await repairExpenseAccounts(tx, invoiceId)).includes(account))
      refuse('ACCOUNTING_ASSET_REPAIR_EXPENSE_ACCOUNT', `Row #${index + 1}: Expense account ${account} is not valid for Purchase Invoice ${invoiceId}. Only expense accounts from non-stock items are allowed.`, `${at}.expenseAccount`);
    row.repairCost = roundTo(numberOf(row.repairCost), precision);
    const available = await unallocatedRepairCost(tx, invoiceId, account, repairId);
    if (numberOf(row.repairCost) > available)
      refuse('ACCOUNTING_ASSET_REPAIR_EXCEEDS', `Row #${index + 1}: Repair cost ${numberOf(row.repairCost)} exceeds available amount ${available} for Purchase Invoice ${invoiceId} and Account ${account}`, `${at}.repairCost`, { available });
    cost += numberOf(row.repairCost);
  }
  if (manualCost) cost = numberOf(header.repairCost);
  cost = roundTo(cost, precision);
  const downtime =
    status === 'completed' && failure && completion
      ? Math.round(((completion.getTime() - failure.getTime()) / 3_600_000) * 100) / 100
      : null;
  return {
    assetName: text(asset.row.assetName),
    capitalizeRepairCost: capitalize,
    increaseInAssetLife: increase,
    repairCost: cost,
    totalRepairCost: cost,
    downtime,
    costCenter: manualCost
      ? null
      : (text(header.costCenter) ?? company.costCenter ?? company.depreciationCostCenter),
  };
}

/** The status of the card after a repair changed: a pending repair puts it Out of Order (`update_asset_status_after_repair`). */
const settleAsset = (
  deps: { readonly database: () => DatabaseConnection },
  tx: DatabaseConnection,
  assetId: string,
): void => {
  // Once the repair has committed, as ERPNext enqueues it after the commit.
  tx.afterCommit(async () => {
    await deps.database().transaction((fresh: DatabaseConnection) => refreshAsset(fresh, assetId));
  });
};

export function assetRepairRules(
  deps: {
    readonly database: () => DatabaseConnection;
  },
  books?: BooksSwitch,
): DocumentRules {
  return {
    lines: async (context, change) => {
      const { tx } = context;
      if (change.before && change.before.status !== 'draft') return;
      const header: Row = { ...(change.before ?? {}), ...change.values };
      const sent = change.lines?.[ASSET_REPAIR_INVOICES];
      const rows = sent ?? (change.id ? await storedLines(tx, ASSET_REPAIR_INVOICES_COLLECTION, change.id) : []);
      Object.assign(change.values, await deriveRepair(tx, header, rows, change.id ?? null, (await books?.booksOff(tx)) === true));
      if (!text(change.values.repairStatus) && !change.before) change.values.repairStatus = 'pending';
      settleAsset(deps, tx, String(header.asset));
    },
    afterUpdate: async (context, change) => {
      settleAsset(deps, context.tx, String(change.before.asset));
    },
  };
}

/** Before the step: only a Completed repair is approved (`check_repair_status`), and the figures are worked out again (`validate` runs on submit). */
export function assetRepairBefore(
  deps: {
    readonly database: () => DatabaseConnection;
  },
  books?: BooksSwitch,
): BeforeApprovalHook {
  return async (_caller, step) => {
    const connection = deps.database();
    const record = await readDocument(connection, ASSET_REPAIR_COLLECTION, step.id);
    if (!record || record.status !== 'draft') return;
    if (record.repairStatus !== 'completed')
      refuse('ACCOUNTING_ASSET_REPAIR_NOT_COMPLETED', 'Only an Asset Repair with Repair Status Completed can be submitted.', 'repairStatus');
    const rows = await storedLines(connection, ASSET_REPAIR_INVOICES_COLLECTION, step.id);
    const derived = await deriveRepair(connection, record, rows, step.id, (await books?.booksOff(connection)) === true);
    await connection.transaction(async (tx: DatabaseConnection) => {
      await tx.query.updateTable(ASSET_REPAIR_COLLECTION).set(derived).where('id', '=', step.id).execute();
      for (const row of rows)
        await tx.query
          .updateTable(ASSET_REPAIR_INVOICES_COLLECTION)
          .set({ repairCost: row.repairCost })
          .where('id', '=', String(row.id))
          .execute();
    });
  };
}

/** `update_asset_value` and `set_increase_in_asset_life` (asset_repair.py:343, :395), with the sign of the step. */
async function applyRepair(
  tx: DatabaseConnection,
  record: Row,
  sign: 1 | -1,
  note: string,
): Promise<void> {
  const asset = await readAsset(tx, String(record.asset));
  if (!asset) return;
  const company = await readCompany(tx);
  const precision = precisionOf(company.defaultCurrency);
  const total = sign * numberOf(record.totalRepairCost);
  await tx.query
    .updateTable(ASSET_COLLECTION)
    .set({
      totalAssetCost: roundTo(numberOf(asset.row.totalAssetCost) + total, precision),
      additionalAssetCost: roundTo(asset.additionalAssetCost + total, precision),
      ...(asset.calculateDepreciation
        ? {}
        : sign === -1 && !flag(record.assetValueUpdated)
          ? {}
          : { valueAfterDepreciation: roundTo(asset.valueAfterDepreciation + total, precision) }),
    })
    .where('id', '=', asset.id)
    .execute();
  if (asset.calculateDepreciation) {
    const years = Math.trunc(numberOf(record.increaseInAssetLife)) * sign;
    for (const book of await readBooks(tx, asset.id))
      await tx.query
        .updateTable('assetFinanceBooks')
        .set({
          valueAfterDepreciation: roundTo(numberOf(book.raw.valueAfterDepreciation) + total, precision),
          increaseInAssetLife: Math.trunc(numberOf(book.raw.increaseInAssetLife)) + years,
        })
        .where('id', '=', book.id)
        .execute();
    await rescheduleDepreciation(tx, asset.id, note, null);
  } else if (sign === 1)
    await tx.query
      .updateTable(ASSET_REPAIR_COLLECTION)
      .set({ assetValueUpdated: true })
      .where('id', '=', String(record.id))
      .execute();
  await refreshAsset(tx, asset.id);
}

/** `on_submit` and `on_cancel` of the repair. A repair that does not capitalise changes nothing but the status of the card. */
export function assetRepairOnStep() {
  return async (
    tx: DatabaseConnection,
    step: { readonly id: string; readonly to: string },
  ): Promise<void> => {
    if (step.to !== 'approved' && step.to !== 'cancelled') return;
    const record = await readDocument(tx, ASSET_REPAIR_COLLECTION, step.id);
    if (!record) return;
    const assetId = String(record.asset);
    if (step.to === 'approved' && record.repairStatus !== 'completed')
      refuse('ACCOUNTING_ASSET_REPAIR_NOT_COMPLETED', 'Only an Asset Repair with Repair Status Completed can be submitted.', 'repairStatus');
    if (flag(record.capitalizeRepairCost)) {
      const asset = await readAsset(tx, assetId);
      const number = text(record.number) ?? step.id;
      await applyRepair(
        tx,
        record,
        step.to === 'approved' ? 1 : -1,
        `This schedule was created when Asset ${asset?.number ?? assetId} was repaired through Asset Repair ${number}.`,
      );
    }
    await refreshAsset(tx, assetId);
  };
}

// ================================================================================================== the capitalisation

/** An approved capitalisation of the composite card (`has_active_capitalization`, asset.py). */
export async function activeCapitalization(
  tx: DatabaseConnection,
  assetId: string,
): Promise<Row | undefined> {
  return tx.query
    .selectFrom(ASSET_CAPITALIZATION_COLLECTION)
    .selectAll()
    .where('targetAsset', '=', assetId)
    .where('status', '=', 'approved')
    .executeTakeFirst<Row>();
}

/** True when the card is consumed by an approved capitalisation (its status is Capitalized). */
export async function isCapitalized(
  tx: DatabaseConnection,
  assetId: string,
): Promise<boolean> {
  const found = await tx.query
    .selectFrom(ASSET_CAPITALIZATION_ASSET_ITEMS_COLLECTION)
    .innerJoin(
      ASSET_CAPITALIZATION_COLLECTION,
      `${ASSET_CAPITALIZATION_COLLECTION}.id`,
      `${ASSET_CAPITALIZATION_ASSET_ITEMS_COLLECTION}.documentId`,
    )
    .select([`${ASSET_CAPITALIZATION_COLLECTION}.id as id`])
    .where(`${ASSET_CAPITALIZATION_ASSET_ITEMS_COLLECTION}.asset`, '=', assetId)
    .where(`${ASSET_CAPITALIZATION_COLLECTION}.status`, '=', 'approved')
    .executeTakeFirst<Row>();
  return Boolean(found);
}

/** True when the card has a repair that is not completed (`has_pending_repair`, asset.py:870): Out of Order. */
export async function hasPendingRepair(
  tx: DatabaseConnection,
  assetId: string,
): Promise<boolean> {
  const found = await tx.query
    .selectFrom(ASSET_REPAIR_COLLECTION)
    .select(['id'])
    .where('asset', '=', assetId)
    .where('repairStatus', '=', 'pending')
    .where('status', 'in', ['draft', 'approved'])
    .executeTakeFirst<Row>();
  return Boolean(found);
}

/** What a save of a capitalisation works out: the target, the consumed cards, the services, the totals (`validate`, asset_capitalization.py:90). */
export async function deriveCapitalization(
  tx: DatabaseConnection,
  header: Row,
  assetItems: Row[],
  serviceItems: Row[],
  own: string | null,
): Promise<Row> {
  const company = await readCompany(tx);
  const precision = precisionOf(company.defaultCurrency);
  const targetId = text(header.targetAsset);
  const target = targetId ? await readAsset(tx, targetId) : undefined;
  if (!target) return refuse('ACCOUNTING_ASSET_NOT_FOUND', 'The target asset does not exist.', 'targetAsset');
  if (target.assetType !== 'compositeAsset')
    refuse('ACCOUNTING_ASSET_CAP_TARGET_TYPE', `Target Asset ${target.number ?? target.id} needs to be a composite asset`, 'targetAsset');
  if (target.status !== 'draft' || DISPOSED.includes(target.assetStatus))
    refuse('ACCOUNTING_ASSET_CAP_TARGET_STATE', `Target Asset ${target.number ?? target.id} cannot be submitted, cancelled, sold, scrapped or capitalized.`, 'targetAsset');
  const date = dateText(header.postingDate);
  const costCenter = text(header.costCenter) ?? company.costCenter ?? company.depreciationCostCenter;
  const financeBook = text(header.financeBook);
  const seen = new Set<string>();
  let assetsTotal = 0;
  for (const [index, row] of assetItems.entries()) {
    const at = `lines.assetItems.${index}`;
    const id = String(row.asset);
    if (id === target.id)
      refuse('ACCOUNTING_ASSET_CAP_CONSUMED_TARGET', `Row #${index + 1}: Consumed Asset ${id} cannot be the same as the Target Asset`, `${at}.asset`);
    if (seen.has(id))
      refuse('ACCOUNTING_ASSET_CAP_CONSUMED_DUPLICATE', `Row #${index + 1}: Consumed Asset ${id} is added more than once`, `${at}.asset`);
    seen.add(id);
    const asset = await readAsset(tx, id);
    if (!asset || asset.status !== 'approved' || DISPOSED.includes(asset.assetStatus) || asset.assetStatus === 'draft')
      refuse('ACCOUNTING_ASSET_CAP_CONSUMED_STATE', `Row #${index + 1}: Consumed Asset ${id} cannot be capitalized in its status.`, `${at}.asset`);
    const last = await lastDepreciationOf(tx, id, null);
    if (date && last && date < last)
      refuse('ACCOUNTING_ASSET_CAP_CONSUMED_BEFORE_DEPRECIATION', `Row #${index + 1}: Consumed Asset ${id} cannot be capitalized before its last depreciation entry dated ${last}`, `${at}.asset`, { last });
    const book = text(row.financeBook) ?? financeBook;
    const value = roundTo(await currentValueOf(tx, asset, book), precision);
    row.assetName = text(asset.row.assetName);
    row.itemCode = text(asset.row.itemCode);
    row.itemName = text(asset.row.itemName);
    row.fixedAssetAccount = asset.assetCategory ? await fixedAssetAccountOf(tx, asset.assetCategory) : null;
    row.costCenter = text(row.costCenter) ?? costCenter;
    row.financeBook = book;
    row.currentAssetValue = value;
    // The value on the posting day is worked out again when the document is approved (`depreciate_asset`).
    row.assetValue = value;
    assetsTotal += value;
  }
  const services = await Promise.all(serviceItems.map(async (row, index) => {
    const at = `lines.serviceItems.${index}`;
    const item = await tx.query
      .selectFrom('items')
      .selectAll()
      .where('id', '=', String(row.itemCode))
      .executeTakeFirst<Row>();
    if (!item || flag(item.isFixedAsset) || item.itemType === 'goods')
      refuse('ACCOUNTING_ASSET_CAP_SERVICE_ITEM', `Row #${index + 1}: Item ${String(row.itemCode)} is not a service item`, `${at}.itemCode`);
    const qty = numberOf(row.qty ?? 1);
    const rate = numberOf(row.rate);
    if (qty <= 0 || rate <= 0)
      refuse('ACCOUNTING_ASSET_CAP_SERVICE_AMOUNT', `Row #${index + 1}: Qty and Rate must be positive numbers`, `${at}.qty`);
    row.itemName = text(item.name);
    row.qty = qty;
    row.expenseAccount = text(row.expenseAccount) ?? text(item.expenseAccount) ?? company.defaultExpenseAccount;
    row.costCenter = text(row.costCenter) ?? costCenter;
    row.amount = roundTo(qty * rate, precision);
    return numberOf(row.amount);
  }));
  const servicesTotal = roundTo(services.reduce((sum, amount) => sum + amount, 0), precision);
  assetsTotal = roundTo(assetsTotal, precision);
  const total = roundTo(assetsTotal + servicesTotal, precision);
  void own;
  return {
    targetItemCode: text(target.row.itemCode),
    targetAssetName: text(target.row.assetName),
    targetFixedAssetAccount: target.assetCategory ? await fixedAssetAccountOf(tx, target.assetCategory) : null,
    costCenter,
    assetItemsTotal: assetsTotal,
    serviceItemsTotal: servicesTotal,
    totalValue: total,
    targetIncomingRate: total,
    title: text(target.row.assetName) ?? text(target.row.itemCode),
  };
}

/** K57d: the material a capitalisation takes from the stock is a source too (asset_capitalization.py `validate_source_mandatory`, :338). */
async function hasStockRows(tx: DatabaseConnection, id: string): Promise<boolean> {
  const found = await tx.query
    .selectFrom(CAPITALIZATION_STOCK_COLLECTION)
    .select(['id'])
    .where('documentId', '=', id)
    .executeTakeFirst<Row>();
  return Boolean(found);
}

export function assetCapitalizationRules(): DocumentRules {
  return {
    lines: async (context, change) => {
      const { tx } = context;
      if (change.before && change.before.status !== 'draft') return;
      const header: Row = { ...(change.before ?? {}), ...change.values };
      const assets =
        change.lines?.[ASSET_CAPITALIZATION_ASSET_ITEMS] ??
        (change.id ? await storedLines(tx, ASSET_CAPITALIZATION_ASSET_ITEMS_COLLECTION, change.id) : []);
      const services =
        change.lines?.[ASSET_CAPITALIZATION_SERVICE_ITEMS] ??
        (change.id ? await storedLines(tx, ASSET_CAPITALIZATION_SERVICE_ITEMS_COLLECTION, change.id) : []);
      Object.assign(change.values, await deriveCapitalization(tx, header, assets, services, change.id ?? null));
    },
  };
}

export type CapitalizationDeps = SaleApprovalDeps;

/**
 * Before the step (`dispose_consumed_assets`, asset_capitalization.py:528, and `set_asset_values`): every consumed card that is not a
 * composite component is depreciated up to the posting day with depreciation entries of their own, made in the step's transaction (as
 * `depreciate_asset` is in ERPNext), then the cost and the value left of each card are stored on its row, so that the ledger lines and a
 * repost read what was credited. A step that fails undoes all of it.
 */
export function assetCapitalizationBefore(deps: CapitalizationDeps): BeforeApprovalHook {
  return async (caller, step) => {
    const connection = deps.database();
    const record = await readDocument(connection, ASSET_CAPITALIZATION_COLLECTION, step.id);
    if (!record || record.status !== 'draft') return;
    const rows = await storedLines(connection, ASSET_CAPITALIZATION_ASSET_ITEMS_COLLECTION, step.id);
    const services = await storedLines(connection, ASSET_CAPITALIZATION_SERVICE_ITEMS_COLLECTION, step.id);
    if (!rows.length && !services.length && !(await hasStockRows(connection, step.id)))
      refuse('ACCOUNTING_ASSET_CAP_SOURCE_REQUIRED', 'Consumed Asset Items or Consumed Service Items is mandatory for Capitalization');
    const date = dateText(record.postingDate) ?? '';
    const own = { ...deps, asCaller: caller };
    {
      // The checks of `validate` again, on the cards as they are now (it also puts the values left of the rows in).
      await deriveCapitalization(connection, record, rows, services, step.id);
      for (const row of rows) {
        const asset = await readAsset(connection, String(row.asset));
        if (!asset || asset.assetType === 'compositeComponent') continue;
        await depreciateUpTo(
          own,
          asset.id,
          date,
          `This schedule was created when Asset ${asset.number ?? asset.id} was consumed through Asset Capitalization ${text(record.number) ?? step.id}.`,
        );
      }
      await connection.transaction(async (tx: DatabaseConnection) => {
        const company = await readCompany(tx);
        const precision = precisionOf(company.defaultCurrency);
        let assetsTotal = 0;
        for (const row of rows) {
          const asset = await readAsset(tx, String(row.asset));
          if (!asset) continue;
          const component = asset.assetType === 'compositeComponent';
          const values = component
            ? { gross: roundTo(asset.valueAfterDepreciation, precision), value: roundTo(asset.valueAfterDepreciation, precision) }
            : await disposalValues(tx, asset, text(row.financeBook), 0);
          await tx.query
            .updateTable(ASSET_CAPITALIZATION_ASSET_ITEMS_COLLECTION)
            .set({
              assetValue: values.value,
              assetGrossValue: values.gross,
              currentAssetValue: values.value,
            })
            .where('id', '=', String(row.id))
            .execute();
          assetsTotal += values.value;
        }
        const servicesTotal = numberOf(
          services.reduce((sum, row) => sum + numberOf(row.amount), 0),
        );
        const total = roundTo(assetsTotal + servicesTotal, precision);
        await tx.query
          .updateTable(ASSET_CAPITALIZATION_COLLECTION)
          .set({
            assetItemsTotal: roundTo(assetsTotal, precision),
            serviceItemsTotal: roundTo(servicesTotal, precision),
            totalValue: total,
            targetIncomingRate: total,
          })
          .where('id', '=', step.id)
          .execute();
      });
    }
  };
}

export interface CapitalizationStepDeps extends AssetSaleDeps {
  readonly assetType: () => DocumentType;
}

/** `add_to_target_asset_cost` (asset_capitalization.py:469): the cost goes straight to the draft target card. */
async function addToTarget(
  tx: DatabaseConnection,
  targetId: string,
  amount: number,
): Promise<void> {
  const asset = await readAsset(tx, targetId);
  if (!asset) return;
  const company = await readCompany(tx);
  const precision = precisionOf(company.defaultCurrency);
  await tx.query
    .updateTable(ASSET_COLLECTION)
    .set({
      netPurchaseAmount: roundTo(asset.netPurchaseAmount + amount, precision),
      purchaseAmount: roundTo(numberOf(asset.row.purchaseAmount) + amount, precision),
      totalAssetCost: roundTo(numberOf(asset.row.totalAssetCost) + amount, precision),
      valueAfterDepreciation: roundTo(asset.valueAfterDepreciation + amount, precision),
    })
    .where('id', '=', targetId)
    .execute();
}

/** `on_submit` and `on_cancel` of the capitalisation (`dispose_consumed_assets`, `restore_consumed_asset_items`, `update_target_asset`, `cancel_target_asset`). */
export function assetCapitalizationOnStep(deps: CapitalizationStepDeps) {
  return async (
    tx: DatabaseConnection,
    step: { readonly id: string; readonly to: string; readonly actorId: string },
  ): Promise<void> => {
    if (step.to !== 'approved' && step.to !== 'cancelled') return;
    const record = await readDocument(tx, ASSET_CAPITALIZATION_COLLECTION, step.id);
    if (!record) return;
    const rows = await storedLines(tx, ASSET_CAPITALIZATION_ASSET_ITEMS_COLLECTION, step.id);
    const services = await storedLines(tx, ASSET_CAPITALIZATION_SERVICE_ITEMS_COLLECTION, step.id);
    const targetId = String(record.targetAsset);
    const total = numberOf(record.totalValue);
    const date = dateText(record.postingDate);
    const number = text(record.number) ?? step.id;
    if (step.to === 'approved') {
      if (!rows.length && !services.length && !(await hasStockRows(tx, step.id)))
        refuse('ACCOUNTING_ASSET_CAP_SOURCE_REQUIRED', 'Consumed Asset Items or Consumed Service Items is mandatory for Capitalization');
      const other = await tx.query
        .selectFrom(ASSET_CAPITALIZATION_COLLECTION)
        .select(['id'])
        .where('targetAsset', '=', targetId)
        .where('status', '=', 'approved')
        .where('id', '!=', step.id)
        .executeTakeFirst<Row>();
      void other;
      for (const row of rows) {
        await tx.query
          .updateTable(ASSET_COLLECTION)
          .set({ disposalDate: date })
          .where('id', '=', String(row.asset))
          .execute();
        await refreshAsset(tx, String(row.asset));
      }
      await addToTarget(tx, targetId, total);
      return;
    }
    // before_cancel: a submitted target card carries the value, so it goes with this document.
    const target = await readAsset(tx, targetId);
    if (target && target.status === 'approved')
      await deps.engine().fire(tx, deps.assetType(), (await readDocument(tx, ASSET_COLLECTION, targetId))!, 'cancel', {
        actor: { id: step.actorId, system: true },
        input: { reason: `Asset Capitalization ${number} was cancelled.` },
      });
    for (const row of rows) {
      const assetId = String(row.asset);
      const asset = await readAsset(tx, assetId);
      if (!asset) continue;
      if (asset.calculateDepreciation && asset.assetType !== 'compositeComponent') {
        await giveBackDepreciation(deps, tx, assetId, date, step.actorId, `Cancellation of Asset Capitalization ${number}`);
        await rescheduleDepreciation(
          tx,
          assetId,
          `This schedule was created when Asset ${asset.number ?? assetId} was restored on Asset Capitalization ${number}'s cancellation.`,
          null,
        );
      }
      await tx.query
        .updateTable(ASSET_COLLECTION)
        .set({ disposalDate: null })
        .where('id', '=', assetId)
        .execute();
      await refreshAsset(tx, assetId);
    }
    await addToTarget(tx, targetId, -total);
  };
}

void ASSET_REPAIR;
void ASSET_CAPITALIZATION;
void capitalizationTargetAccount;

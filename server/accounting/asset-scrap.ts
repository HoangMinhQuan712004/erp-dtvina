import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentCaller } from '../documents/service.js';
import { bookByHand, depreciationAccounts, type DepreciationDeps } from './asset-depreciation.js';
import { readAsset, readSchedules, refreshAsset, rescheduleDepreciation } from './asset-schedule.js';
import { lastDepreciationDate, disposalValues } from './asset-sale.js';
import { fixedAssetAccountOf } from './asset-purchase.js';
import { lastDayOfMonth } from './asset-math.js';
import { addMonths } from './date-math.js';
import { readCompany } from './company.js';
import { companyToday } from './company-today.js';
import { AccountingError } from './errors.js';
import { JOURNAL_TYPE } from './journal-types.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import { dateText, flag, text } from './records.js';

type Row = Record<string, unknown>;

const fail = (
  reason: ConstructorParameters<typeof AccountingError>[0],
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never => {
  throw new AccountingError(reason, message, field, metadata);
};

export interface ScrapDeps extends DepreciationDeps {
  readonly asCaller: DocumentCaller;
}

/** `validate_asset_for_scrap` and `validate_scrap_date` (depreciation.py:389, :398). */
async function validateScrap(
  tx: DatabaseConnection,
  assetId: string,
  date: string,
): Promise<NonNullable<Awaited<ReturnType<typeof readAsset>>>> {
  const asset = await readAsset(tx, assetId);
  if (!asset)
    return fail('ACCOUNTING_ASSET_NOT_FOUND', 'The asset does not exist.', 'asset');
  if (asset.status !== 'approved')
    fail('ACCOUNTING_ASSET_SCRAP_STATUS', `Asset ${asset.number ?? assetId} must be submitted`);
  if (['cancelled', 'sold', 'scrapped', 'capitalized'].includes(asset.assetStatus))
    fail(
      'ACCOUNTING_ASSET_SCRAP_STATUS',
      `Asset ${asset.number ?? assetId} cannot be scrapped, as it is already ${asset.assetStatus}`,
      undefined,
      { status: asset.assetStatus },
    );
  if (date > companyToday())
    fail('ACCOUNTING_ASSET_SCRAP_FUTURE', 'Future date is not allowed', 'date');
  const purchased = dateText(asset.row.purchaseDate);
  if (purchased && date < purchased)
    fail('ACCOUNTING_ASSET_SCRAP_BEFORE_PURCHASE', 'Scrap date cannot be before purchase date', 'date');
  if (asset.calculateDepreciation) {
    const last = await lastDepreciationDate(tx, assetId);
    if (last && date < last && purchased && date > purchased)
      fail(
        'ACCOUNTING_ASSET_SCRAP_BEFORE_DEPRECIATION',
        'Asset cannot be scrapped before the last depreciation entry.',
        'date',
        { last },
      );
  }
  return asset;
}

/**
 * `scrap_asset` (depreciation.py:375). The schedule is planned again up to the day, the depreciation up to it is booked (the entries of
 * B20-2, in the name of the caller), then one Asset Disposal journal entry: Có the fixed-asset account (the cost), Nợ the accumulated
 * depreciation, Nợ the loss account (the value left; decision 1 of the coordinator splits what ERPNext nets into one disposal account).
 * ERPNext runs it in one transaction; the entries here are made by the document service in their own, so a failure after the
 * schedule moved puts the schedule back.
 */
export async function scrapAsset(
  deps: ScrapDeps,
  assetId: string,
  scrapDate?: string,
): Promise<{ readonly journalEntry: string }> {
  const connection = deps.database();
  const date = scrapDate || companyToday();
  const asset = await validateScrap(connection, assetId, date);
  const company = await readCompany(connection);
  if (!company.disposalLossAccount)
    fail(
      'ACCOUNTING_ASSET_DISPOSAL_ACCOUNTS_MISSING',
      'Please set the loss account on asset disposal in the company.',
    );
  await connection.transaction(async (tx: DatabaseConnection) => {
    await tx.query.updateTable('assets').set({ disposalDate: date }).where('id', '=', assetId).execute();
    if (asset.calculateDepreciation)
      await rescheduleDepreciation(
        tx,
        assetId,
        `This schedule was created when Asset ${asset.number ?? assetId} was scrapped.`,
        date,
      );
  });
  try {
    if (asset.calculateDepreciation) await bookByHand(deps, { asset: assetId, date });
    const entry = await connection.transaction(async (tx: DatabaseConnection) => {
      const fresh = (await readAsset(tx, assetId))!;
      const { gross, value } = await disposalValues(tx, fresh, fresh.defaultFinanceBook, 0);
      const precision = precisionOf(company.defaultCurrency);
      const accumulated = roundTo(gross - value, precision);
      const fixed = await fixedAssetAccountOf(tx, fresh.assetCategory ?? '');
      const accounts = accumulated ? await depreciationAccounts(tx, fresh) : null;
      const common = {
        costCenter: fresh.costCenter ?? company.depreciationCostCenter,
        referenceType: 'asset',
        referenceName: assetId,
        exchangeRate: 1,
        accountCurrency: company.defaultCurrency,
      };
      const lines: { values: Row }[] = [
        {
          values: { account: fixed, ...common, credit: gross, creditInAccountCurrency: gross },
        },
      ];
      if (accumulated && accounts)
        lines.push({
          values: {
            account: accounts.credit,
            ...common,
            debit: accumulated,
            debitInAccountCurrency: accumulated,
          },
        });
      if (value)
        lines.push({
          values: {
            account: company.disposalLossAccount,
            ...common,
            debit: value,
            debitInAccountCurrency: value,
          },
        });
      return { lines, number: fresh.number ?? assetId };
    });
    {
      // The entry is made by the document service in its own transaction, so it is made after the one that read the card.
      const journalEntry = await created(deps, entry.number, date, entry.lines);
      await connection.transaction(async (tx: DatabaseConnection) => {
        await tx.query
          .updateTable('assets')
          .set({ journalEntryForScrap: journalEntry })
          .where('id', '=', assetId)
          .execute();
        await refreshAsset(tx, assetId);
      });
      return { journalEntry };
    }
  } catch (error) {
    await connection.transaction(async (tx: DatabaseConnection) => {
      await tx.query.updateTable('assets').set({ disposalDate: null }).where('id', '=', assetId).execute();
      if (asset.calculateDepreciation)
        await rescheduleDepreciation(tx, assetId, 'The scrap of the asset did not complete.', null);
      await refreshAsset(tx, assetId);
    });
    throw error;
  }
}

/** Makes and approves the Asset Disposal entry, in the caller's name. */
async function created(
  deps: ScrapDeps,
  number: string,
  date: string,
  accounts: { values: Row }[],
): Promise<string> {
  const documents = deps.documents();
  const entry = await documents.create(deps.asCaller, JOURNAL_TYPE, {
    values: {
      voucherType: 'assetDisposal',
      postingDate: date,
      multiCurrency: false,
      customRemark: true,
      remark: `Scrap Entry for asset ${number}`,
    },
    lines: { accounts },
  });
  const id = String(entry.id);
  try {
    await documents.transition(deps.asCaller, JOURNAL_TYPE, id, 'submit');
  } catch (error) {
    await documents.remove(deps.asCaller, JOURNAL_TYPE, id).catch(() => undefined);
    throw error;
  }
  return id;
}

/** `disposal_was_made_on_original_schedule_date` (depreciation.py:539). */
function onOriginalDate(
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
 * `restore_asset` (depreciation.py:468): the depreciation entry made on the day of the scrap goes (unless it fell on the schedule's own
 * date), the schedule is planned again as the card is, the scrap entry is cancelled and the status is worked out again.
 * ERPNext makes a reversing entry for the depreciation of that day; cancelling it gives the same ledger and hands the row back
 * (`_reverse_asset_depreciation`), so erp2 cancels it.
 */
export async function restoreAsset(deps: ScrapDeps, assetId: string): Promise<void> {
  const connection = deps.database();
  const asset = await readAsset(connection, assetId);
  if (!asset)
    return fail('ACCOUNTING_ASSET_NOT_FOUND', 'The asset does not exist.', 'asset');
  const scrapEntry = asset.journalEntryForScrap;
  if (!scrapEntry)
    fail(
      'ACCOUNTING_ASSET_RESTORE_NOT_SCRAPPED',
      `Asset ${asset.number ?? assetId} cannot be restored, as it is not scrapped`,
    );
  const disposal = dateText(asset.row.disposalDate);
  const documents = deps.documents();
  if (disposal && asset.calculateDepreciation) {
    const books = await connection.query
      .selectFrom('assetFinanceBooks')
      .selectAll()
      .where('documentId', '=', assetId)
      .orderBy('sort')
      .orderBy('id')
      .execute<Row>();
    const schedules = await readSchedules(connection, assetId, ['active']);
    for (const schedule of schedules) {
      const book = books[schedule.financeBookId] ?? books[0];
      const frequency = numberOf(book?.frequencyOfDepreciation) || 1;
      for (const [index, row] of schedule.rows.entries()) {
        if (row.scheduleDate !== disposal || !row.journalEntry) continue;
        if (
          onOriginalDate(index, dateText(book?.depreciationStartDate), frequency, disposal) &&
          disposal <= companyToday()
        )
          continue;
        await documents.transition(deps.asCaller, JOURNAL_TYPE, String(row.journalEntry), 'cancel', {
          reason: `Restore of asset ${asset.number ?? assetId}`,
        });
      }
    }
  }
  await connection.transaction(async (tx: DatabaseConnection) => {
    await tx.query
      .updateTable('assets')
      .set({ journalEntryForScrap: null, disposalDate: null })
      .where('id', '=', assetId)
      .execute();
    if (asset.calculateDepreciation)
      await rescheduleDepreciation(
        tx,
        assetId,
        `This schedule was created when Asset ${asset.number ?? assetId} was restored.`,
        null,
      );
  });
  await documents.transition(deps.asCaller, JOURNAL_TYPE, scrapEntry!, 'cancel', {
    reason: `Restore of asset ${asset.number ?? assetId}`,
  });
  await connection.transaction((tx: DatabaseConnection) => refreshAsset(tx, assetId));
}

void flag;
void text;

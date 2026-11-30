import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { GL_TABLE } from './ledger-sql.js';
import type { PostingService } from './posting.js';
import { numberOf } from './posting-math.js';
import type { DocumentAccountingDefinition, PostingBuildContext } from './posting-types.js';
import { dateText, text } from './records.js';
import { companyToday } from './company-today.js';

/**
 * `Asset.make_gl_entries` (asset.py:1060) with `validate_make_gl_entry` (:983): a card bought with a purchase invoice that booked the
 * cost to capital work in progress moves it to the fixed-asset account on the day it is available for use: Nợ the fixed-asset
 * account, Có the capital-work-in-progress account, for the purchase amount, dated that day. A card whose invoice booked the fixed-asset
 * account itself, an existing asset and every card without a purchase invoice post nothing. A card whose day has not come stays
 * `pending`; the daily job of the depreciation posts it (`make_post_gl_entry`).
 */
export async function invoiceBookedCwip(
  tx: DatabaseConnection,
  invoiceId: string,
  cwip: string,
  fixed: string,
): Promise<boolean> {
  const knex = await tx.client<Knex>();
  const has = async (account: string): Promise<boolean> =>
    Boolean(
      await knex(GL_TABLE)
        .where({
          voucher_type: 'purchaseInvoice',
          voucher_no: invoiceId,
          account,
          is_cancelled: false,
        })
        .first('account'),
    );
  if (await has(fixed)) return false;
  return has(cwip);
}

export async function buildAssetLines(context: PostingBuildContext) {
  // Imported when used: `asset-types` imports this file for its definition, and these two import `asset-types` back.
  const { cwipAccountOf, fixedAssetAccountOf } = await import('./asset-purchase.js');
  const { readCategory } = await import('./asset-rules.js');
  const record = context.record;
  const invoiceId = text(record.purchaseInvoice);
  const assetType = text(record.assetType);
  // B20-4 (asset.py `make_gl_entries`): a component posts nothing of its own; a composite card posts only what its capitalisation put in
  // the capital work in progress (when the capitalisation debited the fixed-asset account already, there is nothing to move).
  if (assetType === 'compositeComponent') return [];
  if (assetType === 'existingAsset') return [];
  if (assetType !== 'compositeAsset' && !invoiceId) return [];
  const amount = numberOf(record.purchaseAmount);
  if (!amount) return [];
  const categoryId = text(record.assetCategory);
  const category = categoryId ? await readCategory(context.connection, categoryId) : undefined;
  if (!categoryId || !category) return [];
  const composite = assetType === 'compositeAsset';
  if (composite) {
    const capitalization = await context.connection.query
      .selectFrom('assetCapitalizations')
      .select(['id'])
      .where('targetAsset', '=', String(record.id))
      .where('status', '=', 'approved')
      .executeTakeFirst<{ id: string }>();
    if (!capitalization || !category.enableCwipAccounting) return [];
  }
  const cwip = await cwipAccountOf(context.connection, categoryId);
  const fixed = await fixedAssetAccountOf(context.connection, categoryId);
  if (!composite && (!invoiceId || !(await invoiceBookedCwip(context.connection, invoiceId, cwip, fixed)))) return [];
  const remarks = text(record.remarks) ?? 'Accounting Entry for Asset';
  const costCenter = text(record.costCenter) ?? null;
  return [
    { account: cwip, credit: amount, creditInAccountCurrency: amount, costCenter, remarks },
    { account: fixed, debit: amount, debitInAccountCurrency: amount, costCenter, remarks },
  ];
}

export const ASSET_ACCOUNTING: DocumentAccountingDefinition = {
  postingDate: 'availableForUseDate',
  build: buildAssetLines,
  // Before the day it is available for use the card waits (asset.py:1069); the job posts it then.
  deferred: (record) => {
    const available = dateText(record.availableForUseDate);
    return (
      (Boolean(text(record.purchaseInvoice)) || text(record.assetType) === 'compositeAsset') &&
      text(record.assetType) !== 'existingAsset' &&
      Boolean(available) &&
      available! > companyToday()
    );
  },
};

/**
 * `make_post_gl_entry` (asset.py:1002, daily): the cards that waited for the day they are available for use post now, one transaction
 * each, so one that fails (a period closed on that day) does not hold the others back. Returns how many posted.
 */
export async function postDueAssets(deps: {
  readonly database: () => DatabaseConnection;
  readonly posting: () => Pick<PostingService, 'postPending'>;
  readonly log: (message: string, error: unknown) => void;
}): Promise<number> {
  const due = await deps
    .database()
    .query.selectFrom('assets')
    .select(['id'])
    .where('status', '=', 'approved')
    .where('postingStatus', '=', 'pending')
    .where('availableForUseDate', '<=', companyToday())
    .limit(500)
    .execute<{ id: string }>();
  let posted = 0;
  for (const card of due)
    try {
      await deps.database().transaction((tx: DatabaseConnection) =>
        deps.posting().postPending(tx, { type: 'asset', id: card.id, actorId: null }),
      );
      posted += 1;
    } catch (error) {
      deps.log(`The entries of the asset ${card.id} were not posted.`, error);
    }
  return posted;
}

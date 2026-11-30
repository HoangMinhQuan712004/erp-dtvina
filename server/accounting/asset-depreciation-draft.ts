import type { DatabaseConnection } from '@nocobase/db';

import { depreciationAccounts } from './asset-depreciation.js';
import { readAsset } from './asset-schedule.js';
import { readCompany } from './company.js';
import { AccountingError } from './errors.js';

/**
 * `make_journal_entry` (assets/doctype/asset/mapper.py:120), the "Create > Depreciation Entry" button of a card that does not work
 * its depreciation out itself (`!calculate_depreciation`): the values and two lines of a new journal entry that nobody has saved.
 *
 * - the type is Depreciation Entry; the remark says which card it is against;
 * - line 1: the depreciation expense account of the card's category (the company's own when the category has none), the card's cost
 *   centre or else the company's depreciation cost centre, `reference_type = Asset`, `reference_name = the card`;
 * - line 2: the accumulated depreciation account, the same reference, no cost centre.
 *
 * No amount is filled (mapper.py leaves both lines empty): the person types the figure. ERPNext's `series_for_depreciation_entry` has no
 * counterpart here (the journal entry has one numbering). The remark is sent as a custom remark: ERPNext keeps a remark `create_remarks`
 * did not rebuild, while the journal entry here clears a remark the person did not mark as their own.
 */
export async function depreciationEntryDraft(
  connection: DatabaseConnection,
  assetId: string,
): Promise<{
  values: Record<string, unknown>;
  lines: { accounts: { values: Record<string, unknown> }[] };
}> {
  const asset = await readAsset(connection, assetId);
  if (!asset)
    throw new AccountingError(
      'ACCOUNTING_ASSET_NOT_FOUND',
      'The asset does not exist.',
      'asset',
    );
  const accounts = await depreciationAccounts(connection, asset);
  const company = await readCompany(connection);
  const costCenter = asset.costCenter ?? company.depreciationCostCenter;
  const line = (
    values: Record<string, unknown>,
  ): { values: Record<string, unknown> } => ({
    values: { ...values, referenceType: 'asset', referenceName: asset.id },
  });
  return {
    values: {
      voucherType: 'depreciationEntry',
      customRemark: true,
      remark: `Depreciation Entry against asset ${asset.number ?? asset.id}`,
    },
    lines: {
      accounts: [
        line({ account: accounts.debit, costCenter }),
        line({ account: accounts.credit }),
      ],
    },
  };
}

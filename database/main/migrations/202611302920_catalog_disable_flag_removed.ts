import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * A catalog whose ERPNext doctype has no `disabled` or `enabled` box cannot be turned off any more (the owner's order of 2026-11-30,
 * G46 of the audit; `NO_DISABLE_FLAG` in `server/catalogs/types.ts` lists them with the reason). A record of those that was turned
 * off is turned on again, as the doctype has no such state: `tax_rule.json` has no box and `tax_rule.py:89-141` compares a rule with
 * every other, so a turned-off rule that comes back also takes part in that comparison. Test data (the owner: "data test cả thôi").
 *
 * Data only; the `active` column stays, as it is the framework's column of every catalog. Self-contained. `down` cannot know which
 * records were off, so it leaves them on.
 */
const TABLES = [
  'paymentTerms',
  'paymentTermsTemplates',
  'banks',
  'bankAccountTypes',
  'bankAccountSubtypes',
  'itemGroups',
  'territories',
  'customerGroups',
  'supplierGroups',
  'taxRules',
  'subscriptionPlans',
  'journalEntryTemplates',
  'bankTransactionRules',
  'assetCategories',
  'locations',
  'assetShiftFactors',
  'financeBooks',
  'accountCategories',
  'currencyExchanges',
  'dunningTypes',
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202611302920_catalog_disable_flag_removed',
  async up({ query }) {
    for (const table of TABLES)
      await query
        .updateTable(table)
        .set({ active: true })
        .where('active', '=', false)
        .execute();
  },
  async down() {
    // Which records were off is not kept; they stay on.
  },
});

export default migration;

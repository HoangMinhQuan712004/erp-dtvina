import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Loại công ty, đợt 2 (docs/design/loai-cong-ty-plan.md, đợt 2 and risk 3): an installation that already declared its company (it has
 * a chart of accounts and a fiscal year) gets a type written for it, so the three setup steps are never shown to it. The type is
 * inferred and marked `source = 'inferred'`; nothing locks or deletes by it, and the page of the type lets an administrator correct it.
 *
 * - `scale` is `company` and the answers are empty: nothing tells how many people or what revenue.
 * - `regime` is `tt133` when the chart loaded is `vn_tt133_2016`, otherwise `tt99` (the rule of `accountingFramework`).
 * - `industries` follows the parts switched on in `featureToggles`: sales alone (no purchasing, no stock) is `service`, anything else
 *   `trade`, purchasing, stock and sales together included (a company that buys or keeps stock and does not sell yet is closest to it). Only `disabled` is
 *   read, not the project's configuration: this migration cannot see it, and a part that configuration closes is no evidence of
 *   what the company does. Sales needs the accounting module, so with accounting off it is off too.
 * - Every part of the setup counts as applied and `appliedAt` is the day of the migration.
 *
 * A new installation has no chart and no fiscal year, so nothing is written and the setup writes the row. Self-contained: it does not
 * read the manifest. `down` removes the inferred row only; a type an administrator has saved since is `chosen` and stays.
 */
const CHART_TT133 = 'vn_tt133_2016';
const APPLIED = ['declare', 'features', 'masters', 'choices', 'location'];

const migration: MigrationDefinition = defineMigration({
  name: '202612220310_company_type_inferred',
  async up({ connection, query }) {
    const knex = await connection.client<Knex>();
    // Physical names: the collections `fiscalYears` and `companyTypes` are tables `fiscal_years` and `company_types`.
    for (const table of [
      'accounts',
      'fiscal_years',
      'companies',
      'company_types',
    ])
      if (!(await knex.schema.hasTable(table))) return;
    if (
      (await query.selectFrom('companyTypes').select(['id']).execute()).length
    )
      return;
    const accounts = await query
      .selectFrom('accounts')
      .select(['id'])
      .limit(1)
      .execute();
    const years = await query
      .selectFrom('fiscalYears')
      .select(['id'])
      .limit(1)
      .execute();
    if (!accounts.length || !years.length) return;
    const company = (
      await query
        .selectFrom('companies')
        .select(['chartOfAccounts'])
        .where('id', '=', 'main')
        .execute<{ chartOfAccounts: string | null }>()
    )[0];
    const toggles = (
      await query
        .selectFrom('featureToggles')
        .select(['disabled'])
        .where('id', '=', 'main')
        .execute<{ disabled: string }>()
    )[0];
    const off = new Set<string>(
      toggles ? (JSON.parse(toggles.disabled) as string[]) : [],
    );
    const on = (key: string) => !off.has(key);
    const sells = on('sales') && on('accounting');
    const buys = on('purchasing') || on('stock');
    const industries = sells && !buys ? ['service'] : ['trade'];
    const now = new Date();
    await query
      .insertInto('companyTypes')
      .values({
        id: 'main',
        industries: JSON.stringify(industries),
        primaryIndustry: null,
        scale: 'company',
        regime: company?.chartOfAccounts === CHART_TT133 ? 'tt133' : 'tt99',
        employeesBand: null,
        revenueBand: null,
        capitalOver3: null,
        selfBooked: null,
        incomeTaxBasis: null,
        incomeTaxBasisFrom: null,
        source: 'inferred',
        applied: JSON.stringify(APPLIED),
        appliedAt: now,
        version: 1,
        updatedAt: now,
        updatedById: null,
      })
      .execute();
  },
  async down({ connection, query }) {
    const knex = await connection.client<Knex>();
    if (!(await knex.schema.hasTable('company_types'))) return;
    await query
      .deleteFrom('companyTypes')
      .where('id', '=', 'main')
      .where('source', '=', 'inferred')
      .execute();
  },
});

export default migration;

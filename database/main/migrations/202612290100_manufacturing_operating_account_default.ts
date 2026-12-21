/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access --
   Raw knex rows are untyped; each value is narrowed where it is read (`String`, `numberOf`). */
import { defineMigration } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * The default account of the operating cost of a work order (`manufacturingSettings.defaultOperatingCostAccountId`, ERPNext
 * `default_operating_cost_account`, bom/services/operations_cost.py:16) was left empty, so the operating cost an entry of finished goods
 * adds to the value of the stock had no account in the books. Fills it, where it is still empty, by the regime of the chart:
 *   TT99:  the last detail account of 627 Chi phí sản xuất chung (6278 "Chi phí bằng tiền khác"); a cost of the workstations with no
 *          breakdown is overhead, and the labour part of a workstation that has one goes to 622 by itself (`server/manufacturing/operating-cost.ts`).
 *          Source: storage/legal-sources/tt99/congbao/59646-1-20251573-157499.txt:1607-1661 (TK 627), :1405-1444 (TK 622).
 *   TT133: 154 Chi phí sản xuất, kinh doanh dở dang, which takes labour and overhead (the chart has no 622 or 627,
 *          storage/legal-sources/tt133/tt133full.txt:7757; Điều 26 :1151-1186).
 * A chart with neither is left alone: the server then refuses to confirm an entry with an operating cost until an account is set.
 *
 * Self-contained: the regime is read from the chart (a leaf 622 is TT99), never from a definition. `down` does nothing: the account chosen
 * by a person is indistinguishable from this one.
 */
export default defineMigration({
  name: '202612290100_manufacturing_operating_account_default',

  async up({ connection }) {
    const knex = await connection.client<Knex>();
    if (
      !(await knex.schema.hasTable('accounts')) ||
      !(await knex.schema.hasTable('manufacturing_settings'))
    )
      return;
    const row = await knex('manufacturing_settings')
      .where({ id: 'main' })
      .first('default_operating_cost_account_id');
    if (!row || row.default_operating_cost_account_id) return;
    const tt99 = await knex('accounts')
      .where({ account_number: '622', is_group: false })
      .first('id');
    const account = tt99
      ? await knex('accounts')
          .where('account_number', 'like', '627%')
          .where({ is_group: false })
          .orderBy('account_number', 'desc')
          .first('id')
      : await knex('accounts')
          .where({ account_number: '154', is_group: false })
          .first('id');
    if (!account) return;
    await knex('manufacturing_settings')
      .where({ id: 'main' })
      .update({ default_operating_cost_account_id: account.id });
  },

  async down(): Promise<void> {},
});

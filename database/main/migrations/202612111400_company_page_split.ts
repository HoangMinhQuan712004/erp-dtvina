import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The Công ty page split (docs/design/thiet-lap-cong-ty.md).
 *
 * - `companies.address`: the company's address, which the prints read from the company now. The address, phone and email
 *   the print settings held are copied over wherever the company has none; `printSettings` itself is left as it is.
 * - A company with no account for the proceeds (711) or the remaining value (811) of a disposed asset gets the ledger
 *   account of that number, and one with no depreciation cost centre gets its default cost centre: without the three an
 *   asset could be neither sold nor scrapped. A value somebody chose is never changed.
 * - "Book advance payments in a separate account" is turned off: the circulars keep advances on 131 and 331, so no account
 *   the switch accepts exists in either chart. The column and its two accounts stay.
 *
 * `down` drops the column; the filled values and the switch stay as they are.
 */
const COPIED = [
  // [the print settings' column, the company's column]
  ['address', 'address'],
  ['phone', 'phoneNo'],
  ['email', 'email'],
] as const;

const DISPOSAL = [
  ['disposalGainAccount', '711'],
  ['disposalLossAccount', '811'],
] as const;

type Row = Record<string, unknown>;

const blank = (value: unknown): boolean =>
  typeof value !== 'string' || value.trim() === '';

const migration: MigrationDefinition = defineMigration({
  name: '202612111400_company_page_split',
  async up({ builder, query }) {
    await builder.alterCollection('companies', (c) => {
      c.string('address', { length: 500 }).nullable();
    });
    const company = await query
      .selectFrom('companies')
      .selectAll()
      .where('id', '=', 'main')
      .executeTakeFirst<Row>();
    if (!company) return;
    const values: Row = {};
    const print = await query
      .selectFrom('printSettings')
      .selectAll()
      .where('id', '=', 'main')
      .executeTakeFirst<Row>();
    for (const [from, to] of COPIED)
      if (blank(company[to]) && !blank(print?.[from]))
        values[to] = String(print![from]).trim();
    for (const [column, number] of DISPOSAL) {
      if (!blank(company[column])) continue;
      const account = await query
        .selectFrom('accounts')
        .select(['id'])
        .where('accountNumber', '=', number)
        .where('isGroup', '=', false)
        .where('active', '=', true)
        .limit(1)
        .executeTakeFirst<{ id: string }>();
      if (account) values[column] = account.id;
    }
    if (blank(company.depreciationCostCenter) && !blank(company.costCenter))
      values.depreciationCostCenter = company.costCenter;
    if (company.bookAdvancePaymentsInSeparatePartyAccount)
      values.bookAdvancePaymentsInSeparatePartyAccount = false;
    if (Object.keys(values).length)
      await query
        .updateTable('companies')
        .set(values)
        .where('id', '=', 'main')
        .execute();
  },
  async down({ builder }) {
    await builder.alterCollection('companies', (c) => {
      c.dropFields('address');
    });
  },
});

export default migration;

import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * A currency loses its own "Số chữ số thập phân" (`precision`). ERPNext has no such field: an amount's digits come from the
 * currency's number format (`get_precision_from_currency_format`, frappe/model/meta.py, the third item of each format in
 * `frappe/utils/number_format.py`), so `#.###` of VND is none and `#,###.##` of USD is two. The owner's order of 2026-11-30 ("cứ
 * xoá đi, data test không ấy mà") lets the column go.
 *
 * Before it goes, a row whose digits are not those of its number format gets the format of its digits, so what the books round to
 * does not move: 0 digits take `dot0` (`#.###`), 3 take `commaDot3` (`#,###.###`), 2 take `commaDot2` (`#,###.##`, which a
 * currency with no format also means). A row that has a format of its own with the same digits keeps it. Digits no format of
 * Frappe has (1 and 4 to 9) are not kept: the row reads the format it has, or the system's two.
 *
 * Self-contained: the formats and the column are written out. `down` makes the column again (`integer`, not null, default 2) and
 * fills it from each row's format.
 */
const FORMAT_DECIMALS: Readonly<Record<string, number>> = {
  commaDot2: 2,
  dotComma2: 2,
  spaceDot2: 2,
  spaceComma2: 2,
  apostropheDot2: 2,
  commaSpaceDot2: 2,
  indian: 2,
  commaDot3: 3,
  dot0: 0,
  comma0: 0,
};
const FORMAT_OF_DIGITS: Readonly<Record<number, string>> = {
  0: 'dot0',
  2: 'commaDot2',
  3: 'commaDot3',
};

const migration: MigrationDefinition = defineMigration({
  name: '202611302810_accounting_currency_precision_removed',
  async up({ builder, query }) {
    const rows = await query
      .selectFrom('currencies')
      .select(['id', 'precision', 'numberFormat'])
      .execute<{
        id: string;
        precision: number | string | null;
        numberFormat: string | null;
      }>();
    for (const row of rows) {
      const digits = Number(row.precision ?? 2);
      const own = row.numberFormat ? FORMAT_DECIMALS[row.numberFormat] : 2;
      if (own === digits) continue;
      const format = FORMAT_OF_DIGITS[digits];
      if (!format) continue;
      await query
        .updateTable('currencies')
        .set({ numberFormat: format })
        .where('id', '=', row.id)
        .execute();
    }
    await builder.alterCollection('currencies', (c) => {
      c.dropFields('precision');
    });
  },
  async down({ builder, query }) {
    await builder.alterCollection('currencies', (c) => {
      c.integer('precision').notNull().defaultTo(2);
    });
    const rows = await query
      .selectFrom('currencies')
      .select(['id', 'numberFormat'])
      .execute<{ id: string; numberFormat: string | null }>();
    for (const row of rows) {
      const digits = row.numberFormat ? (FORMAT_DECIMALS[row.numberFormat] ?? 2) : 2;
      if (digits === 2) continue;
      await query
        .updateTable('currencies')
        .set({ precision: digits })
        .where('id', '=', row.id)
        .execute();
    }
  },
});

export default migration;

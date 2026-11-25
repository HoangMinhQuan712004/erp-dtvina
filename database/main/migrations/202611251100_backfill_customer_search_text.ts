import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Customers are now searched by their contact name, phone, email, tax id and address as well as code and name
 * (docs/design/catalogs.md, "Đợt 2"). `searchText` is written with the record, so customers saved before that hold only
 * `|code|name|`: this rewrites it for each of them as `|code|name|taxId|address|contactName|phone|email|`, the order
 * of the type's `searchable` fields (code first, then the fields in declaration order: name, taxId, address,
 * contactName, phone, email).
 *
 * The normalising is spelled out here, never imported, since the declaration may change after this migration: no
 * accents, "đ" as "d", lower case, runs of space and `|` as one space. `down` writes the earlier `|code|name|` back.
 */

function normalize(value: unknown): string {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value)
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[đĐ]/gu, 'd')
    .toLowerCase()
    .replace(/[|\s]+/gu, ' ')
    .trim();
}

const PAGE = 500;

interface Row {
  id: string;
  code: string | null;
  name: string | null;
  taxId: string | null;
  address: string | null;
  contactName: string | null;
  phone: string | null;
  email: string | null;
}

async function rewrite(
  query: Parameters<MigrationDefinition['up']>[0]['query'],
  fields: readonly (keyof Row)[],
): Promise<void> {
  let after = '';
  for (;;) {
    const rows = await query
      .selectFrom('customers')
      .select([
        'id',
        'code',
        'name',
        'taxId',
        'address',
        'contactName',
        'phone',
        'email',
      ])
      .where('id', '>', after)
      .orderBy('id')
      .limit(PAGE)
      .execute<Row>();
    if (!rows.length) return;
    for (const row of rows) {
      const text = `|${fields.map((field) => normalize(row[field])).join('|')}|`;
      await query
        .updateTable('customers')
        .set({ searchText: text })
        .where('id', '=', row.id)
        .execute();
    }
    after = String(rows[rows.length - 1].id);
  }
}

const migration: MigrationDefinition = defineMigration({
  name: '202611251100_backfill_customer_search_text',
  async up({ query }) {
    await rewrite(query, [
      'code',
      'name',
      'taxId',
      'address',
      'contactName',
      'phone',
      'email',
    ]);
  },
  async down({ query }) {
    await rewrite(query, ['code', 'name']);
  },
});

export default migration;

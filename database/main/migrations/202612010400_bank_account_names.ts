import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * A bank account is named `account_name - bank` (bank_account.py:53, `autoname`), as the owner's order of 2026-12-01 asks. Until now
 * it took a series number (`TKNH00001`). Data only, no column changes: each account's `code` becomes its name and its bank's name, and
 * `searchText`, whose first part is the normalised code, follows. Two accounts of the same name and bank already could not exist (the
 * table has a unique index on `(name, bank)`), so every new code is distinct. A bank with no code keeps the account's name alone.
 *
 * Self-contained. `down` cannot give the series numbers back (they were issued, not derived): it leaves the codes as they are, and the
 * numbering of the series carries on from its counter.
 */

/** `normalizeSearch` of the documents: lower case, no accents, "đ" as "d". */
const normal = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[đĐ]/gu, 'd')
    .toLowerCase()
    .replace(/[|\s]+/gu, ' ')
    .trim();

interface Row {
  id: string;
  code: string | null;
  name: string | null;
  bank: string | null;
  searchText: string | null;
}

const migration: MigrationDefinition = defineMigration({
  name: '202612010400_bank_account_names',
  async up({ query }) {
    const rows = await query
      .selectFrom('bankAccounts')
      .select(['id', 'code', 'name', 'bank', 'searchText'])
      .orderBy('createdAt', 'asc')
      .orderBy('id', 'asc')
      .execute<Row>();
    const used = new Set<string>();
    for (const row of rows) {
      const name = (row.name ?? '').trim();
      if (!name) continue;
      const bank = row.bank
        ? await query
            .selectFrom('banks')
            .select(['code'])
            .where('id', '=', row.bank)
            .executeTakeFirst<{ code: string | null }>()
        : undefined;
      let key = (bank?.code ? `${name} - ${bank.code}` : name).slice(0, 100);
      for (let n = 2; used.has(key.toLowerCase()); n += 1)
        key = `${name} - ${bank?.code ?? ''} (${n})`.slice(0, 100);
      used.add(key.toLowerCase());
      if (key === row.code) continue;
      const text = row.searchText ?? '';
      const rest = text.startsWith('|') ? text.slice(text.indexOf('|', 1)) : '';
      await query
        .updateTable('bankAccounts')
        .set({ code: key, searchText: rest ? `|${normal(key)}${rest}` : text })
        .where('id', '=', row.id)
        .execute();
    }
  },
  async down() {
    // The series numbers were issued, not derived from anything: they cannot be given back. The names stay as the codes.
  },
});

export default migration;

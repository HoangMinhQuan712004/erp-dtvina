import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * A phone or a tax number is found however it is typed: `search_text` of the customers and suppliers already stored gets
 * the same number without its spaces, dots, dashes and brackets, and a supplier's phone, which was not searched before.
 * A record saved from now on writes them itself (`server/documents/search.ts`). `down` leaves the column as it is: the
 * added parts only make a record easier to find, and the next save rewrites the whole column.
 */
const TABLES = ['customers', 'suppliers'] as const;
const PAGE = 500;

const plain = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[đĐ]/gu, 'd')
    .toLowerCase()
    .replace(/[|\s]+/gu, ' ')
    .trim();

const migration: MigrationDefinition = defineMigration({
  name: '202612301700_search_phone_digits',
  async up({ connection }) {
    const knex = await connection.client<Knex>();
    for (const table of TABLES) {
      let after = '';
      for (;;) {
        const rows = (await knex(table)
          .select('id', 'search_text', 'phone', 'tax_id')
          .where('id', '>', after)
          .orderBy('id')
          .limit(PAGE)) as Record<string, string | null>[];
        for (const row of rows) {
          let text = row.search_text ?? '|';
          for (const value of [row.phone, row.tax_id]) {
            if (!value) continue;
            const whole = plain(value);
            const compact = whole.replace(/[\s.\-()]/gu, '');
            for (const part of [whole, compact])
              if (part && !text.includes(`|${part}|`)) text += `${part}|`;
          }
          if (text !== row.search_text)
            await knex(table).where('id', row.id).update({ search_text: text });
        }
        if (rows.length < PAGE) break;
        after = String(rows.at(-1)!.id);
      }
    }
  },
  async down() {
    // Nothing to undo: see above.
  },
});

export default migration;

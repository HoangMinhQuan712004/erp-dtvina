import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The language box of a customer or supplier offers three languages (docs/design/cai-dat-gon.md, "Bỏ khỏi menu"):
 * Tiếng Việt, Tiếng Anh, Tiếng Trung. The 79 languages Frappe installs stay as records but are turned off, and these
 * three are turned on. A language some record still uses is never turned off, so no record shows a language that the
 * list no longer has.
 *
 * `down` turns on again the languages the first load of the catalog turned on (the list below, spelled out); a
 * language that was turned off by hand before this migration is turned on too, and one that was used stays as it is.
 */
const KEPT = ['language-vi', 'language-en', 'language-zh'] as const;

/** Tables with a `language` link to a Language record. */
const USERS = [
  'customers',
  'suppliers',
  'salesInvoices',
  'purchaseInvoices',
  'dunnings',
  'dunningLetterTexts',
] as const;

/** The codes the catalog's first load turned on (`202612010310_catalog_masters`). */
const ENABLED_BEFORE = [
  'ar',
  'bs',
  'de',
  'en',
  'es',
  'fa',
  'fr',
  'hr',
  'my',
  'nb',
  'pt-BR',
  'sr',
  'sr-CS',
  'sv',
  'th',
  'tr',
  'vi',
  'zh',
  'zh-TW',
].map((code) => `language-${code.toLowerCase()}`);

const migration: MigrationDefinition = defineMigration({
  name: '202612121100_languages_three',
  async up({ query }) {
    const used = new Set<string>();
    for (const table of USERS) {
      const rows = await query
        .selectFrom(table)
        .select(['language'])
        .where('language', 'is not', null)
        .groupBy('language')
        .execute<{ language: string | null }>();
      for (const row of rows) if (row.language) used.add(row.language);
    }
    const keep = [...KEPT, ...used];
    await query
      .updateTable('languages')
      .set({ active: false })
      .where('id', 'not in', keep)
      .execute();
    await query
      .updateTable('languages')
      .set({ active: true })
      .where('id', 'in', [...KEPT])
      .execute();
  },
  async down({ query }) {
    await query
      .updateTable('languages')
      .set({ active: true })
      .where('id', 'in', ENABLED_BEFORE)
      .execute();
  },
});

export default migration;

import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The language of a dunning letter text becomes a link to a Language record, as ERPNext has it (`dunning_letter_text.json`:
 * `language`, Link to Language, `in_list_view`). It was free text (`en`, `vi-VN`); the column keeps its place and now holds the id of
 * the record (`language-<code in lower case>`), which is what the dunning's own `language` column already holds.
 *
 * Each old text is matched with a language by its code, ignoring case and reading `_` as `-` (`en_US` is `en-US`); a text that names no
 * language is emptied (the owner's rule for the same change on the dunning, `202612010300_catalog_masters`). `down` writes the code of
 * the record back as the text. Self-contained: nothing is imported.
 */
interface Letter {
  id: string;
  language: string | null;
}

interface Language {
  id: string;
  code: string | null;
}

const key = (value: string): string =>
  value.trim().toLowerCase().replace(/_/gu, '-');

const migration: MigrationDefinition = defineMigration({
  name: '202612011300_dunning_letter_text_language',
  async up({ query }) {
    const languages = await query
      .selectFrom('languages')
      .select(['id', 'code'])
      .execute<Language>();
    const byCode = new Map<string, string>();
    for (const language of languages) {
      byCode.set(key(language.id.replace(/^language-/u, '')), language.id);
      if (language.code) byCode.set(key(language.code), language.id);
    }
    const letters = await query
      .selectFrom('dunningLetterTexts')
      .select(['id', 'language'])
      .where('language', 'is not', null)
      .execute<Letter>();
    for (const letter of letters) {
      const held = letter.language ?? '';
      // A value that is already the id of a record stays as it is.
      const found = languages.some((language) => language.id === held)
        ? held
        : (byCode.get(key(held)) ?? null);
      if (found === held) continue;
      await query
        .updateTable('dunningLetterTexts')
        .set({ language: found })
        .where('id', '=', letter.id)
        .execute();
    }
  },
  async down({ query }) {
    const languages = await query
      .selectFrom('languages')
      .select(['id', 'code'])
      .execute<Language>();
    const codeOf = new Map(
      languages.map((language) => [
        language.id,
        language.code ?? language.id.replace(/^language-/u, ''),
      ]),
    );
    const letters = await query
      .selectFrom('dunningLetterTexts')
      .select(['id', 'language'])
      .where('language', 'is not', null)
      .execute<Letter>();
    for (const letter of letters) {
      const code = codeOf.get(letter.language ?? '');
      if (!code || code === letter.language) continue;
      await query
        .updateTable('dunningLetterTexts')
        .set({ language: code.slice(0, 16) })
        .where('id', '=', letter.id)
        .execute();
    }
  },
});

export default migration;

import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * `dunning_letter_texts.language` and `dunnings.language` were created as `varchar(16)` when they held a language code
 * (`en`, `vi-VN`). They are links to a Language record now (`202612010300_catalog_masters`, `202612011300_dunning_letter_text_language`)
 * and hold its id (`language-<code in lower case>`), a column of 64 in `languages`. SQLite does not enforce a length;
 * PostgreSQL refuses an id longer than 16 ("value too long for type character varying(16)"), found when the migration test
 * for the letter text ran on PostgreSQL. Both columns take the width of the id they link to. Self-contained.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612030300_language_link_columns_length',
  async up({ builder }) {
    await builder.alterCollection('dunningLetterTexts', (c) => {
      c.alterField('language', { type: 'string', length: 64 });
    });
    await builder.alterCollection('dunnings', (c) => {
      c.alterField('language', { type: 'string', length: 64 });
    });
  },
  async down({ builder }) {
    await builder.alterCollection('dunnings', (c) => {
      c.alterField('language', { type: 'string', length: 16 });
    });
    await builder.alterCollection('dunningLetterTexts', (c) => {
      c.alterField('language', { type: 'string', length: 16 });
    });
  },
});
export default migration;

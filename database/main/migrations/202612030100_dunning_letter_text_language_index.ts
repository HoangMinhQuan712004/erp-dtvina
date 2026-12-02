import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The language of a dunning letter text is a link to a Language record (`202612011300_dunning_letter_text_language`), a filterable
 * catalog column of the line, and every filterable column of a registered type has an index (`tests/server/documents-indexes.test.ts`):
 * deleting a language looks for the texts that still link to it, and the list filters by it. Self-contained.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612030100_dunning_letter_text_language_index',
  async up({ builder }) {
    await builder.alterCollection('dunningLetterTexts', (c) => {
      c.index(['language'], { name: 'ix_dunning_letter_texts_language' });
    });
  },
  async down({ builder }) {
    await builder.alterCollection('dunningLetterTexts', (c) => {
      c.dropIndex('ix_dunning_letter_texts_language');
    });
  },
});
export default migration;

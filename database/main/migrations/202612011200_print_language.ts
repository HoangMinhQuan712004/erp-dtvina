import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Printing in a language, as Frappe does (printing/doctype/print_format `default_print_language`, and the standard / custom split of
 * `print_format.py`): two columns on `printTemplates`.
 *
 * - `defaultPrintLanguage`: the language a print of this template starts in when the document names none (`en-US`, `vi-VN` or `zh-CN`;
 *   empty means the language of the person who prints).
 * - `seedHash`: the SHA-256 of the file the application last issued for this template (`seedKey` set). A template whose current revision
 *   still has that hash was never edited, so a new release of the application may replace it with its new file as a new revision; one whose
 *   hash differs is the accountant's and is never written over. Empty for a template someone uploaded.
 *
 * The templates issued before this migration get the hash of their first revision, which is the file the application put there.
 * Self-contained: written out here, never imported. `down` drops both columns.
 */
interface Issued {
  id: string;
}

const migration: MigrationDefinition = defineMigration({
  name: '202612011200_print_language',
  async up({ builder, query }) {
    await builder.alterCollection('printTemplates', (c) => {
      c.string('defaultPrintLanguage', { length: 16 }).nullable();
      c.string('seedHash', { length: 64 }).nullable();
    });
    const issued = await query
      .selectFrom('printTemplates')
      .select(['id'])
      .where('seedKey', 'is not', null)
      .execute<Issued>();
    for (const template of issued) {
      const first = await query
        .selectFrom('printTemplateRevisions')
        .select(['sha256'])
        .where('templateId', '=', template.id)
        .where('revision', '=', 1)
        .executeTakeFirst<{ sha256: string }>();
      if (!first) continue;
      await query
        .updateTable('printTemplates')
        .set({ seedHash: first.sha256 })
        .where('id', '=', template.id)
        .execute();
    }
  },
  async down({ builder }) {
    await builder.alterCollection('printTemplates', (c) => {
      c.dropFields('defaultPrintLanguage', 'seedHash');
    });
  },
});

export default migration;

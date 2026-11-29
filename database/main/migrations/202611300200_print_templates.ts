import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Printing by template (`.agents/rules/print.md`): the store of DOCX and XLSX templates, their revisions, the print
 * settings (the company's address lines) and the print runs of many records.
 *
 * - `printTemplates`: one template of a document type or a report (`targetKind` `document` / `report`, `targetKey` the
 *   type key or the report key), with its name, format, whether it is the default of its target and whether it is on.
 *   `currentRevisionId` names the revision in use; a new revision only becomes current after it was checked and stored,
 *   so a failed upload leaves the old one in place. `seedKey` marks a template the application made from a file of its
 *   own (added only when no row has that key).
 * - `printTemplateRevisions`: every file ever accepted for a template. Never rewritten, never deleted while its template
 *   exists; the file is on the drive under `fileKey`.
 * - `printSettings`: the one row `main` with the lines the company's header holds besides what the company record has
 *   (name and tax code come from `companies`).
 * - `printRuns`: a print of several records or of a big report, run in the background (`jobs`), with its progress and
 *   the PDF it wrote; kept for a week.
 *
 * Written out here, never imported, since the tables change after this migration.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611300200_print_templates',
  async up({ builder }) {
    await builder.createCollection('printTemplates', (c) => {
      c.string('id', { length: 64 }).notNull();
      // document | report
      c.string('targetKind', { length: 16 }).notNull();
      c.string('targetKey', { length: 64 }).notNull();
      c.string('name', { length: 120 }).notNull();
      // docx | xlsx
      c.string('format', { length: 8 }).notNull();
      c.text('description').nullable();
      c.boolean('active').notNull();
      c.boolean('isDefault').notNull();
      // Optional: the template is the one for records whose choice field `whenField` holds `whenValue` (a payment of
      // kind `receive` takes "Phiếu thu", `pay` takes "Phiếu chi"). A default is one per target and condition.
      c.string('whenField', { length: 64 }).nullable();
      c.string('whenValue', { length: 64 }).nullable();
      c.string('currentRevisionId', { length: 64 }).nullable();
      c.string('seedKey', { length: 64 }).nullable();
      c.string('createdById', { length: 64 }).nullable();
      c.datetimeTz('createdAt').notNull();
      c.datetimeTz('updatedAt').notNull();
      c.primary('id', { name: 'pk_print_templates' });
      c.unique(['targetKind', 'targetKey', 'name'], {
        name: 'uq_print_templates_name',
      });
      c.index(['targetKind', 'targetKey', 'active'], {
        name: 'ix_print_templates_target',
      });
      c.index(['seedKey'], { name: 'ix_print_templates_seed' });
    });
    await builder.createCollection('printTemplateRevisions', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('templateId', { length: 64 }).notNull();
      c.integer('revision').notNull();
      // Where the file is on the drive, the name it was uploaded with, its size and SHA-256.
      c.string('fileKey', { length: 255 }).notNull();
      c.string('fileName', { length: 255 }).notNull();
      c.integer('size').notNull();
      c.string('sha256', { length: 64 }).notNull();
      // The tags the file uses (JSON list), found when it was checked.
      c.json('tags').nullable();
      c.text('note').nullable();
      c.string('createdById', { length: 64 }).nullable();
      c.datetimeTz('createdAt').notNull();
      c.primary('id', { name: 'pk_print_template_revisions' });
      c.unique(['templateId', 'revision'], {
        name: 'uq_print_template_revisions_rev',
      });
    });
    await builder.createCollection('printSettings', (c) => {
      c.string('id', { length: 16 }).notNull();
      c.text('address').nullable();
      c.string('phone', { length: 64 }).nullable();
      c.string('email', { length: 255 }).nullable();
      c.string('updatedById', { length: 64 }).nullable();
      c.datetimeTz('updatedAt').notNull();
      c.primary('id', { name: 'pk_print_settings' });
    });
    await builder.createCollection('printRuns', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('userId', { length: 64 }).notNull();
      c.string('userName', { length: 255 }).nullable();
      // queued | running | done | failed
      c.string('status', { length: 16 }).notNull();
      c.string('targetKind', { length: 16 }).notNull();
      c.string('targetKey', { length: 64 }).notNull();
      c.string('templateId', { length: 64 }).notNull();
      c.string('revisionId', { length: 64 }).notNull();
      c.boolean('withLetterhead').notNull();
      // What the person asked for: the ids or the report's filters, and the words the browser translated.
      c.json('request').nullable();
      c.integer('total').nullable();
      c.integer('processed').notNull();
      c.string('fileKey', { length: 255 }).nullable();
      c.string('fileName', { length: 255 }).nullable();
      c.string('message', { length: 1000 }).nullable();
      c.datetimeTz('createdAt').notNull();
      c.datetimeTz('startedAt').nullable();
      c.datetimeTz('finishedAt').nullable();
      c.primary('id', { name: 'pk_print_runs' });
      c.index(['userId', 'createdAt'], { name: 'ix_print_runs_user' });
      c.index(['status'], { name: 'ix_print_runs_status' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('printRuns');
    await builder.dropCollection('printSettings');
    await builder.dropCollection('printTemplateRevisions');
    await builder.dropCollection('printTemplates');
  },
});

export default migration;

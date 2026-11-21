import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Excel import and export (docs/design/permissions.md, "Xuất Excel" and "Nhập Excel"; build-plan.md, phase 12).
 *
 * - `excelTasks`: one export or one import, with who ran it, what it covered (the query of an export, the options of an
 *   import), its state, its progress, the counts by outcome and the files it keeps on the drive (the export written,
 *   the original import file, the error file). An import also keeps its number (`seq`, "lần nhập #12") and, once
 *   undone, who undid it and what could not be undone.
 * - `excelImportRecords`: every record an import added or changed, with its values before and after (lines included)
 *   and the `updatedAt` it left, so "Hoàn tác" knows whether someone edited it since.
 * - `excelSettings`: the administrators' settings of the feature, one row per key (the most rows one import takes).
 *
 * Written out here, never imported, since the tables change after this migration.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611221000_create_excel',
  async up({ builder }) {
    await builder.createCollection('excelTasks', (c) => {
      c.string('id', { length: 64 }).notNull();
      // export | import
      c.string('kind', { length: 16 }).notNull();
      // An import's number, 1, 2, 3… across every import; null for an export.
      c.integer('seq').nullable();
      // The document type or catalog, or `@audit` for the audit trail.
      c.string('typeKey', { length: 64 }).notNull();
      // export: queued, running, completed, failed. import: previewed, queued, running, completed, failed,
      // undoing, undone.
      c.string('status', { length: 16 }).notNull();
      c.string('userId', { length: 64 }).notNull();
      c.string('userName', { length: 255 }).nullable();
      c.string('fileName', { length: 255 }).nullable();
      // Drive keys of the file written (export) or uploaded (import), and of the error file.
      c.string('fileKey', { length: 255 }).nullable();
      c.string('errorFileKey', { length: 255 }).nullable();
      // The plan of an import (its rows and their diffs) once previewed, on the drive.
      c.string('planKey', { length: 255 }).nullable();
      // Export: mode, filter, sort, search, columns. Import: submit after import.
      c.json('options').nullable();
      c.integer('total').nullable();
      c.integer('processed').notNull();
      // created, updated, unchanged, failed (import); rows (export); undone and skipped (undo).
      c.json('counts').nullable();
      c.string('message', { length: 1000 }).nullable();
      c.datetimeTz('createdAt').notNull();
      c.datetimeTz('startedAt').nullable();
      c.datetimeTz('finishedAt').nullable();
      c.datetimeTz('undoneAt').nullable();
      c.string('undoneById', { length: 64 }).nullable();
      c.primary('id', { name: 'pk_excel_tasks' });
      c.unique(['kind', 'seq'], { name: 'uq_excel_tasks_seq' });
      c.index(['userId', 'createdAt'], { name: 'ix_excel_tasks_user' });
      c.index(['typeKey', 'createdAt'], { name: 'ix_excel_tasks_type' });
      c.index(['createdAt'], { name: 'ix_excel_tasks_created' });
      c.index(['status'], { name: 'ix_excel_tasks_status' });
    });
    await builder.createCollection('excelImportRecords', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('taskId', { length: 64 }).notNull();
      c.string('recordId', { length: 64 }).notNull();
      // The number or code the record had after the import.
      c.string('label', { length: 255 }).nullable();
      // created | updated
      c.string('action', { length: 16 }).notNull();
      // The fields the import wrote, as they were before (null for a record it added) and after; `lines` too.
      c.json('before').nullable();
      c.json('after').nullable();
      // `updatedAt` of the record right after the import: anything later means someone edited it since.
      c.string('stamp', { length: 40 }).nullable();
      // Undo: done | skipped, with the reason a record was skipped.
      c.string('undo', { length: 16 }).nullable();
      c.string('undoReason', { length: 64 }).nullable();
      c.integer('sort').notNull();
      c.primary('id', { name: 'pk_excel_import_records' });
      c.index(['taskId', 'sort'], { name: 'ix_excel_import_records_task' });
    });
    await builder.createCollection('excelSettings', (c) => {
      c.string('key', { length: 64 }).notNull();
      c.json('value').nullable();
      c.string('updatedById', { length: 64 }).nullable();
      c.datetimeTz('updatedAt').notNull();
      c.primary('key', { name: 'pk_excel_settings' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('excelSettings');
    await builder.dropCollection('excelImportRecords');
    await builder.dropCollection('excelTasks');
  },
});

export default migration;

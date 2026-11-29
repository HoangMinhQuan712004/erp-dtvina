import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Step B14 of the accounting completion plan, journal entry template (docs/design/accounting-fields/gd2-nhac-no-lap-lai-bao-cao.md,
 * section 3): the catalog of templates, its account rows, and the cell of a journal entry that names the template it was filled from.
 *
 * - `journalEntryTemplates` (`journal_entry_template`): `name` is `template_title` (ERPNext `autoname = field:template_title`), the
 *   code is the numbering (`naming_series`). `company` is not a column (one company).
 * - `journalEntryTemplateAccounts` (`journal_entry_template_account`): account, party type and party, cost centre, project.
 * - `journalEntries.fromTemplate` (`from_template`).
 *
 * Nothing has a foreign key (the framework's convention). Self-contained: every field is written out. `down` drops what `up` made.
 */

/** The columns every catalog table has (the framework's), as the dunning migration writes them. */
const catalogColumns = (c: CollectionDefinitionBuilder): void => {
  c.string('id', { length: 64 }).notNull();
  c.string('code', { length: 100 }).nullable();
  c.boolean('active').notNull().defaultTo(true);
  c.string('ownerId', { length: 64 }).nullable();
  c.string('createdById', { length: 64 }).nullable();
  c.string('updatedById', { length: 64 }).nullable();
  c.text('searchText').nullable();
  c.datetime('createdAt').notNull();
  c.datetime('updatedAt').notNull();
  c.string('name', { length: 255 }).notNull();
};

const migration: MigrationDefinition = defineMigration({
  name: '202611291900_accounting_journal_template',
  async up({ builder }) {
    await builder.createCollection('journalEntryTemplateAccounts', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('account', { length: 64 }).notNull();
      c.string('partyType', { length: 16 }).nullable();
      c.string('party', { length: 64 }).nullable();
      c.string('costCenter', { length: 64 }).nullable();
      c.string('project', { length: 64 }).nullable();
      c.primary('id', { name: 'pk_journal_entry_template_accounts' });
      c.index(['documentId'], {
        name: 'ix_journal_entry_template_accounts_document',
      });
    });
    await builder.createCollection('journalEntryTemplates', (c) => {
      catalogColumns(c);
      c.string('voucherType', { length: 32 }).notNull().defaultTo('journalEntry');
      c.boolean('isOpening').notNull().defaultTo(false);
      c.boolean('multiCurrency').notNull().defaultTo(false);
      c.hasMany('accounts', 'journalEntryTemplateAccounts', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.primary('id', { name: 'pk_journal_entry_templates' });
      c.index(['createdAt', 'id'], { name: 'ix_journal_entry_templates_created' });
      c.unique(['code'], { name: 'uq_journal_entry_templates_code' });
      c.index(['voucherType'], { name: 'ix_journal_entry_templates_voucher' });
    });
    await builder.alterCollection('journalEntries', (c) => {
      c.string('fromTemplate', { length: 64 }).nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('journalEntries', (c) => {
      c.dropFields('fromTemplate');
    });
    await builder.dropCollection('journalEntryTemplates');
    await builder.dropCollection('journalEntryTemplateAccounts');
  },
});

export default migration;

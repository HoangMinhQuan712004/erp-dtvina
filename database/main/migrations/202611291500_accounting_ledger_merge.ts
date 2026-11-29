import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Step B12 of the accounting completion plan, ledger merge part (docs/design/accounting-completion-plan.md; docs/design/accounting-
 * fields/gd2-so-ky-chieu.md, sections 6.1 and 6.2): the merge of one or more accounts into another.
 *
 * - `ledgerMerges` (a catalog: ERPNext's Ledger Merge is not submittable, named `{account_name} merger on {creation}`, which is the
 *   record's `name`) with its child `ledgerMergeAccounts` (`merge_accounts`). `account` is the account that stays, `rootType`,
 *   `accountName`, `isGroup` and `accountType` are copied from it; `status` is Pending, Success, Partial Success or Error (here
 *   `pending`, `success`, `partialSuccess`, `error`). One company, so there is no `company` column.
 * - The child row carries `merged` (ERPNext's) and `error`, `claimedAt` and `attempts`, erp2's: the job claims a row with an atomic
 *   update and takes it again when the claim is older than the job timeout; `error` holds what the last attempt said.
 * - `mergeStartedAt` on the merge: the claim of the whole merge, so two processes never run one merge together.
 *
 * Nothing has a foreign key (the framework's convention). Self-contained: every field is written out. `down` drops the tables.
 */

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
  name: '202611291500_accounting_ledger_merge',
  async up({ builder }) {
    await builder.createCollection('ledgerMergeAccounts', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('account', { length: 64 }).notNull();
      c.boolean('merged').notNull().defaultTo(false);
      c.string('accountName', { length: 255 }).nullable();
      c.text('error').nullable();
      c.datetime('claimedAt').nullable();
      c.integer('attempts').notNull().defaultTo(0);
      c.primary('id', { name: 'pk_ledger_merge_accounts' });
      c.index(['documentId'], { name: 'ix_ledger_merge_accounts_document' });
      c.index(['account'], { name: 'ix_ledger_merge_accounts_account' });
    });
    await builder.createCollection('ledgerMerges', (c) => {
      catalogColumns(c);
      c.string('account', { length: 64 }).nullable();
      c.string('status', { length: 24 }).notNull().defaultTo('pending');
      c.string('rootType', { length: 16 }).nullable();
      c.string('accountName', { length: 255 }).nullable();
      c.boolean('isGroup').notNull().defaultTo(false);
      c.string('accountType', { length: 64 }).nullable();
      c.datetime('mergeStartedAt').nullable();
      c.hasMany('mergeAccounts', 'ledgerMergeAccounts', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.primary('id', { name: 'pk_ledger_merges' });
      c.index(['createdAt', 'id'], { name: 'ix_ledger_merges_created' });
      c.unique(['code'], { name: 'uq_ledger_merges_code' });
      c.unique(['name'], { name: 'uq_ledger_merges_name' });
      c.index(['active'], { name: 'ix_ledger_merges_active' });
      c.index(['ownerId'], { name: 'ix_ledger_merges_owner' });
      c.index(['status'], { name: 'ix_ledger_merges_status' });
      c.index(['account'], { name: 'ix_ledger_merges_account' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('ledgerMerges');
    await builder.dropCollection('ledgerMergeAccounts');
  },
});

export default migration;

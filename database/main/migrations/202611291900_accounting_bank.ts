import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Step B15 of the accounting completion plan (docs/design/accounting-fields/gd2-ngan-hang.md, sections 1 to 11): the bank part.
 *
 * - Catalogs: `bankAccountTypes`, `bankAccountSubtypes`, `bankAccountBalances` (the closing balance a statement states, unique by name
 *   `<bank account>|<date>`), `bankTransactionRules` with `bankTransactionRuleConditions` and `bankTransactionRuleAccounts`; `banks`
 *   get the table `bankTransactionMappings` (bank_transaction_mapping); `bankAccounts` get `accountType`, `accountSubtype` and
 *   `statementPassword`.
 * - Document: `bankTransactions` (a document that is approved and cancelled) with `bankTransactionPayments`. ERPNext's `status` is
 *   `bankTransactionStatus` here, because a document's own `status` is its lifecycle. Not made: `naming_series` (the numbering),
 *   `company` (one company), `amended_from` (Frappe's own).
 * - Plain tables, no document type: `bankStatementImportLogs` and `bankStatementImportLogColumnMaps` (bank_statement_import_log and
 *   its column map: one row each import, which the statement reader writes).
 * - `clearanceDate` on `paymentEntries` and `journalEntries` (`purchaseInvoices` has it since B6b); they are columns, not fields of the
 *   two types: the clearance is written by the bank tools only, as ERPNext does with `db_set`. `paymentOrder` and the Payment Order
 *   doctypes are not made (docs gd2-ngan-hang.md 12, item 4).
 * - Four settings of the Accounts Settings: `enablePartyMatching`, `enableFuzzyMatching`, `transferMatchDays` (3) and
 *   `automaticallyRunRulesOnUnreconciledTransactions` (on, as accounts_settings.json).
 *
 * Nothing has a foreign key (the framework's convention). Self-contained: every field is written out, never imported from the
 * declarations. `down` drops what `up` made.
 */

const money = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, { precision: 21, scale: 9 }).nullable();
};

function catalogColumns(c: CollectionDefinitionBuilder): void {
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
}

function catalogIndexes(c: CollectionDefinitionBuilder, table: string): void {
  c.primary('id', { name: `pk_${table}` });
  c.index(['createdAt', 'id'], { name: `ix_${table}_created` });
  c.unique(['code'], { name: `uq_${table}_code` });
  c.index(['active'], { name: `ix_${table}_active` });
  c.index(['ownerId'], { name: `ix_${table}_owner` });
  c.index(['name'], { name: `ix_${table}_name` });
  c.unique(['name'], { name: `uq_${table}_name` });
}

function lineBase(c: CollectionDefinitionBuilder, table: string): void {
  c.string('id', { length: 64 }).notNull();
  c.string('documentId', { length: 64 }).notNull();
  c.integer('sort').nullable();
  c.primary('id', { name: `pk_${table}` });
  c.index(['documentId'], { name: `ix_${table}_document` });
}

/** The columns every document table has (the framework's), as the payment request migration writes them. */
const documentColumns = (c: CollectionDefinitionBuilder): void => {
  c.string('id', { length: 64 }).notNull();
  c.string('number', { length: 64 }).nullable();
  c.string('numberingSeriesId', { length: 64 }).nullable();
  c.string('referenceNo', { length: 100 }).nullable();
  c.string('unitId', { length: 64 }).nullable();
  c.string('status', { length: 32 }).notNull().defaultTo('draft');
  c.text('scopeUsers').nullable();
  c.text('scopeUnits').nullable();
  c.text('viewerUsers').nullable();
  c.text('approverUsers').nullable();
  c.text('workUnits').nullable();
  c.string('paramVersionId', { length: 64 }).nullable();
  c.integer('lifecycleVersion').nullable();
  c.datetimeTz('statusChangedAt').nullable();
  c.string('processDefinition', { length: 100 }).nullable();
  c.string('ownerId', { length: 64 }).nullable();
  c.string('createdById', { length: 64 }).nullable();
  c.string('updatedById', { length: 64 }).nullable();
  c.text('searchText').nullable();
  c.datetime('createdAt').notNull();
  c.datetime('updatedAt').notNull();
};

const documentIndexes = (c: CollectionDefinitionBuilder, base: string): void => {
  c.index(['createdAt', 'id'], { name: `ix_${base}_created` });
  c.index(['status'], { name: `ix_${base}_status` });
  c.index(['number'], { name: `ix_${base}_number` });
  c.index(['ownerId'], { name: `ix_${base}_owner` });
  c.index(['unitId'], { name: `ix_${base}_unit` });
};

const migration: MigrationDefinition = defineMigration({
  name: '202611291900_accounting_bank',
  async up({ builder, connection }) {
    // ----------------------------------------------------------------------------------------------- catalogs
    await builder.createCollection('bankAccountTypes', (c) => {
      catalogColumns(c);
      catalogIndexes(c, 'bank_account_types');
    });
    await builder.createCollection('bankAccountSubtypes', (c) => {
      catalogColumns(c);
      catalogIndexes(c, 'bank_account_subtypes');
    });
    await builder.createCollection('bankTransactionMappings', (c) => {
      lineBase(c, 'bank_transaction_mappings');
      c.string('bankTransactionField', { length: 32 }).nullable();
      c.string('fileField', { length: 255 }).nullable();
      c.index(['bankTransactionField', 'documentId'], {
        name: 'ix_bank_transaction_mappings_field',
      });
    });
    await builder.alterCollection('banks', (c) => {
      c.hasMany('bankTransactionMapping', 'bankTransactionMappings', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
    });
    await builder.alterCollection('bankAccounts', (c) => {
      c.string('accountType', { length: 64 }).nullable();
      c.string('accountSubtype', { length: 64 }).nullable();
      c.string('statementPassword', { length: 140 }).nullable();
      c.belongsTo('accountTypeRecord', 'bankAccountTypes', {
        foreignKey: 'accountType',
        targetKey: 'id',
        constraints: false,
      });
      c.belongsTo('accountSubtypeRecord', 'bankAccountSubtypes', {
        foreignKey: 'accountSubtype',
        targetKey: 'id',
        constraints: false,
      });
    });
    await builder.createCollection('bankAccountBalances', (c) => {
      catalogColumns(c);
      c.string('bankAccount', { length: 64 }).notNull();
      c.date('date').notNull();
      c.decimal('balance', { precision: 21, scale: 9 }).notNull().defaultTo(0);
      catalogIndexes(c, 'bank_account_balances');
      c.index(['bankAccount', 'date'], { name: 'ix_bank_account_balances_account_date' });
      c.index(['date'], { name: 'ix_bank_account_balances_date' });
    });
    await builder.createCollection('bankTransactionRuleConditions', (c) => {
      lineBase(c, 'bank_transaction_rule_conditions');
      c.string('check', { length: 16 }).nullable();
      c.text('value').nullable();
      c.index(['check', 'documentId'], { name: 'ix_bank_transaction_rule_conditions_check' });
    });
    await builder.createCollection('bankTransactionRuleAccounts', (c) => {
      lineBase(c, 'bank_transaction_rule_accounts');
      c.string('account', { length: 64 }).nullable();
      c.string('partyType', { length: 16 }).nullable();
      c.string('party', { length: 64 }).nullable();
      c.string('debit', { length: 140 }).nullable();
      c.string('credit', { length: 140 }).nullable();
      c.text('userRemark').nullable();
      c.index(['account', 'documentId'], { name: 'ix_bank_transaction_rule_accounts_account' });
      c.index(['partyType', 'documentId'], { name: 'ix_bank_transaction_rule_accounts_party_type' });
    });
    await builder.createCollection('bankTransactionRules', (c) => {
      catalogColumns(c);
      c.string('transactionType', { length: 16 }).notNull().defaultTo('any');
      money(c, 'minAmount');
      money(c, 'maxAmount');
      c.text('ruleDescription').nullable();
      c.string('classifyAs', { length: 16 }).nullable();
      c.string('account', { length: 64 }).nullable();
      c.string('partyType', { length: 16 }).nullable();
      c.string('party', { length: 64 }).nullable();
      c.integer('priority').nullable();
      c.string('bankEntryType', { length: 24 }).nullable();
      c.hasMany('descriptionRules', 'bankTransactionRuleConditions', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.hasMany('accounts', 'bankTransactionRuleAccounts', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      catalogIndexes(c, 'bank_transaction_rules');
      c.index(['transactionType'], { name: 'ix_bank_transaction_rules_transaction_type' });
      c.index(['classifyAs'], { name: 'ix_bank_transaction_rules_classify_as' });
      c.index(['account'], { name: 'ix_bank_transaction_rules_account' });
      c.index(['partyType'], { name: 'ix_bank_transaction_rules_party_type' });
      c.index(['priority'], { name: 'ix_bank_transaction_rules_priority' });
      c.index(['bankEntryType'], { name: 'ix_bank_transaction_rules_bank_entry_type' });
    });

    // ----------------------------------------------------------------------------------------- bank transactions
    await builder.createCollection('bankTransactionPayments', (c) => {
      lineBase(c, 'bank_transaction_payments');
      c.string('paymentDocument', { length: 32 }).nullable();
      c.string('paymentEntry', { length: 64 }).nullable();
      money(c, 'allocatedAmount');
      c.date('clearanceDate').nullable();
      c.string('reconciliationType', { length: 16 }).notNull().defaultTo('matched');
      c.index(['paymentDocument', 'documentId'], { name: 'ix_bank_transaction_payments_document_type' });
      c.index(['reconciliationType', 'documentId'], { name: 'ix_bank_transaction_payments_type' });
      // Which transactions hold a voucher: `get_total_allocated_amount`, `remove_from_bank_transaction`.
      c.index(['paymentDocument', 'paymentEntry'], { name: 'ix_bank_transaction_payments_voucher' });
    });
    await builder.createCollection('bankTransactions', (c) => {
      documentColumns(c);
      c.date('date').nullable();
      c.string('bankTransactionStatus', { length: 16 }).notNull().defaultTo('pending');
      c.string('bankAccount', { length: 64 }).nullable();
      c.string('currency', { length: 8 }).nullable();
      c.text('description').nullable();
      c.text('referenceNumber').nullable();
      c.string('transactionId', { length: 140 }).nullable();
      c.decimal('allocatedAmount', { precision: 21, scale: 9 }).notNull().defaultTo(0);
      c.decimal('unallocatedAmount', { precision: 21, scale: 9 }).notNull().defaultTo(0);
      c.string('partyType', { length: 16 }).nullable();
      c.string('party', { length: 64 }).nullable();
      c.decimal('deposit', { precision: 21, scale: 9 }).notNull().defaultTo(0);
      c.decimal('withdrawal', { precision: 21, scale: 9 }).notNull().defaultTo(0);
      c.string('transactionType', { length: 140 }).nullable();
      c.string('bankPartyName', { length: 255 }).nullable();
      c.string('bankPartyIban', { length: 64 }).nullable();
      c.string('bankPartyAccountNumber', { length: 64 }).nullable();
      c.decimal('includedFee', { precision: 21, scale: 9 }).notNull().defaultTo(0);
      c.decimal('excludedFee', { precision: 21, scale: 9 }).notNull().defaultTo(0);
      c.boolean('isRuleEvaluated').notNull().defaultTo(false);
      c.string('matchedTransactionRule', { length: 64 }).nullable();
      c.hasMany('paymentEntries', 'bankTransactionPayments', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.primary('id', { name: 'pk_bank_transactions' });
      documentIndexes(c, 'bank_transactions');
      c.index(['date'], { name: 'ix_bank_transactions_date' });
      c.index(['bankTransactionStatus'], { name: 'ix_bank_transactions_bank_transaction_status' });
      c.index(['bankAccount'], { name: 'ix_bank_transactions_bank_account' });
      c.index(['bankAccount', 'date'], { name: 'ix_bank_transactions_account_date' });
      c.index(['transactionId'], { name: 'ix_bank_transactions_transaction_id' });
      c.index(['partyType'], { name: 'ix_bank_transactions_party_type' });
      c.index(['party'], { name: 'ix_bank_transactions_party' });
      c.index(['deposit'], { name: 'ix_bank_transactions_deposit' });
      c.index(['withdrawal'], { name: 'ix_bank_transactions_withdrawal' });
      c.index(['allocatedAmount'], { name: 'ix_bank_transactions_allocated_amount' });
      c.index(['unallocatedAmount'], { name: 'ix_bank_transactions_unallocated_amount' });
      c.index(['isRuleEvaluated'], { name: 'ix_bank_transactions_is_rule_evaluated' });
      c.index(['matchedTransactionRule'], { name: 'ix_bank_transactions_matched_rule' });
    });

    // --------------------------------------------------------------------------------------- statement import log
    await builder.createCollection('bankStatementImportLogs', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('taskId', { length: 64 }).nullable();
      c.string('bankAccount', { length: 64 }).notNull();
      c.string('fileName', { length: 255 }).nullable();
      c.integer('numberOfTransactions').notNull().defaultTo(0);
      money(c, 'closingBalance');
      c.date('startDate').nullable();
      c.date('endDate').nullable();
      c.string('detectedDateFormat', { length: 32 }).nullable();
      c.string('detectedAmountFormat', { length: 32 }).nullable();
      c.integer('detectedHeaderIndex').nullable();
      c.integer('detectedTransactionStartingIndex').nullable();
      c.integer('detectedTransactionEndingIndex').nullable();
      c.string('status', { length: 16 }).notNull().defaultTo('notStarted');
      c.string('currency', { length: 8 }).nullable();
      money(c, 'totalDebits');
      money(c, 'totalCredits');
      c.integer('totalDebitTransactions').notNull().defaultTo(0);
      c.integer('totalCreditTransactions').notNull().defaultTo(0);
      c.string('createdById', { length: 64 }).nullable();
      c.datetime('createdAt').notNull();
      c.primary('id', { name: 'pk_bank_statement_import_logs' });
      c.index(['bankAccount', 'createdAt'], { name: 'ix_bank_statement_import_logs_account' });
      c.index(['taskId'], { name: 'ix_bank_statement_import_logs_task' });
    });
    await builder.createCollection('bankStatementImportLogColumnMaps', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('logId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('headerText', { length: 255 }).nullable();
      c.string('mapsTo', { length: 24 }).notNull().defaultTo('doNotImport');
      c.integer('columnIndex').notNull().defaultTo(0);
      c.string('variable', { length: 140 }).nullable();
      c.primary('id', { name: 'pk_bank_statement_import_log_column_maps' });
      c.index(['logId'], { name: 'ix_bank_statement_import_log_column_maps_log' });
    });

    // ------------------------------------------------------------------ clearance date, settings
    await builder.alterCollection('paymentEntries', (c) => {
      c.date('clearanceDate').nullable();
      c.index(['clearanceDate'], { name: 'ix_payment_entries_clearance_date' });
    });
    await builder.alterCollection('journalEntries', (c) => {
      c.date('clearanceDate').nullable();
      c.index(['clearanceDate'], { name: 'ix_journal_entries_clearance_date' });
    });
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.index(['clearanceDate'], { name: 'ix_purchase_invoices_clearance_date' });
    });
    await builder.alterCollection('accountSettings', (c) => {
      c.boolean('enablePartyMatching').notNull().defaultTo(false);
      c.boolean('enableFuzzyMatching').notNull().defaultTo(false);
      c.integer('transferMatchDays').notNull().defaultTo(3);
      c.boolean('automaticallyRunRulesOnUnreconciledTransactions')
        .notNull()
        .defaultTo(true);
    });

    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    for (const table of [
      'bank_account_types',
      'bank_account_subtypes',
      'bank_account_balances',
      'bank_transaction_rules',
    ]) {
      await knex.raw(
        `CREATE INDEX ix_${table}_name_trgm ON ?? USING gin (lower(??) ${ops})`,
        [table, 'name'],
      );
      await knex.raw(
        `CREATE INDEX ix_${table}_search_text ON ?? USING gin (search_text ${ops})`,
        [table],
      );
    }
    for (const column of ['description', 'reference_number']) {
      await knex.raw(
        `CREATE INDEX ix_bank_transactions_${column}_trgm ON ?? USING gin (lower(??) ${ops})`,
        ['bank_transactions', column],
      );
    }
    await knex.raw(
      `CREATE INDEX ix_bank_transactions_search_text ON ?? USING gin (search_text ${ops})`,
      ['bank_transactions'],
    );
  },

  async down({ builder }) {
    await builder.alterCollection('accountSettings', (c) => {
      c.dropFields(
        'enablePartyMatching',
        'enableFuzzyMatching',
        'transferMatchDays',
        'automaticallyRunRulesOnUnreconciledTransactions',
      );
    });
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.dropIndex('ix_purchase_invoices_clearance_date');
    });
    await builder.alterCollection('journalEntries', (c) => {
      c.dropFields('clearanceDate');
    });
    await builder.alterCollection('paymentEntries', (c) => {
      c.dropFields('clearanceDate');
    });
    await builder.dropCollection('bankStatementImportLogColumnMaps');
    await builder.dropCollection('bankStatementImportLogs');
    await builder.dropCollection('bankTransactions');
    await builder.dropCollection('bankTransactionPayments');
    await builder.dropCollection('bankTransactionRules');
    await builder.dropCollection('bankTransactionRuleAccounts');
    await builder.dropCollection('bankTransactionRuleConditions');
    await builder.dropCollection('bankAccountBalances');
    await builder.alterCollection('bankAccounts', (c) => {
      c.dropFields(
        'accountTypeRecord',
        'accountSubtypeRecord',
        'accountType',
        'accountSubtype',
        'statementPassword',
      );
    });
    await builder.alterCollection('banks', (c) => {
      c.dropFields('bankTransactionMapping');
    });
    await builder.dropCollection('bankTransactionMappings');
    await builder.dropCollection('bankAccountSubtypes');
    await builder.dropCollection('bankAccountTypes');
  },
});

export default migration;

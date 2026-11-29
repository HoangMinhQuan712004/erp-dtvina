import { randomUUID } from 'node:crypto';

import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Step B17 of the accounting completion plan (docs/design/accounting-fields/gd3-ngoai-te.md, sections 1 to 8): foreign currency.
 *
 * - Catalogs: `currencies` (the Currency of Frappe, which the ERPNext folder does not hold), `currencyExchanges` (currency_exchange,
 *   unique by name `<date>-<from>-<to>[-<Selling|Buying>]`), `financeBooks` (finance_book, one field).
 * - Plain tables: `currencyExchangeSettings` (the single row `main`, currency_exchange_settings) with `currencyExchangeSettingsDetails`
 *   (req_params) and `currencyExchangeSettingsResults` (result_key); `fxFetchRuns` (the claim of the rate fetch job, unique by day and
 *   pair); `revaluationRuns` (the claim of the automatic revaluation, unique by company period).
 * - Documents: `exchangeRateRevaluations` with `exchangeRateRevaluationAccounts` (ACC-ERR) and `bankGuarantees` (ACC-BG). `company`,
 *   `amended_from`, `naming_series` are not made (one company, the numbering patterns). The bank guarantee has no reference fields: the
 *   coordinator's decision 7 (ERPNext allows only the orders, and erp2 has none yet).
 * - Columns: the foreign currency settings of the company and of Accounts Settings; `financeBook` on the rows of the sales and purchase
 *   invoices and on the journal entry (ERPNext has it on the three; `finance_book` of the ledger entries already exists).
 * - Seeds: the currencies (VND on, the others off, as the spec's `enabled` default), the settings row with the first provider and
 *   the automatic fetch off ("Mặc định nhập tay", decision 3), no exchange rates. Accounts Settings also gets
 *   `allowMultiCurrencyInvoicesAgainstSinglePartyAccount` (accounts_settings.json, default off), which `party_validation.py` reads.
 *
 * Nothing has a foreign key (the framework's convention). Self-contained: every column is written out, never imported from the
 * declarations. `down` drops what `up` made and nothing else; the seeded rows go with their tables.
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

/** The columns every document table has (the framework's), as the bank migration writes them. */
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

const searchable = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[đĐ]/gu, 'd')
    .toLowerCase()
    .replace(/[|\s]+/gu, ' ')
    .trim();

/** Code, name, symbol, symbol on the right, fraction, fraction units, precision (the Currency of Frappe). */
const CURRENCIES: readonly (readonly [
  string,
  string,
  string,
  boolean,
  string,
  number,
  number,
])[] = [
  ['VND', 'Đồng Việt Nam', '₫', true, '', 1, 0],
  ['USD', 'Đô la Mỹ', '$', false, 'cent', 100, 2],
  ['EUR', 'Euro', '€', false, 'cent', 100, 2],
  ['JPY', 'Yên Nhật', '¥', false, 'sen', 100, 0],
  ['CNY', 'Nhân dân tệ', '¥', false, 'fen', 100, 2],
  ['KRW', 'Won Hàn Quốc', '₩', false, 'jeon', 100, 0],
  ['GBP', 'Bảng Anh', '£', false, 'penny', 100, 2],
  ['AUD', 'Đô la Úc', '$', false, 'cent', 100, 2],
  ['SGD', 'Đô la Singapore', '$', false, 'cent', 100, 2],
  ['THB', 'Bạt Thái Lan', '฿', false, 'satang', 100, 2],
];

const migration: MigrationDefinition = defineMigration({
  name: '202611300010_accounting_foreign_currency',
  async up({ builder, connection, query }) {
    // ----------------------------------------------------------------------------------------------- catalogs
    await builder.createCollection('currencies', (c) => {
      catalogColumns(c);
      c.string('currencyName', { length: 140 }).nullable();
      c.string('symbol', { length: 16 }).nullable();
      c.boolean('symbolOnRight').notNull().defaultTo(false);
      c.string('fraction', { length: 32 }).nullable();
      c.integer('fractionUnits').nullable();
      money(c, 'smallestFractionValue');
      c.integer('precision').notNull().defaultTo(2);
      catalogIndexes(c, 'currencies');
    });
    await builder.createCollection('currencyExchanges', (c) => {
      catalogColumns(c);
      c.date('date').notNull();
      c.string('fromCurrency', { length: 8 }).notNull();
      c.string('toCurrency', { length: 8 }).notNull();
      c.decimal('exchangeRate', { precision: 21, scale: 9 }).notNull();
      c.boolean('forBuying').notNull().defaultTo(true);
      c.boolean('forSelling').notNull().defaultTo(true);
      catalogIndexes(c, 'currency_exchanges');
      // `get_stored_exchange_rate`: the newest record of the pair on or before the day.
      c.index(['fromCurrency', 'toCurrency', 'date'], {
        name: 'ix_currency_exchanges_pair_date',
      });
      c.index(['date'], { name: 'ix_currency_exchanges_date' });
      // The catalog list filters on these columns (every filterable column of a type has an index).
      c.index(['toCurrency'], { name: 'ix_currency_exchanges_to_currency' });
      c.index(['exchangeRate'], { name: 'ix_currency_exchanges_exchange_rate' });
      c.index(['forBuying'], { name: 'ix_currency_exchanges_for_buying' });
      c.index(['forSelling'], { name: 'ix_currency_exchanges_for_selling' });
    });
    await builder.createCollection('financeBooks', (c) => {
      catalogColumns(c);
      catalogIndexes(c, 'finance_books');
    });

    // ------------------------------------------------------------------------------------ exchange rate source
    await builder.createCollection('currencyExchangeSettingsDetails', (c) => {
      lineBase(c, 'currency_exchange_settings_details');
      c.string('key', { length: 140 }).notNull();
      c.string('value', { length: 500 }).notNull();
    });
    await builder.createCollection('currencyExchangeSettingsResults', (c) => {
      lineBase(c, 'currency_exchange_settings_results');
      c.string('key', { length: 140 }).notNull();
    });
    await builder.createCollection('currencyExchangeSettings', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('serviceProvider', { length: 40 })
        .notNull()
        .defaultTo('frankfurter.dev');
      c.string('apiEndpoint', { length: 500 }).nullable();
      c.string('url', { length: 500 }).nullable();
      c.boolean('disabled').notNull().defaultTo(true);
      c.string('accessKey', { length: 500 }).nullable();
      c.string('updatedById', { length: 64 }).nullable();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_currency_exchange_settings' });
    });
    await builder.createCollection('fxFetchRuns', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.date('runDate').notNull();
      c.string('fromCurrency', { length: 8 }).notNull();
      c.string('toCurrency', { length: 8 }).notNull();
      c.string('status', { length: 16 }).notNull().defaultTo('pending');
      c.datetime('claimedUntil').nullable();
      c.string('claimedBy', { length: 64 }).nullable();
      c.text('reason').nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_fx_fetch_runs' });
      c.unique(['runDate', 'fromCurrency', 'toCurrency'], {
        name: 'uq_fx_fetch_runs_day_pair',
      });
      c.index(['status'], { name: 'ix_fx_fetch_runs_status' });
    });
    await builder.createCollection('revaluationRuns', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('frequency', { length: 16 }).notNull();
      c.date('periodEndDate').notNull();
      c.string('status', { length: 16 }).notNull().defaultTo('pending');
      c.string('voucherId', { length: 64 }).nullable();
      c.text('reason').nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_revaluation_runs' });
      c.unique(['frequency', 'periodEndDate'], {
        name: 'uq_revaluation_runs_period',
      });
      c.index(['status'], { name: 'ix_revaluation_runs_status' });
    });

    // ------------------------------------------------------------------------------------------ revaluation
    await builder.createCollection('exchangeRateRevaluationAccounts', (c) => {
      lineBase(c, 'exchange_rate_revaluation_accounts');
      c.string('account', { length: 64 }).nullable();
      c.string('partyType', { length: 16 }).nullable();
      c.string('party', { length: 64 }).nullable();
      c.string('accountCurrency', { length: 8 }).nullable();
      money(c, 'balanceInAccountCurrency');
      money(c, 'currentExchangeRate');
      money(c, 'balanceInBaseCurrency');
      money(c, 'newExchangeRate');
      money(c, 'newBalanceInBaseCurrency');
      money(c, 'gainLoss');
      c.boolean('zeroBalance').notNull().defaultTo(false);
      money(c, 'newBalanceInAccountCurrency');
      c.index(['account', 'documentId'], {
        name: 'ix_exchange_rate_revaluation_accounts_account',
      });
      c.index(['partyType'], { name: 'ix_exchange_rate_revaluation_accounts_party_type' });
    });
    await builder.createCollection('exchangeRateRevaluations', (c) => {
      documentColumns(c);
      c.date('postingDate').nullable();
      money(c, 'gainLossUnbooked');
      money(c, 'gainLossBooked');
      money(c, 'totalGainLoss');
      c.decimal('roundingLossAllowance', { precision: 21, scale: 9 })
        .notNull()
        .defaultTo(0.05);
      c.hasMany('accounts', 'exchangeRateRevaluationAccounts', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.primary('id', { name: 'pk_exchange_rate_revaluations' });
      documentIndexes(c, 'exchange_rate_revaluations');
      c.index(['postingDate'], { name: 'ix_exchange_rate_revaluations_date' });
      c.index(['totalGainLoss'], { name: 'ix_exchange_rate_revaluations_total' });
    });

    // ----------------------------------------------------------------------------------------- bank guarantee
    await builder.createCollection('bankGuarantees', (c) => {
      documentColumns(c);
      c.string('bgType', { length: 16 }).notNull();
      c.string('customer', { length: 64 }).nullable();
      c.string('supplier', { length: 64 }).nullable();
      c.string('project', { length: 64 }).nullable();
      c.decimal('amount', { precision: 21, scale: 9 }).notNull().defaultTo(0);
      c.date('startDate').nullable();
      c.integer('validity').nullable();
      c.date('endDate').nullable();
      c.string('bank', { length: 64 }).nullable();
      c.string('bankAccount', { length: 64 }).nullable();
      c.string('account', { length: 64 }).nullable();
      c.string('bankAccountNo', { length: 64 }).nullable();
      c.string('iban', { length: 64 }).nullable();
      c.string('branchCode', { length: 64 }).nullable();
      c.string('swiftNumber', { length: 64 }).nullable();
      c.text('moreInformation').nullable();
      c.string('bankGuaranteeNumber', { length: 140 }).nullable();
      c.string('nameOfBeneficiary', { length: 140 }).nullable();
      money(c, 'marginMoney');
      money(c, 'charges');
      c.string('fixedDepositNumber', { length: 140 }).nullable();
      c.primary('id', { name: 'pk_bank_guarantees' });
      documentIndexes(c, 'bank_guarantees');
      for (const [field, target] of [
        ['customer', 'customers'],
        ['supplier', 'suppliers'],
        ['project', 'projects'],
        ['bank', 'banks'],
        ['bankAccount', 'bankAccounts'],
        ['account', 'accounts'],
      ] as const)
        c.belongsTo(`${field}Record`, target, {
          foreignKey: field,
          targetKey: 'id',
          constraints: false,
        });
      c.index(['amount'], { name: 'ix_bank_guarantees_amount' });
      c.index(['startDate'], { name: 'ix_bank_guarantees_start_date' });
      c.index(['project'], { name: 'ix_bank_guarantees_project' });
      c.index(['bank'], { name: 'ix_bank_guarantees_bank' });
      c.index(['bankAccount'], { name: 'ix_bank_guarantees_bank_account' });
      c.index(['account'], { name: 'ix_bank_guarantees_account' });
      c.index(['bgType'], { name: 'ix_bank_guarantees_bg_type' });
      c.index(['customer'], { name: 'ix_bank_guarantees_customer' });
      c.index(['supplier'], { name: 'ix_bank_guarantees_supplier' });
      c.index(['endDate'], { name: 'ix_bank_guarantees_end_date' });
      c.index(['bankGuaranteeNumber'], { name: 'ix_bank_guarantees_guarantee_number' });
    });

    // ------------------------------------------------------------------------------------------------ columns
    await builder.alterCollection('companies', (c) => {
      for (const column of [
        'exchangeGainLossAccount',
        'exchangeGainAccount',
        'exchangeLossAccount',
        'unrealizedExchangeGainLossAccount',
      ])
        c.string(column, { length: 64 }).nullable();
      c.string('defaultFinanceBook', { length: 64 }).nullable();
      c.boolean('autoExchangeRateRevaluation').notNull().defaultTo(false);
      c.string('autoErrFrequency', { length: 16 }).nullable();
      c.boolean('submitErrJv').notNull().defaultTo(false);
    });
    await builder.alterCollection('accountSettings', (c) => {
      c.boolean('allowStale').notNull().defaultTo(true);
      c.integer('staleDays').notNull().defaultTo(1);
      c.string('exchangeGainLossPostingDate', { length: 24 })
        .notNull()
        .defaultTo('payment');
      // accounts_settings.json: an invoice may be in another currency than the party account of a party with no entries yet.
      c.boolean('allowMultiCurrencyInvoicesAgainstSinglePartyAccount')
        .notNull()
        .defaultTo(false);
    });
    for (const table of [
      'salesInvoiceItems',
      'purchaseInvoiceItems',
      'journalEntries',
    ])
      await builder.alterCollection(table, (c) => {
        c.string('financeBook', { length: 64 }).nullable();
        // A catalog field of a document type is filterable: it has an index (the lines too) and, on the head, a relation to sort by.
        if (table === 'journalEntries')
          c.belongsTo('financeBookRecord', 'financeBooks', {
            foreignKey: 'financeBook',
            targetKey: 'id',
            constraints: false,
          });
        c.index(['financeBook'], { name: `ix_${snake(table)}_finance_book` });
      });

    // --------------------------------------------------------------------------------------------------- seeds
    const now = new Date();
    for (const [code, name, symbol, onRight, fraction, units, precision] of CURRENCIES)
      await query
        .insertInto('currencies')
        .values({
          id: randomUUID(),
          code: null,
          active: code === 'VND',
          ownerId: null,
          createdById: null,
          updatedById: null,
          searchText: `||${searchable(code)}|${searchable(name)}|`,
          createdAt: now,
          updatedAt: now,
          name: code,
          currencyName: name,
          symbol,
          symbolOnRight: onRight,
          fraction: fraction || null,
          fractionUnits: units,
          smallestFractionValue: null,
          precision,
        })
        .execute();
    await query
      .insertInto('currencyExchangeSettings')
      .values({
        id: 'main',
        serviceProvider: 'frankfurter.dev',
        apiEndpoint: 'https://api.frankfurter.dev/v1/{transaction_date}',
        disabled: true,
        updatedAt: now,
      })
      .execute();
    // The first provider of the list, as `set_parameters_and_result` fills it (currency_exchange_settings.py:55).
    const rows: [string, [string, string][] | string[]][] = [
      [
        'currencyExchangeSettingsDetails',
        [
          ['base', '{from_currency}'],
          ['symbols', '{to_currency}'],
        ],
      ],
      ['currencyExchangeSettingsResults', ['rates', '{to_currency}']],
    ];
    for (const [index, [key, value]] of (
      rows[0][1] as [string, string][]
    ).entries())
      await query
        .insertInto('currencyExchangeSettingsDetails')
        .values({ id: randomUUID(), documentId: 'main', sort: index + 1, key, value })
        .execute();
    for (const [index, key] of (rows[1][1] as string[]).entries())
      await query
        .insertInto('currencyExchangeSettingsResults')
        .values({ id: randomUUID(), documentId: 'main', sort: index + 1, key })
        .execute();

    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    for (const table of ['currencies', 'currency_exchanges', 'finance_books'])
      await knex.raw(
        `CREATE INDEX ix_${table}_name_trgm ON ?? USING gin (lower(??) ${ops})`,
        [table, 'name'],
      );
  },
  async down({ builder }) {
    for (const table of [
      'salesInvoiceItems',
      'purchaseInvoiceItems',
      'journalEntries',
    ])
      await builder.alterCollection(table, (c) => {
        // The relation goes before the column it stands on.
        if (table === 'journalEntries') c.dropFields('financeBookRecord');
        c.dropFields('financeBook');
      });
    await builder.alterCollection('accountSettings', (c) => {
      c.dropFields(
        'allowStale',
        'staleDays',
        'exchangeGainLossPostingDate',
        'allowMultiCurrencyInvoicesAgainstSinglePartyAccount',
      );
    });
    await builder.alterCollection('companies', (c) => {
      c.dropFields(
        'exchangeGainLossAccount',
        'exchangeGainAccount',
        'exchangeLossAccount',
        'unrealizedExchangeGainLossAccount',
        'defaultFinanceBook',
        'autoExchangeRateRevaluation',
        'autoErrFrequency',
        'submitErrJv',
      );
    });
    for (const table of [
      'bankGuarantees',
      'exchangeRateRevaluations',
      'exchangeRateRevaluationAccounts',
      'revaluationRuns',
      'fxFetchRuns',
      'currencyExchangeSettings',
      'currencyExchangeSettingsResults',
      'currencyExchangeSettingsDetails',
      'financeBooks',
      'currencyExchanges',
      'currencies',
    ])
      await builder.dropCollection(table);
  },
});

const snake = (name: string): string => name.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);

export default migration;

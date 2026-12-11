import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Imported goods on the purchase invoice (docs/design/nhap-khau.md, 6.1).
 *
 * - `purchaseInvoices`: the customs declaration (number, date, customs exchange rate), the day the import VAT was paid (the
 *   VAT period of the invoice) and the number of the payment slip. The two columns a list filters on are indexed, the number
 *   with a trigram index on PostgreSQL too.
 * - `purchaseInvoiceItems`: the import taxes of each row, in the company's currency. `importVatRate` null is "not subject to VAT".
 * - `companies`: the six accounts those taxes post to, filled by account number from the chart a company already has.
 *
 * Self-contained: the collections, the columns and the account numbers are written out; `down` drops what `up` made.
 */
const ACCOUNTS = [
  ['importDutyAccount', '3333'],
  ['importExciseAccount', '3332'],
  ['importEnvironmentTaxAccount', '33381'],
  ['importVatAccount', '33312'],
  ['importVatDeductibleAccount', '1331'],
  ['importVatAssetAccount', '1332'],
] as const;

const AMOUNTS = [
  'customsValue',
  'importDutyAmount',
  'exciseAmount',
  'environmentTaxAmount',
  'importVatAmount',
] as const;

const RATES = ['importDutyRate', 'exciseRate', 'importVatRate'] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612111200_import_purchase',
  async up({ builder, query, connection }) {
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.string('customsDeclarationNo', { length: 32 }).nullable();
      c.date('customsDeclarationDate').nullable();
      c.decimal('customsExchangeRate', { precision: 21, scale: 9 }).nullable();
      c.date('importVatPaidDate').nullable();
      c.string('importTaxReceiptNo', { length: 64 }).nullable();
      c.index(['importVatPaidDate'], {
        name: 'ix_purchase_invoices_import_vat_paid_date',
      });
      c.index(['customsDeclarationNo'], {
        name: 'ix_purchase_invoices_customs_declaration_no',
      });
    });
    await builder.alterCollection('purchaseInvoiceItems', (c) => {
      for (const name of AMOUNTS)
        c.decimal(name, { precision: 21, scale: 9 }).nullable();
      for (const name of RATES)
        c.decimal(name, { precision: 9, scale: 4 }).nullable();
      c.boolean('importVatDeductible').notNull().defaultTo(true);
    });
    await builder.alterCollection('companies', (c) => {
      for (const [column] of ACCOUNTS)
        c.string(column, { length: 64 }).nullable();
    });
    for (const [column, number] of ACCOUNTS) {
      const account = await query
        .selectFrom('accounts')
        .select(['id'])
        .where('accountNumber', '=', number)
        .where('isGroup', '=', false)
        .executeTakeFirst<{ id: string }>();
      if (account)
        await query
          .updateTable('companies')
          .set({ [column]: account.id })
          .where('id', '=', 'main')
          .execute();
    }

    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    await knex.raw(
      `CREATE INDEX ix_purchase_invoices_customs_declaration_no_trgm ON ?? USING gin (lower(??) ${ops})`,
      ['purchase_invoices', 'customs_declaration_no'],
    );
  },
  async down({ builder, connection }) {
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      await knex.raw(
        'DROP INDEX IF EXISTS ix_purchase_invoices_customs_declaration_no_trgm',
      );
    }
    await builder.alterCollection('companies', (c) => {
      c.dropFields(...ACCOUNTS.map(([column]) => column));
    });
    await builder.alterCollection('purchaseInvoiceItems', (c) => {
      c.dropFields(...AMOUNTS, ...RATES, 'importVatDeductible');
    });
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.dropIndex('ix_purchase_invoices_import_vat_paid_date');
      c.dropIndex('ix_purchase_invoices_customs_declaration_no');
    });
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.dropFields(
        'customsDeclarationNo',
        'customsDeclarationDate',
        'customsExchangeRate',
        'importVatPaidDate',
        'importTaxReceiptNo',
      );
    });
  },
});

export default migration;

import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Bán hàng dot 0 (docs/design/ban-hang-fields/dot-0-nen.md 2, 4, 5): the Selling Settings of ERPNext that the chain reads, the
 * columns the sales invoice keeps for its electronic invoice and its way of writing tax, and the credit limit row's bypass box.
 * Defaults are ERPNext's: nothing required, no allowance. Self-contained; `down` drops exactly these columns.
 */
const SETTINGS = [
  'soRequired',
  'dnRequired',
  'skipDeliveryNoteForServiceItems',
  'maintainSameRate',
  'maintainSameRateAction',
  'overrideRateRole',
  'allowMultipleItems',
  'allowAgainstMultiplePo',
  'validateSellingPrice',
  'allowOrderFromExpiredQuotation',
  'overDeliveryAllowance',
  'overBillingAllowance',
  'overDeliveryRole',
  'allowNegativeRates',
  'fallbackToDefaultPriceList',
  'hideTaxId',
] as const;

const EINVOICE = [
  'einvoiceStatus',
  'einvoiceKind',
  'einvoiceTemplateCode',
  'einvoiceSeries',
  'einvoiceNumber',
  'einvoiceTaxCode',
  'einvoiceIssuedAt',
  'einvoiceSignedAt',
  'einvoiceProvider',
  'taxMode',
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612240100_sales_core_settings',

  async up({ builder, query }) {
    await builder.alterCollection('sellingSettings', (c) => {
      c.boolean('soRequired').notNull().defaultTo(false);
      c.boolean('dnRequired').notNull().defaultTo(false);
      c.boolean('skipDeliveryNoteForServiceItems').notNull().defaultTo(false);
      c.boolean('maintainSameRate').notNull().defaultTo(false);
      c.string('maintainSameRateAction', { length: 16 })
        .notNull()
        .defaultTo('block');
      c.string('overrideRateRole', { length: 64 }).nullable();
      c.boolean('allowMultipleItems').notNull().defaultTo(false);
      c.boolean('allowAgainstMultiplePo').notNull().defaultTo(false);
      c.boolean('validateSellingPrice').notNull().defaultTo(false);
      c.boolean('allowOrderFromExpiredQuotation').notNull().defaultTo(false);
      c.decimal('overDeliveryAllowance', { precision: 9, scale: 4 })
        .notNull()
        .defaultTo(0);
      c.decimal('overBillingAllowance', { precision: 9, scale: 4 })
        .notNull()
        .defaultTo(0);
      c.string('overDeliveryRole', { length: 64 }).nullable();
      c.boolean('allowNegativeRates').notNull().defaultTo(false);
      c.boolean('fallbackToDefaultPriceList').notNull().defaultTo(false);
      c.boolean('hideTaxId').notNull().defaultTo(false);
    });

    await builder.alterCollection('customerCreditLimits', (c) => {
      c.boolean('bypassCreditLimitCheck').notNull().defaultTo(false);
    });

    await builder.alterCollection('salesInvoices', (c) => {
      c.string('einvoiceStatus', { length: 16 }).notNull().defaultTo('none');
      c.string('einvoiceKind', { length: 16 }).nullable();
      c.string('einvoiceTemplateCode', { length: 20 }).nullable();
      c.string('einvoiceSeries', { length: 20 }).nullable();
      c.string('einvoiceNumber', { length: 20 }).nullable();
      c.string('einvoiceTaxCode', { length: 64 }).nullable();
      c.datetimeTz('einvoiceIssuedAt').nullable();
      c.datetimeTz('einvoiceSignedAt').nullable();
      c.string('einvoiceProvider', { length: 64 }).nullable();
      // The way tax is written, taken from the company's VAT method when the invoice is made (`direct` is `plain`).
      c.string('taxMode', { length: 8 }).nullable();
      c.unique(
        ['einvoiceTemplateCode', 'einvoiceSeries', 'einvoiceNumber'],
        { name: 'uq_sales_invoices_einvoice_number' },
      );
    });
    // The invoices that exist keep the way the company writes tax now.
    const company = await query
      .selectFrom('companies')
      .select(['vatMethod'])
      .where('id', '=', 'main')
      .executeTakeFirst<{ vatMethod: string | null }>();
    await query
      .updateTable('salesInvoices')
      .set({ taxMode: company?.vatMethod === 'direct' ? 'plain' : 'vat' })
      .allowAllRows()
      .execute();
  },

  async down({ builder }) {
    // The index goes in its own change: on SQLite one that also drops columns rebuilds the table first.
    await builder.alterCollection('salesInvoices', (c) => {
      c.dropConstraint('uq_sales_invoices_einvoice_number');
    });
    await builder.alterCollection('salesInvoices', (c) => {
      c.dropFields(...EINVOICE);
    });
    await builder.alterCollection('customerCreditLimits', (c) => {
      c.dropFields('bypassCreditLimitCheck');
    });
    await builder.alterCollection('sellingSettings', (c) => {
      c.dropFields(...SETTINGS);
    });
  },
});

export default migration;

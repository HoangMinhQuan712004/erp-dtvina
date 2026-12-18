import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * What the lists and records of Yêu cầu báo giá and Báo giá nhà cung cấp read through, beyond the columns of
 * 202612190200: the relations to the catalogs and to the lines, an index for each column that names a catalog, and on
 * PostgreSQL the trigram indexes of the search and scope columns. Self-contained.
 */

/** collection → [column, index name]. */
const INDEXES: Readonly<Record<string, readonly (readonly [string, string])[]>> = {
  requestForQuotations: [
    ['deliveryWarehouse', 'ix_rfqs_warehouse'],
    ['tcName', 'ix_rfqs_terms'],
  ],
  requestForQuotationItems: [
    ['uom', 'ix_rfq_items_uom'],
    ['warehouse', 'ix_rfq_items_warehouse'],
  ],
  requestForQuotationSuppliers: [['supplier', 'ix_rfq_suppliers_supplier']],
  supplierQuotations: [
    ['paymentTermsTemplate', 'ix_sqs_payment_terms'],
    ['taxCategory', 'ix_sqs_tax_category'],
    ['taxesAndCharges', 'ix_sqs_taxes'],
    ['tcName', 'ix_sqs_terms'],
    ['currency', 'ix_sqs_currency'],
    ['grandTotal', 'ix_sqs_grand_total'],
    ['validTill', 'ix_sqs_valid_till'],
  ],
  supplierQuotationItems: [
    ['uom', 'ix_sq_items_uom'],
    ['itemTaxTemplate', 'ix_sq_items_tax_template'],
  ],
  supplierQuotationTaxes: [
    ['accountHead', 'ix_sq_taxes_account'],
    ['costCenter', 'ix_sq_taxes_cost_center'],
  ],
};
/** collection → [relation, target, column], a relation named `<column>Record`. */
const BELONGS: Readonly<Record<string, readonly (readonly [string, string])[]>> =
  {
    requestForQuotations: [
      ['deliveryWarehouse', 'warehouses'],
      ['tcName', 'termsAndConditions'],
    ],
    supplierQuotations: [
      ['supplier', 'suppliers'],
      ['paymentTermsTemplate', 'paymentTermsTemplates'],
      ['taxCategory', 'taxCategories'],
      ['taxesAndCharges', 'purchaseTaxesAndChargesTemplates'],
      ['tcName', 'termsAndConditions'],
    ],
  };
/** collection → [relation, the table of its lines]. */
const LINES: Readonly<Record<string, readonly (readonly [string, string])[]>> = {
  requestForQuotations: [
    ['items', 'requestForQuotationItems'],
    ['suppliers', 'requestForQuotationSuppliers'],
  ],
  supplierQuotations: [
    ['items', 'supplierQuotationItems'],
    ['taxes', 'supplierQuotationTaxes'],
  ],
};
const TABLES = ['request_for_quotations', 'supplier_quotations'] as const;
const TRIGRAMS = [
  'scope_users',
  'scope_units',
  'viewer_users',
  'approver_users',
  'work_units',
  'search_text',
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612190210_quotation_relations',
  async up({ builder, connection }) {
    for (const [collection, lines] of Object.entries(LINES))
      await builder.alterCollection(collection, (c) => {
        for (const [field, target] of BELONGS[collection] ?? [])
          c.belongsTo(`${field}Record`, target, {
            foreignKey: field,
            targetKey: 'id',
            constraints: false,
          });
        for (const [name, table] of lines)
          c.hasMany(name, table, {
            foreignKey: 'documentId',
            sourceKey: 'id',
            constraints: false,
          });
      });
    for (const [collection, indexes] of Object.entries(INDEXES))
      await builder.alterCollection(collection, (c) => {
        for (const [column, name] of indexes) c.index([column], { name });
      });
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
      const found = await knex.raw<{ rows: { schema: string }[] }>(
        "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
      );
      const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
      for (const table of TABLES)
        for (const column of TRIGRAMS)
          await knex.raw(
            `CREATE INDEX IF NOT EXISTS ix_${table}_${column} ON ?? USING gin (?? ${ops})`,
            [table, column],
          );
    }
  },
  async down({ builder, connection }) {
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      for (const table of TABLES)
        for (const column of TRIGRAMS)
          await knex.raw(`DROP INDEX IF EXISTS ix_${table}_${column}`);
    }
    for (const [collection, indexes] of Object.entries(INDEXES))
      await builder.alterCollection(collection, (c) => {
        for (const [, name] of indexes) c.dropIndex(name);
      });
    for (const [collection, lines] of Object.entries(LINES))
      await builder.alterCollection(collection, (c) => {
        c.dropFields(
          ...(BELONGS[collection] ?? []).map(([field]) => `${field}Record`),
          ...lines.map(([name]) => name),
        );
      });
  },
});

export default migration;

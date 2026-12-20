import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * The indexes and relations the list rules ask for (`tests/server/documents-indexes.test.ts`) that the Bán hàng migrations
 * (202612240110 shells, 202612240200 quotations and orders) left out: each filterable column of Báo giá, Đơn bán hàng, Phiếu giao
 * hàng and Hoá đơn bán hàng has an index that leads with it, each catalog column has its `…Record` relation (the list sorts a
 * catalog column by the named record's code through it), each head has the relations to its line tables, and on PostgreSQL a
 * text column searched with "contains" has a trigram index on `lower(column)`.
 *
 * A relation to a catalog makes the index of its key (`idx_<table>_<column>`), so those columns have no plain index of their own here.
 *
 * Self-contained: spells out each index and relation; `down` is the reverse. None of these exists before it.
 */

/** [collection, index name, column] of the plain indexes of columns that name no catalog. */
const PLAIN = [
  ['quotations', 'ix_quotations_currency', 'currency'],
  ['quotations', 'ix_quotations_apply_discount_on', 'applyDiscountOn'],
  ['quotations', 'ix_quotations_is_lost', 'isLost'],
  ['quotations', 'ix_quotations_is_expired', 'isExpired'],
  ['salesOrders', 'ix_sales_orders_currency', 'currency'],
  ['salesOrders', 'ix_sales_orders_apply_discount_on', 'applyDiscountOn'],
  ['salesOrders', 'ix_sales_orders_skip_delivery_note', 'skipDeliveryNote'],
  ['salesInvoices', 'ix_sales_invoices_einvoice_status', 'einvoiceStatus'],
  ['salesInvoices', 'ix_sales_invoices_tax_mode', 'taxMode'],
  ['quotationItems', 'ix_quotation_items_warehouse', 'warehouse'],
  ['quotationItems', 'ix_quotation_items_uom', 'uom'],
  ['quotationItems', 'ix_quotation_items_item_tax_template', 'itemTaxTemplate'],
  ['salesOrderItems', 'ix_sales_order_items_uom', 'uom'],
  ['salesOrderItems', 'ix_sales_order_items_item_tax_template', 'itemTaxTemplate'],
  ['quotationTaxes', 'ix_quotation_taxes_charge_type', 'chargeType'],
  ['quotationTaxes', 'ix_quotation_taxes_account_head', 'accountHead'],
  ['quotationTaxes', 'ix_quotation_taxes_cost_center', 'costCenter'],
  ['salesOrderTaxes', 'ix_sales_order_taxes_charge_type', 'chargeType'],
  ['salesOrderTaxes', 'ix_sales_order_taxes_account_head', 'accountHead'],
  ['salesOrderTaxes', 'ix_sales_order_taxes_cost_center', 'costCenter'],
  ['quotationPaymentSchedules', 'ix_quotation_payment_schedules_payment_term', 'paymentTerm'],
  ['quotationPaymentSchedules', 'ix_quotation_payment_schedules_due_date', 'dueDate'],
  ['quotationPaymentSchedules', 'ix_quotation_payment_schedules_mode_of_payment', 'modeOfPayment'],
  ['quotationPaymentSchedules', 'ix_quotation_payment_schedules_discount_type', 'discountType'],
  ['quotationPaymentSchedules', 'ix_quotation_payment_schedules_due_date_based_on', 'dueDateBasedOn'],
  ['quotationPaymentSchedules', 'ix_quotation_payment_schedules_discount_validity_based_on', 'discountValidityBasedOn'],
  ['salesOrderPaymentSchedules', 'ix_sales_order_payment_schedules_payment_term', 'paymentTerm'],
  ['salesOrderPaymentSchedules', 'ix_sales_order_payment_schedules_due_date', 'dueDate'],
  ['salesOrderPaymentSchedules', 'ix_sales_order_payment_schedules_mode_of_payment', 'modeOfPayment'],
  ['salesOrderPaymentSchedules', 'ix_sales_order_payment_schedules_discount_type', 'discountType'],
  ['salesOrderPaymentSchedules', 'ix_sales_order_payment_schedules_due_date_based_on', 'dueDateBasedOn'],
  ['salesOrderPaymentSchedules', 'ix_sales_order_payment_schedules_discount_validity_based_on', 'discountValidityBasedOn'],
] as const;

/** [collection, column, target collection] of the relations named `<column>Record`. */
const BELONGS = [
  ['quotations', 'customer', 'customers'],
  ['quotations', 'sellingPriceList', 'priceLists'],
  ['quotations', 'taxCategory', 'taxCategories'],
  ['quotations', 'taxesAndCharges', 'salesTaxesAndChargesTemplates'],
  ['quotations', 'paymentTermsTemplate', 'paymentTermsTemplates'],
  ['quotations', 'tcName', 'termsAndConditions'],
  ['salesOrders', 'customer', 'customers'],
  ['salesOrders', 'sellingPriceList', 'priceLists'],
  ['salesOrders', 'taxCategory', 'taxCategories'],
  ['salesOrders', 'taxesAndCharges', 'salesTaxesAndChargesTemplates'],
  ['salesOrders', 'paymentTermsTemplate', 'paymentTermsTemplates'],
  ['salesOrders', 'tcName', 'termsAndConditions'],
  ['salesOrders', 'setWarehouse', 'warehouses'],
  ['deliveryNotes', 'customer', 'customers'],
] as const;

/** [collection, relation, line collection]: the line tables keep the head's id in `documentId`. */
const LINES = [
  ['quotations', 'items', 'quotationItems'],
  ['quotations', 'taxes', 'quotationTaxes'],
  ['quotations', 'paymentSchedule', 'quotationPaymentSchedules'],
  ['quotations', 'itemWiseTaxDetails', 'quotationItemTaxDetails'],
  ['quotations', 'lostReasons', 'quotationLostReasons'],
  ['salesOrders', 'items', 'salesOrderItems'],
  ['salesOrders', 'taxes', 'salesOrderTaxes'],
  ['salesOrders', 'paymentSchedule', 'salesOrderPaymentSchedules'],
  ['salesOrders', 'itemWiseTaxDetails', 'salesOrderItemTaxDetails'],
] as const;

/** [index name, table, column] of the PostgreSQL trigram indexes of the text columns. */
const TRIGRAM = [
  ['ix_quotations_currency_trgm', 'quotations', 'currency'],
  ['ix_quotations_apply_discount_on_trgm', 'quotations', 'apply_discount_on'],
  ['ix_sales_orders_currency_trgm', 'sales_orders', 'currency'],
  ['ix_sales_orders_apply_discount_on_trgm', 'sales_orders', 'apply_discount_on'],
  ['ix_sales_invoices_einvoice_status_trgm', 'sales_invoices', 'einvoice_status'],
  ['ix_sales_invoices_tax_mode_trgm', 'sales_invoices', 'tax_mode'],
  ['ix_quotation_taxes_charge_type_trgm', 'quotation_taxes', 'charge_type'],
  ['ix_sales_order_taxes_charge_type_trgm', 'sales_order_taxes', 'charge_type'],
  ['ix_quotation_payment_schedules_discount_type_trgm', 'quotation_payment_schedules', 'discount_type'],
  ['ix_quotation_payment_schedules_due_date_based_on_trgm', 'quotation_payment_schedules', 'due_date_based_on'],
  ['ix_quotation_pay_sched_discount_validity_trgm', 'quotation_payment_schedules', 'discount_validity_based_on'],
  ['ix_sales_order_payment_schedules_discount_type_trgm', 'sales_order_payment_schedules', 'discount_type'],
  ['ix_sales_order_payment_schedules_due_date_based_on_trgm', 'sales_order_payment_schedules', 'due_date_based_on'],
  ['ix_so_pay_sched_discount_validity_trgm', 'sales_order_payment_schedules', 'discount_validity_based_on'],
] as const;

/** The tables whose search column `search_text` "contains" is searched on PostgreSQL. */
const SEARCH = ['quotations', 'sales_orders', 'delivery_notes'] as const;

const tableOf: Record<string, string> = {
  quotations: 'quotations',
  salesOrders: 'sales_orders',
  deliveryNotes: 'delivery_notes',
};
const snake = (name: string): string =>
  name.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);

const migration: MigrationDefinition = defineMigration({
  name: '202612250510_sales_index_gaps',
  async up({ builder, connection }) {
    for (const [collection, column, target] of BELONGS) {
      await builder.alterCollection(collection, (c: CollectionDefinitionBuilder) => {
        c.belongsTo(`${column}Record`, target, {
          foreignKey: column,
          targetKey: 'id',
          constraints: false,
        });
      });
    }
    for (const [collection, name, target] of LINES) {
      await builder.alterCollection(collection, (c: CollectionDefinitionBuilder) => {
        c.hasMany(name, target, {
          foreignKey: 'documentId',
          sourceKey: 'id',
          constraints: false,
        });
      });
    }
    for (const [collection, name, column] of PLAIN) {
      await builder.alterCollection(collection, (c: CollectionDefinitionBuilder) => {
        c.index([column], { name });
      });
    }
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
      const found = await knex.raw<{ rows: { schema: string }[] }>(
        "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
      );
      const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
      for (const [name, table, column] of TRIGRAM)
        await knex.raw(
          `CREATE INDEX IF NOT EXISTS ${name} ON ${table} USING gin (lower(${column}) ${ops})`,
        );
      // `search_text` is stored in lower case already.
      for (const table of SEARCH)
        await knex.raw(
          `CREATE INDEX IF NOT EXISTS ix_${table}_search_text ON ${table} USING gin (search_text ${ops})`,
        );
    }
  },
  async down({ builder, connection }) {
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      for (const table of SEARCH) await knex.raw(`DROP INDEX IF EXISTS ix_${table}_search_text`);
      for (const [name] of [...TRIGRAM].reverse())
        await knex.raw(`DROP INDEX IF EXISTS ${name}`);
    }
    for (const [collection, name] of [...PLAIN].reverse()) {
      await builder.alterCollection(collection, (c) => {
        c.dropIndex(name);
      });
    }
    for (const [collection, name] of [...LINES].reverse()) {
      await builder.alterCollection(collection, (c) => {
        c.dropFields(name);
      });
    }
    for (const [collection, column] of [...BELONGS].reverse()) {
      await builder.alterCollection(collection, (c) => {
        c.dropFields(`${column}Record`);
      });
      // The relation made the index of its key; it goes with it, or the next `up` finds it there.
      await builder.alterCollection(collection, (c) => {
        c.dropIndex(`idx_${tableOf[collection]}_${snake(column)}`);
      });
    }
  },
});

export default migration;

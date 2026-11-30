import { catalog, choice, field, link } from '../catalogs/types.js';
import type {
  DocumentFieldDefinition,
  DocumentType,
} from '../documents/registry.js';
import { defineDocumentType } from '../documents/registry.js';
import { ACCOUNTING_SUBSYSTEM } from './types.js';

/**
 * The declarations of the tax part of B12 (docs/design/accounting-fields/gd2-so-ky-chieu.md 4.1 and 4.2; the tables are
 * `database/main/migrations/202611291300_accounting_tax_rules.ts`, the rules `tax-rules.ts`):
 *
 * - `taxCategory`: `title` is the record's `name`, `disabled` is `active` the other way round.
 * - `taxRule`: the 13 fields marked 2. `use_for_shopping_cart`, the ten billing and shipping address fields and `company` are not
 *   made (no cart, no Address doctype, one company); `name` is a label the rule makes (ERPNext names a rule by its number, which is
 *   the record's `code` here).
 * - {@link taxCategoryField}: the cell of the two invoices; the customers and suppliers take it as a field of their own type.
 */

export const TAX_CATEGORY_TYPE = 'taxCategory';
export const TAX_RULE_TYPE = 'taxRule';
export const TAX_TYPES = ['sales', 'purchase'] as const;
export type TaxType = (typeof TAX_TYPES)[number];

/** The cell `taxCategory` of a voucher (a sales or purchase invoice): the id of a tax category. */
export function taxCategoryField(): Record<string, DocumentFieldDefinition> {
  return { taxCategory: link(TAX_CATEGORY_TYPE) };
}

const taxCategory = catalog(
  TAX_CATEGORY_TYPE,
  'taxCategories',
  ACCOUNTING_SUBSYSTEM,
  null,
);

const base = catalog(
  TAX_RULE_TYPE,
  'taxRules',
  ACCOUNTING_SUBSYSTEM,
  'LT',
  {
    taxType: choice('taxType', TAX_TYPES, { default: 'sales' }),
    salesTaxTemplate: link('salesTaxesAndChargesTemplate', {
      key: 'salesTaxTemplate',
    }),
    purchaseTaxTemplate: link('purchaseTaxesAndChargesTemplate', {
      key: 'purchaseTaxTemplate',
    }),
    // The sales, purchasing and stock catalogs register after the accounting ones.
    customer: link('customer', { late: true }),
    supplier: link('supplier', { late: true }),
    item: link('item', { late: true }),
    taxCategory: link(TAX_CATEGORY_TYPE),
    customerGroup: link('customerGroup', { late: true }),
    supplierGroup: link('supplierGroup', { late: true }),
    itemGroup: link('itemGroup', { late: true }),
    fromDate: field('fromDate', { type: 'date', filterable: true }),
    toDate: field('toDate', { type: 'date', filterable: true }),
    priority: field('priority', {
      type: 'integer',
      min: 0,
      max: 1_000_000,
      filterable: true,
    }),
  },
);

/** The rule's name is made by the rule (`taxRuleRules`), so a client need not send one. */
const taxRule = {
  ...base,
  fields: {
    ...base.fields,
    name: field('name', {
      type: 'string',
      searchable: true,
      filterable: true,
    }),
  },
};

/** The category is registered before the templates that name it (late) and the rule after them; see `providers/accounting.ts`. */
export const TAX_CATEGORY_DECLARED: DocumentType = defineDocumentType(taxCategory);
export const TAX_RULE_DECLARED: DocumentType = defineDocumentType(taxRule);

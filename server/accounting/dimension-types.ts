import { catalog, choice, field, link } from '../catalogs/types.js';
import type {
  DocumentFieldDefinition,
  DocumentType,
  DocumentTypeDefinition,
} from '../documents/registry.js';
import { defineDocumentType } from '../documents/registry.js';
import { ACCOUNTING_SUBSYSTEM } from './types.js';

/**
 * The declarations of B11 (docs/design/accounting-fields/gd2-so-ky-chieu.md 2 and 3; their tables are
 * `database/main/migrations/202611291200_accounting_dimensions.ts`; the rules are `dimension-rules.ts` and
 * `cost-center-allocation.ts`):
 *
 * - `project`: the identity fields of ERPNext's Project that the accounts use (`project_name` is the record's `name`, `is_active`
 *   is `active`), none of the project module. Every `project` cell of every voucher is a link to it (decision 4).
 * - `accountingDimension` and its `defaults` (accounting_dimension.json, accounting_dimension_detail.json).
 * - `accountingDimensionFilter` with its `accounts` and `dimensions` (accounting_dimension_filter.json, applicable_on_account.json,
 *   allowed_dimension.json).
 * - `costCenterAllocation` (cost_center_allocation.json), a document: it is approved to take effect and cancelled to stop.
 * - {@link dimensionFields}: the six cells every voucher table carries.
 */

export const PROJECT_TYPE = 'project';
export const DIMENSION_TYPE = 'accountingDimension';
export const FILTER_TYPE = 'accountingDimensionFilter';
export const ALLOCATION_TYPE = 'costCenterAllocation';
export const ALLOCATION_COLLECTION = 'costCenterAllocations';
export const ALLOCATION_LINES = 'allocationPercentages';
export const ALLOCATION_LINES_COLLECTION = 'costCenterAllocationPercentages';

/** project.json `status`. */
export const PROJECT_STATUSES = [
  'open',
  'onHold',
  'completed',
  'cancelled',
] as const;
/** project.json `priority`. */
export const PROJECT_PRIORITIES = ['low', 'medium', 'high'] as const;
/** accounting_dimension_filter.json `allow_or_restrict`. */
export const ALLOW_OR_RESTRICT = ['allow', 'restrict'] as const;

const T = 'accounting.dimension';

/** A cell of a voucher: its title is `accounting.dimension.fields.<name>`. */
const cell = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({ ...definition, title: `${T}.fields.${name}` });

/**
 * `dimension1` to `dimension5` and `project` of a voucher table: the head and each line table of both invoices, the payment entry,
 * its deductions and advance taxes, and the lines of a journal entry. Not in the field tables the client counts (`SALES_HEADER_FIELDS`
 * and the like): a screen shows these cells by the dimensions in use (`GET /api/accounting/dimensions`), not by a fixed list.
 *
 * A dimension cell holds the id of a record of the catalog its dimension names; which catalog depends on the dimension in the slot,
 * so it is a string here and the check that it is a record of that catalog is {@link ../dimension-rules.ts}.
 */
export function dimensionFields(): DocumentTypeDefinition['fields'] {
  return {
    dimension1: cell('dimension1', { type: 'string', maxLength: 140 }),
    dimension2: cell('dimension2', { type: 'string', maxLength: 140 }),
    dimension3: cell('dimension3', { type: 'string', maxLength: 140 }),
    dimension4: cell('dimension4', { type: 'string', maxLength: 140 }),
    dimension5: cell('dimension5', { type: 'string', maxLength: 140 }),
    project: cell('project', { type: 'catalog', catalog: PROJECT_TYPE }),
  };
}

/** project.json (the fields the accounts use). `name` is `project_name`. */
const project = catalog(PROJECT_TYPE, 'projects', ACCOUNTING_SUBSYSTEM, 'DA', {
  status: choice('status', PROJECT_STATUSES, {
    default: 'open',
    required: false,
  }),
  // project.json `priority` (Low, Medium, High; default Medium) and `estimated_costing`.
  priority: {
    ...choice('priority', PROJECT_PRIORITIES, {
      default: 'medium',
      required: false,
    }),
    filterable: false,
  },
  estimatedCosting: field('estimatedCosting', {
    type: 'decimal',
    digits: [21, 9],
  }),
  expectedStartDate: field('expectedStartDate', {
    type: 'date',
    filterable: true,
  }),
  expectedEndDate: field('expectedEndDate', {
    type: 'date',
    filterable: true,
  }),
  // The sales and purchasing catalogs register after the accounting ones.
  customer: link('customer', { late: true }),
  costCenter: link('costCenter', { pickWhere: { isGroup: false } }),
  notes: field('notes', { type: 'text', maxLength: 5000 }),
});

/**
 * accounting_dimension.json: `label` is the record's `name`, `disabled` is `active` the other way round, `slot` is erp2's (the
 * column the dimension writes; the server gives the first free one, 2.6 item 1) and `document_type` is the catalog.
 */
const accountingDimension = catalog(
  DIMENSION_TYPE,
  'accountingDimensions',
  ACCOUNTING_SUBSYSTEM,
  'CKT',
  {
    slot: field('slot', { type: 'integer', min: 1, max: 5, filterable: true }),
    documentType: field('documentType', {
      type: 'string',
      maxLength: 64,
      required: true,
      filterable: true,
    }),
  },
  [
    {
      key: 'defaults',
      collection: 'accountingDimensionDefaults',
      title: 'catalogs.lines.dimensionDefaults',
      fields: {
        defaultDimension: field('defaultDimension', {
          type: 'string',
          maxLength: 140,
        }),
        mandatoryForBs: field('mandatoryForBs', {
          type: 'boolean',
          default: false,
        }),
        mandatoryForPl: field('mandatoryForPl', {
          type: 'boolean',
          default: false,
        }),
        automaticallyPostBalancingAccountingEntry: field(
          'automaticallyPostBalancingAccountingEntry',
          { type: 'boolean', default: false },
        ),
        // accounting_dimension.js:25-36: a ledger account of the company, under assets or liabilities.
        offsettingAccount: link('account', {
          key: 'offsettingAccount',
          pickWhere: { isGroup: false, rootType: ['asset', 'liability'] },
        }),
      },
    },
  ],
);

/**
 * accounting_dimension_filter.json. `accountingDimension` is `costCenter`, `project` or the `documentType` of a dimension;
 * `fieldname` is the ledger column that names (set by the rule, 2.3).
 */
const accountingDimensionFilter = catalog(
  FILTER_TYPE,
  'accountingDimensionFilters',
  ACCOUNTING_SUBSYSTEM,
  'LCK',
  {
    accountingDimension: field('accountingDimension', {
      type: 'string',
      maxLength: 64,
      required: true,
      filterable: true,
    }),
    fieldname: field('fieldname', { type: 'string', maxLength: 64 }),
    allowOrRestrict: choice('allowOrRestrict', ALLOW_OR_RESTRICT, {
      default: 'allow',
      required: false,
    }),
    applyRestrictionOnValues: field('applyRestrictionOnValues', {
      type: 'boolean',
      default: true,
    }),
  },
  [
    {
      key: 'accounts',
      collection: 'accountingDimensionFilterAccounts',
      title: 'catalogs.lines.dimensionFilterAccounts',
      fields: {
        // Its own label key: `catalogs.fields.account` is the receivable or payable account of a customer.
        account: link('account', { key: 'filterAccount', required: true }),
        isMandatory: field('isMandatory', { type: 'boolean', default: false }),
      },
    },
    {
      key: 'dimensions',
      collection: 'accountingDimensionFilterValues',
      title: 'catalogs.lines.dimensionFilterValues',
      fields: {
        dimensionValue: field('dimensionValue', {
          type: 'string',
          maxLength: 140,
          required: true,
        }),
      },
    },
  ],
);

/** In dependency order: the project names a cost centre, the dimension and its filter name accounts (registered before). */
export const DIMENSION_TYPES: readonly DocumentType[] = [
  project,
  accountingDimension,
  accountingDimensionFilter,
].map(defineDocumentType);

const A = 'accounting.costCenterAllocation';
const allocationField = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({ ...definition, title: `${A}.fields.${name}` });

/**
 * cost_center_allocation.json: a document approved to take effect. `company` is not a column (one company) and `amended_from` is
 * Frappe's own. Naming: ERPNext `CC-ALLOC-.#####`.
 */
export function createCostCenterAllocationType(): DocumentType {
  const definition: DocumentTypeDefinition = {
    key: ALLOCATION_TYPE,
    collection: ALLOCATION_COLLECTION,
    kind: 'document',
    title: `${A}.title`,
    subsystem: ACCOUNTING_SUBSYSTEM,
    numbering: { pattern: 'PBBP-{#####}', reset: 'never' },
    fields: {
      mainCostCenter: allocationField('mainCostCenter', {
        type: 'catalog',
        catalog: 'costCenter',
        required: true,
        filterable: true,
        pickWhere: { isGroup: false },
      }),
      validFrom: allocationField('validFrom', {
        type: 'date',
        required: true,
        filterable: true,
      }),
    },
    lines: [
      {
        key: ALLOCATION_LINES,
        collection: ALLOCATION_LINES_COLLECTION,
        title: `${A}.lines.allocationPercentages`,
        fields: {
          costCenter: allocationField('costCenter', {
            type: 'catalog',
            catalog: 'costCenter',
            required: true,
            pickWhere: { isGroup: false },
          }),
          percentage: allocationField('percentage', {
            type: 'decimal',
            digits: [21, 9],
            required: true,
          }),
        },
      },
    ],
  };
  return defineDocumentType(definition);
}

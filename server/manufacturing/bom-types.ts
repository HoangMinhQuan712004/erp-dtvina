import {
  defineDocumentType,
  type DocumentFieldDefinition,
  type DocumentFieldGroup,
  type DocumentTypeDefinition,
  type DocumentType,
} from '../documents/registry.js';
import { flag as isOn } from '../accounting/records.js';
import { bomAfterApproval, bomStep } from './bom-approval.js';
import { MANUFACTURING_SUBSYSTEM } from './subsystem.js';

/**
 * Định mức nguyên vật liệu (docs/design/san-xuat-fields/dot-1-bom.md). Its tables are `boms` (the shell of dot 0 and the columns of
 * `202612250300_manufacturing_bom`), `bomItems` and `bomOperations`; a change to a field here needs a new migration. It posts
 * nothing. The rules are `bom.ts`; the registering is `providers/manufacturing.ts`.
 *
 * The statuses are the approval part every document has: Nháp, Đang duyệt, Bị trả lại, Đã duyệt, Đã huỷ. An approved BOM is locked
 * (ERPNext `docstatus 1`); `isActive` and `isDefault` are what ERPNext lets change after submit (`allow_on_submit`), so "Đang dùng"
 * and "Ngừng dùng" are an approved BOM with `isActive` on or off, not statuses of their own (a BOM never moves on after approval:
 * work orders use it, and none is made from it).
 */
export const BOM = 'bom';

/** The one information group of the money of Sản xuất: sensitive (⚠ on the role page), hidden from a role that does not grant it. */
export function manufacturingPriceGroup(
  fields: readonly string[],
  lines?: Readonly<Record<string, readonly string[]>>,
): DocumentFieldGroup {
  return {
    key: 'cost',
    title: 'docs.groups.cost',
    highRisk: true,
    fields,
    ...(lines ? { lines } : {}),
  };
}
export const BOM_COLLECTION = 'boms';
export const BOM_ITEMS_COLLECTION = 'bomItems';
export const BOM_OPERATIONS_COLLECTION = 'bomOperations';

const MONEY = [21, 9] as const;

const f = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({
  ...definition,
  title: `manufacturing.bom.fields.${name}`,
});

const num = (name: string, extra: object = {}) =>
  f(name, { type: 'decimal', digits: MONEY, ...extra });
const flag = (name: string, value: boolean, extra: object = {}) =>
  f(name, { type: 'boolean', default: value, ...extra });
const cat = (name: string, catalog: string, extra: object = {}) =>
  f(name, { type: 'catalog', catalog, ...extra });

/**
 * The row of operations of a BOM and of a routing: the same ERPNext child (BOM Operation) in both, so the two tables are one
 * declaration and the screens draw them with one component.
 */
export function operationLine(
  key: string,
  collection: string,
  title: string,
): NonNullable<DocumentTypeDefinition['lines']>[number] {
  return {
    key,
    collection,
    title,
    fields: {
      sequence: f('sequence', { type: 'integer', min: 1 }),
      // Operations joined in branches (`operation-graph.ts`).
      previousSteps: f('previousSteps', { type: 'string', maxLength: 500 }),
      operationId: cat('operationId', 'operation', {
        required: true,
        filterable: false,
      }),
      workstationId: cat('workstationId', 'workstation', {
        filterable: false,
        pickWhere: { active: true },
      }),
      timeInMins: num('timeInMins', { min: 0 }),
      hourRate: num('hourRate', { min: 0 }),
      operatingCost: num('operatingCost', { min: 0 }),
    },
  };
}

export function bomType(): DocumentType {
  return defineDocumentType({
    key: BOM,
    collection: BOM_COLLECTION,
    kind: 'document',
    title: 'manufacturing.docs.bom.title',
    subsystem: MANUFACTURING_SUBSYSTEM,
    numbering: {
      pattern: 'DM-{YYYY}-{#####}',
      reset: 'year',
      dateField: 'postingDate',
    },
    fields: {
      postingDate: f('postingDate', { type: 'date', filterable: true }),
      // bom.json `routing` (289-293): the operations the BOM takes from a routing; a disabled one cannot be picked.
      routingId: cat('routingId', 'routing', {
        filterable: true,
        pickWhere: { active: true },
      }),
      // bom.json `item`: only an item kept in stock (bom.js `item_query` with `is_stock_item`).
      itemId: cat('itemId', 'item', {
        required: true,
        filterable: true,
        pickWhere: { isStockItem: true },
      }),
      itemName: f('itemName', { type: 'string', searchable: true }),
      quantity: num('quantity', { required: true, min: 0 }),
      // `uom` of the BOM is the stock unit of its item (`validate_main_item`); the server writes it.
      uomId: cat('uomId', 'uom', { filterable: true }),
      isActive: flag('isActive', true, { filterable: true }),
      // A copy is never the default until someone says so (the mock: "Đặt làm mặc định: Không" on a copied draft).
      isDefault: flag('isDefault', false, { filterable: true, noCopy: true }),
      withOperations: flag('withOperations', false, { filterable: true }),
      processLossPercentage: f('processLossPercentage', {
        type: 'decimal',
        digits: [9, 4],
        min: 0,
        max: 100,
      }),
      processLossQty: num('processLossQty', { min: 0 }),
      currency: f('currency', { type: 'string', maxLength: 8 }),
      rawMaterialCost: num('rawMaterialCost', { min: 0 }),
      operatingCost: num('operatingCost', { min: 0 }),
      totalCost: num('totalCost', { min: 0 }),
      operationCount: f('operationCount', { type: 'integer', min: 0 }),
      materialSummary: f('materialSummary', {
        type: 'string',
        maxLength: 500,
        searchable: true,
      }),
      description: f('description', { type: 'text' }),
      // Who approved it and when (the side column "Dùng"), written by the approval step; when the cost was last renewed ("Cập nhật giá").
      approvedById: f('approvedById', {
        type: 'string',
        maxLength: 64,
        noCopy: true,
      }),
      approvedAt: f('approvedAt', { type: 'datetime', noCopy: true }),
      costUpdatedAt: f('costUpdatedAt', { type: 'datetime', noCopy: true }),
    },
    lines: [
      {
        key: 'items',
        collection: BOM_ITEMS_COLLECTION,
        title: 'manufacturing.bom.lines.items',
        fields: {
          itemId: cat('itemId', 'item', {
            required: true,
            filterable: true,
            pickWhere: { isFixedAsset: false },
          }),
          itemName: f('itemName', { type: 'string' }),
          qty: num('qty', { required: true, min: 0 }),
          uomId: cat('uomId', 'uom', { filterable: false }),
          conversionFactor: num('conversionFactor', { min: 0 }),
          stockUomId: f('stockUomId', { type: 'string', maxLength: 64 }),
          stockQty: num('stockQty', { min: 0 }),
          sourceWarehouseId: cat('sourceWarehouseId', 'warehouse', {
            filterable: false,
            pickWhere: { isGroup: false },
          }),
          operationId: cat('operationId', 'operation', { filterable: false }),
          rate: num('rate', { min: 0 }),
          amount: num('amount', { min: 0 }),
          includeItemInManufacturing: flag('includeItemInManufacturing', true),
        },
      },
      operationLine(
        'operations',
        BOM_OPERATIONS_COLLECTION,
        'manufacturing.bom.lines.operations',
      ),
    ],
    // "Giá và chi phí" (san-xuat-mau.md, "Ẩn tiền với người làm sản xuất", 20/12/2026): who does not hold the group sees no price, cost or
    // total, no column or block of them, and cannot write one; "Cập nhật giá" (`costUpdatedAt`) is theirs alone. Never seeded to a role.
    fieldGroups: [
      manufacturingPriceGroup(
        [
          'currency',
          'rawMaterialCost',
          'operatingCost',
          'totalCost',
          'costUpdatedAt',
        ],
        {
          items: ['rate', 'amount'],
          operations: ['hourRate', 'operatingCost'],
        },
      ),
    ],
    afterApproval: {
      fields: ['isActive', 'isDefault', 'description', 'costUpdatedAt'],
      onChange: bomAfterApproval,
    },
    onStep: bomStep,
    process: {
      rules: {
        // `validate_operations` (bom.py:1347): "Operations cannot be left blank" is asked only when the BOM is submitted.
        submit: async ({ record, lineCount }) =>
          !isOn(record.withOperations) ||
          (await lineCount('operations')) > 0 || {
            code: 'ACCOUNTING_MFG_BOM_NO_OPERATIONS',
            field: 'lines.operations',
            message: 'A BOM with operations has at least one operation.',
          },
      },
    },
  });
}

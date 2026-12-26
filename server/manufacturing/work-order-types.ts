import type { DatabaseConnection } from '@nocobase/db';
import {
  defineDocumentType,
  type DocumentFieldDefinition,
  type DocumentType,
} from '../documents/registry.js';
import { workOrderAfterApproval, workOrderStep } from './work-order-steps.js';
import { producedPercent } from './work-order-progress.js';
import { runningOrders, workOrderRows } from './work-order-running.js';
import { manufacturingPriceGroup } from './bom-types.js';
import { MANUFACTURING_SUBSYSTEM } from './subsystem.js';

/**
 * Lệnh sản xuất (docs/design/san-xuat-fields/dot-2-lenh-san-xuat.md). Its tables are `workOrders` (the shell of dot 0 and the columns
 * of `202612250700_manufacturing_work_order`), `workOrderItems` and `workOrderOperations`; a change to a field here needs a new
 * migration. It posts nothing: the stock moves are the papers of dots 3 and 5. The rules are `work-order.ts`.
 *
 * The statuses are the approval part every document has plus the execution part (a type with `process.execution`): Nháp, Đang duyệt,
 * Bị trả lại, Đã duyệt (ERPNext "Not Started", shown "Chưa bắt đầu"), Đang làm ("In Process"), Tạm dừng ("Stopped"), Hoàn thành,
 * Đã đóng ("Closed"), Đã huỷ. The papers of the later dots move it by their `producedQty`.
 */
export const WORK_ORDER = 'workOrder';
export const WORK_ORDER_COLLECTION = 'workOrders';
export const WORK_ORDER_ITEMS_COLLECTION = 'workOrderItems';
export const WORK_ORDER_OPERATIONS_COLLECTION = 'workOrderOperations';
/** The finished goods of an order of several items, or of one item for several sales order lines (`work-order-products.ts`). */
export const WORK_ORDER_PRODUCTS_COLLECTION = 'workOrderProducts';
/** The paper of the part "Đã nhập kho" (dot 5): the work order counts what it brought in. */
const MANUFACTURE_ENTRY = 'manufactureEntry';

const MONEY = [21, 9] as const;

const f = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({
  ...definition,
  title: `manufacturing.workOrder.fields.${name}`,
});

const num = (name: string, extra: object = {}) =>
  f(name, { type: 'decimal', digits: MONEY, ...extra });
const flag = (name: string, value: boolean, extra: object = {}) =>
  f(name, { type: 'boolean', default: value, ...extra });
const cat = (name: string, catalog: string, extra: object = {}) =>
  f(name, { type: 'catalog', catalog, ...extra });

export const TRANSFER_AGAINST = ['workOrder', 'jobCard'] as const;
export const OPERATION_STATES = ['pending', 'inProgress', 'completed'] as const;

/** The items a BOM in use can make: the product picker lists them first. */
async function itemsWithBom(db: DatabaseConnection): Promise<string[]> {
  const rows = await db.query
    .selectFrom('boms')
    .select(['itemId'])
    .where('status', '=', 'approved')
    .where('isActive', '=', true)
    .where('isDefault', '=', true)
    .execute<{ itemId: unknown }>();
  return [...new Set(rows.map((row) => String(row.itemId)))];
}

export function workOrderType(): DocumentType {
  return defineDocumentType({
    key: WORK_ORDER,
    collection: WORK_ORDER_COLLECTION,
    kind: 'document',
    title: 'manufacturing.docs.workOrder.title',
    subsystem: MANUFACTURING_SUBSYSTEM,
    numbering: {
      pattern: 'LSX-{YYYY}-{#####}',
      reset: 'year',
      dateField: 'postingDate',
    },
    fields: {
      postingDate: f('postingDate', { type: 'date', filterable: true }),
      // work_order.json `production_item`: the finished good; the server writes it from the BOM when only the BOM is given.
      // Empty for an order of several items (`products`); the rules ask for it otherwise.
      itemId: cat('itemId', 'item', {
        filterable: true,
        pickWhere: { isStockItem: true },
        pickFirst: itemsWithBom,
      }),
      itemName: f('itemName', {
        type: 'string',
        searchable: true,
        derived: true,
      }),
      // `bom_no`: only an approved BOM in use (`validate_production_bom`); the default BOM of the item when none is given.
      bomId: f('bomId', { type: 'string', maxLength: 64, filterable: true }),
      qty: num('qty', { required: true, min: 0 }),
      // `stock_uom`: the stock unit of the item; the server writes it.
      uomId: cat('uomId', 'uom', { filterable: true, derived: true }),
      producedQty: num('producedQty', { min: 0, noCopy: true, derived: true }),
      processLossQty: num('processLossQty', {
        min: 0,
        noCopy: true,
        derived: true,
      }),
      materialTransferredForManufacturing: num(
        'materialTransferredForManufacturing',
        { min: 0, noCopy: true, derived: true },
      ),
      additionalTransferredQty: num('additionalTransferredQty', {
        min: 0,
        noCopy: true,
        derived: true,
      }),
      wipWarehouseId: cat('wipWarehouseId', 'warehouse', {
        pickWhere: { isGroup: false },
      }),
      fgWarehouseId: cat('fgWarehouseId', 'warehouse', {
        pickWhere: { isGroup: false },
      }),
      sourceWarehouseId: cat('sourceWarehouseId', 'warehouse', {
        pickWhere: { isGroup: false },
      }),
      skipTransfer: flag('skipTransfer', false),
      transferMaterialAgainst: f('transferMaterialAgainst', {
        type: 'choice',
        options: TRANSFER_AGAINST.map((value) => ({
          value,
          title: `manufacturing.workOrder.options.transferAgainst.${value}`,
        })),
        default: 'workOrder',
      }),
      // Written by the server: the BOM has operations, the switch of Thiết lập sản xuất is on, and the rows were copied.
      withOperations: flag('withOperations', false, {
        noCopy: true,
        derived: true,
      }),
      plannedStartDate: f('plannedStartDate', {
        type: 'date',
        filterable: true,
      }),
      expectedEndDate: f('expectedEndDate', { type: 'date', filterable: true }),
      // `operations.py:69`: the costs of the operations; money, hidden with Kế toán off (`hiddenFields.workOrder`).
      plannedOperatingCost: num('plannedOperatingCost', {
        min: 0,
        noCopy: true,
        derived: true,
      }),
      actualOperatingCost: num('actualOperatingCost', {
        min: 0,
        noCopy: true,
        derived: true,
      }),
      additionalOperatingCost: num('additionalOperatingCost', { min: 0 }),
      totalOperatingCost: num('totalOperatingCost', {
        min: 0,
        noCopy: true,
        derived: true,
      }),
      // work_order.json:249, :465: the sales order and its line this work order serves.
      salesOrderId: f('salesOrderId', {
        type: 'string',
        maxLength: 64,
        filterable: true,
        noCopy: true,
      }),
      salesOrderLineId: f('salesOrderLineId', {
        type: 'string',
        maxLength: 64,
        noCopy: true,
      }),
      operationCount: f('operationCount', {
        type: 'integer',
        min: 0,
        noCopy: true,
        derived: true,
      }),
      remarks: f('remarks', { type: 'text' }),
    },
    lines: [
      {
        key: 'products',
        collection: WORK_ORDER_PRODUCTS_COLLECTION,
        title: 'manufacturing.workOrder.lines.products',
        fields: {
          itemId: cat('itemId', 'item', {
            required: true,
            filterable: true,
            pickWhere: { isStockItem: true },
          }),
          itemName: f('itemName', { type: 'string', derived: true }),
          bomId: f('bomId', { type: 'string', maxLength: 64 }),
          qty: num('qty', { required: true, min: 0 }),
          uomId: cat('uomId', 'uom', { filterable: false, derived: true }),
          producedQty: num('producedQty', {
            min: 0,
            noCopy: true,
            derived: true,
          }),
          processLossQty: num('processLossQty', {
            min: 0,
            noCopy: true,
            derived: true,
          }),
          fgWarehouseId: cat('fgWarehouseId', 'warehouse', {
            filterable: false,
            pickWhere: { isGroup: false },
          }),
          plannedOperatingCost: num('plannedOperatingCost', {
            min: 0,
            noCopy: true,
            derived: true,
          }),
          actualOperatingCost: num('actualOperatingCost', {
            min: 0,
            noCopy: true,
            derived: true,
          }),
          // The sales order lines it serves, written by the server from `workOrderProductOrders`.
          orderParts: f('orderParts', {
            type: 'text',
            noCopy: true,
            derived: true,
          }),
        },
      },
      {
        key: 'items',
        derived: true,
        collection: WORK_ORDER_ITEMS_COLLECTION,
        title: 'manufacturing.workOrder.lines.items',
        fields: {
          itemId: cat('itemId', 'item', { required: true, filterable: true }),
          itemName: f('itemName', { type: 'string' }),
          requiredQty: num('requiredQty', { required: true, min: 0 }),
          uomId: cat('uomId', 'uom', { filterable: false }),
          conversionFactor: num('conversionFactor', { min: 0 }),
          stockUomId: f('stockUomId', { type: 'string', maxLength: 64 }),
          requiredStockQty: num('requiredStockQty', { min: 0 }),
          transferredQty: num('transferredQty', { min: 0, noCopy: true }),
          consumedQty: num('consumedQty', { min: 0, noCopy: true }),
          returnedQty: num('returnedQty', { min: 0, noCopy: true }),
          sourceWarehouseId: cat('sourceWarehouseId', 'warehouse', {
            filterable: false,
            pickWhere: { isGroup: false },
          }),
          operationId: cat('operationId', 'operation', { filterable: false }),
          includeItemInManufacturing: flag('includeItemInManufacturing', true),
          rate: num('rate', { min: 0 }),
          // The finished goods that use the material, when the order makes several.
          usedByItemIds: f('usedByItemIds', { type: 'text', derived: true }),
        },
      },
      {
        key: 'operations',
        derived: true,
        collection: WORK_ORDER_OPERATIONS_COLLECTION,
        title: 'manufacturing.workOrder.lines.operations',
        fields: {
          sequence: f('sequence', { type: 'integer', min: 1 }),
          previousSteps: f('previousSteps', {
            type: 'string',
            maxLength: 500,
          }),
          operationId: cat('operationId', 'operation', {
            required: true,
            filterable: false,
          }),
          productItemId: f('productItemId', { type: 'string', maxLength: 64 }),
          workOrderProductId: f('workOrderProductId', {
            type: 'string',
            maxLength: 64,
          }),
          workstationId: cat('workstationId', 'workstation', {
            filterable: false,
          }),
          timeInMins: num('timeInMins', { min: 0 }),
          hourRate: num('hourRate', { min: 0 }),
          plannedOperatingCost: num('plannedOperatingCost', { min: 0 }),
          actualOperatingCost: num('actualOperatingCost', {
            min: 0,
            noCopy: true,
          }),
          completedQty: num('completedQty', { min: 0, noCopy: true }),
          processLossQty: num('processLossQty', { min: 0, noCopy: true }),
          // What the job cards report (dot 4): written by their steps, never typed.
          pendingQty: num('pendingQty', { min: 0, noCopy: true }),
          actualOperationTime: num('actualOperationTime', {
            min: 0,
            noCopy: true,
          }),
          actualStartTime: f('actualStartTime', {
            type: 'datetime',
            noCopy: true,
          }),
          actualEndTime: f('actualEndTime', { type: 'datetime', noCopy: true }),
          status: f('status', {
            type: 'choice',
            options: OPERATION_STATES.map((value) => ({
              value,
              title: `manufacturing.workOrder.options.operationStatus.${value}`,
            })),
            default: 'pending',
            noCopy: true,
          }),
        },
      },
    ],
    fieldGroups: [
      manufacturingPriceGroup(
        [
          'plannedOperatingCost',
          'actualOperatingCost',
          'additionalOperatingCost',
          'totalOperatingCost',
        ],
        {
          products: ['plannedOperatingCost', 'actualOperatingCost'],
          items: ['rate'],
          operations: [
            'hourRate',
            'plannedOperatingCost',
            'actualOperatingCost',
          ],
        },
      ),
    ],
    // What is still open after approval: the dates, the extra cost of the order and the note.
    afterApproval: {
      fields: [
        'plannedStartDate',
        'expectedEndDate',
        'additionalOperatingCost',
        'remarks',
      ],
      onChange: workOrderAfterApproval,
    },
    onStep: workOrderStep,
    // "Đang làm" from the first press of Bắt đầu, before anything is confirmed; "Bắt đầu" is that first run.
    shownStatus: { from: 'approved', to: 'active', records: runningOrders },
    annotate: workOrderRows,
    process: {
      execution: {
        parts: [
          {
            key: 'produced',
            type: MANUFACTURE_ENTRY,
            title: 'manufacturing.workOrder.parts.produced',
            progress: producedPercent,
          },
        ],
      },
      draftsBelowDoNotCount: true,
      draftsBelowStopCancel: true,
      closeWithoutBelow: true,
    },
  });
}

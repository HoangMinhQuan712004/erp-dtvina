import { COSTING_ERRORS } from './costing-reasons.js';
import { JOB_CARD_ERRORS } from './job-card-reasons.js';
import { MATERIAL_ERRORS } from './material-reasons.js';

/**
 * The refusals of Sản xuất (docs/design/san-xuat-fields/dot-0-nen.md). The value is the category the API answers with, as in
 * `server/accounting/errors.ts`, which spreads this object into `ACCOUNTING_ERRORS`. A reason is added here, to `accounting.errors.*` of
 * the three locale files (`client/locales/manufacturing/`), and to a test.
 */
export const MANUFACTURING_ERRORS = {
  // workstation.json `workstation_costs`: a cost of an hour is not below zero.
  ACCOUNTING_MFG_COST_NEGATIVE: 'INVALID_ARGUMENT',
  // The normal capacity, in hours of a month (TT99 TK 154 d), is above zero when it is given and fits a month.
  ACCOUNTING_MFG_CAPACITY_INVALID: 'INVALID_ARGUMENT',
  // A default workstation or a warehouse of a station that is off, or a group warehouse (which holds no goods).
  ACCOUNTING_MFG_WORKSTATION_OFF: 'FAILED_PRECONDITION',
  ACCOUNTING_MFG_WAREHOUSE_GROUP: 'FAILED_PRECONDITION',
  // The account of the cost of a station is a ledger account, not a group.
  ACCOUNTING_MFG_ACCOUNT_GROUP: 'FAILED_PRECONDITION',
  // Dot 1, the BOM (bom.py): the finished good is kept in stock (bom.js `item_query`); a quantity above zero (`validate_main_item`,
  // `validate_materials`); at least one material (`validate_materials`); no fixed asset among the materials (`validate_materials`).
  ACCOUNTING_MFG_BOM_ITEM_NOT_STOCK: 'FAILED_PRECONDITION',
  ACCOUNTING_MFG_BOM_QTY: 'INVALID_ARGUMENT',
  ACCOUNTING_MFG_BOM_NO_ITEMS: 'FAILED_PRECONDITION',
  ACCOUNTING_MFG_BOM_ITEM_FIXED_ASSET: 'FAILED_PRECONDITION',
  // `validate_uom` (bom.py:1391): a loss of more than 100 percent, and a fractional loss of a unit that counts whole things.
  ACCOUNTING_MFG_BOM_LOSS_RANGE: 'INVALID_ARGUMENT',
  ACCOUNTING_MFG_BOM_LOSS_FRACTION: 'INVALID_ARGUMENT',
  // `validate_operations` (bom.py:1347): a BOM with operations has rows when it is approved, each with a workstation and a time above zero.
  ACCOUNTING_MFG_BOM_NO_OPERATIONS: 'FAILED_PRECONDITION',
  ACCOUNTING_MFG_BOM_ROW_OPERATION: 'INVALID_ARGUMENT',
  ACCOUNTING_MFG_BOM_ROW_WORKSTATION: 'INVALID_ARGUMENT',
  ACCOUNTING_MFG_BOM_ROW_TIME: 'INVALID_ARGUMENT',
  // Operations joined in branches (`operation-graph.ts`): no loop, nothing before itself or before what is not there.
  ACCOUNTING_MFG_OPERATION_CYCLE: 'INVALID_ARGUMENT',
  ACCOUNTING_MFG_OPERATION_UNKNOWN: 'INVALID_ARGUMENT',
  ACCOUNTING_MFG_OPERATION_SELF: 'INVALID_ARGUMENT',
  ACCOUNTING_MFG_OPERATION_TWICE: 'INVALID_ARGUMENT',
  // A material says it is used at an operation the BOM does not have (bom.js `set_query` of `operation` on the items).
  ACCOUNTING_MFG_BOM_ITEM_OPERATION: 'INVALID_ARGUMENT',
  ACCOUNTING_MFG_BOM_ROW_WAREHOUSE_GROUP: 'FAILED_PRECONDITION',
  // The service functions of the BOM (`bom-explode.ts`) are asked for one that does not exist.
  ACCOUNTING_MFG_BOM_NOT_FOUND: 'FAILED_PRECONDITION',
  // bom.py:829-839: "With operations" cannot be turned on while Thiết lập sản xuất has the operations switch off.
  ACCOUNTING_MFG_BOM_OPERATIONS_OFF: 'FAILED_PRECONDITION',
  // bom.py:1340 `validate_routing`: a disabled routing cannot be picked.
  ACCOUNTING_MFG_BOM_ROUTING_OFF: 'FAILED_PRECONDITION',
  // routing.py `set_routing_id`: a row's sequence cannot be less than the previous row's.
  ACCOUNTING_MFG_ROUTING_SEQUENCE: 'INVALID_ARGUMENT',
  // Dot 2, the work order (work_order.py): a BOM that is approved and in use for the item (`validate_production_bom`); a quantity above
  // zero and whole for a unit that counts whole things (`validate_qty`, work_order.py:1080); the two warehouses; the sales order a work
  // order serves (`validate_sales_order`, work_order.py:568); no cancelling once something was issued or made (`validate_cancel`).
  ACCOUNTING_MFG_WO_BOM: 'INVALID_ARGUMENT',
  ACCOUNTING_MFG_WO_BOM_NOT_USABLE: 'FAILED_PRECONDITION',
  ACCOUNTING_MFG_WO_BOM_ITEM: 'INVALID_ARGUMENT',
  ACCOUNTING_MFG_WO_QTY: 'INVALID_ARGUMENT',
  ACCOUNTING_MFG_WO_QTY_FRACTION: 'INVALID_ARGUMENT',
  ACCOUNTING_MFG_WO_WAREHOUSE: 'INVALID_ARGUMENT',
  ACCOUNTING_MFG_WO_WAREHOUSE_GROUP: 'FAILED_PRECONDITION',
  ACCOUNTING_MFG_WO_SO_STATE: 'FAILED_PRECONDITION',
  ACCOUNTING_MFG_WO_SO_ITEM: 'FAILED_PRECONDITION',
  ACCOUNTING_MFG_WO_HAS_ENTRIES: 'FAILED_PRECONDITION',
  ACCOUNTING_MFG_WO_PICK_NOTHING: 'INVALID_ARGUMENT',
  // An order of several items: its finished goods go through the same operations; somebody else made an order for a picked line
  // meanwhile; a finished good is named where the order has several.
  ACCOUNTING_MFG_WO_OPERATIONS_DIFFER: 'INVALID_ARGUMENT',
  ACCOUNTING_MFG_WO_PICK_TAKEN: 'FAILED_PRECONDITION',
  ACCOUNTING_MFG_WO_PRODUCT: 'INVALID_ARGUMENT',
  ...MATERIAL_ERRORS,
  ...JOB_CARD_ERRORS,
  ...COSTING_ERRORS,
} as const;

export type ManufacturingErrorReason = keyof typeof MANUFACTURING_ERRORS;

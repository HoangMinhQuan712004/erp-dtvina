import type { DocumentAccountingDefinition } from './posting-types.js';
import type {
  DocumentFieldDefinition,
  DocumentType,
  DocumentTypeDefinition,
} from '../documents/registry.js';
import { defineDocumentType } from '../documents/registry.js';
import {
  ASSET_CAPITALIZATION,
  ASSET_CAPITALIZATION_ASSET_ITEMS,
  ASSET_CAPITALIZATION_ASSET_ITEMS_COLLECTION,
  ASSET_CAPITALIZATION_COLLECTION,
  ASSET_CAPITALIZATION_SERVICE_ITEMS,
  ASSET_CAPITALIZATION_SERVICE_ITEMS_COLLECTION,
  ASSET_REPAIR,
  ASSET_REPAIR_COLLECTION,
  ASSET_REPAIR_INVOICES,
  ASSET_REPAIR_INVOICES_COLLECTION,
  ASSET_VALUE_ADJUSTMENT,
  ASSET_VALUE_ADJUSTMENT_COLLECTION,
  REPAIR_STATUSES,
} from './asset-adjust-names.js';
import {
  CAPITALIZATION_ACCOUNTING,
  REPAIR_ACCOUNTING,
} from './asset-adjust-posting.js';
import {
  CAPITALIZATION_STOCK_COLLECTION,
  REPAIR_STOCK_COLLECTION,
} from '../assets/stock-link-names.js';
import { REPAIR_MONEY } from '../project/dtvina/machines/money.js';
import { ACCOUNTING_SUBSYSTEM } from './types.js';


/**
 * The three documents of B20-4 (docs/design/accounting-fields/gd3-tai-san.md 6, 7, 8; ERPNext assets/doctype/{asset_value_adjustment,
 * asset_repair, asset_repair_purchase_invoice, asset_capitalization, asset_capitalization_asset_item, asset_capitalization_service_item}).
 * Names and declarations only: the rules and the steps are `asset-adjust.ts`, the ledger lines `asset-adjust-posting.ts`. The tables are
 * `database/main/migrations/202611302000_accounting_asset_adjustments.ts`; a change here needs a new migration.
 *
 * Not columns, as everywhere in the books: `company` (one company), `naming_series` (the numbering), `amended_from` (a wrong document is
 * cancelled and made again), `journal_entry` of the adjustment (the entry is the adjustment's own voucher). The stock items of the repair
 * and of the capitalisation, `consumed_items_cost` and `stock_items_total` are K57d (202612270100_asset_stock_link.ts); they work only while
 * the switch `assetStock` is on.
 */

const MONEY: readonly [number, number] = [21, 9];

const make = (
  scope: string,
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({ ...definition, title: `${scope}.fields.${name}` });
const money = (scope: string, name: string, extra: Partial<DocumentFieldDefinition> = {}) =>
  make(scope, name, { type: 'decimal', digits: MONEY, ...extra });
const link = (
  scope: string,
  name: string,
  target: string,
  extra: Partial<DocumentFieldDefinition> = {},
) => make(scope, name, { type: 'catalog', catalog: target, filterable: true, ...extra });

// ------------------------------------------------------------------------------------------------------ value adjustment

const V = 'accounting.assetValueAdjustment';
const vf = (name: string, definition: Omit<DocumentFieldDefinition, 'title'>) =>
  make(V, name, definition);

/** asset_value_adjustment.json. */
export function createAssetValueAdjustmentType(
  onStep?: NonNullable<DocumentTypeDefinition['onStep']>,
): DocumentType {
  return defineDocumentType({
    key: ASSET_VALUE_ADJUSTMENT,
    collection: ASSET_VALUE_ADJUSTMENT_COLLECTION,
    kind: 'document',
    title: `${V}.title`,
    subsystem: ACCOUNTING_SUBSYSTEM,
    // The series of ERPNext is `ACC-ASV-.YYYY.-`.
    numbering: { pattern: 'DGL-{YYYY}-{#####}', reset: 'year' },
    fields: {
      asset: vf('asset', {
        type: 'string',
        maxLength: 64,
        required: true,
        filterable: true,
      }),
      assetCategory: link(V, 'assetCategory', 'assetCategory'),
      financeBook: link(V, 'financeBook', 'financeBook'),
      date: vf('date', { type: 'date', required: true, filterable: true }),
      currentAssetValue: money(V, 'currentAssetValue'),
      newAssetValue: money(V, 'newAssetValue', { required: true }),
      differenceAmount: money(V, 'differenceAmount'),
      costCenter: link(V, 'costCenter', 'costCenter'),
      differenceAccount: link(V, 'differenceAccount', 'account', {
        required: true,
        pickWhere: { isGroup: false },
      }),
      // `journal_entry` (asset_value_adjustment.json): the revaluation entry made when the adjustment is approved.
      journalEntry: vf('journalEntry', { type: 'string', maxLength: 64 }),
    },
    ...(onStep ? { onStep } : {}),
  });
}

// ------------------------------------------------------------------------------------------------------------------ repair

const R = 'accounting.assetRepair';
const rf = (name: string, definition: Omit<DocumentFieldDefinition, 'title'>) =>
  make(R, name, definition);

/** asset_repair.json with asset_repair_purchase_invoice.json. */
export function createAssetRepairType(
  onStep?: NonNullable<DocumentTypeDefinition['onStep']>,
  /** K57d: the repair with the entries of its material (`buildRepairWithStock`); the invoices alone when none is given. */
  accounting: DocumentAccountingDefinition = REPAIR_ACCOUNTING,
): DocumentType {
  return defineDocumentType({
    key: ASSET_REPAIR,
    collection: ASSET_REPAIR_COLLECTION,
    kind: 'document',
    title: `${R}.title`,
    subsystem: ACCOUNTING_SUBSYSTEM,
    // naming_series ACC-ASR-.YYYY.-
    numbering: { pattern: 'SC-{YYYY}-{#####}', reset: 'year' },
    fields: {
      failureDate: rf('failureDate', {
        type: 'datetime',
        required: true,
        filterable: true,
      }),
      completionDate: rf('completionDate', { type: 'datetime', filterable: true }),
      repairStatus: make(R, 'repairStatus', {
        type: 'choice',
        options: REPAIR_STATUSES.map((value) => ({
          value,
          title: `${R}.options.repairStatus.${value}`,
        })),
        default: 'pending',
        filterable: true,
      }),
      // Who repaired it (the owner's list, tai-san-khong-ke-toan.md 4.3); ERPNext has no such field.
      repairedBy: rf('repairedBy', { type: 'string', maxLength: 64, ref: 'user' }),
      description: rf('description', { type: 'text' }),
      actionsPerformed: rf('actionsPerformed', { type: 'text' }),
      downtime: rf('downtime', { type: 'decimal', digits: MONEY }),
      repairCost: money(R, 'repairCost'),
      asset: rf('asset', {
        type: 'string',
        maxLength: 64,
        required: true,
        filterable: true,
      }),
      assetName: rf('assetName', { type: 'string', maxLength: 255 }),
      capitalizeRepairCost: rf('capitalizeRepairCost', {
        type: 'boolean',
        default: false,
      }),
      costCenter: link(R, 'costCenter', 'costCenter'),
      project: link(R, 'project', 'project'),
      totalRepairCost: money(R, 'totalRepairCost'),
      increaseInAssetLife: rf('increaseInAssetLife', { type: 'integer', min: 0 }),
      assetValueUpdated: rf('assetValueUpdated', {
        type: 'boolean',
        default: false,
      }),
      // K57d: what the material of `stockItems` cost, from the stock ledger (asset_repair.json `consumed_items_cost`).
      consumedItemsCost: money(R, 'consumedItemsCost'),
    },
    lines: [
      {
        key: ASSET_REPAIR_INVOICES,
        collection: ASSET_REPAIR_INVOICES_COLLECTION,
        title: `${R}.lines.invoices`,
        fields: {
          purchaseInvoice: rf('purchaseInvoice', {
            type: 'string',
            maxLength: 64,
            required: true,
            filterable: true,
          }),
          expenseAccount: link(R, 'expenseAccount', 'account', {
            required: true,
            pickWhere: { isGroup: false },
          }),
          repairCost: money(R, 'invoiceRepairCost', { required: true }),
        },
      },
      {
        // asset_repair_consumed_item.json, K57d.
        key: 'stockItems',
        collection: REPAIR_STOCK_COLLECTION,
        title: `${R}.lines.stockItems`,
        fields: {
          itemCode: link(R, 'stockItemCode', 'item', { required: true }),
          itemName: rf('itemName', { type: 'string', maxLength: 255 }),
          warehouse: link(R, 'warehouse', 'warehouse', { required: true }),
          consumedQuantity: rf('consumedQuantity', {
            type: 'decimal',
            digits: MONEY,
            required: true,
          }),
          valuationRate: money(R, 'valuationRate'),
          totalValue: money(R, 'totalValue'),
          batchNo: rf('batchNo', { type: 'string', maxLength: 140 }),
          serialNo: rf('serialNo', { type: 'text' }),
          expenseAccount: link(R, 'stockExpenseAccount', 'account', {
            pickWhere: { isGroup: false },
          }),
          costCenter: link(R, 'costCenter', 'costCenter'),
        },
      },
    ],
    // Project edition: dtvina, who may not see the cost reads a repair without its money.
    fieldGroups: REPAIR_MONEY,
    ...(onStep ? { onStep } : {}),
    accounting,
  });
}

// ------------------------------------------------------------------------------------------------------- capitalisation

const K = 'accounting.assetCapitalization';
const kf = (name: string, definition: Omit<DocumentFieldDefinition, 'title'>) =>
  make(K, name, definition);

/** asset_capitalization.json with asset_capitalization_asset_item.json and asset_capitalization_service_item.json. */
export function createAssetCapitalizationType(
  onStep?: NonNullable<DocumentTypeDefinition['onStep']>,
  /** K57d: the capitalisation with the entries of its material (`buildCapitalizationWithStock`). */
  accounting: DocumentAccountingDefinition = CAPITALIZATION_ACCOUNTING,
): DocumentType {
  return defineDocumentType({
    key: ASSET_CAPITALIZATION,
    collection: ASSET_CAPITALIZATION_COLLECTION,
    kind: 'document',
    title: `${K}.title`,
    subsystem: ACCOUNTING_SUBSYSTEM,
    // naming_series ACC-ASC-.YYYY.-
    numbering: { pattern: 'VH-{YYYY}-{#####}', reset: 'year' },
    fields: {
      title: kf('title', { type: 'string', maxLength: 255, searchable: true }),
      targetItemCode: link(K, 'targetItemCode', 'item'),
      targetAsset: kf('targetAsset', {
        type: 'string',
        maxLength: 64,
        required: true,
        filterable: true,
      }),
      targetAssetName: kf('targetAssetName', { type: 'string', maxLength: 255 }),
      postingDate: kf('postingDate', {
        type: 'date',
        required: true,
        filterable: true,
      }),
      postingTime: kf('postingTime', { type: 'string', maxLength: 16 }),
      setPostingTime: kf('setPostingTime', { type: 'boolean', default: false }),
      assetItemsTotal: money(K, 'assetItemsTotal'),
      financeBook: link(K, 'financeBook', 'financeBook'),
      serviceItemsTotal: money(K, 'serviceItemsTotal'),
      totalValue: money(K, 'totalValue'),
      targetIncomingRate: money(K, 'targetIncomingRate'),
      costCenter: link(K, 'costCenter', 'costCenter'),
      project: link(K, 'project', 'project'),
      targetFixedAssetAccount: link(K, 'targetFixedAssetAccount', 'account'),
      // K57d: the sum of `stockItems` (asset_capitalization.json `stock_items_total`).
      stockItemsTotal: money(K, 'stockItemsTotal'),
    },
    lines: [
      {
        key: ASSET_CAPITALIZATION_ASSET_ITEMS,
        collection: ASSET_CAPITALIZATION_ASSET_ITEMS_COLLECTION,
        title: `${K}.lines.assetItems`,
        fields: {
          asset: kf('asset', {
            type: 'string',
            maxLength: 64,
            required: true,
            filterable: true,
          }),
          assetName: kf('assetName', { type: 'string', maxLength: 255 }),
          itemCode: link(K, 'itemCode', 'item'),
          itemName: kf('itemName', { type: 'string', maxLength: 255 }),
          assetValue: money(K, 'assetValue'),
          assetGrossValue: money(K, 'assetGrossValue'),
          fixedAssetAccount: link(K, 'fixedAssetAccount', 'account'),
          costCenter: link(K, 'costCenter', 'costCenter'),
          project: link(K, 'project', 'project'),
          financeBook: link(K, 'financeBook', 'financeBook'),
          currentAssetValue: money(K, 'currentAssetValue'),
        },
      },
      {
        // asset_capitalization_stock_item.json, K57d.
        key: 'stockItems',
        collection: CAPITALIZATION_STOCK_COLLECTION,
        title: `${K}.lines.stockItems`,
        fields: {
          itemCode: link(K, 'stockItemCode', 'item', { required: true }),
          itemName: kf('itemName', { type: 'string', maxLength: 255 }),
          warehouse: link(K, 'warehouse', 'warehouse', { required: true }),
          stockQty: kf('stockQty', { type: 'decimal', digits: MONEY, required: true }),
          stockUom: link(K, 'uom', 'uom'),
          valuationRate: money(K, 'valuationRate'),
          amount: money(K, 'amount'),
          batchNo: kf('batchNo', { type: 'string', maxLength: 140 }),
          serialNo: kf('serialNo', { type: 'text' }),
          costCenter: link(K, 'costCenter', 'costCenter'),
          purchaseReceiptItem: kf('purchaseReceiptItem', { type: 'string', maxLength: 64 }),
        },
      },
      {
        key: ASSET_CAPITALIZATION_SERVICE_ITEMS,
        collection: ASSET_CAPITALIZATION_SERVICE_ITEMS_COLLECTION,
        title: `${K}.lines.serviceItems`,
        fields: {
          itemCode: link(K, 'serviceItemCode', 'item', { required: true }),
          itemName: kf('itemName', { type: 'string', maxLength: 255 }),
          expenseAccount: link(K, 'expenseAccount', 'account', {
            required: true,
            pickWhere: { isGroup: false },
          }),
          qty: kf('qty', { type: 'decimal', digits: MONEY }),
          uom: link(K, 'uom', 'uom'),
          rate: money(K, 'rate'),
          amount: money(K, 'amount'),
          costCenter: link(K, 'costCenter', 'costCenter'),
        },
      },
    ],
    ...(onStep ? { onStep } : {}),
    accounting,
  });
}

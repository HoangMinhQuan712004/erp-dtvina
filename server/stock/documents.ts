import {
  defineDocumentType,
  type DocumentFieldDefinition,
  type DocumentType,
  type DocumentTypeDefinition,
} from '../documents/registry.js';
import type { ProcessRule } from '../process/declaration.js';
import { namedByName } from '../documents/naming.js';
import { toPostingLines, buildStockGl } from './gl.js';
import { MATERIAL_REQUEST } from '../purchasing/request-types.js';

/**
 * The vouchers of stock (K2s; docs/design/kho-fields/k2-chung-tu.md): the stock entry (Phiếu kho: nhập, xuất, chuyển), the stock
 * reconciliation (Kiểm kê, Tồn đầu kỳ) and the type of entry (Loại phiếu kho). Their tables are
 * `database/main/migrations/202612161400_stock_vouchers.ts`; a change to a field here needs a new migration.
 *
 * Fields the person does not enter but the server derives (and replaces whatever is sent): on an entry `purpose`, `addToTransit`
 * (from the type), `postingDate` and `postingTime` unless `setPostingTime`, `perTransferred`, `transitStatus`, the totals and, on a line,
 * `itemName`, `stockUom`, `itemGroup`, `transferQty`, `basicAmount`, `additionalCost`, `amount`, `valuationRate`, `actualQty`,
 * `transferredQty` and (for an issue line) `basicRate`; on a count `differenceAmount` and, on a line, the `current*`, `amount*` and
 * `itemGroup` columns. The two accounts of a count default from Stock Settings.
 */

export const STOCK_ENTRY = 'stockEntry';
export const STOCK_ENTRY_COLLECTION = 'stockEntries';
export const STOCK_ENTRY_ITEMS = 'items';
export const STOCK_ENTRY_ITEMS_COLLECTION = 'stockEntryItems';
export const STOCK_ENTRY_COSTS = 'additionalCosts';
export const STOCK_ENTRY_COSTS_COLLECTION = 'stockEntryAdditionalCosts';
export const STOCK_ENTRY_TYPE = 'stockEntryType';
export const STOCK_RECONCILIATION = 'stockReconciliation';
export const STOCK_RECONCILIATION_COLLECTION = 'stockReconciliations';
export const STOCK_RECONCILIATION_ITEMS = 'items';
export const STOCK_RECONCILIATION_ITEMS_COLLECTION = 'stockReconciliationItems';
export const STOCK_SUBSYSTEM = 'stock';

/** Nhập kho, Xuất kho, Chuyển kho: the three purposes of K2 (k2-chung-tu.md 1.1). */
export const ENTRY_PURPOSES = [
  'materialReceipt',
  'materialIssue',
  'materialTransfer',
] as const;
export type EntryPurpose = (typeof ENTRY_PURPOSES)[number];
/** Kiểm kê and Tồn đầu kỳ; `adjustmentEntry` is K3. */
export const RECONCILIATION_PURPOSES = [
  'stockReconciliation',
  'openingStock',
] as const;
export type ReconciliationPurpose = (typeof RECONCILIATION_PURPOSES)[number];
/** What a transfer through the transit warehouse says of itself. */
export const TRANSIT_STATUSES = [
  'inTransit',
  'partlyReceived',
  'received',
] as const;
export type TransitStatus = (typeof TRANSIT_STATUSES)[number];

const decimal = [21, 9] as const;

const named =
  (ns: string) =>
  (
    name: string,
    definition: Omit<DocumentFieldDefinition, 'title'>,
  ): DocumentFieldDefinition => ({
    ...definition,
    title: `stockVouchers.${ns}.fields.${name}`,
  });

const choiceOf = (
  ns: string,
  name: string,
  values: readonly string[],
  options: { readonly default?: string; readonly required?: boolean } = {},
): DocumentFieldDefinition =>
  named(ns)(name, {
    type: 'choice',
    options: values.map((value) => ({
      value,
      title: `stockVouchers.options.${name}.${value}`,
    })),
    filterable: true,
    ...options,
  });

const entryField = named('stockEntry');
const entryLink = (
  name: string,
  catalog: string,
  options: {
    readonly required?: boolean;
    readonly filterable?: boolean;
    readonly pickWhere?: Readonly<Record<string, never>>;
  } = {},
): DocumentFieldDefinition =>
  entryField(name, {
    type: 'catalog',
    catalog,
    filterable: options.filterable ?? true,
    ...(options.required ? { required: true } : {}),
  });
const entryMoney = (name: string): DocumentFieldDefinition =>
  entryField(name, { type: 'decimal', digits: decimal });

const lineField = named('stockEntryItem');
const lineLink = (
  name: string,
  catalog: string,
  filterable = true,
): DocumentFieldDefinition =>
  lineField(name, { type: 'catalog', catalog, filterable });
const lineMoney = (name: string): DocumentFieldDefinition =>
  lineField(name, { type: 'decimal', digits: decimal });

const reconField = named('stockReconciliation');
const reconMoney = (name: string): DocumentFieldDefinition =>
  reconField(name, { type: 'decimal', digits: decimal });
const reconLineField = named('stockReconciliationItem');
const reconLineMoney = (name: string): DocumentFieldDefinition =>
  reconLineField(name, { type: 'decimal', digits: decimal });

/** Rates and values of a stock voucher: the group "Giá mua, giá vốn". */
const costGroup = (
  fields: readonly string[],
  lines: Readonly<Record<string, readonly string[]>>,
) => ({ key: 'cost', title: 'docs.groups.cost', highRisk: true, fields, lines });

/** "Before submit": a voucher with no row asks nothing of the ledger. Shown on the disabled button with its reason. */
const needsRows =
  (line: string, message: string): ProcessRule =>
  async ({ lineCount }) =>
    (await lineCount(line)) > 0 || {
      code: 'ACCOUNTING_STOCK_EMPTY',
      field: 'lines',
      message,
    };

/** The posting path reads the entries the stock rows of the voucher make (gl.ts); nothing here works a number out. */
const accountingOf = (
  type: string,
): NonNullable<DocumentTypeDefinition['accounting']> => ({
  postingDate: 'postingDate',
  // A difference of half a unit is the round-off of the money, as the invoices say.
  balanceAllowance: 'half',
  build: async (context) =>
    toPostingLines(
      await buildStockGl(context.connection, {
        type,
        id: String(context.record.id),
      }),
    ),
});

/** stock_entry_type.json. A catalog named by its name; `isStandard` is made by the migration and never written by a client. */
const stockEntryType = (): DocumentTypeDefinition => {
  const f = named('stockEntryType');
  return {
    key: STOCK_ENTRY_TYPE,
    collection: 'stockEntryTypes',
    kind: 'catalog',
    title: 'stockVouchers.stockEntryType.title',
    subsystem: STOCK_SUBSYSTEM,
    naming: namedByName,
    // stock_entry_type.json has no `disabled` box.
    canDisable: false,
    fields: {
      name: f('name', {
        type: 'string',
        required: true,
        searchable: true,
        filterable: true,
      }),
      purpose: choiceOf('stockEntryType', 'purpose', ENTRY_PURPOSES, {
        default: 'materialIssue',
        required: true,
      }),
      addToTransit: f('addToTransit', {
        type: 'boolean',
        default: false,
        filterable: true,
      }),
      isStandard: f('isStandard', {
        type: 'boolean',
        default: false,
        filterable: true,
      }),
      // K57b: an issue of this type throws goods away, so it may take a batch past its expiry date.
      isDisposal: f('isDisposal', {
        type: 'boolean',
        default: false,
        filterable: true,
      }),
      expenseAccount: f('expenseAccount', {
        type: 'catalog',
        catalog: 'account',
        filterable: true,
        // The account facing the stock account is never one of the stock accounts (stock_entry_detail.py 147).
        pickWhere: { isGroup: false },
      }),
    },
  };
};

const stockEntry = (): DocumentTypeDefinition => ({
  key: STOCK_ENTRY,
  collection: STOCK_ENTRY_COLLECTION,
  kind: 'document',
  title: 'stockVouchers.stockEntry.title',
  subsystem: STOCK_SUBSYSTEM,
  sources: [MATERIAL_REQUEST],
  // PNK, PXK and PCK by purpose (the patterns of the migration); this default is the one no condition meets. Counted again each year, dated
  // by the posting date.
  numbering: {
    pattern: 'PK-{YYYY}-{#####}',
    reset: 'year',
    dateField: 'postingDate',
  },
  fields: {
    stockEntryType: entryLink('stockEntryType', STOCK_ENTRY_TYPE, {
      required: true,
    }),
    purpose: choiceOf('stockEntry', 'purpose', ENTRY_PURPOSES, {
      default: 'materialIssue',
    }),
    outgoingStockEntry: entryField('outgoingStockEntry', {
      type: 'string',
      maxLength: 64,
      filterable: true,
    }),
    postingDate: entryField('postingDate', {
      type: 'date',
      required: true,
      filterable: true,
    }),
    postingTime: entryField('postingTime', { type: 'string', maxLength: 8 }),
    setPostingTime: entryField('setPostingTime', {
      type: 'boolean',
      default: false,
    }),
    fromWarehouse: entryLink('fromWarehouse', 'warehouse'),
    toWarehouse: entryLink('toWarehouse', 'warehouse'),
    totalIncomingValue: entryMoney('totalIncomingValue'),
    totalOutgoingValue: entryMoney('totalOutgoingValue'),
    valueDifference: entryMoney('valueDifference'),
    totalAdditionalCosts: entryMoney('totalAdditionalCosts'),
    isOpening: entryField('isOpening', {
      type: 'boolean',
      default: false,
      filterable: true,
    }),
    project: entryLink('project', 'project'),
    remarks: entryField('remarks', { type: 'text', searchable: true }),
    perTransferred: entryField('perTransferred', {
      type: 'decimal',
      digits: [7, 2],
    }),
    transitStatus: choiceOf('stockEntry', 'transitStatus', TRANSIT_STATUSES),
    totalAmount: entryMoney('totalAmount'),
    addToTransit: entryField('addToTransit', {
      type: 'boolean',
      default: false,
    }),
    costCenter: entryLink('costCenter', 'costCenter'),
    // K57c (stock_entry.json `inspection_required`): the rows are held for a quality inspection before the entry is approved. Hidden while
    // `qualityInspection` is off.
    inspectionRequired: entryField('inspectionRequired', {
      type: 'boolean',
      default: false,
    }),
  },
  fieldGroups: [
    costGroup(
      ['totalIncomingValue', 'totalOutgoingValue', 'valueDifference', 'totalAdditionalCosts', 'totalAmount'],
      {
        [STOCK_ENTRY_ITEMS]: [
          'basicRate',
          'basicAmount',
          'additionalCost',
          'amount',
          'valuationRate',
          // Receiving at no value is a decision about cost too.
          'allowZeroValuationRate',
        ],
        [STOCK_ENTRY_COSTS]: ['amount', 'baseAmount'],
      },
    ),
  ],
  lines: [
    {
      key: STOCK_ENTRY_ITEMS,
      collection: STOCK_ENTRY_ITEMS_COLLECTION,
      title: 'stockVouchers.stockEntry.lines.items',
      fields: {
        sWarehouse: lineLink('sWarehouse', 'warehouse'),
        tWarehouse: lineLink('tWarehouse', 'warehouse'),
        // K57a: a template with variants holds no stock; the picker offers its variants and plain items only.
        itemCode: lineField('itemCode', {
          type: 'catalog',
          catalog: 'item',
          filterable: true,
          pickWhere: { hasVariants: false },
        }),
        itemName: lineField('itemName', { type: 'string', maxLength: 255 }),
        description: lineField('description', { type: 'text' }),
        qty: lineMoney('qty'),
        basicRate: lineMoney('basicRate'),
        basicAmount: lineMoney('basicAmount'),
        additionalCost: lineMoney('additionalCost'),
        amount: lineMoney('amount'),
        valuationRate: lineMoney('valuationRate'),
        uom: lineLink('uom', 'uom'),
        conversionFactor: lineMoney('conversionFactor'),
        stockUom: lineLink('stockUom', 'uom', false),
        transferQty: lineMoney('transferQty'),
        expenseAccount: lineLink('expenseAccount', 'account'),
        costCenter: lineLink('costCenter', 'costCenter'),
        allowZeroValuationRate: lineField('allowZeroValuationRate', {
          type: 'boolean',
          default: false,
        }),
        actualQty: lineMoney('actualQty'),
        againstStockEntry: lineField('againstStockEntry', {
          type: 'string',
          maxLength: 64,
        }),
        steDetail: lineField('steDetail', { type: 'string', maxLength: 64 }),
        transferredQty: lineMoney('transferredQty'),
        itemGroup: lineField('itemGroup', { type: 'string', maxLength: 255 }),
        // K1c: the batch of the line, a number the person writes (a receipt makes the batch) or picks from the batches with stock.
        batchNo: lineField('batchNo', {
          type: 'string',
          maxLength: 140,
          filterable: true,
        }),
        // K57b: the serial numbers of the row (one per line of text) and the dates of the batch it makes; hidden with `serialNumbers` and
        // `batchExpiry`.
        serialNo: lineField('serialNo', { type: 'text' }),
        // K57c (stock_entry_detail.json `quality_inspection`): the inspection of the row; the inspection writes it, not the person.
        qualityInspection: lineField('qualityInspection', { type: 'string', maxLength: 64 }),
        manufacturingDate: lineField('manufacturingDate', { type: 'date' }),
        expiryDate: lineField('expiryDate', { type: 'date' }),
        // K57a (stock_entry_detail.json `barcode`, `has_item_scanned`): the code the row was scanned with; hidden while `itemBarcodes` is off.
        barcode: lineField('barcode', { type: 'string', maxLength: 140 }),
        hasItemScanned: lineField('hasItemScanned', {
          type: 'boolean',
          default: false,
        }),
        project: lineLink('project', 'project'),
        // The request line this row was made from (dot-3 1.3).
        materialRequest: lineField('materialRequest', {
          type: 'string',
          maxLength: 64,
        }),
        materialRequestItem: lineField('materialRequestItem', {
          type: 'string',
          maxLength: 64,
        }),
      },
    },
    {
      key: STOCK_ENTRY_COSTS,
      collection: STOCK_ENTRY_COSTS_COLLECTION,
      title: 'stockVouchers.stockEntry.lines.additionalCosts',
      fields: {
        description: named('stockEntryCost')('description', {
          type: 'text',
          required: true,
        }),
        amount: named('stockEntryCost')('amount', {
          type: 'decimal',
          digits: decimal,
          required: true,
        }),
        expenseAccount: named('stockEntryCost')('expenseAccount', {
          type: 'catalog',
          catalog: 'account',
          filterable: true,
        }),
        baseAmount: named('stockEntryCost')('baseAmount', {
          type: 'decimal',
          digits: decimal,
        }),
        costCenter: named('stockEntryCost')('costCenter', {
          type: 'catalog',
          catalog: 'costCenter',
          filterable: true,
        }),
        project: named('stockEntryCost')('project', {
          type: 'catalog',
          catalog: 'project',
          filterable: true,
        }),
      },
    },
  ],
  process: {
    rules: {
      submit: needsRows(STOCK_ENTRY_ITEMS, 'A stock entry has no rows.'),
    },
  },
  accounting: accountingOf(STOCK_ENTRY),
});

const stockReconciliation = (): DocumentTypeDefinition => ({
  key: STOCK_RECONCILIATION,
  collection: STOCK_RECONCILIATION_COLLECTION,
  kind: 'document',
  title: 'stockVouchers.stockReconciliation.title',
  subsystem: STOCK_SUBSYSTEM,
  // KK for the two purposes: an opening stock takes the number of the count (decision of the coordinator 2026-12-15).
  numbering: {
    pattern: 'KK-{YYYY}-{#####}',
    reset: 'year',
    dateField: 'postingDate',
  },
  fields: {
    purpose: choiceOf(
      'stockReconciliation',
      'purpose',
      RECONCILIATION_PURPOSES,
      {
        default: 'stockReconciliation',
        required: true,
      },
    ),
    postingDate: reconField('postingDate', {
      type: 'date',
      required: true,
      filterable: true,
    }),
    postingTime: reconField('postingTime', { type: 'string', maxLength: 8 }),
    setPostingTime: reconField('setPostingTime', {
      type: 'boolean',
      default: false,
    }),
    setWarehouse: reconField('setWarehouse', {
      type: 'catalog',
      catalog: 'warehouse',
      filterable: true,
    }),
    expenseAccount: reconField('expenseAccount', {
      type: 'catalog',
      catalog: 'account',
      filterable: true,
    }),
    shortageAccount: reconField('shortageAccount', {
      type: 'catalog',
      catalog: 'account',
      filterable: true,
    }),
    surplusAccount: reconField('surplusAccount', {
      type: 'catalog',
      catalog: 'account',
      filterable: true,
    }),
    costCenter: reconField('costCenter', {
      type: 'catalog',
      catalog: 'costCenter',
      filterable: true,
    }),
    differenceAmount: reconMoney('differenceAmount'),
    // K57a (stock_reconciliation.json `scan_mode`): the count is made by scanning, so the book quantity is not fetched into the rows.
    scanMode: reconField('scanMode', { type: 'boolean', default: false }),
    remarks: reconField('remarks', { type: 'text', searchable: true }),
  },
  fieldGroups: [
    costGroup(['differenceAmount'], {
      [STOCK_RECONCILIATION_ITEMS]: [
        'valuationRate',
        'amount',
        'currentValuationRate',
        'currentAmount',
        'amountDifference',
      ],
    }),
  ],
  lines: [
    {
      key: STOCK_RECONCILIATION_ITEMS,
      collection: STOCK_RECONCILIATION_ITEMS_COLLECTION,
      title: 'stockVouchers.stockReconciliation.lines.items',
      fields: {
        itemCode: reconLineField('itemCode', {
          type: 'catalog',
          catalog: 'item',
          filterable: true,
          pickWhere: { hasVariants: false },
        }),
        itemName: reconLineField('itemName', {
          type: 'string',
          maxLength: 255,
        }),
        warehouse: reconLineField('warehouse', {
          type: 'catalog',
          catalog: 'warehouse',
          filterable: true,
        }),
        qty: reconLineMoney('qty'),
        stockUom: reconLineField('stockUom', {
          type: 'catalog',
          catalog: 'uom',
          filterable: true,
        }),
        valuationRate: reconLineMoney('valuationRate'),
        amount: reconLineMoney('amount'),
        currentQty: reconLineMoney('currentQty'),
        currentValuationRate: reconLineMoney('currentValuationRate'),
        currentAmount: reconLineMoney('currentAmount'),
        amountDifference: reconLineMoney('amountDifference'),
        allowZeroValuationRate: reconLineField('allowZeroValuationRate', {
          type: 'boolean',
          default: false,
        }),
        itemGroup: reconLineField('itemGroup', {
          type: 'string',
          maxLength: 255,
        }),
        batchNo: reconLineField('batchNo', {
          type: 'string',
          maxLength: 140,
          filterable: true,
        }),
        // K57b: the serial numbers the count puts in or takes out (the surplus or the shortage of the line).
        serialNo: reconLineField('serialNo', { type: 'text' }),
        // K57a (stock_reconciliation_item.json `barcode`, `has_item_scanned`).
        barcode: reconLineField('barcode', { type: 'string', maxLength: 140 }),
        hasItemScanned: reconLineField('hasItemScanned', {
          type: 'boolean',
          default: false,
        }),
      },
    },
  ],
  process: {
    rules: {
      submit: needsRows(STOCK_RECONCILIATION_ITEMS, 'A count has no rows.'),
    },
  },
  accounting: accountingOf(STOCK_RECONCILIATION),
});

let made: readonly DocumentType[] | undefined;

/** The three types, in the order they are registered (the type of entry first: an entry names it). */
export function stockVoucherTypes(): readonly DocumentType[] {
  made ??= [
    defineDocumentType(stockEntryType()),
    defineDocumentType(stockEntry()),
    defineDocumentType(stockReconciliation()),
  ];
  return made;
}

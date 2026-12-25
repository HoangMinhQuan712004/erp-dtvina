import {
  defineDocumentType,
  type DocumentFieldDefinition,
  type DocumentType,
} from '../documents/registry.js';
import { buildStockGl, toPostingLines } from '../stock/gl.js';
import { manufacturingPriceGroup } from './bom-types.js';
import { MANUFACTURING_SUBSYSTEM } from './subsystem.js';
import { WORK_ORDER } from './work-order-types.js';

/**
 * The three papers of dots 3 and 5 (docs/design/san-xuat-fields/dot-3-xuat-nvl.md, dot-5-nhap-thanh-pham.md): Phiếu xuất nguyên liệu
 * (`manufactureTransfer`), Phiếu tiêu hao (`manufactureConsumption`) and Phiếu nhập thành phẩm (`manufactureEntry`). Their tables are the
 * shells of `202612250100_manufacturing_foundation` with the columns of `202612260400_manufacturing_material_papers`; a change to a
 * field here needs a new migration. They replace the three `shell(...)` types of `types.ts` when the papers are joined to the application
 * (the list "nối sau commit" at the end of dot-5-nhap-thanh-pham.md); they move stock, so every one posts through the stock ledger
 * (`material-register.ts`). The rules each save runs are `material-rules.ts`.
 *
 * All three come from a work order (`sources`): the order counts them below it, which moves it from "Chưa bắt đầu" to "Đang làm" and, with
 * the entries, to "Hoàn thành" (the engine's `settle`). The money is the group "Giá và chi phí": a worker on the floor sees no price.
 */
export const MANUFACTURE_TRANSFER = 'manufactureTransfer';
export const MANUFACTURE_CONSUMPTION = 'manufactureConsumption';
export const MANUFACTURE_ENTRY = 'manufactureEntry';

const MONEY = [21, 9] as const;

const named =
  (type: string) =>
  (
    name: string,
    definition: Omit<DocumentFieldDefinition, 'title'>,
  ): DocumentFieldDefinition => ({
    ...definition,
    title: `manufacturing.${type}.fields.${name}`,
  });

const kit = (type: string) => {
  const f = named(type);
  return {
    f,
    num: (name: string, extra: object = {}) =>
      f(name, { type: 'decimal', digits: MONEY, ...extra }),
    flag: (name: string, value: boolean, extra: object = {}) =>
      f(name, { type: 'boolean', default: value, ...extra }),
    cat: (name: string, catalog: string, extra: object = {}) =>
      f(name, { type: 'catalog', catalog, ...extra }),
  };
};

/** The fields every paper's line has: the item, the quantity in the unit written and in the stock unit, the batch, the rate and amount. */
function lineFields(type: string, withTarget: boolean) {
  const { f, num, cat } = kit(type);
  return {
    itemId: cat('itemId', 'item', {
      required: true,
      filterable: true,
      pickWhere: { isStockItem: true },
    }),
    itemName: f('itemName', { type: 'string' }),
    qty: num('qty', { required: true, min: 0 }),
    uomId: cat('uomId', 'uom', { filterable: false }),
    conversionFactor: num('conversionFactor', { min: 0 }),
    stockQty: num('stockQty', { min: 0 }),
    sourceWarehouseId: cat('sourceWarehouseId', 'warehouse', {
      filterable: false,
      pickWhere: { isGroup: false },
    }),
    ...(withTarget
      ? {
          targetWarehouseId: cat('targetWarehouseId', 'warehouse', {
            filterable: false,
            pickWhere: { isGroup: false },
          }),
        }
      : {}),
    // The row of the work order this one is for (kept so two rows of one item stay apart).
    workOrderItemId: f('workOrderItemId', { type: 'string', maxLength: 64 }),
    batchNo: f('batchNo', { type: 'string', maxLength: 140 }),
    serialNo: f('serialNo', { type: 'text' }),
    rate: num('rate', { min: 0, noCopy: true }),
    amount: num('amount', { min: 0, noCopy: true }),
  };
}

/**
 * The posting path reads the entries the stock rows of the paper make (`buildStockGl`, whose composer `material-register.ts` joins); nothing
 * here works a number out. Without it an approval stops at `PostingService.post` ("declares no accounting").
 */
const accountingOf = (type: string) => ({
  postingDate: 'postingDate',
  // A difference of half a unit is the round-off of the money, as the invoices say.
  balanceAllowance: 'half' as const,
  build: async (context: {
    readonly connection: Parameters<typeof buildStockGl>[0];
    readonly record: { readonly id?: unknown };
  }) =>
    toPostingLines(
      await buildStockGl(context.connection, {
        type,
        id: String(context.record.id),
      }),
    ),
});

const LINE_MONEY = { items: ['rate', 'amount'] } as const;

export function manufactureTransferType(): DocumentType {
  const { f, num, flag, cat } = kit('manufactureTransfer');
  return defineDocumentType({
    key: MANUFACTURE_TRANSFER,
    collection: 'manufactureTransfers',
    kind: 'document',
    title: 'manufacturing.docs.manufactureTransfer.title',
    subsystem: MANUFACTURING_SUBSYSTEM,
    sources: [WORK_ORDER],
    // "Return Components" is offered on a completed or closed order only (work_order.js:340-352).
    finishedSources: [WORK_ORDER],
    numbering: {
      pattern: 'XNL-{YYYY}-{#####}',
      reset: 'year',
      dateField: 'postingDate',
    },
    fields: {
      postingDate: f('postingDate', { type: 'date', filterable: true }),
      postingTime: f('postingTime', { type: 'string', maxLength: 8 }),
      workOrderId: f('workOrderId', {
        type: 'string',
        maxLength: 64,
        required: true,
        filterable: true,
      }),
      fromWarehouseId: cat('fromWarehouseId', 'warehouse', {
        pickWhere: { isGroup: false },
      }),
      toWarehouseId: cat('toWarehouseId', 'warehouse', {
        pickWhere: { isGroup: false },
      }),
      isReturn: flag('isReturn', false, { filterable: true }),
      isAdditionalTransfer: flag('isAdditionalTransfer', false, {
        filterable: true,
      }),
      fgCompletedQty: num('fgCompletedQty', { min: 0 }),
      totalAmount: num('totalAmount', { min: 0, noCopy: true }),
      remarks: f('remarks', { type: 'text' }),
    },
    lines: [
      {
        key: 'items',
        collection: 'manufactureTransferItems',
        title: 'manufacturing.manufactureTransfer.lines.items',
        fields: lineFields('manufactureTransfer', true),
      },
    ],
    fieldGroups: [manufacturingPriceGroup(['totalAmount'], LINE_MONEY)],
    accounting: accountingOf(MANUFACTURE_TRANSFER),
  });
}

export function manufactureConsumptionType(): DocumentType {
  const { f, num, cat } = kit('manufactureConsumption');
  return defineDocumentType({
    key: MANUFACTURE_CONSUMPTION,
    collection: 'manufactureConsumptions',
    kind: 'document',
    title: 'manufacturing.docs.manufactureConsumption.title',
    subsystem: MANUFACTURING_SUBSYSTEM,
    sources: [WORK_ORDER],
    numbering: {
      pattern: 'TH-{YYYY}-{#####}',
      reset: 'year',
      dateField: 'postingDate',
    },
    fields: {
      postingDate: f('postingDate', { type: 'date', filterable: true }),
      postingTime: f('postingTime', { type: 'string', maxLength: 8 }),
      workOrderId: f('workOrderId', {
        type: 'string',
        maxLength: 64,
        required: true,
        filterable: true,
      }),
      fromWarehouseId: cat('fromWarehouseId', 'warehouse', {
        pickWhere: { isGroup: false },
      }),
      totalAmount: num('totalAmount', { min: 0, noCopy: true }),
      remarks: f('remarks', { type: 'text' }),
    },
    lines: [
      {
        key: 'items',
        collection: 'manufactureConsumptionItems',
        title: 'manufacturing.manufactureConsumption.lines.items',
        fields: lineFields('manufactureConsumption', false),
      },
    ],
    fieldGroups: [manufacturingPriceGroup(['totalAmount'], LINE_MONEY)],
    accounting: accountingOf(MANUFACTURE_CONSUMPTION),
  });
}

export function manufactureEntryType(): DocumentType {
  const { f, num, cat } = kit('manufactureEntry');
  return defineDocumentType({
    key: MANUFACTURE_ENTRY,
    collection: 'manufactureEntries',
    kind: 'document',
    title: 'manufacturing.docs.manufactureEntry.title',
    subsystem: MANUFACTURING_SUBSYSTEM,
    sources: [WORK_ORDER],
    numbering: {
      pattern: 'NTP-{YYYY}-{#####}',
      reset: 'year',
      dateField: 'postingDate',
    },
    fields: {
      postingDate: f('postingDate', { type: 'date', filterable: true }),
      postingTime: f('postingTime', { type: 'string', maxLength: 8 }),
      workOrderId: f('workOrderId', {
        type: 'string',
        maxLength: 64,
        required: true,
        filterable: true,
      }),
      // The finished good of an order of several items this entry brings in.
      workOrderProductId: f('workOrderProductId', {
        type: 'string',
        maxLength: 64,
        filterable: true,
      }),
      // The finished good of the order, written by the server.
      itemId: cat('itemId', 'item', { filterable: true }),
      itemName: f('itemName', { type: 'string' }),
      bomId: f('bomId', { type: 'string', maxLength: 64 }),
      uomId: cat('uomId', 'uom', { filterable: false }),
      fromWarehouseId: cat('fromWarehouseId', 'warehouse', {
        pickWhere: { isGroup: false },
      }),
      toWarehouseId: cat('toWarehouseId', 'warehouse', {
        pickWhere: { isGroup: false },
      }),
      // What was made, what was lost in making it, and what reaches the warehouse (`fgCompletedQty - processLossQty`).
      fgCompletedQty: num('fgCompletedQty', { min: 0 }),
      processLossQty: num('processLossQty', { min: 0 }),
      fgQty: num('fgQty', { min: 0, noCopy: true }),
      batchNo: f('batchNo', { type: 'string', maxLength: 140 }),
      // The dates of the batch this entry makes for a finished good kept by batch (ignored for a batch that exists).
      manufacturingDate: f('manufacturingDate', { type: 'date' }),
      expiryDate: f('expiryDate', { type: 'date' }),
      rate: num('rate', { min: 0, noCopy: true }),
      totalOutgoingValue: num('totalOutgoingValue', {
        min: 0,
        noCopy: true,
      }),
      totalAdditionalCosts: num('totalAdditionalCosts', {
        min: 0,
        noCopy: true,
      }),
      operatingCost: num('operatingCost', { min: 0, noCopy: true }),
      consumptionValue: num('consumptionValue', { min: 0, noCopy: true }),
      totalAmount: num('totalAmount', { min: 0, noCopy: true }),
      remarks: f('remarks', { type: 'text' }),
    },
    lines: [
      {
        key: 'items',
        collection: 'manufactureEntryItems',
        title: 'manufacturing.manufactureEntry.lines.items',
        fields: lineFields('manufactureEntry', false),
      },
      {
        key: 'costs',
        collection: 'manufactureEntryCosts',
        title: 'manufacturing.manufactureEntry.lines.costs',
        fields: {
          description: f('description', { type: 'text', required: true }),
          amount: num('amount', { required: true, min: 0 }),
          expenseAccountId: cat('expenseAccountId', 'account', {
            filterable: false,
          }),
        },
      },
    ],
    fieldGroups: [
      manufacturingPriceGroup(
        [
          'rate',
          'totalOutgoingValue',
          'totalAdditionalCosts',
          'operatingCost',
          'consumptionValue',
          'totalAmount',
        ],
        { items: ['rate', 'amount'], costs: ['amount', 'expenseAccountId'] },
      ),
    ],
    accounting: accountingOf(MANUFACTURE_ENTRY),
  });
}

/** The three papers, in the order they are registered (after the work order they come from). */
export const materialPaperTypes = (): readonly DocumentType[] => [
  manufactureTransferType(),
  manufactureConsumptionType(),
  manufactureEntryType(),
];

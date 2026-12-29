import {
  defineDocumentType,
  type DocumentFieldDefinition,
  type DocumentType,
  type DocumentTypeDefinition,
} from '../../../documents/registry.js';
import { PURCHASE_ORDER } from '../../../purchasing/documents.js';
import { SALES_ORDER } from '../../../sales/documents.js';
import { STOCK_SUBSYSTEM } from '../../../stock/documents.js';

/**
 * Phiếu nhập kho and Phiếu xuất kho (docs/superpowers/specs/2026-12-28-dtvina-design.md, 3.3): the one paper a person writes
 * when goods come in or go out. It holds no stock, no debt and no progress of its own: confirming it makes the server write the core's voucher
 * (`hidden.ts`), whose figures are the only ones. `hiddenType` and `hiddenId` name that voucher; they are columns of the
 * table and not fields, so no client reads or writes them.
 *
 * The tables are those of `202612310900_dtv_goods_slips`; a change to a field here needs a new migration.
 */
export const DTV_GOODS_RECEIPT = 'dtvGoodsReceipt';
export const GOODS_RECEIPTS = 'dtvGoodsReceipts';
export const GOODS_RECEIPT_ITEMS = 'dtvGoodsReceiptItems';
export const DTV_GOODS_ISSUE = 'dtvGoodsIssue';
export const GOODS_ISSUES = 'dtvGoodsIssues';
export const GOODS_ISSUE_ITEMS = 'dtvGoodsIssueItems';

const MONEY = [21, 9] as const;

const field =
  (type: string) =>
  (
    name: string,
    definition: Omit<DocumentFieldDefinition, 'title'>,
  ): DocumentFieldDefinition => ({
    ...definition,
    title: `dtvGoods.${type}.fields.${name}`,
  });

/** Where the two slips differ; everything else is one shape. */
interface SlipShape {
  readonly key: string;
  readonly collection: string;
  readonly itemCollection: string;
  readonly prefix: string;
  readonly party: 'supplier' | 'customer';
  readonly order: typeof PURCHASE_ORDER | typeof SALES_ORDER;
  /** What the order keeps of a line that has moved; the core writes it when the hidden invoice takes effect. */
  readonly moved: string;
  /** The money of the slip is that of its order: the buying price, or the selling price. */
  readonly money: 'cost' | 'price';
  readonly fields?: DocumentTypeDefinition['fields'];
}

function slipType(shape: SlipShape): DocumentType {
  const { key, party, order } = shape;
  const f = field(key);
  return defineDocumentType({
    key,
    collection: shape.collection,
    kind: 'document',
    title: `dtvGoods.${key}.title`,
    subsystem: STOCK_SUBSYSTEM,
    numbering: {
      pattern: `${shape.prefix}-{YYYY}-{#####}`,
      reset: 'year',
      dateField: 'postingDate',
    },
    sources: [order],
    fields: {
      postingDate: f('postingDate', {
        type: 'date',
        required: true,
        filterable: true,
      }),
      [`${party}Id`]: f(`${party}Id`, {
        type: 'catalog',
        catalog: party,
        filterable: true,
      }),
      [`${order}Id`]: f(`${order}Id`, {
        type: 'string',
        maxLength: 64,
        filterable: true,
      }),
      warehouseId: f('warehouseId', {
        type: 'catalog',
        catalog: 'warehouse',
        pickWhere: { isGroup: false },
      }),
      ...shape.fields,
      remarks: f('remarks', { type: 'text' }),
      // VAT included. Counted from the lines while it is a draft; the figure of the hidden voucher once confirmed.
      totalAmount: f('totalAmount', {
        type: 'decimal',
        digits: MONEY,
        noCopy: true,
      }),
    },
    fieldGroups: [
      {
        key: shape.money,
        title: `docs.groups.${shape.money}`,
        highRisk: true,
        fields: ['totalAmount'],
        lines: { items: ['rate', 'vatPercent'] },
      },
    ],
    lines: [
      {
        key: 'items',
        collection: shape.itemCollection,
        title: `dtvGoods.${key}.lines.items`,
        fields: {
          itemId: f('itemId', {
            type: 'catalog',
            catalog: 'item',
            required: true,
            pickWhere: { isStockItem: true },
          }),
          // In the unit of the order line; in the stock unit when the goods come with no order.
          qty: f('qty', { type: 'decimal', digits: MONEY, required: true }),
          rate: f('rate', { type: 'decimal', digits: MONEY, min: 0 }),
          vatPercent: f('vatPercent', {
            type: 'decimal',
            digits: [9, 4],
            min: 0,
            max: 100,
          }),
          warehouseId: f('warehouseId', {
            type: 'catalog',
            catalog: 'warehouse',
            pickWhere: { isGroup: false },
          }),
          [`${order}Id`]: f(`${order}Id`, {
            type: 'string',
            maxLength: 64,
          }),
          [`${order}ItemId`]: f(`${order}ItemId`, {
            type: 'string',
            maxLength: 64,
          }),
        },
      },
    ],
    process: {
      from: {
        [order]: {
          fields: { [`${party}Id`]: party, warehouseId: 'setWarehouse' },
          lines: {
            line: 'items',
            from: 'items',
            fields: {
              itemId: 'itemCode',
              rate: 'rate',
              warehouseId: 'warehouse',
            },
            quantity: { from: 'qty', to: 'qty' },
            takenFrom: shape.moved,
            goodsOnly: true,
            into: { document: `${order}Id`, line: `${order}ItemId` },
          },
        },
      },
      rules: {
        submit: async ({ lineCount }) =>
          (await lineCount('items')) > 0 || {
            code: 'DTV_GOODS_NO_ITEMS',
            field: 'lines',
            message: 'The slip has no item line.',
          },
      },
    },
  });
}

export const goodsReceiptType = (): DocumentType =>
  slipType({
    key: DTV_GOODS_RECEIPT,
    collection: GOODS_RECEIPTS,
    itemCollection: GOODS_RECEIPT_ITEMS,
    prefix: 'PN',
    party: 'supplier',
    order: PURCHASE_ORDER,
    moved: 'receivedQty',
    money: 'cost',
  });

export const goodsIssueType = (): DocumentType =>
  slipType({
    key: DTV_GOODS_ISSUE,
    collection: GOODS_ISSUES,
    itemCollection: GOODS_ISSUE_ITEMS,
    prefix: 'PX',
    // Not `required`: the order names the customer, so a draft made from one leaves it out (`issue.ts` asks for it).
    party: 'customer',
    order: SALES_ORDER,
    moved: 'deliveredQty',
    money: 'price',
    fields: { address: field(DTV_GOODS_ISSUE)('address', { type: 'text' }) },
  });

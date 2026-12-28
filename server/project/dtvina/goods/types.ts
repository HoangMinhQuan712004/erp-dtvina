import {
  defineDocumentType,
  type DocumentFieldDefinition,
  type DocumentType,
} from '../../../documents/registry.js';
import { PURCHASE_ORDER } from '../../../purchasing/documents.js';
import { STOCK_SUBSYSTEM } from '../../../stock/documents.js';

/**
 * Phiếu nhập kho (docs/superpowers/specs/2026-12-28-dtvina-design.md, 3.3): the one paper a person writes when goods come in.
 * It holds no stock, no debt and no progress of its own: confirming it makes the server write the core's voucher
 * (`hidden.ts`), whose figures are the only ones. `hiddenType` and `hiddenId` name that voucher; they are columns of the
 * table and not fields, so no client reads or writes them.
 *
 * The tables are those of `202612310900_dtv_goods_slips`; a change to a field here needs a new migration.
 */
export const DTV_GOODS_RECEIPT = 'dtvGoodsReceipt';
export const GOODS_RECEIPTS = 'dtvGoodsReceipts';
export const GOODS_RECEIPT_ITEMS = 'dtvGoodsReceiptItems';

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

export function goodsReceiptType(): DocumentType {
  const f = field(DTV_GOODS_RECEIPT);
  return defineDocumentType({
    key: DTV_GOODS_RECEIPT,
    collection: GOODS_RECEIPTS,
    kind: 'document',
    title: 'dtvGoods.dtvGoodsReceipt.title',
    subsystem: STOCK_SUBSYSTEM,
    numbering: {
      pattern: 'PNK-{YYYY}-{#####}',
      reset: 'year',
      dateField: 'postingDate',
    },
    sources: [PURCHASE_ORDER],
    fields: {
      postingDate: f('postingDate', {
        type: 'date',
        required: true,
        filterable: true,
      }),
      supplierId: f('supplierId', {
        type: 'catalog',
        catalog: 'supplier',
        filterable: true,
      }),
      purchaseOrderId: f('purchaseOrderId', {
        type: 'string',
        maxLength: 64,
        filterable: true,
      }),
      warehouseId: f('warehouseId', {
        type: 'catalog',
        catalog: 'warehouse',
        pickWhere: { isGroup: false },
      }),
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
        key: 'cost',
        title: 'docs.groups.cost',
        highRisk: true,
        fields: ['totalAmount'],
        lines: { items: ['rate', 'vatPercent'] },
      },
    ],
    lines: [
      {
        key: 'items',
        collection: GOODS_RECEIPT_ITEMS,
        title: 'dtvGoods.dtvGoodsReceipt.lines.items',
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
          purchaseOrderId: f('purchaseOrderId', {
            type: 'string',
            maxLength: 64,
          }),
          purchaseOrderItemId: f('purchaseOrderItemId', {
            type: 'string',
            maxLength: 64,
          }),
        },
      },
    ],
    process: {
      from: {
        [PURCHASE_ORDER]: {
          fields: { supplierId: 'supplier', warehouseId: 'setWarehouse' },
          lines: {
            line: 'items',
            from: 'items',
            fields: {
              itemId: 'itemCode',
              rate: 'rate',
              warehouseId: 'warehouse',
            },
            quantity: { from: 'qty', to: 'qty' },
            // The core keeps it when the hidden invoice brings the goods in.
            takenFrom: 'receivedQty',
            goodsOnly: true,
            into: { document: 'purchaseOrderId', line: 'purchaseOrderItemId' },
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

import {
  defineDocumentType,
  type DocumentFieldGroup,
  type DocumentType,
  type DocumentTypeDefinition,
} from '../documents/registry.js';
import { CHARGE_TYPES } from './charge-types.js';
import { fieldsOf } from './documents.js';
import { PURCHASING_SUBSYSTEM } from './types.js';

/**
 * Phân bổ chi phí mua (docs/design/mua-hang-fields/dot-4-tra-hang-va-chi-phi.md, mục 2 and 8). Its tables are
 * `database/main/migrations/202612210100_landed_costs.ts`; a change to a field here needs a new migration.
 */
export const LANDED_COST = 'landedCostVoucher';
export const LANDED_COST_COLLECTION = 'landedCostVouchers';
export const LANDED_COST_RECEIPTS_COLLECTION = 'landedCostReceipts';
export const LANDED_COST_CHARGES_COLLECTION = 'landedCostCharges';
export const LANDED_COST_ITEMS_COLLECTION = 'landedCostItems';
export const RECEIPT_CHARGES_COLLECTION = 'purchaseReceiptCharges';

export const SOURCE_KINDS = ['invoice', 'manual'] as const;
export const DISTRIBUTE_BY = ['amount', 'qty', 'manual'] as const;
export type DistributeBy = (typeof DISTRIBUTE_BY)[number];
/** The documents a voucher takes goods from. */
export const RECEIVING_TYPES = ['purchaseReceipt', 'purchaseInvoice'] as const;
export type ReceivingType = (typeof RECEIVING_TYPES)[number];
/** `paymentSource` of a charge paid at once: the company's cash, or the id of a bank account. Empty: still owed. */
export const PAID_CASH = 'cash';

const h = fieldsOf('landedCost');
const lr = fieldsOf('landedCostReceipt');
const lc = fieldsOf('landedCostCharge');
const li = fieldsOf('landedCostItem');

/** "Giá": what the goods cost before and after. The charges themselves are typed by whoever paid them. */
const prices: DocumentFieldGroup = {
  key: 'price',
  title: 'purchasingDocs.groups.price',
  fields: ['totalToStock', 'totalToIssued', 'booking'],
  lines: {
    items: [
      'amountBefore',
      'manualAmount',
      'chargeShares',
      'total',
      'toStock',
      'toIssued',
      'rateBefore',
      'rateAfter',
    ],
  },
};

const landedCost = (): DocumentTypeDefinition => ({
  key: LANDED_COST,
  collection: LANDED_COST_COLLECTION,
  kind: 'document',
  title: 'purchasingDocs.landedCost.title',
  subsystem: PURCHASING_SUBSYSTEM,
  numbering: {
    pattern: 'PBCP-{YYYY}-{#####}',
    reset: 'year',
    dateField: 'postingDate',
  },
  fields: {
    postingDate: h.date('postingDate', { filterable: true }),
    postingTime: h.str('postingTime', 8),
    distributeBy: h.choice('distributeBy', DISTRIBUTE_BY, 'amount'),
    remarks: h.txt('remarks'),
    receiptNumbers: h.str('receiptNumbers', 500, {
      searchable: true,
      noCopy: true,
    }),
    totalCharges: h.num('totalCharges', { noCopy: true }),
    totalToStock: h.num('totalToStock', { noCopy: true }),
    totalToIssued: h.num('totalToIssued', { noCopy: true }),
    cashConfirmed: h.flag('cashConfirmed', { noCopy: true }),
    // Written by the server: when it was confirmed, and the debit side of its entry, so the books are built the same again.
    approvedAt: {
      type: 'datetime',
      title: 'purchasingDocs.landedCost.fields.approvedAt',
      noCopy: true,
    },
    booking: { ...h.txt('booking'), noCopy: true },
  },
  fieldGroups: [prices],
  lines: [
    {
      key: 'receipts',
      collection: LANDED_COST_RECEIPTS_COLLECTION,
      title: 'purchasingDocs.landedCost.lines.receipts',
      fields: {
        receiptType: lr.choice('receiptType', RECEIVING_TYPES),
        receiptId: lr.str('receiptId', 64),
        receiptNumber: lr.str('receiptNumber', 64),
        receiptDate: lr.date('receiptDate'),
        supplierName: lr.str('supplierName'),
      },
    },
    {
      key: 'charges',
      collection: LANDED_COST_CHARGES_COLLECTION,
      title: 'purchasingDocs.landedCost.lines.charges',
      fields: {
        chargeType: lc.choice('chargeType', CHARGE_TYPES),
        description: lc.str('description'),
        sourceKind: lc.choice('sourceKind', SOURCE_KINDS),
        purchaseInvoice: lc.str('purchaseInvoice', 64),
        purchaseInvoiceItem: lc.str('purchaseInvoiceItem', 64),
        invoiceNumber: lc.str('invoiceNumber', 64),
        supplier: lc.cat('supplier', 'supplier'),
        payeeName: lc.str('payeeName'),
        paymentSource: lc.str('paymentSource', 64),
        amount: lc.num('amount'),
        creditAccount: lc.cat('creditAccount', 'account'),
        costCenter: lc.cat('costCenter', 'costCenter'),
        paymentNumber: lc.str('paymentNumber', 64),
      },
    },
    {
      key: 'items',
      collection: LANDED_COST_ITEMS_COLLECTION,
      title: 'purchasingDocs.landedCost.lines.items',
      fields: {
        receiptType: li.choice('receiptType', RECEIVING_TYPES),
        receiptId: li.str('receiptId', 64),
        receiptItemId: li.str('receiptItemId', 64),
        receiptNumber: li.str('receiptNumber', 64),
        itemCode: li.cat('itemCode', 'item'),
        itemName: li.str('itemName'),
        warehouse: li.cat('warehouse', 'warehouse'),
        batchNo: li.str('batchNo', 140),
        uom: li.cat('uom', 'uom'),
        lineQty: li.num('lineQty'),
        stockUom: li.str('stockUom', 64),
        receivedQty: li.num('receivedQty'),
        amountBefore: li.num('amountBefore'),
        remainingQty: li.num('remainingQty'),
        manualAmount: li.num('manualAmount'),
        chargeShares: li.txt('chargeShares'),
        total: li.num('total'),
        toStock: li.num('toStock'),
        toIssued: li.num('toIssued'),
        rateBefore: li.num('rateBefore'),
        rateAfter: li.num('rateAfter'),
      },
    },
  ],
  afterApproval: { fields: ['remarks'] },
});

export function landedCostType(
  accounting: DocumentTypeDefinition['accounting'],
): DocumentType {
  return defineDocumentType({ ...landedCost(), accounting });
}

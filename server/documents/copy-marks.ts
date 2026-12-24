/**
 * What a copy of a record does not take, beyond what the type declares with `noCopy` itself. Two kinds, kept in one
 * table so the types can be held against ERPNext's doctypes side by side:
 *
 * - `figure`: what has been done of the record by the documents made from it (delivered, billed, ordered, produced…).
 *   No copy carries it, neither Nhân bản nor Sửa đổi, and Xác nhận starts it at nothing: before the first approval no
 *   document can have been made from the record.
 * - `noCopy`: ERPNext's `no_copy`. Nhân bản and variants leave it out; Sửa đổi carries it, as `frappe.model.copy_doc`
 *   does with `from_amend` (create_new.js). Links to lines of other documents, outside numbers, what posting computes.
 */
import type {
  DocumentFieldDefinition,
  DocumentLineDefinition,
  DocumentType,
} from './registry.js';

interface Marks {
  readonly header?: readonly string[];
  readonly lines?: Readonly<Record<string, readonly string[]>>;
}

const SCHEDULE_PAID = ['paidAmount', 'basePaidAmount'];
const SCHEDULE_OWED = ['outstanding', 'baseOutstanding'];

const FIGURES: Readonly<Record<string, Marks>> = {
  salesOrder: {
    header: ['advancePaid'],
    lines: {
      items: [
        'deliveredQty',
        'invoicedQty',
        'returnedQty',
        'workOrderQty',
        'producedQty',
      ],
      paymentSchedule: SCHEDULE_PAID,
    },
  },
  quotation: {
    lines: { items: ['orderedQty'], paymentSchedule: SCHEDULE_PAID },
  },
  deliveryNote: {
    header: ['progressInvoiced', 'progressReturned'],
    lines: { items: ['invoicedQty', 'returnedQty'] },
  },
  salesInvoice: {
    header: ['progressReturned'],
    lines: { items: ['returnedQty'], paymentSchedule: SCHEDULE_PAID },
  },
  purchaseOrder: {
    header: ['advancePaid'],
    lines: {
      items: ['receivedQty', 'invoicedQty'],
      paymentSchedule: SCHEDULE_PAID,
    },
  },
  purchaseReceipt: {
    header: ['progressInvoiced', 'progressReturned'],
    lines: { items: ['invoicedQty', 'returnedQty', 'returnedToSupplierQty'] },
  },
  purchaseInvoice: {
    header: ['progressReceived'],
    lines: { paymentSchedule: SCHEDULE_PAID },
  },
  materialRequest: { lines: { items: ['orderedQty', 'receivedQty'] } },
  supplierQuotation: { lines: { items: ['orderedQty'] } },
  stockEntry: {
    header: ['perTransferred'],
    lines: { items: ['transferredQty'] },
  },
  workOrder: {
    header: [
      'producedQty',
      'processLossQty',
      'materialTransferredForManufacturing',
      'additionalTransferredQty',
      'actualOperatingCost',
    ],
    lines: {
      items: ['transferredQty', 'consumedQty', 'returnedQty'],
      operations: [
        'completedQty',
        'processLossQty',
        'actualOperatingCost',
        'actualOperationTime',
      ],
    },
  },
};

const NO_COPY: Readonly<Record<string, Marks>> = {
  salesOrder: { lines: { paymentSchedule: SCHEDULE_OWED } },
  quotation: { lines: { paymentSchedule: SCHEDULE_OWED } },
  deliveryNote: { header: ['poNo', 'driverName', 'lrNo', 'lrDate', 'vehicleNo'] },
  salesInvoice: {
    header: ['poNo', 'outstandingAmount', 'paymentStatus', 'totalAdvance'],
    lines: {
      items: ['salesInvoiceItem'],
      advances: ['*'],
      paymentSchedule: SCHEDULE_OWED,
    },
  },
  purchaseOrder: {
    lines: {
      items: [
        'materialRequest',
        'materialRequestItem',
        'supplierQuotation',
        'supplierQuotationItem',
      ],
      paymentSchedule: SCHEDULE_OWED,
    },
  },
  purchaseReceipt: {
    header: ['lrNo'],
    lines: {
      items: [
        'purchaseOrder',
        'purchaseOrderItem',
        'purchaseInvoice',
        'purchaseInvoiceItem',
        'qualityInspection',
      ],
    },
  },
  purchaseInvoice: {
    header: [
      'billNo',
      'billDate',
      'outstandingAmount',
      'paymentStatus',
      'totalAdvance',
      'clearanceDate',
    ],
    lines: {
      items: [
        'purchaseOrder',
        'purchaseOrderItem',
        'purchaseReceipt',
        'purchaseReceiptItem',
        'purchaseInvoiceItem',
        'qualityInspection',
      ],
      advances: ['*'],
      paymentSchedule: SCHEDULE_OWED,
    },
  },
  supplierQuotation: { lines: { items: ['requestForQuotationItem'] } },
  requestForQuotation: { lines: { suppliers: ['quoteStatus'] } },
  stockEntry: {
    header: ['transitStatus'],
    lines: {
      items: [
        'againstStockEntry',
        'steDetail',
        'materialRequest',
        'materialRequestItem',
        'qualityInspection',
      ],
    },
  },
  journalEntry: {
    header: ['chequeNo', 'chequeDate'],
    lines: {
      accounts: [
        'referenceType',
        'referenceName',
        'referenceDueDate',
        'referenceDetailNo',
        'advanceVoucherType',
        'advanceVoucherNo',
      ],
    },
  },
  bankTransaction: { lines: { paymentEntries: ['clearanceDate'] } },
  asset: {
    header: [
      'disposalDate',
      'journalEntryForScrap',
      'splitFrom',
      'purchaseReceipt',
      'purchaseInvoice',
      'bookedFixedAsset',
      'deprEntryPostingStatus',
    ],
  },
  assetValueAdjustment: { header: ['journalEntry'] },
};

/** `*` in a line table's marks: the whole table is left out of a copy. */
function markedFields(
  fields: Readonly<Record<string, DocumentFieldDefinition>>,
  figures: readonly string[],
  noCopy: readonly string[],
): Record<string, DocumentFieldDefinition> {
  return Object.fromEntries(
    Object.entries(fields).map(([name, field]) => [
      name,
      figures.includes(name)
        ? { ...field, figure: true, noCopy: true }
        : noCopy.includes(name)
          ? { ...field, noCopy: true }
          : field,
    ]),
  );
}

export function withCopyMarks(type: DocumentType): DocumentType {
  const figures = FIGURES[type.key];
  const noCopy = NO_COPY[type.key];
  if (!figures && !noCopy) return type;
  return {
    ...type,
    fields: markedFields(
      type.fields,
      figures?.header ?? [],
      noCopy?.header ?? [],
    ),
    lines: type.lines.map((line): DocumentLineDefinition => {
      const dropped = noCopy?.lines?.[line.key] ?? [];
      return {
        ...line,
        fields: markedFields(
          line.fields,
          figures?.lines?.[line.key] ?? [],
          dropped,
        ),
        ...(dropped.includes('*') ? { noCopy: true } : {}),
      };
    }),
  };
}

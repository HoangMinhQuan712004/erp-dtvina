import {
  defineDocumentType,
  type DocumentFieldDefinition,
  type DocumentType,
  type DocumentTypeDefinition,
} from '../documents/registry.js';

/**
 * The quality inspection ("Phiếu kiểm", ERPNext `Quality Inspection`; docs/design/kho-fields/k7-chat-luong-chot-ky-tai-san.md, part A). Its
 * tables are `database/main/migrations/202612240300_quality_inspection.ts`; a change to a field here needs a new migration. The three
 * catalogs it reads (parameter group, parameter, template) are in `server/catalogs/types.ts`. It posts nothing: no stock ledger row and
 * no entry.
 *
 * What the server fills and the person does not enter: `reportDate`, `inspectedBy`, `itemName`, `description`, `qualityInspectionTemplate`
 * (from the item), `referenceNumber`, `childRowReference`, the readings of the template and, on every reading, `status` unless the
 * reading is judged by hand; on the head `inspectionStatus` unless `manualInspection`.
 */
export const QUALITY_INSPECTION = 'qualityInspection';
export const QUALITY_INSPECTION_COLLECTION = 'qualityInspections';
export const QUALITY_READINGS = 'readings';
export const QUALITY_READINGS_COLLECTION = 'qualityInspectionReadings';

export const INSPECTION_TYPES = ['Incoming', 'Outgoing', 'InProcess'] as const;
export const INSPECTION_RESULTS = ['Accepted', 'Rejected'] as const;
export const ACTIONS = ['Stop', 'Warn'] as const;
export type InspectionAction = (typeof ACTIONS)[number];

/**
 * The vouchers an inspection can point at, with the table of the voucher and of its rows, the item flag that says a row is inspected
 * (`INSPECTION_FIELDNAME_MAP`, quality_inspection_service.py), and which way the goods go. A voucher is added here when its rows have
 * a `qualityInspection` column (the delivery note and the sales invoice, when Bán hàng makes their rows: k7 A8).
 */
export interface InspectedType {
  readonly header: string;
  readonly lines: string;
  /** The item flag; none for a stock entry, whose rows are inspected by the purpose of the entry. */
  readonly flag: 'inspectionRequiredBeforePurchase' | 'inspectionRequiredBeforeDelivery' | null;
  readonly direction: 'Incoming' | 'Outgoing';
  /** The invoice is inspected only when it moves stock. */
  readonly needsUpdateStock?: true;
  /** The head flag that says the voucher is inspected at all (the stock entry's `inspectionRequired`). */
  readonly needsFlag?: string;
}

export const INSPECTED_TYPES: Readonly<Record<string, InspectedType>> = {
  purchaseReceipt: {
    header: 'purchaseReceipts',
    lines: 'purchaseReceiptItems',
    flag: 'inspectionRequiredBeforePurchase',
    direction: 'Incoming',
  },
  purchaseInvoice: {
    header: 'purchaseInvoices',
    lines: 'purchaseInvoiceItems',
    flag: 'inspectionRequiredBeforePurchase',
    direction: 'Incoming',
    needsUpdateStock: true,
  },
  stockEntry: {
    header: 'stockEntries',
    lines: 'stockEntryItems',
    flag: null,
    direction: 'Incoming',
    needsFlag: 'inspectionRequired',
  },
};

export const INSPECTED_KEYS = Object.keys(INSPECTED_TYPES);

const named =
  (ns: string) =>
  (name: string, definition: Omit<DocumentFieldDefinition, 'title'>): DocumentFieldDefinition => ({
    ...definition,
    title: `stockQuality.${ns}.fields.${name}`,
  });

const head = named('inspection');
const row = named('reading');

const choiceOf = (
  field: typeof head,
  name: string,
  values: readonly string[],
  options: { readonly default?: string; readonly required?: boolean } = {},
): DocumentFieldDefinition =>
  field(name, {
    type: 'choice',
    options: values.map((value) => ({ value, title: `stockQuality.options.${name}.${value}` })),
    filterable: true,
    ...options,
  });

const decimal = [21, 9] as const;

const readingFields = (): Record<string, DocumentFieldDefinition> => {
  const out: Record<string, DocumentFieldDefinition> = {};
  for (let i = 1; i <= 10; i += 1) out[`reading${i}`] = row(`reading${i}`, { type: 'string', maxLength: 140 });
  return out;
};

export const qualityInspectionType = (onStep?: DocumentTypeDefinition['onStep']): DocumentType =>
  defineDocumentType({
    ...(onStep ? { onStep } : {}),
    key: QUALITY_INSPECTION,
    collection: QUALITY_INSPECTION_COLLECTION,
    kind: 'document',
    title: 'stockQuality.title',
    subsystem: 'stock',
    numbering: { pattern: 'KN-{YYYY}-{#####}', reset: 'year', dateField: 'reportDate' },
    fields: {
      reportDate: head('reportDate', { type: 'date', filterable: true }),
      inspectionStatus: choiceOf(head, 'inspectionStatus', INSPECTION_RESULTS),
      manualInspection: head('manualInspection', { type: 'boolean', default: false }),
      inspectionType: choiceOf(head, 'inspectionType', INSPECTION_TYPES, { default: 'Incoming', required: true }),
      referenceType: choiceOf(head, 'referenceType', INSPECTED_KEYS, { required: true }),
      referenceName: head('referenceName', { type: 'string', maxLength: 64, required: true, filterable: true }),
      referenceNumber: head('referenceNumber', { type: 'string', maxLength: 64, searchable: true }),
      itemCode: head('itemCode', {
        type: 'catalog',
        catalog: 'item',
        required: true,
        filterable: true,
        pickWhere: { hasVariants: false },
      }),
      itemName: head('itemName', { type: 'string', maxLength: 255, searchable: true }),
      description: head('description', { type: 'text' }),
      batchNo: head('batchNo', { type: 'string', maxLength: 140, filterable: true }),
      serialNo: head('serialNo', { type: 'text' }),
      sampleSize: head('sampleSize', { type: 'decimal', digits: decimal }),
      qualityInspectionTemplate: head('qualityInspectionTemplate', {
        type: 'catalog',
        catalog: 'qualityInspectionTemplate',
        filterable: true,
      }),
      inspectedBy: head('inspectedBy', { type: 'string', maxLength: 64, filterable: true, ref: 'user' }),
      verifiedBy: head('verifiedBy', { type: 'string', maxLength: 64, ref: 'user' }),
      remarks: head('remarks', { type: 'text', searchable: true }),
      childRowReference: head('childRowReference', { type: 'string', maxLength: 64 }),
    },
    lines: [
      {
        key: QUALITY_READINGS,
        collection: QUALITY_READINGS_COLLECTION,
        title: 'stockQuality.lines.readings',
        fields: {
          specification: row('specification', {
            type: 'catalog',
            catalog: 'qualityInspectionParameter',
            required: true,
            filterable: true,
          }),
          parameterGroup: row('parameterGroup', {
            type: 'catalog',
            catalog: 'qualityInspectionParameterGroup',
            filterable: true,
          }),
          value: row('value', { type: 'string', maxLength: 140 }),
          ...readingFields(),
          readingValue: row('readingValue', { type: 'string', maxLength: 140 }),
          status: choiceOf(row, 'status', INSPECTION_RESULTS),
          numeric: row('numeric', { type: 'boolean', default: true }),
          manualInspection: row('manualInspection', { type: 'boolean', default: false }),
          formulaBasedCriteria: row('formulaBasedCriteria', { type: 'boolean', default: false }),
          minValue: row('minValue', { type: 'decimal', digits: decimal }),
          maxValue: row('maxValue', { type: 'decimal', digits: decimal }),
          acceptanceFormula: row('acceptanceFormula', { type: 'text' }),
        },
      },
    ],
  });

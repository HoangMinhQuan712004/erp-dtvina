import type {
  DocumentFieldGroup,
  DocumentType,
  DocumentTypeDefinition,
} from '../documents/registry.js';
import { defineDocumentType } from '../documents/registry.js';
import { buildInvoiceLines } from './invoice-build.js';
import {
  ITEM_WISE_TAX_FIELDS,
  PAYMENT_SCHEDULE_FIELDS,
  PURCHASE_ADVANCE_FIELDS,
  PURCHASE_HEADER_FIELDS,
  PURCHASE_ITEM_FIELDS,
  PURCHASE_TAX_FIELDS,
  SALES_ADVANCE_FIELDS,
  SALES_HEADER_FIELDS,
  SALES_ITEM_FIELDS,
  SALES_TAX_FIELDS,
} from './invoice-fields.js';
import {
  PURCHASE_INVOICE,
  SALES_INVOICE,
  type InvoiceSpec,
} from './invoice-types.js';
import { AFTER_APPROVAL, afterApprovalOf } from './after-approval.js';
import { afterOutstandingOf, afterStepOf } from './invoices.js';
import { dimensionFields } from './dimension-types.js';
import { taxCategoryField } from './tax-types.js';
import { ACCOUNTING_SUBSYSTEM } from './types.js';
import { flag, text } from './records.js';

/**
 * The sales invoice (Hoá đơn bán) and the purchase invoice (Hoá đơn mua): `sales_invoice.json` and `purchase_invoice.json` with
 * their child tables, every stage-1 field of docs/design/accounting-fields/hoa-don.md 1.1 to 1.10. Their tables are
 * `database/main/migrations/202611281300_accounting_invoices.ts`. The fields are `invoice-fields.ts`, the checks and derived
 * fields `invoice-rules.ts`, the entries they post `invoice-build.ts`, what follows a payment `invoices.ts`.
 *
 * A return (`isReturn`, `returnAgainst`) and a debit note (`isDebitNote`) are the same document with a flag, as in ERPNext; the
 * ledger voucher subtype tells them apart. No approval flow is declared: the shared one ends at Đã duyệt, which posts.
 */

/**
 * The seller's identity number of a bảng kê thu mua is personal data: a person with no grant on the group `identity` reads
 * it in no API, Excel, audit row or print (dot-4 3.1). The supplier's own `idNumber` is in a group of the same key.
 */
const IDENTITY_GROUP: DocumentFieldGroup = {
  key: 'identity',
  title: 'purchasingDocs.groups.identity',
  fields: ['sellerIdNumber'],
};

const HEADER_MONEY = [
  'total',
  'baseTotal',
  'netTotal',
  'baseNetTotal',
  'totalTaxesAndCharges',
  'baseTotalTaxesAndCharges',
  'grandTotal',
  'baseGrandTotal',
  'roundingAdjustment',
  'baseRoundingAdjustment',
  'roundedTotal',
  'baseRoundedTotal',
  'inWords',
  'baseInWords',
  'discountAmount',
  'baseDiscountAmount',
  'additionalDiscountPercentage',
  'totalAdvance',
  'outstandingAmount',
];
const ITEM_MONEY = [
  'priceListRate',
  'basePriceListRate',
  'discountPercentage',
  'discountAmount',
  'rate',
  'amount',
  'netRate',
  'netAmount',
  'baseRate',
  'baseAmount',
  'baseNetRate',
  'baseNetAmount',
];
const TAX_MONEY = [
  'rate',
  'taxAmount',
  'taxAmountAfterDiscountAmount',
  'total',
  'baseTaxAmount',
  'baseTotal',
  'baseTaxAmountAfterDiscountAmount',
  'netAmount',
  'baseNetAmount',
];
const SCHEDULE_MONEY = [
  'paymentAmount',
  'paidAmount',
  'discountedAmount',
  'outstanding',
  'discount',
  'basePaymentAmount',
  'baseOutstanding',
  'basePaidAmount',
];

/** The money of an invoice, of the fields it declares: "Giá bán" on a sales invoice, "Giá mua, giá vốn" on a purchase one. */
function moneyGroup(
  key: 'price' | 'cost',
  parts: {
    readonly header: DocumentTypeDefinition['fields'];
    readonly items: DocumentTypeDefinition['fields'];
    readonly taxes: DocumentTypeDefinition['fields'];
    readonly advances: DocumentTypeDefinition['fields'];
  },
) {
  const of = (fields: object, names: readonly string[]) =>
    names.filter((name) => name in fields);
  return {
    key,
    title: `docs.groups.${key}`,
    highRisk: true,
    fields: of(parts.header, HEADER_MONEY),
    lines: {
      items: of(parts.items, ITEM_MONEY),
      taxes: of(parts.taxes, TAX_MONEY),
      advances: of(parts.advances, ['advanceAmount', 'allocatedAmount']),
      paymentSchedule: of(PAYMENT_SCHEDULE_FIELDS, SCHEDULE_MONEY),
      itemWiseTaxDetails: of(ITEM_WISE_TAX_FIELDS, ['rate', 'amount', 'taxableAmount']),
    },
  };
}

const LINE_TITLES = {
  items: 'accounting.invoice.lines.items',
  taxes: 'accounting.invoice.lines.taxes',
  advances: 'accounting.invoice.lines.advances',
  paymentSchedule: 'accounting.invoice.lines.paymentSchedule',
  itemWiseTaxDetails: 'accounting.invoice.lines.itemWiseTaxDetails',
} as const;

function invoiceType(
  spec: InvoiceSpec,
  parts: {
    readonly header: DocumentTypeDefinition['fields'];
    readonly items: DocumentTypeDefinition['fields'];
    readonly taxes: DocumentTypeDefinition['fields'];
    readonly advances: DocumentTypeDefinition['fields'];
    readonly groups?: readonly DocumentFieldGroup[];
  },
): DocumentType {
  const sales = spec.kind === 'sales';
  const definition: DocumentTypeDefinition = {
    key: spec.type,
    collection: spec.collection,
    kind: 'document',
    title: `accounting.${spec.type}.title`,
    subsystem: ACCOUNTING_SUBSYSTEM,
    // HDB-2026-00001 and HDM-2026-00001, counted again each year by the posting date.
    numbering: {
      pattern: sales ? 'HDB-{YYYY}-{#####}' : 'HDM-{YYYY}-{#####}',
      reset: 'year',
      dateField: 'postingDate',
    },
    // B11: the dimensions and the project, on the head and on each line table of the invoice.
    // B12: the tax category the tax rules read (hoa-don.md 1.1 and 1.7, stage 2).
    fields: { ...parts.header, ...taxCategoryField(), ...dimensionFields() },
    ...(parts.groups ? { fieldGroups: parts.groups } : {}),
    lines: [
      {
        key: 'items',
        collection: spec.lineTables.items,
        title: LINE_TITLES.items,
        fields: { ...parts.items, ...dimensionFields() },
      },
      {
        key: 'taxes',
        collection: spec.lineTables.taxes,
        title: LINE_TITLES.taxes,
        fields: { ...parts.taxes, ...dimensionFields() },
      },
      {
        key: 'advances',
        collection: spec.lineTables.advances,
        title: LINE_TITLES.advances,
        fields: parts.advances,
      },
      {
        key: 'paymentSchedule',
        collection: spec.lineTables.paymentSchedule,
        title: LINE_TITLES.paymentSchedule,
        fields: PAYMENT_SCHEDULE_FIELDS,
      },
      {
        key: 'itemWiseTaxDetails',
        collection: spec.lineTables.itemWiseTaxDetails,
        title: LINE_TITLES.itemWiseTaxDetails,
        fields: ITEM_WISE_TAX_FIELDS,
      },
    ],
    afterApproval: afterApprovalOf(spec.type, AFTER_APPROVAL[spec.type]),
    accounting: {
      postingDate: 'postingDate',
      party: (record) => {
        const id = text(record[spec.party]);
        return id ? { type: spec.party, id } : null;
      },
      partyAccount: (record) => text(record[spec.accountField]),
      // The voucher subtype of ERPNext's ledger: Credit Note for a sales return, Debit Note for a purchase return.
      subtype: (record) =>
        flag(record.isReturn)
          ? sales
            ? 'creditNote'
            : 'debitNote'
          : flag(record.isDebitNote)
            ? 'debitNote'
            : spec.type,
      dueDate: 'dueDate',
      isOpening: 'isOpening',
      remarks: 'remarks',
      // Invoices never merge their lines (sales_invoice.py:1154), and a difference of half a unit is the round-off's.
      balanceAllowance: 'half',
      outstandingColumn: 'outstandingAmount',
      build: (context) =>
        buildInvoiceLines(spec, invoiceTypes()[spec.type], context),
      afterOutstanding: afterOutstandingOf(spec),
      afterStep: afterStepOf(spec),
    },
  };
  return defineDocumentType(definition);
}

let made: Record<InvoiceSpec['type'], DocumentType> | undefined;

/** Both invoice types, made once: the builders read the declaration they belong to. */
export function invoiceTypes(): Record<InvoiceSpec['type'], DocumentType> {
  made ??= {
    salesInvoice: invoiceType(SALES_INVOICE, {
      header: SALES_HEADER_FIELDS,
      items: SALES_ITEM_FIELDS,
      taxes: SALES_TAX_FIELDS,
      advances: SALES_ADVANCE_FIELDS,
      groups: [
        moneyGroup('price', {
          header: SALES_HEADER_FIELDS,
          items: SALES_ITEM_FIELDS,
          taxes: SALES_TAX_FIELDS,
          advances: SALES_ADVANCE_FIELDS,
        }),
        {
          key: 'cost',
          title: 'docs.groups.cost',
          highRisk: true,
          fields: [],
          lines: { items: ['incomingRate'] },
        },
      ],
    }),
    purchaseInvoice: invoiceType(PURCHASE_INVOICE, {
      header: PURCHASE_HEADER_FIELDS,
      items: PURCHASE_ITEM_FIELDS,
      taxes: PURCHASE_TAX_FIELDS,
      advances: PURCHASE_ADVANCE_FIELDS,
      groups: [
        IDENTITY_GROUP,
        moneyGroup('cost', {
          header: PURCHASE_HEADER_FIELDS,
          items: PURCHASE_ITEM_FIELDS,
          taxes: PURCHASE_TAX_FIELDS,
          advances: PURCHASE_ADVANCE_FIELDS,
        }),
      ],
    }),
  };
  return made;
}

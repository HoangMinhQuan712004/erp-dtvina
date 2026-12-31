import {
  defineDocumentType,
  type DocumentFieldDefinition,
  type DocumentType,
} from '../../../documents/registry.js';
import { QUOTATION, SALES_SUBSYSTEM } from '../../../sales/documents.js';

/**
 * Hợp đồng: what is signed with a customer, from a quotation or written by hand. Confirming it means it is signed, and nothing of
 * it changes afterwards. A contract of a quotation holds the quotation's lines, VAT and total (`rules.ts`), because the order is
 * made from the quotation too; one written by hand has lines of its own. What was collected is not kept here: money moves on
 * receipts, and is added up from the orders of the contract (`orders.ts`).
 *
 * The tables are those of `202612311120_dtv_contracts`; a change to a field here needs a new migration.
 */
export const DTV_CONTRACT = 'dtvContract';
export const CONTRACTS = 'dtvContracts';
export const CONTRACT_ITEMS = 'dtvContractItems';

const MONEY = [21, 9] as const;
const PERCENT = [9, 4] as const;

/** Worked out by the server from the lines or the quotation; never taken from a client. */
export const FIGURES = [
  'goodsAmount',
  'discountAmount',
  'chargesAmount',
  'vatAmount',
  'totalAmount',
] as const;
export type Figures = Record<(typeof FIGURES)[number], number>;

const f = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({
  ...definition,
  title: `dtvContract.fields.${name}`,
});
const figure = (name: string): DocumentFieldDefinition =>
  f(name, { type: 'decimal', digits: MONEY, noCopy: true, serverOnly: true });

export const contractType = (): DocumentType =>
  defineDocumentType({
    key: DTV_CONTRACT,
    collection: CONTRACTS,
    kind: 'document',
    title: 'dtvContract.title',
    subsystem: SALES_SUBSYSTEM,
    numbering: {
      pattern: 'HD-{YYYY}-{#####}',
      reset: 'year',
      dateField: 'signDate',
    },
    sources: [QUOTATION],
    // A contract may be put on paper after the goods of its quotation were ordered.
    finishedSources: [QUOTATION],
    fields: {
      title: f('title', { type: 'string', required: true, searchable: true }),
      customerId: f('customerId', {
        type: 'catalog',
        catalog: 'customer',
        required: true,
        filterable: true,
      }),
      // By this name the core checks that the person may open it (`server/documents/source-reach.ts`).
      quotation: f('quotation', {
        type: 'string',
        maxLength: 64,
        filterable: true,
      }),
      signDate: f('signDate', {
        type: 'date',
        required: true,
        filterable: true,
      }),
      startDate: f('startDate', { type: 'date' }),
      endDate: f('endDate', { type: 'date', filterable: true }),
      depositPercent: f('depositPercent', {
        type: 'decimal',
        digits: PERCENT,
        min: 0,
        max: 100,
        default: 30,
      }),
      buyerRep: f('buyerRep', { type: 'string' }),
      sellerRep: f('sellerRep', { type: 'string' }),
      deliveryAddress: f('deliveryAddress', { type: 'text', maxLength: 1000 }),
      terms: f('terms', { type: 'text' }),
      goodsAmount: figure('goodsAmount'),
      discountAmount: figure('discountAmount'),
      chargesAmount: figure('chargesAmount'),
      vatAmount: figure('vatAmount'),
      totalAmount: figure('totalAmount'),
    },
    fieldGroups: [
      {
        key: 'price',
        title: 'docs.groups.price',
        highRisk: true,
        fields: [...FIGURES],
        lines: { items: ['rate', 'vatPercent', 'amount'] },
      },
    ],
    lines: [
      {
        key: 'items',
        collection: CONTRACT_ITEMS,
        title: 'dtvContract.lines.items',
        fields: {
          itemId: f('itemId', {
            type: 'catalog',
            catalog: 'item',
            required: true,
          }),
          uom: f('uom', { type: 'catalog', catalog: 'uom' }),
          qty: f('qty', { type: 'decimal', digits: MONEY, required: true }),
          rate: f('rate', { type: 'decimal', digits: MONEY, min: 0 }),
          vatPercent: f('vatPercent', {
            type: 'decimal',
            digits: PERCENT,
            min: 0,
            max: 100,
          }),
          amount: figure('amount'),
        },
      },
    ],
    process: {
      from: {
        [QUOTATION]: {
          fields: { customerId: 'customer' },
        },
      },
      rules: {
        submit: async ({ lineCount }) =>
          (await lineCount('items')) > 0 || {
            code: 'ACCOUNTING_DTV_CONTRACT_NO_ITEMS',
            field: 'lines',
            message: 'The contract has no item line.',
          },
      },
    },
  });

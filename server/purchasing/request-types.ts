import {
  defineDocumentType,
  type DocumentFieldDefinition,
  type DocumentType,
  type DocumentTypeDefinition,
} from '../documents/registry.js';
import { PURCHASING_SUBSYSTEM } from './types.js';
import { requestedPercent, stockedPercent } from './request-progress.js';

/**
 * Yêu cầu vật tư (docs/design/mua-hang-fields/dot-3-yeu-cau-va-hoi-gia.md, mục 1). Its tables are
 * `database/main/migrations/202612190100_material_requests.ts`; a change to a field here needs a new migration. It
 * posts nothing. The rules are `request.ts`; how it is registered: `providers/stock.ts`, before the stock entry that
 * names it as a source.
 */
export const MATERIAL_REQUEST = 'materialRequest';
export const MATERIAL_REQUEST_COLLECTION = 'materialRequests';
export const MATERIAL_REQUEST_ITEMS_COLLECTION = 'materialRequestItems';

export const REQUEST_PURPOSES = ['purchase', 'transfer', 'issue'] as const;
export type RequestPurpose = (typeof REQUEST_PURPOSES)[number];

const MONEY = [21, 9] as const;

const fieldsOf = (ns: string) => {
  const field = (
    name: string,
    definition: Omit<DocumentFieldDefinition, 'title'>,
  ): DocumentFieldDefinition => ({
    ...definition,
    title: `purchasingDocs.${ns}.fields.${name}`,
  });
  return {
    str: (name: string, maxLength = 255, extra: object = {}) =>
      field(name, { type: 'string', maxLength, ...extra }),
    txt: (name: string) => field(name, { type: 'text' }),
    num: (name: string) => field(name, { type: 'decimal', digits: MONEY }),
    date: (name: string) => field(name, { type: 'date', filterable: true }),
    flag: (name: string, extra: object = {}) =>
      field(name, { type: 'boolean', default: false, ...extra }),
    cat: (name: string, catalog: string) =>
      field(name, { type: 'catalog', catalog, filterable: true }),
  };
};

const h = fieldsOf('request');
const l = fieldsOf('requestItem');

export function materialRequestType(
  onStep?: DocumentTypeDefinition['onStep'],
): DocumentType {
  return defineDocumentType({
    onStep,
    key: MATERIAL_REQUEST,
    collection: MATERIAL_REQUEST_COLLECTION,
    kind: 'document',
    title: 'purchasingDocs.request.title',
    subsystem: PURCHASING_SUBSYSTEM,
    completedBy: {
      field: 'purpose',
      titles: Object.fromEntries(
        REQUEST_PURPOSES.map((value) => [
          value,
          `purchasingDocs.request.stages.${value}.done`,
        ]),
      ),
    },
    numbering: {
      pattern: 'YCVT-{YYYY}-{#####}',
      reset: 'year',
      dateField: 'transactionDate',
    },
    fields: {
      purpose: {
        type: 'choice',
        title: 'purchasingDocs.request.fields.purpose',
        options: REQUEST_PURPOSES.map((value) => ({
          value,
          title: `purchasingDocs.options.purpose.${value}`,
        })),
        filterable: true,
        default: 'purchase',
      },
      transactionDate: h.date('transactionDate'),
      scheduleDate: h.date('scheduleDate'),
      setWarehouse: h.cat('setWarehouse', 'warehouse'),
      setFromWarehouse: h.cat('setFromWarehouse', 'warehouse'),
      itemSummary: h.str('itemSummary', 500, {
        searchable: true,
        noCopy: true,
      }),
      autoReorder: h.flag('autoReorder', { filterable: true, noCopy: true }),
      reorderKey: h.str('reorderKey', 200, { noCopy: true }),
      remarks: h.txt('remarks'),
    },
    lines: [
      {
        key: 'items',
        collection: MATERIAL_REQUEST_ITEMS_COLLECTION,
        title: 'purchasingDocs.request.lines.items',
        fields: {
          itemCode: l.cat('itemCode', 'item'),
          itemName: l.str('itemName'),
          description: l.txt('description'),
          itemGroup: l.str('itemGroup'),
          qty: l.num('qty'),
          uom: l.cat('uom', 'uom'),
          conversionFactor: l.num('conversionFactor'),
          stockUom: l.str('stockUom', 64),
          stockQty: l.num('stockQty'),
          warehouse: l.cat('warehouse', 'warehouse'),
          fromWarehouse: l.cat('fromWarehouse', 'warehouse'),
          scheduleDate: l.date('scheduleDate'),
          supplier: l.cat('supplier', 'supplier'),
          onHandQty: l.num('onHandQty'),
          reorderLevel: l.num('reorderLevel'),
          reorderQty: l.num('reorderQty'),
          // The work order the line was asked for; the server writes it (manufacturing/work-order-buy.ts).
          workOrder: l.str('workOrder', 64, { noCopy: true }),
          projectedQty: l.num('projectedQty'),
          orderedQty: l.num('orderedQty'),
          receivedQty: l.num('receivedQty'),
          expenseAccount: l.cat('expenseAccount', 'account'),
          costCenter: l.cat('costCenter', 'costCenter'),
          project: l.cat('project', 'project'),
        },
      },
    ],
    afterApproval: { fields: ['remarks'] },
    process: {
      execution: {
        parts: [
          {
            key: 'ordered',
            type: 'purchaseOrder',
            title: 'purchasingDocs.request.parts.ordered',
            progress: requestedPercent,
          },
          {
            key: 'received',
            type: 'purchaseReceipt',
            title: 'purchasingDocs.request.parts.received',
            progress: stockedPercent,
          },
        ],
      },
      draftsBelowDoNotCount: true,
      closeWithoutBelow: true,
      rules: {
        submit: async ({ lineCount }) =>
          (await lineCount('items')) > 0 || {
            code: 'PURCHASING_MR_NO_ITEMS',
            field: 'lines',
            message: 'The request has no item line.',
          },
      },
    },
  });
}

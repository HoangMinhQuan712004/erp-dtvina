import {
  defineDocumentType,
  type DocumentFieldDefinition,
  type DocumentType,
} from '../documents/registry.js';
import { manufacturingPriceGroup } from './bom-types.js';
import {
  COSTING_COLLECTION,
  COSTING_LINES,
  COSTING_LINES_COLLECTION,
  PRODUCTION_COSTING,
  buildCostingLines,
} from './costing.js';
import { MANUFACTURING_SUBSYSTEM } from './subsystem.js';

/**
 * The period costing (Giá thành kỳ; docs/design/san-xuat-fields/dot-6-gia-thanh-ky.md). Its table is the shell of
 * `202612250100_manufacturing_foundation` with the columns of `202612260600_manufacturing_costing`; a change to a field here needs a new
 * migration. It replaces the `shell(PRODUCTION_COSTING, ...)` of `types.ts` when joined to the application (the list "nối sau commit" at the
 * end of dot-6-gia-thanh-ky.md). It is a type of Kế toán (`typesNeeding: { productionCosting: ['accounting'] }`): every money field is in
 * the group "Giá và chi phí".
 */
export {
  COSTING_COLLECTION,
  COSTING_LINES,
  COSTING_LINES_COLLECTION,
  PRODUCTION_COSTING,
};

const MONEY = [21, 9] as const;

const f = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({
  ...definition,
  title: `manufacturing.costing.fields.${name}`,
});
const num = (name: string, extra: object = {}) =>
  f(name, { type: 'decimal', digits: MONEY, ...extra });

/** What the run writes on a line: the person changes only the ending work in progress (`endingWipQty` and the percentage finished of each khoản mục, `endingWip...Percent`). */
export const COSTING_LINE_FIGURES = [
  'openingWipValue',
  'openingWipMaterial',
  'openingWipLabor',
  'openingWipOverhead',
  'endingWipMaterial',
  'endingWipLabor',
  'endingWipOverhead',
  'directMaterialCost',
  'directLaborCost',
  'overheadCost',
  'unabsorbedOverhead',
  'excessCost',
  'completedQty',
  'lossQty',
  'normalLossQty',
  'excessLossQty',
  'excessLossValue',
  'workHours',
  'provisionalCost',
  'totalCost',
  'endingWipValue',
  'actualUnitCost',
  'provisionalUnitCost',
  'variance',
] as const;

export function productionCostingType(): DocumentType {
  return defineDocumentType({
    key: PRODUCTION_COSTING,
    collection: COSTING_COLLECTION,
    kind: 'document',
    title: 'manufacturing.docs.productionCosting.title',
    subsystem: MANUFACTURING_SUBSYSTEM,
    numbering: {
      pattern: 'GT-{YYYY}-{#####}',
      reset: 'year',
      dateField: 'postingDate',
    },
    fields: {
      // The day of the entries is the last day of the period.
      postingDate: f('postingDate', { type: 'date', filterable: true }),
      periodFrom: f('periodFrom', {
        type: 'date',
        required: true,
        filterable: true,
      }),
      periodTo: f('periodTo', {
        type: 'date',
        required: true,
        filterable: true,
      }),
      costCenterId: f('costCenterId', {
        type: 'catalog',
        catalog: 'costCenter',
        filterable: true,
      }),
      totalIncurred: num('totalIncurred', { noCopy: true }),
      totalExcess: num('totalExcess', { noCopy: true }),
      totalVariance: num('totalVariance'),
      runAt: f('runAt', { type: 'datetime', noCopy: true }),
      remarks: f('remarks', { type: 'text' }),
    },
    lines: [
      {
        key: COSTING_LINES,
        collection: COSTING_LINES_COLLECTION,
        title: 'manufacturing.costing.lines.lines',
        fields: {
          workOrderId: f('workOrderId', {
            type: 'string',
            maxLength: 64,
            required: true,
          }),
          workOrderProductId: f('workOrderProductId', {
            type: 'string',
            maxLength: 64,
          }),
          workOrderNumber: f('workOrderNumber', { type: 'string', maxLength: 64, noCopy: true }),
          itemName: f('itemName', { type: 'string', maxLength: 255, noCopy: true }),
          itemId: f('itemId', { type: 'catalog', catalog: 'item' }),
          uomId: f('uomId', { type: 'catalog', catalog: 'uom' }),
          ...Object.fromEntries(
            COSTING_LINE_FIGURES.map((name) => [
              name,
              num(name, { noCopy: true }),
            ]),
          ),
          endingWipQty: num('endingWipQty', { min: 0 }),
          endingWipMaterialPercent: num('endingWipMaterialPercent', {
            min: 0,
            max: 100,
          }),
          endingWipLaborPercent: num('endingWipLaborPercent', {
            min: 0,
            max: 100,
          }),
          endingWipOverheadPercent: num('endingWipOverheadPercent', {
            min: 0,
            max: 100,
          }),
        },
      },
    ],
    fieldGroups: [
      manufacturingPriceGroup(
        ['totalIncurred', 'totalExcess', 'totalVariance'],
        {
          [COSTING_LINES]: [
            ...COSTING_LINE_FIGURES.filter((name) => name !== 'workHours'),
          ],
        },
      ),
    ],
    accounting: {
      postingDate: 'postingDate',
      balanceAllowance: 'half',
      build: buildCostingLines,
    },
  });
}

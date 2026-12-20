import { catalog, field, link } from '../catalogs/types.js';
import { bomType, BOM, manufacturingPriceGroup } from './bom-types.js';
import { routingType, ROUTING } from './routing-types.js';
import { workOrderType, WORK_ORDER } from './work-order-types.js';
import { MANUFACTURING_SUBSYSTEM } from './subsystem.js';
import {
  defineDocumentType,
  type DocumentType,
  type DocumentTypeDefinition,
} from '../documents/registry.js';

/**
 * The types of Sản xuất (docs/design/san-xuat.md, 6): the catalogs `operation` (Công đoạn) and `workstation` (Trạm), and the seven
 * documents, whose shells only give them the foundation needs: their place in the feature manifest and their default numbering
 * patterns, so the numbering page lists them. Their fields, lines, process and rules are dots 1 to 6, each with a migration of its own on
 * top of `202612250100_manufacturing_foundation`. Every number and code is the numbering page's (`numbering.md`): no series box here.
 */
export { MANUFACTURING_SUBSYSTEM };

export const OPERATION = 'operation';
export const WORKSTATION = 'workstation';
export { BOM, ROUTING };
export { WORK_ORDER };
export const JOB_CARD = 'jobCard';
export const MANUFACTURE_TRANSFER = 'manufactureTransfer';
export const MANUFACTURE_ENTRY = 'manufactureEntry';
export const MANUFACTURE_CONSUMPTION = 'manufactureConsumption';
export const PRODUCTION_COSTING = 'productionCosting';

/** The parts of the cost of a workstation hour (workstation.json `workstation_costs`), with Kế toán on only. */
export const HOUR_RATE_PARTS = [
  'hourRateElectricity',
  'hourRateConsumable',
  'hourRateRent',
  'hourRateLabour',
] as const;

const money = (name: string) =>
  field(name, { type: 'decimal', min: 0, digits: [21, 9] });

/** `catalog()` gives the pattern `<prefix>{#####}`; the codes of the approved mock are `CD01` and `TR-001`. */
const withPattern = (
  definition: DocumentTypeDefinition,
  pattern: string,
): DocumentTypeDefinition => ({
  ...definition,
  numbering: { pattern },
});

/** Workstation first: the operation's default station names it. */
export const manufacturingCatalogTypes = (): readonly DocumentType[] => [
  defineDocumentType({
    ...withPattern(
      catalog(WORKSTATION, 'workstations', MANUFACTURING_SUBSYSTEM, 'TR-', {
        hourRate: money('hourRate'),
        hourRateElectricity: money('hourRateElectricity'),
        hourRateConsumable: money('hourRateConsumable'),
        hourRateRent: money('hourRateRent'),
        hourRateLabour: money('hourRateLabour'),
        normalCapacityHours: field('normalCapacityHours', {
          type: 'decimal',
          min: 0,
          digits: [12, 2],
        }),
        operatingComponentAccountId: link('account', {
          key: 'operatingComponentAccountId',
          pickWhere: { isGroup: false },
        }),
        warehouseId: link('warehouse', {
          key: 'warehouseId',
          pickWhere: { isGroup: false },
        }),
        description: field('description', { type: 'text', maxLength: 5000 }),
      }),
      'TR-{###}',
    ),
    // The hour rate and its parts are money: the group "Giá và chi phí" (bom-types.ts), never given to a role by a seed.
    fieldGroups: [
      manufacturingPriceGroup([
        'hourRate',
        'hourRateElectricity',
        'hourRateConsumable',
        'hourRateRent',
        'hourRateLabour',
      ]),
    ],
  }),
  defineDocumentType(
    withPattern(
      catalog(OPERATION, 'operations', MANUFACTURING_SUBSYSTEM, 'CD', {
        defaultWorkstationId: link('workstation', {
          key: 'defaultWorkstationId',
        }),
        description: field('description', { type: 'text', maxLength: 5000 }),
      }),
      'CD{##}',
    ),
  ),
  // Dot 1: the routing names the operations and stations of a BOM (`routing-types.ts`).
  routingType(),
];

const shell = (
  key: string,
  collection: string,
  pattern: string,
): DocumentType =>
  defineDocumentType({
    key,
    collection,
    kind: 'document',
    title: `manufacturing.docs.${key}.title`,
    subsystem: MANUFACTURING_SUBSYSTEM,
    numbering: { pattern, reset: 'year', dateField: 'postingDate' },
    fields: {
      postingDate: field('postingDate', { type: 'date', filterable: true }),
      remarks: field('remarks', { type: 'text' }),
    },
  });

/** DM-{YYYY}-{#####}, LSX-…, CD-…, XNL-…, NTP-…, GT-…: the year each restarts at is the one of the document's own date. */
export const manufacturingDocumentTypes = (): readonly DocumentType[] => [
  // Dot 1: the BOM has its fields and lines now (`bom-types.ts`).
  bomType(),
  // Dot 2: the work order has its fields and lines now (`work-order-types.ts`).
  workOrderType(),
  shell(JOB_CARD, 'jobCards', 'CD-{YYYY}-{#####}'),
  shell(MANUFACTURE_TRANSFER, 'manufactureTransfers', 'XNL-{YYYY}-{#####}'),
  shell(MANUFACTURE_ENTRY, 'manufactureEntries', 'NTP-{YYYY}-{#####}'),
  shell(
    MANUFACTURE_CONSUMPTION,
    'manufactureConsumptions',
    'TH-{YYYY}-{#####}',
  ),
  shell(PRODUCTION_COSTING, 'productionCostings', 'GT-{YYYY}-{#####}'),
];

export const manufacturingTypes = (): readonly DocumentType[] => [
  ...manufacturingCatalogTypes(),
  ...manufacturingDocumentTypes(),
];

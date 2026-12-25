import {
  defineDocumentType,
  type DocumentFieldDefinition,
  type DocumentType,
} from '../documents/registry.js';
import { manufacturingPriceGroup } from './bom-types.js';
import { MANUFACTURING_SUBSYSTEM } from './subsystem.js';
import { WORK_ORDER } from './work-order-types.js';

/**
 * The job card (Phiếu công đoạn; docs/design/san-xuat-fields/dot-4-phieu-cong-doan.md). Its table is the shell of
 * `202612250100_manufacturing_foundation` with the columns of `202612260500_manufacturing_job_cards`; a change to a field here needs a new
 * migration. It replaces the `shell(JOB_CARD, ...)` of `types.ts` when the card is joined to the application (the list "nối sau commit"
 * at the end of dot-4-phieu-cong-doan.md). It moves no stock and no money: the hours of its time logs and the quantity made are what it
 * says; the rate of the hour is the group "Giá và chi phí", so a worker on the floor sees no price.
 *
 * It comes from a work order (`sources`): the order counts the approved card below it, which moves it from "Chưa bắt đầu" to "Đang làm"
 * (the engine's `settle`); a draft card does not count.
 */
export const JOB_CARD = 'jobCard';

/** The state of the work on a card, apart from the approval: written by the server (`job-card.ts`). */
export const WORK_STATES = [
  'open',
  'inProgress',
  'onHold',
  'completed',
  'cancelled',
] as const;

const MONEY = [21, 9] as const;

const f = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({
  ...definition,
  title: `manufacturing.jobCard.fields.${name}`,
});
const num = (name: string, extra: object = {}) =>
  f(name, { type: 'decimal', digits: MONEY, ...extra });
const cat = (name: string, catalog: string, extra: object = {}) =>
  f(name, { type: 'catalog', catalog, ...extra });

export function jobCardType(): DocumentType {
  return defineDocumentType({
    key: JOB_CARD,
    collection: 'jobCards',
    kind: 'document',
    title: 'manufacturing.docs.jobCard.title',
    subsystem: MANUFACTURING_SUBSYSTEM,
    sources: [WORK_ORDER],
    searchRefs: { operationId: 'operations', itemId: 'items' },
    numbering: {
      pattern: 'CD-{YYYY}-{#####}',
      reset: 'year',
      dateField: 'postingDate',
    },
    fields: {
      postingDate: f('postingDate', { type: 'date', filterable: true }),
      workOrderId: f('workOrderId', {
        type: 'string',
        maxLength: 64,
        required: true,
        filterable: true,
      }),
      // The row of the order's operations this card is for; the operation, workstation, sequence and item come from it.
      workOrderOperationId: f('workOrderOperationId', {
        type: 'string',
        maxLength: 64,
        required: true,
        noCopy: true,
      }),
      // The finished good of an order of several items this card makes.
      workOrderProductId: f('workOrderProductId', {
        type: 'string',
        maxLength: 64,
        noCopy: true,
        filterable: true,
      }),
      operationId: cat('operationId', 'operation', { filterable: true }),
      workstationId: cat('workstationId', 'workstation', {
        filterable: true,
      }),
      sequence: f('sequence', { type: 'integer', min: 1 }),
      itemId: cat('itemId', 'item', { filterable: true }),
      itemName: f('itemName', { type: 'string' }),
      uomId: cat('uomId', 'uom', { filterable: false }),
      // What the card is for, and what the time logs and the server make of it.
      forQuantity: num('forQuantity', { min: 0 }),
      totalCompletedQty: num('totalCompletedQty', { min: 0, noCopy: true }),
      processLossQty: num('processLossQty', { min: 0, noCopy: true }),
      // What this card leaves for another card of the same operation (`pending_qty`).
      pendingQty: num('pendingQty', { min: 0 }),
      totalTimeInMins: num('totalTimeInMins', { min: 0, noCopy: true }),
      timeRequired: num('timeRequired', { min: 0, noCopy: true }),
      hourRate: num('hourRate', { min: 0, noCopy: true }),
      actualStartDate: f('actualStartDate', { type: 'datetime', noCopy: true }),
      actualEndDate: f('actualEndDate', { type: 'datetime', noCopy: true }),
      // The person who last wrote a run on the card (the server fills it): "Của tôi" of the shop floor list.
      lastWorkerId: f('lastWorkerId', {
        type: 'string',
        maxLength: 64,
        noCopy: true,
        filterable: true,
      }),
      isPaused: f('isPaused', {
        type: 'boolean',
        default: false,
        noCopy: true,
      }),
      workStatus: f('workStatus', {
        type: 'choice',
        options: WORK_STATES.map((value) => ({
          value,
          title: `manufacturing.jobCard.options.workStatus.${value}`,
        })),
        default: 'open',
        noCopy: true,
        filterable: true,
      }),
      remarks: f('remarks', { type: 'text' }),
    },
    lines: [
      {
        key: 'timeLogs',
        collection: 'jobCardTimeLogs',
        title: 'manufacturing.jobCard.lines.timeLogs',
        fields: {
          employeeName: f('employeeName', { type: 'string', maxLength: 140 }),
          fromTime: f('fromTime', { type: 'datetime' }),
          toTime: f('toTime', { type: 'datetime' }),
          timeInMins: num('timeInMins', { min: 0, noCopy: true }),
          completedQty: num('completedQty', { min: 0 }),
        },
      },
    ],
    fieldGroups: [manufacturingPriceGroup(['hourRate'], {})],
  });
}

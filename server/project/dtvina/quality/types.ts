import type { DatabaseConnection } from '@nocobase/db';

import {
  defineDocumentType,
  type DocumentFieldDefinition,
  type DocumentType,
} from '../../../documents/registry.js';
import { MANUFACTURING_SUBSYSTEM } from '../../../manufacturing/subsystem.js';

/**
 * Phiếu KCS: what was checked of a work order, how many were good and what was wrong with the rest. The newest one of an order
 * decides whether its finished goods may come in (`gate.ts`). It moves no stock and holds no money. It is no paper made from the
 * order in the core's chain, which would keep the order from being cancelled: `workOrderId` names it.
 *
 * The tables are those of `202612311230_dtv_inspections`; a change to a field here needs a new migration.
 */
export const DTV_INSPECTION = 'dtvInspection';
export const INSPECTIONS = 'dtvInspections';
export const INSPECTION_DEFECTS = 'dtvInspectionDefects';

/** The kinds of the demo (`qc.js`). The quantity of `overdue` is days, not pieces. */
export const DEFECT_KINDS = ['broken', 'overdue', 'spec', 'dirty'] as const;
export const RESULTS = ['pass', 'fail'] as const;

/** Written by "Cho qua" alone. */
export const WAIVER = ['waivedAt', 'waivedByName', 'waiveReason'] as const;

const QTY = [21, 9] as const;

const f = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({
  ...definition,
  title: `dtvInspection.fields.${name}`,
});

/** The number of the work order of each row, for the list. */
async function withOrderNumbers(
  connection: DatabaseConnection,
  rows: readonly Readonly<Record<string, unknown>>[],
): Promise<Record<string, unknown>[]> {
  const ids = [...new Set(rows.map((row) => String(row.workOrderId)))];
  if (!ids.length) return [];
  const orders = await connection.query
    .selectFrom('workOrders')
    .select(['id', 'number'])
    .where('id', 'in', ids)
    .execute<{ id: string; number: string | null }>();
  const numbers = new Map(orders.map((row) => [row.id, row.number]));
  return rows.map((row) => ({
    ...row,
    workOrderNumber: numbers.get(String(row.workOrderId)) ?? null,
  }));
}

export const inspectionType = (): DocumentType =>
  defineDocumentType({
    key: DTV_INSPECTION,
    collection: INSPECTIONS,
    kind: 'document',
    title: 'dtvInspection.title',
    subsystem: MANUFACTURING_SUBSYSTEM,
    numbering: {
      pattern: 'KCS-{YYYY}-{#####}',
      reset: 'year',
      dateField: 'inspectedOn',
    },
    fields: {
      // By this name the core checks that the person may open it (`server/documents/source-reach.ts`).
      workOrderId: f('workOrderId', {
        type: 'string',
        maxLength: 64,
        required: true,
      }),
      // The product of the order, written by the server; empty when the order makes several.
      itemId: f('itemId', {
        type: 'catalog',
        catalog: 'item',
        filterable: true,
        derived: true,
      }),
      operationId: f('operationId', {
        type: 'catalog',
        catalog: 'operation',
        filterable: true,
      }),
      inspectedOn: f('inspectedOn', {
        type: 'date',
        required: true,
        filterable: true,
      }),
      inspector: f('inspector', {
        type: 'string',
        maxLength: 140,
        required: true,
        searchable: true,
      }),
      checkedQty: f('checkedQty', {
        type: 'decimal',
        digits: QTY,
        min: 0,
        required: true,
      }),
      passedQty: f('passedQty', {
        type: 'decimal',
        digits: QTY,
        derived: true,
      }),
      failedQty: f('failedQty', { type: 'decimal', digits: QTY, min: 0 }),
      result: f('result', {
        type: 'choice',
        required: true,
        filterable: true,
        options: RESULTS.map((value) => ({
          value,
          title: `dtvInspection.results.${value}`,
        })),
      }),
      note: f('note', { type: 'text' }),
      waivedAt: f('waivedAt', {
        type: 'datetime',
        noCopy: true,
        serverOnly: true,
      }),
      waivedByName: f('waivedByName', {
        type: 'string',
        noCopy: true,
        serverOnly: true,
      }),
      waiveReason: f('waiveReason', {
        type: 'text',
        noCopy: true,
        serverOnly: true,
      }),
    },
    lines: [
      {
        key: 'defects',
        collection: INSPECTION_DEFECTS,
        title: 'dtvInspection.defects',
        fields: {
          kind: f('kind', {
            type: 'choice',
            required: true,
            options: DEFECT_KINDS.map((value) => ({
              value,
              title: `dtvInspection.kinds.${value}`,
            })),
          }),
          qty: f('qty', { type: 'decimal', digits: QTY, min: 0 }),
          note: f('defectNote', { type: 'string', maxLength: 500 }),
        },
      },
    ],
    annotate: withOrderNumbers,
  });

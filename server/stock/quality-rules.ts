import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentRules } from '../documents/rules.js';
import { stockError } from './errors.js';
import { INSPECTED_TYPES, QUALITY_INSPECTION_COLLECTION, type InspectedType } from './quality-documents.js';
import { judgeReadings, type Row } from './quality-readings.js';

/**
 * The rules of the quality inspection (quality_inspection.py: `validate`, `get_item_specification_details`, `set_child_row_reference`,
 * `validate_inspection_required`, `before_submit`, `on_update`, `on_submit`, `before_cancel`, `on_cancel`, `on_trash`,
 * `update_qc_reference`). The inspection writes its own number on the row of the voucher it inspects (`qualityInspection`); the voucher's
 * gate (`quality-gate.ts`) reads it back.
 */

export interface QualitySettings {
  readonly notSubmitted: 'Stop' | 'Warn';
  readonly rejected: 'Stop' | 'Warn';
  readonly allowAfter: boolean;
}

const isTrue = (value: unknown): boolean => value === true || value === 1 || value === '1' || value === 'true';
const text = (value: unknown): string | null =>
  typeof value === 'string' ? value || null : typeof value === 'number' || typeof value === 'bigint' ? String(value) : null;
const plain = (value: unknown): string => text(value) ?? '';
const today = (): string => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });

/** The three boxes of Thiết lập kho; `Stop` when the row or the box is missing, as ERPNext's default. */
export async function readQualitySettings(db: DatabaseConnection): Promise<QualitySettings> {
  const row = await db.query.selectFrom('stockSettings').selectAll().where('id', '=', 'main').executeTakeFirst<Row>();
  return {
    notSubmitted: row?.actionIfQualityInspectionIsNotSubmitted === 'Warn' ? 'Warn' : 'Stop',
    rejected: row?.actionIfQualityInspectionIsRejected === 'Warn' ? 'Warn' : 'Stop',
    allowAfter: isTrue(row?.allowToMakeQualityInspectionAfterPurchaseOrDelivery),
  };
}

/** The voucher an inspection points at and its rows, in the order the person sees them. */
async function readReference(
  db: DatabaseConnection,
  kind: InspectedType,
  id: string,
): Promise<{ readonly head: Row; readonly rows: Row[] } | null> {
  const head = await db.query.selectFrom(kind.header).selectAll().where('id', '=', id).executeTakeFirst<Row>();
  if (!head) return null;
  const rows = await db.query
    .selectFrom(kind.lines)
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
  return { head, rows };
}

/** The way the goods go: a stock entry that receives is checked on arrival, the others on leaving (`INSPECTION_FIELDNAME_MAP`, `QI_*_PURPOSES`). */
export function directionOf(kind: InspectedType, head: Row): 'Incoming' | 'Outgoing' {
  if (kind.header !== 'stockEntries') return kind.direction;
  return head.purpose === 'materialReceipt' ? 'Incoming' : 'Outgoing';
}

async function templateRows(db: DatabaseConnection, template: string): Promise<Row[]> {
  const rows = await db.query
    .selectFrom('qualityInspectionTemplateParameters')
    .selectAll()
    .where('documentId', '=', template)
    .orderBy('sort')
    .execute<Row>();
  const parameters = rows.length
    ? await db.query
        .selectFrom('qualityInspectionParameters')
        .select(['id', 'parameterGroup'])
        .where(
          'id',
          'in',
          rows.map((row) => String(row.specification)),
        )
        .execute<Row>()
    : [];
  const groups = new Map(parameters.map((row) => [String(row.id), text(row.parameterGroup)]));
  return rows.map((row) => ({
    specification: row.specification,
    parameterGroup: groups.get(String(row.specification)) ?? null,
    value: row.value ?? null,
    numeric: isTrue(row.numeric),
    formulaBasedCriteria: isTrue(row.formulaBasedCriteria),
    minValue: row.minValue ?? null,
    maxValue: row.maxValue ?? null,
    acceptanceFormula: row.acceptanceFormula ?? null,
    manualInspection: false,
    status: 'Accepted',
  }));
}

const withoutKeys = (row: Row): Row => {
  const rest = { ...row };
  delete rest.id;
  delete rest.documentId;
  delete rest.sort;
  return rest;
};

/** The rows of the voucher that no live inspection holds yet. */
async function freeRows(
  db: DatabaseConnection,
  referenceType: string,
  referenceName: string,
  except: string | null,
): Promise<Set<string>> {
  const taken = await db.query
    .selectFrom(QUALITY_INSPECTION_COLLECTION)
    .select(['id', 'childRowReference'])
    .where('referenceType', '=', referenceType)
    .where('referenceName', '=', referenceName)
    .where('status', '!=', 'cancelled')
    .execute<Row>();
  return new Set(taken.filter((row) => row.id !== except && row.childRowReference).map((row) => String(row.childRowReference)));
}

/**
 * Checks the voucher and the item, and fills what the inspection takes from them: the number of the voucher, the way the goods go, the
 * item's name and template, the batch and the row it inspects. `values` is changed in place.
 */
async function fillFromReference(
  db: DatabaseConnection,
  values: Row,
  before: Row | undefined,
  settings: QualitySettings,
  id: string | null,
): Promise<void> {
  const header = { ...before, ...values };
  const referenceType = plain(header.referenceType);
  const kind = INSPECTED_TYPES[referenceType];
  if (!kind)
    throw stockError('ACCOUNTING_QI_REFERENCE', 'This kind of voucher is not inspected.', 'referenceType');
  const reference = await readReference(db, kind, plain(header.referenceName));
  if (!reference)
    throw stockError('ACCOUNTING_QI_REFERENCE', 'The voucher to inspect does not exist.', 'referenceName');
  const itemCode = plain(header.itemCode);
  const item = await db.query.selectFrom('items').selectAll().where('id', '=', itemCode).executeTakeFirst<Row>();
  if (!item) throw stockError('ACCOUNTING_QI_REFERENCE', 'The item does not exist.', 'itemCode');
  const itemRows = reference.rows.filter((row) => row.itemCode === itemCode);
  if (!itemRows.length)
    throw stockError('ACCOUNTING_QI_REFERENCE', 'The voucher has no row of this item.', 'itemCode', { item: itemCode });
  // ERPNext `validate_inspection_required`: no inspection for an item that is not inspected, unless inspections may follow the voucher.
  if (
    kind.flag &&
    !settings.allowAfter &&
    !isTrue(item[kind.flag])
  )
    throw stockError(
      'ACCOUNTING_QI_NOT_REQUIRED',
      'Inspection before purchase is not required for this item.',
      'itemCode',
      { item: itemCode },
    );
  values.referenceNumber = text(reference.head.number);
  if (!before || 'referenceType' in values || 'referenceName' in values) {
    if (!('inspectionType' in values) || !text(values.inspectionType)) values.inspectionType = directionOf(kind, reference.head);
  }
  values.itemName = text(item.name);
  if (!('description' in values) && !text(header.description)) values.description = text(item.name);
  if (!text(header.qualityInspectionTemplate) && !('qualityInspectionTemplate' in values))
    values.qualityInspectionTemplate = text(item.qualityInspectionTemplate);

  // The row: the one sent, else the first row of the item no other live inspection holds (a row of the same batch first).
  const free = await freeRows(db, referenceType, String(header.referenceName), id);
  const sent = text(values.childRowReference);
  if (sent) {
    if (!itemRows.some((row) => row.id === sent))
      throw stockError('ACCOUNTING_QI_REFERENCE', 'That row is not a row of this item.', 'childRowReference');
  } else if (!before?.childRowReference || 'referenceName' in values || 'itemCode' in values) {
    const batch = text(header.batchNo);
    const open = itemRows.filter((row) => !free.has(String(row.id)));
    const pick = (batch ? open.find((row) => text(row.batchNo) === batch) : undefined) ?? open[0];
    if (!pick)
      throw stockError(
        'ACCOUNTING_QI_ROWS_TAKEN',
        'Every row of this item already has an inspection.',
        'itemCode',
        { item: itemCode },
      );
    values.childRowReference = String(pick.id);
    if (!batch && text(pick.batchNo)) values.batchNo = text(pick.batchNo);
  }
}

/**
 * Writes the number of the inspection on the row it inspects (`update_qc_reference`); `remove` takes it off every row that holds it. A
 * row another live inspection already holds is left alone.
 */
export async function writeReference(db: DatabaseConnection, id: string, remove: boolean): Promise<void> {
  const qi = await db.query.selectFrom(QUALITY_INSPECTION_COLLECTION).selectAll().where('id', '=', id).executeTakeFirst<Row>();
  if (!qi) return;
  const kind = INSPECTED_TYPES[String(qi.referenceType)];
  if (!kind) return;
  if (remove || qi.status === 'cancelled') {
    await db.query.updateTable(kind.lines).set({ qualityInspection: null }).where('qualityInspection', '=', id).execute();
    return;
  }
  const rows = await db.query
    .selectFrom(kind.lines)
    .select(['id', 'qualityInspection'])
    .where('documentId', '=', String(qi.referenceName))
    .where('itemCode', '=', String(qi.itemCode))
    .orderBy('sort')
    .execute<Row>();
  const target = qi.childRowReference
    ? rows.find((row) => row.id === qi.childRowReference)
    : rows.find((row) => !text(row.qualityInspection) || row.qualityInspection === id);
  if (!target || (text(target.qualityInspection) && target.qualityInspection !== id)) return;
  await db.query.updateTable(kind.lines).set({ qualityInspection: id }).where('id', '=', String(target.id)).execute();
}

export function qualityInspectionRules(): DocumentRules {
  return {
    beforeCreate: async (context, values) => {
      const db = context.tx;
      const settings = await readQualitySettings(db);
      values.reportDate ??= today();
      values.sampleSize ??= 1;
      if (!text(values.inspectedBy)) values.inspectedBy = context.caller.userId;
      await fillFromReference(db, values, undefined, settings, null);
    },
    beforeUpdate: async (context, { id, before, values }) => {
      const touched = ['referenceType', 'referenceName', 'itemCode', 'childRowReference', 'batchNo'].some((name) => name in values);
      if (!touched) return;
      await fillFromReference(context.tx, values, before, await readQualitySettings(context.tx), id);
    },
    lines: async ({ tx }, { id, before, values, lines, replaceLines }) => {
      const header: Row = { ...before, ...values };
      let rows: Row[] | undefined = lines?.readings;
      const templateChanged =
        before !== undefined && 'qualityInspectionTemplate' in values && (before.qualityInspectionTemplate ?? null) !== (values.qualityInspectionTemplate ?? null);
      const template = text(header.qualityInspectionTemplate);
      if ((!rows || !rows.length) && template && (id === undefined || templateChanged || !lines)) {
        // `get_item_specification_details`: a new inspection, or one whose template changed, reads the parameters of the template.
        const stored = id !== undefined && !templateChanged ? await storedReadings(tx, id) : [];
        rows = stored.length ? stored : await templateRows(tx, template);
      } else if (!rows && id !== undefined) rows = await storedReadings(tx, id);
      if (!rows) return;
      const result = judgeReadings(rows);
      if (!isTrue(header.manualInspection)) values.inspectionStatus = result;
      else if (!text(header.inspectionStatus) && !text(values.inspectionStatus)) values.inspectionStatus = 'Accepted';
      replaceLines('readings', rows.map(withoutKeys));
    },
    afterCreate: async (context, { id }) => {
      if ((await readQualitySettings(context.tx)).notSubmitted === 'Warn') await writeReference(context.tx, id, false);
    },
    afterUpdate: async (context, { id }) => {
      if ((await readQualitySettings(context.tx)).notSubmitted === 'Warn') await writeReference(context.tx, id, false);
    },
    beforeRemove: async (context, { id }) => {
      await writeReference(context.tx, id, true);
    },
  };
}

async function storedReadings(tx: DatabaseConnection, id: string): Promise<Row[]> {
  return tx.query.selectFrom('qualityInspectionReadings').selectAll().where('documentId', '=', id).orderBy('sort').execute<Row>();
}

/** What a step of an inspection checks or undoes, in the step's transaction (`before_submit`, `on_submit`, `before_cancel`, `on_cancel`). */
export async function qualityStep(
  tx: DatabaseConnection,
  step: { readonly id: string; readonly transition: string; readonly to: string },
): Promise<void> {
  const qi = await tx.query.selectFrom(QUALITY_INSPECTION_COLLECTION).selectAll().where('id', '=', step.id).executeTakeFirst<Row>();
  if (!qi) return;
  const settings = await readQualitySettings(tx);
  if (step.to === 'approved') {
    if (!(Number(qi.sampleSize) > 0))
      throw stockError('ACCOUNTING_QI_SAMPLE_SIZE', 'The sample size must be greater than zero.', 'sampleSize');
    const rows = await storedReadings(tx, step.id);
    const empty = rows.findIndex((row) => !text(row.status));
    if (empty >= 0)
      throw stockError(
        'ACCOUNTING_QI_READING_STATUS',
        `Row ${empty + 1}: the status is required.`,
        `lines.readings.${empty}.status`,
        { row: empty + 1 },
      );
    if (settings.notSubmitted === 'Stop') await writeReference(tx, step.id, false);
    return;
  }
  if (step.to === 'cancelled') {
    const kind = INSPECTED_TYPES[String(qi.referenceType)];
    if (kind && !settings.allowAfter) {
      const head = await tx.query.selectFrom(kind.header).select(['status', 'number']).where('id', '=', String(qi.referenceName)).executeTakeFirst<Row>();
      if (head && ['approved', 'active', 'completed'].includes(String(head.status))) {
        const linked = await tx.query
          .selectFrom(kind.lines)
          .select(['id'])
          .where('documentId', '=', String(qi.referenceName))
          .where('qualityInspection', '=', step.id)
          .executeTakeFirst<Row>();
        if (linked)
          throw stockError(
            'ACCOUNTING_QI_IN_USE',
            'The voucher it inspects is approved: cancel that first.',
            undefined,
            { number: text(qi.number), reference: text(head.number) },
          );
      }
    }
    await writeReference(tx, step.id, true);
  }
}

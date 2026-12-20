import type { DatabaseConnection } from '@nocobase/db';

import { stockError } from './errors.js';
import { INSPECTED_TYPES, QUALITY_INSPECTION_COLLECTION } from './quality-documents.js';
import { directionOf, readQualitySettings, type QualitySettings } from './quality-rules.js';
import type { Row } from './quality-readings.js';

/**
 * What a voucher must show before it is approved (quality_inspection_service.py `validate_inspection`, `validate_qi_presence`,
 * `validate_qi_submission`, `validate_qi_rejection`, `check_qi_reference`). `inspectVoucher` reads the state of every row, for the
 * screen as well as for the gate; `assertInspected` is the gate, run before the step that approves the voucher.
 */
export type Problem = 'required' | 'notSubmitted' | 'rejected' | 'reference';

export interface InspectedRow {
  readonly index: number;
  readonly lineId: string;
  readonly itemCode: string;
  readonly itemName: string | null;
  readonly batchNo: string | null;
  readonly required: boolean;
  readonly inspection: {
    readonly id: string;
    readonly number: string | null;
    readonly docStatus: string;
    readonly result: string | null;
  } | null;
  /** What stops or warns, in the order ERPNext checks it. A `Stop` problem blocks the approval; a `Warn` one does not. */
  readonly problems: readonly { readonly kind: Problem; readonly blocks: boolean }[];
}

export interface InspectedVoucher {
  /** The voucher is inspected at all (the gate asks about this before its rows). */
  readonly inspected: boolean;
  readonly direction: 'Incoming' | 'Outgoing';
  readonly settings: QualitySettings;
  readonly rows: readonly InspectedRow[];
}

const isTrue = (value: unknown): boolean => value === true || value === 1 || value === '1' || value === 'true';
const text = (value: unknown): string | null => (typeof value === 'string' ? value || null : typeof value === 'number' || typeof value === 'bigint' ? String(value) : value instanceof Date ? value.toISOString().slice(0, 10) : null);

/** Whether a row of a stock entry is inspected: by the purpose of the entry (`stock_entry_row_requires_inspection`). */
function entryRowRequires(purpose: string, row: Row): boolean {
  if (purpose === 'materialReceipt') return Boolean(text(row.tWarehouse));
  if (purpose === 'materialIssue' || purpose === 'materialTransfer')
    return Boolean(text(row.sWarehouse)) && row.sWarehouse !== row.tWarehouse;
  return false;
}

export async function inspectVoucher(db: DatabaseConnection, type: string, id: string): Promise<InspectedVoucher | null> {
  const kind = INSPECTED_TYPES[type];
  if (!kind) return null;
  const settings = await readQualitySettings(db);
  const head = await db.query.selectFrom(kind.header).selectAll().where('id', '=', id).executeTakeFirst<Row>();
  if (!head) return null;
  const direction = directionOf(kind, head);
  const none: InspectedVoucher = { inspected: false, direction, settings, rows: [] };
  // The voucher as a whole: a return is not inspected, an invoice only when it moves stock, a stock entry only when it says so.
  if (isTrue(head.isReturn)) return none;
  if (kind.needsUpdateStock && !isTrue(head.updateStock)) return none;
  if (kind.needsFlag && !isTrue(head[kind.needsFlag])) return none;

  const rows = await db.query.selectFrom(kind.lines).selectAll().where('documentId', '=', id).orderBy('sort').execute<Row>();
  const codes = [...new Set(rows.map((row) => String(row.itemCode)))];
  const items = codes.length
    ? await db.query.selectFrom('items').selectAll().where('id', 'in', codes).execute<Row>()
    : [];
  const itemOf = new Map(items.map((row) => [String(row.id), row]));
  // Every live inspection of the voucher: a row names its inspection itself, or the inspection names the row.
  const all = await db.query
    .selectFrom(QUALITY_INSPECTION_COLLECTION)
    .select(['id', 'number', 'status', 'inspectionStatus', 'itemCode', 'referenceType', 'referenceName', 'childRowReference'])
    .where('referenceType', '=', type)
    .where('referenceName', '=', id)
    .where('status', '!=', 'cancelled')
    .execute<Row>();
  const named = codes.length
    ? await db.query
        .selectFrom(QUALITY_INSPECTION_COLLECTION)
        .select(['id', 'number', 'status', 'inspectionStatus', 'itemCode', 'referenceType', 'referenceName'])
        .where(
          'id',
          'in',
          rows.map((row) => text(row.qualityInspection)).filter((one): one is string => one !== null).concat('-'),
        )
        .execute<Row>()
    : [];
  const byId = new Map([...all, ...named].map((row) => [String(row.id), row]));
  const byRow = new Map(all.filter((row) => row.childRowReference).map((row) => [String(row.childRowReference), row]));

  const result: InspectedRow[] = rows.map((row, index) => {
    const item = itemOf.get(String(row.itemCode));
    const qi = (text(row.qualityInspection) ? byId.get(String(row.qualityInspection)) : undefined) ?? byRow.get(String(row.id));
    const required =
      kind.flag === null
        ? entryRowRequires((typeof head.purpose === 'string' ? head.purpose : ''), row)
        : isTrue(item?.[kind.flag]);
    const problems: { kind: Problem; blocks: boolean }[] = [];
    // `check_qi_reference`: the inspection must be of this voucher and this item.
    if (qi && (qi.referenceType !== type || qi.referenceName !== id || qi.itemCode !== row.itemCode))
      problems.push({ kind: 'reference', blocks: true });
    // With inspections allowed after the voucher, the rows of a purchase or a delivery are not held for them; a stock entry always is.
    const held = required && !(settings.allowAfter && kind.flag !== null);
    if (held) {
      if (!qi) problems.push({ kind: 'required', blocks: true });
      else {
        if (qi.status !== 'approved') problems.push({ kind: 'notSubmitted', blocks: settings.notSubmitted === 'Stop' });
        if (qi.inspectionStatus !== 'Accepted') problems.push({ kind: 'rejected', blocks: settings.rejected === 'Stop' });
      }
    }
    return {
      index,
      lineId: String(row.id),
      itemCode: String(row.itemCode),
      itemName: text(row.itemName) ?? text(item?.name),
      batchNo: text(row.batchNo),
      required,
      inspection: qi
        ? { id: String(qi.id), number: text(qi.number), docStatus: String(qi.status), result: text(qi.inspectionStatus) }
        : null,
      problems,
    };
  });
  return { inspected: true, direction, settings, rows: result };
}

const MESSAGES: Record<Exclude<Problem, 'reference'>, { reason: 'ACCOUNTING_QI_REQUIRED' | 'ACCOUNTING_QI_NOT_SUBMITTED' | 'ACCOUNTING_QI_REJECTED'; text: string }> = {
  required: { reason: 'ACCOUNTING_QI_REQUIRED', text: 'needs a quality inspection' },
  notSubmitted: { reason: 'ACCOUNTING_QI_NOT_SUBMITTED', text: 'has a quality inspection that is not approved' },
  rejected: { reason: 'ACCOUNTING_QI_REJECTED', text: 'has a quality inspection that did not pass' },
};

/** Refuses the approval of a voucher whose rows are missing an inspection, or hold one that is not approved or did not pass. */
export async function assertInspected(db: DatabaseConnection, type: string, id: string): Promise<void> {
  const voucher = await inspectVoucher(db, type, id);
  if (!voucher?.inspected) return;
  for (const row of voucher.rows)
    for (const problem of row.problems) {
      if (!problem.blocks) continue;
      if (problem.kind === 'reference')
        throw stockError(
          'ACCOUNTING_QI_REFERENCE',
          `Row ${row.index + 1}: the quality inspection is not of this voucher and item.`,
          `lines.items.${row.index}.qualityInspection`,
          { row: row.index + 1, item: row.itemCode },
        );
      const message = MESSAGES[problem.kind];
      throw stockError(
        message.reason,
        `Row ${row.index + 1}: ${row.itemName ?? row.itemCode} ${message.text}.`,
        `lines.items.${row.index}.qualityInspection`,
        { row: row.index + 1, item: row.itemName ?? row.itemCode, inspection: row.inspection?.number ?? null },
      );
    }
}

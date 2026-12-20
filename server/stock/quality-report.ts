import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { dateText } from '../accounting/records.js';
import { INSPECTED_TYPES, QUALITY_INSPECTION_COLLECTION } from './quality-documents.js';
import { inspectVoucher, type InspectedRow, type InspectedVoucher } from './quality-gate.js';
import type { Row } from './quality-readings.js';
import type { Reach } from './reports-shared.js';

const text = (value: unknown): string | null => (typeof value === 'string' ? value || null : typeof value === 'number' || typeof value === 'bigint' ? String(value) : value instanceof Date ? value.toISOString().slice(0, 10) : null);

/** One row of Tóm tắt kiểm tra chất lượng (ERPNext Quality Inspection Summary): approved inspections of a period, oldest first. */
export interface SummaryFilters {
  readonly from: string;
  readonly to: string;
  readonly result?: 'Accepted' | 'Rejected';
  readonly itemCode?: string;
  readonly inspectedBy?: string;
}

export interface SummaryRow {
  readonly id: string;
  readonly number: string | null;
  readonly reportDate: string | null;
  readonly inspectionStatus: string | null;
  readonly itemCode: string;
  readonly itemName: string | null;
  readonly sampleSize: number;
  readonly inspectionType: string;
  readonly referenceType: string;
  readonly referenceName: string;
  readonly referenceNumber: string | null;
  readonly inspectedBy: string | null;
  /** For a rejected check: the parameters that failed, each with its first reading ("Độ ẩm 8,2"); empty otherwise. */
  readonly reason: string;
}

export interface Summary {
  readonly rows: readonly SummaryRow[];
  readonly accepted: number;
  readonly rejected: number;
  /** Items that have the flag, for the empty report to say how many are inspected (`bc-rong`). */
  readonly flaggedItems: number;
  /** Asked for one item: how its last six checks came out, and the supplier all the rejected receipts share (when one). */
  readonly recent?: { readonly outcome: RecentOutcome | null; readonly supplierName: string | null };
}

export async function qualitySummary(db: DatabaseConnection, reach: Reach, filters: SummaryFilters): Promise<Summary> {
  const knex = await db.client<Knex>();
  const query = knex('quality_inspections as q')
    .where('q.status', 'approved')
    .whereBetween('q.report_date', [filters.from, filters.to]);
  if (filters.result) void query.where('q.inspection_status', filters.result);
  if (filters.itemCode) void query.where('q.item_code', filters.itemCode);
  if (filters.inspectedBy) void query.where('q.inspected_by', filters.inspectedBy);
  if (reach.items) void query.whereIn('q.item_code', [...reach.items]);
  const found = (await query
    .select('q.id', 'q.number', 'q.report_date', 'q.inspection_status', 'q.item_code', 'q.item_name', 'q.sample_size', 'q.inspection_type', 'q.reference_type', 'q.reference_name', 'q.reference_number', 'q.inspected_by')
    .orderBy([{ column: 'q.report_date', order: 'asc' }, { column: 'q.created_at', order: 'asc' }, { column: 'q.id', order: 'asc' }])) as Row[];
  const rows = found.map<SummaryRow>((row) => ({
    id: String(row.id),
    number: text(row.number),
    reportDate: dateText(row.report_date),
    inspectionStatus: text(row.inspection_status),
    itemCode: String(row.item_code),
    itemName: text(row.item_name),
    sampleSize: Number(row.sample_size ?? 0),
    inspectionType: String(row.inspection_type),
    referenceType: String(row.reference_type),
    referenceName: String(row.reference_name),
    referenceNumber: text(row.reference_number),
    inspectedBy: text(row.inspected_by),
    reason: '',
  }));
  const rejectedIds = rows.filter((row) => row.inspectionStatus === 'Rejected').map((row) => row.id);
  const reasons = new Map<string, string[]>();
  if (rejectedIds.length) {
    const failed = (await knex('quality_inspection_readings as r')
      .join('quality_inspection_parameters as p', 'p.id', 'r.specification')
      .whereIn('r.document_id', rejectedIds)
      .where('r.status', 'Rejected')
      .select('r.document_id', 'p.name', 'r.reading1', 'r.reading_value', 'r.numeric')
      .orderBy('r.sort')) as Row[];
    for (const one of failed) {
      const reading = text(one.numeric === false || one.numeric === 0 ? one.reading_value : one.reading1);
      const list = reasons.get(String(one.document_id)) ?? [];
      list.push(`${String(one.name)}${reading ? ` ${reading}` : ''}`);
      reasons.set(String(one.document_id), list);
    }
  }
  const withReasons = rows.map((row) => ({ ...row, reason: (reasons.get(row.id) ?? []).join(', ') }));
  const flagged = await knex('items')
    .where((one) => void one.where('inspection_required_before_purchase', true).orWhere('inspection_required_before_delivery', true))
    .count({ count: '*' })
    .first();
  let recent: Summary['recent'];
  if (filters.itemCode) {
    const outcome = await recentOutcome(db, filters.itemCode, null);
    const receipts = withReasons.filter((row) => row.inspectionStatus === 'Rejected' && row.referenceType === 'purchaseReceipt').map((row) => row.referenceName);
    let supplierName: string | null = null;
    if (receipts.length >= 2) {
      const names = new Set(((await knex('purchase_receipts').whereIn('id', receipts).select('supplier_name'))).map((one: Row) => text(one.supplier_name) ?? ''));
      if (names.size === 1) supplierName = [...names][0] || null;
    }
    recent = { outcome, supplierName };
  }
  return {
    rows: withReasons,
    ...(recent ? { recent } : {}),
    accepted: rows.filter((row) => row.inspectionStatus === 'Accepted').length,
    rejected: rows.filter((row) => row.inspectionStatus === 'Rejected').length,
    flaggedItems: Number(flagged?.count ?? 0),
  };
}

/** What the data says about how an item came in lately: the last inspections of it, and which parameters failed. */
export interface RecentOutcome {
  readonly total: number;
  readonly rejected: number;
  readonly parameters: readonly string[];
}

async function recentOutcome(db: DatabaseConnection, itemCode: string, supplier: string | null): Promise<RecentOutcome | null> {
  const knex = await db.client<Knex>();
  const query = knex('quality_inspections as q')
    .where('q.status', 'approved')
    .where('q.item_code', itemCode)
    .where('q.inspection_type', 'Incoming');
  if (supplier)
    void query
      .join('purchase_receipts as r', 'r.id', 'q.reference_name')
      .where('q.reference_type', 'purchaseReceipt')
      .where('r.supplier', supplier);
  const last = (await query.select('q.id', 'q.inspection_status').orderBy([{ column: 'q.report_date', order: 'desc' }, { column: 'q.created_at', order: 'desc' }]).limit(6)) as Row[];
  if (last.length < 2) return null;
  const rejected = last.filter((row) => row.inspection_status === 'Rejected');
  const failed = rejected.length
    ? ((await knex('quality_inspection_readings as r')
        .join('quality_inspection_parameters as p', 'p.id', 'r.specification')
        .whereIn('r.document_id', rejected.map((row) => row.id as string))
        .where('r.status', 'Rejected')
        .select('p.name')
        .count({ count: '*' })
        .groupBy('p.name')
        .orderBy('count', 'desc')
        .limit(2)) as Row[])
    : [];
  return { total: last.length, rejected: rejected.length, parameters: failed.map((row) => String(row.name)) };
}

export interface VoucherState {
  readonly inspected: boolean;
  readonly direction: InspectedVoucher['direction'];
  readonly settings: InspectedVoucher['settings'];
  readonly rows: readonly (InspectedRow & { readonly recent: RecentOutcome | null })[];
  readonly counts: { readonly required: number; readonly passed: number; readonly failed: number; readonly pending: number };
}

/** The state of a voucher's rows for its screen: which rows are inspected, by what, and what holds the approval back. */
export async function voucherState(db: DatabaseConnection, type: string, id: string): Promise<VoucherState | null> {
  const voucher = await inspectVoucher(db, type, id);
  if (!voucher) return null;
  const kind = INSPECTED_TYPES[type];
  const head = await db.query.selectFrom(kind.header).selectAll().where('id', '=', id).executeTakeFirst<Row>();
  const supplier = text(head?.supplier);
  const memo = new Map<string, RecentOutcome | null>();
  const rows = [];
  for (const row of voucher.rows) {
    let recent: RecentOutcome | null = null;
    if (row.required && row.problems.length) {
      if (!memo.has(row.itemCode)) memo.set(row.itemCode, await recentOutcome(db, row.itemCode, supplier));
      recent = memo.get(row.itemCode) ?? null;
    }
    rows.push({ ...row, recent });
  }
  const required = rows.filter((row) => row.required);
  return {
    inspected: voucher.inspected,
    direction: voucher.direction,
    settings: voucher.settings,
    rows,
    counts: {
      required: required.length,
      passed: required.filter((row) => row.inspection?.docStatus === 'approved' && row.inspection.result === 'Accepted').length,
      failed: required.filter((row) => row.inspection?.result === 'Rejected').length,
      pending: required.filter((row) => !row.inspection).length,
    },
  };
}

export { QUALITY_INSPECTION_COLLECTION };

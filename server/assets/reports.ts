import type { Knex } from 'knex';

import { companyToday } from '../accounting/company-today.js';

/**
 * The two equipment reports (docs/design/tai-san-khong-ke-toan.md, 5). They read the cards and the maintenance schedule and carry no
 * amount, so they are right with Kế toán on or off.
 *
 * - `assetsByLocation`: ERPNext's register grouped by Location (`fixed_asset_register.py:28,62-67`) without its money columns.
 * - `maintenanceDue`: ERPNext's report "Asset Maintenance" (name, item, type, task, assignee, status, next due date, last completion
 *   date) with the days left and the overdue state (`asset_maintenance_log.py:136-157` sets Overdue when the due date is past).
 */

type Row = Record<string, unknown>;

export const REPORT_PAGE_DEFAULT = 200;
export const REPORT_PAGE_MAX = 1000;

const text = (value: unknown): string | null =>
  typeof value === 'string' && value !== ''
    ? value
    : typeof value === 'number'
      ? String(value)
      : null;

const dayOf = (value: unknown): string | null => {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const date = String(value.getDate()).padStart(2, '0');
    return `${value.getFullYear()}-${month}-${date}`;
  }
  const found = typeof value === 'string' ? value.slice(0, 10) : '';
  return /^\d{4}-\d{2}-\d{2}$/u.test(found) ? found : null;
};

const daysBetween = (from: string, to: string): number =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );

export interface ByLocationFilters {
  readonly location?: string;
  readonly assetCategory?: string;
  readonly custodian?: string;
  readonly assetStatus?: string;
  readonly page?: number;
  readonly limit?: number;
}

export interface MaintenanceDueFilters {
  /** Tasks due within this many days from today (overdue ones always count). */
  readonly withinDays?: number;
  readonly onlyOverdue?: boolean;
  readonly team?: string;
  readonly assignee?: string;
  readonly assetCategory?: string;
  readonly page?: number;
  readonly limit?: number;
}

const pageOf = (page?: number, limit?: number) => {
  const size = Math.min(
    Math.max(limit ?? REPORT_PAGE_DEFAULT, 1),
    REPORT_PAGE_MAX,
  );
  const number = Math.max(page ?? 1, 1);
  return { size, offset: (number - 1) * size, number };
};

/** The cards by place of use: a row per card, ordered by place, and the count of cards of every place for the group headings. */
export async function assetsByLocation(
  knex: Knex,
  filters: ByLocationFilters,
): Promise<{
  rows: Row[];
  total: number;
  groups: { location: string; name: string; count: number }[];
  page: number;
  limit: number;
}> {
  const { size, offset, number } = pageOf(filters.page, filters.limit);
  const base = () => {
    const query = knex('assets as a')
      .leftJoin('locations as l', 'l.id', 'a.location')
      .where('a.status', 'approved');
    if (filters.location) {
      // The place and everything below it (the tree is a nested set).
      query.whereIn(
        'a.location',
        knex('locations as w')
          .join('locations as top', function join() {
            this.on('w.lft', '>=', 'top.lft').andOn('w.rgt', '<=', 'top.rgt');
          })
          .where('top.id', filters.location)
          .select('w.id'),
      );
    }
    if (filters.assetCategory)
      query.where('a.asset_category', filters.assetCategory);
    if (filters.custodian) query.where('a.custodian', filters.custodian);
    if (filters.assetStatus) query.where('a.asset_status', filters.assetStatus);
    return query;
  };
  const counted = await base().count({ count: '*' }).first();
  const groups = (await base()
    .select('a.location as location', 'l.name as name')
    .count({ count: '*' })
    .groupBy('a.location', 'l.name')
    .orderBy('l.name')) as Row[];
  const rows = (await base()
    .leftJoin('asset_categories as c', 'c.id', 'a.asset_category')
    .leftJoin('user as u', 'u.id', 'a.custodian')
    .select(
      'a.id as id',
      'a.number as number',
      'a.asset_name as assetName',
      'a.location as location',
      'l.name as locationName',
      'a.asset_category as assetCategory',
      'c.name as assetCategoryName',
      'a.custodian as custodian',
      'u.name as custodianName',
      'a.serial_number as serialNumber',
      'a.manufacturer as manufacturer',
      'a.available_for_use_date as availableForUseDate',
      'a.asset_status as assetStatus',
    )
    .orderBy([
      { column: 'l.name', order: 'asc' },
      { column: 'a.number', order: 'asc' },
      { column: 'a.id', order: 'asc' },
    ])
    .limit(size)
    .offset(offset)) as Row[];
  return {
    rows: rows.map((row) => ({
      ...row,
      availableForUseDate: dayOf(row.availableForUseDate),
    })),
    total: Number((counted)?.count ?? 0),
    groups: groups.map((row) => ({
      location: String(row.location),
      name: text(row.name) ?? '',
      count: Number(row.count),
    })),
    page: number,
    limit: size,
  };
}

/** The tasks of the maintenance schedules that are due soon or late, the nearest due date first. */
export async function maintenanceDue(
  knex: Knex,
  filters: MaintenanceDueFilters,
  today: string = companyToday(),
): Promise<{
  rows: Row[];
  total: number;
  overdue: number;
  page: number;
  limit: number;
}> {
  const { size, offset, number } = pageOf(filters.page, filters.limit);
  const within = filters.withinDays ?? 30;
  const until = new Date(`${today}T00:00:00Z`);
  until.setUTCDate(until.getUTCDate() + within);
  const horizon = until.toISOString().slice(0, 10);
  const base = () => {
    const query = knex('asset_maintenance_tasks as t')
      .join('asset_maintenances as m', 'm.id', 't.document_id')
      .join('assets as a', 'a.id', 'm.asset')
      .where('t.maintenance_status', '!=', 'cancelled')
      .whereNotNull('t.next_due_date')
      .where('a.status', 'approved');
    if (filters.onlyOverdue) query.where('t.next_due_date', '<', today);
    else query.where('t.next_due_date', '<=', horizon);
    if (filters.team) query.where('m.maintenance_team', filters.team);
    if (filters.assignee) query.where('t.assign_to', filters.assignee);
    if (filters.assetCategory)
      query.where('a.asset_category', filters.assetCategory);
    return query;
  };
  const counted = await base().count({ count: '*' }).first();
  const late = await base()
    .where('t.next_due_date', '<', today)
    .count({ count: '*' })
    .first();
  const rows = (await base()
    .leftJoin('user as u', 'u.id', 't.assign_to')
    .select(
      'a.id as asset',
      'a.number as assetNumber',
      'a.asset_name as assetName',
      'm.id as maintenance',
      't.maintenance_task as task',
      't.maintenance_type as maintenanceType',
      't.periodicity as periodicity',
      't.assign_to as assignee',
      'u.name as assigneeName',
      't.maintenance_status as maintenanceStatus',
      't.next_due_date as nextDueDate',
      't.last_completion_date as lastCompletionDate',
    )
    .orderBy([
      { column: 't.next_due_date', order: 'asc' },
      { column: 'a.number', order: 'asc' },
      { column: 't.id', order: 'asc' },
    ])
    .limit(size)
    .offset(offset)) as Row[];
  return {
    rows: rows.map((row) => {
      const due = dayOf(row.nextDueDate)!;
      const left = daysBetween(today, due);
      return {
        ...row,
        nextDueDate: due,
        lastCompletionDate: dayOf(row.lastCompletionDate),
        daysLeft: left,
        overdue: left < 0,
      };
    }),
    total: Number((counted)?.count ?? 0),
    overdue: Number((late)?.count ?? 0),
    page: number,
    limit: size,
  };
}

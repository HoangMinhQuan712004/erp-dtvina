import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { readFieldnames } from '../dimension-schema.js';

import { numberOf } from '../posting-math.js';

/**
 * What every accounting report shares (accounting-plan.md, B9; `.agents/rules/accounting.md`, "Báo cáo"): the permission item,
 * the reason a report refuses, dates as `YYYY-MM-DD` text, the account tree read once, and the small helpers that keep a
 * statement the same on SQLite and PostgreSQL. A report reads the ledgers with knex and their physical names, as
 * `ledger-sql.ts` does.
 */
export const REPORT_ACCESS = {
  id: 'accounting.reports',
  // `view` opens every report, stage 1 and stage 2 (decision 3 of the coordinator, gd2-bao-cao.md, 2026-11-29). It is the only action: a
  // report is read, never filed (ERPNext keeps no filed report; `finalizeTaxReturn` was removed 2026-11-30, migration
  // 202611302600).
  actions: ['view'],
} as const;

export const GL = 'gl_entries';
export const PLE = 'payment_ledger_entries';

/** The most rows one API answer holds, and what a report that cannot be cut into pages refuses past (the Excel export has no cap). */
export const PAGE_DEFAULT = 200;
export const PAGE_MAX = 1000;

export type ReportStatus = 400 | 404 | 409;

/** A refusal of a report: the reason is a key of `accounting.errors.*` in the three locales. */
export class ReportError extends Error {
  constructor(
    readonly reason: string,
    message: string,
    readonly status: ReportStatus = 400,
    readonly field?: string,
    readonly metadata?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ReportError';
  }
}

export interface ReportContext {
  readonly knex: Knex;
  readonly dialect: string;
  /** The ledger columns of the accounting dimensions (the `fieldname` of each dimension, read when the context is made). */
  readonly dimensionColumns: readonly string[];
  /**
   * The three financial statements only: the "Currency" filter (`presentation_currency`). `rate` is the multiplier of an amount in
   * the company currency, taken on the last day of the report (ERPNext `utils.py:get_currency`, `convert`); the statements apply it
   * to each ledger line they read (`convert_to_presentation_currency`).
   */
  readonly presentation?:
    | { readonly currency: string; readonly rate: number; readonly precision: number }
    | undefined;
}

export async function reportContext(
  connection: DatabaseConnection,
): Promise<ReportContext> {
  return {
    knex: await connection.client<Knex>(),
    dialect: connection.dialect,
    dimensionColumns: (await readFieldnames(connection)).map(
      (dimension) => dimension.fieldname,
    ),
  };
}

/** A date column as `YYYY-MM-DD` text on both dialects (the PostgreSQL driver answers a local `Date`). */
export const dateOf = (ctx: ReportContext, column: string): string =>
  ctx.dialect === 'postgres' ? `to_char(${column}, 'YYYY-MM-DD')` : column;

const DAY = /^\d{4}-\d{2}-\d{2}$/u;

/** Any date a driver hands back, as `YYYY-MM-DD`; null for nothing. */
export function day(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date)
    return `${value.getFullYear()}-${str(value.getMonth() + 1).padStart(2, '0')}-${str(value.getDate()).padStart(2, '0')}`;
  const text = str(value);
  return DAY.test(text.slice(0, 10)) ? text.slice(0, 10) : null;
}

export const addDays = (date: string, days: number): string => {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
};

/** Whole days from `from` to `to` (`to` later is positive). */
export const diffDays = (to: string, from: string): number =>
  Math.round(
    (new Date(`${to}T00:00:00Z`).getTime() -
      new Date(`${from}T00:00:00Z`).getTime()) /
      86_400_000,
  );

/** Hides the drift of adding decimals (0.1 + 0.2): a ledger amount has at most nine. */
export const money = (value: number): number => {
  const rounded = Math.round(value * 1e6) / 1e6;
  return Object.is(rounded, -0) ? 0 : rounded;
};

export const sumOf = (value: unknown): number => money(numberOf(value));

export interface AccountNode {
  readonly id: string;
  readonly number: string | null;
  readonly name: string;
  readonly rootType: string | null;
  readonly reportType: string | null;
  readonly accountType: string | null;
  readonly isGroup: boolean;
  readonly parent: string | null;
  readonly lft: number;
  readonly rgt: number;
  /** `include_in_gross` of an income or expense account: it counts in the gross profit (ERPNext `account.json`). */
  readonly includeInGross: boolean;
}

/** The whole chart in tree order. A chart has hundreds of accounts, so it is read once per report. */
export async function loadAccounts(ctx: ReportContext): Promise<AccountNode[]> {
  const rows = await rowsOf(
    ctx
      .knex('accounts')
      .select(
        'id',
        'account_number',
        'name',
        'root_type',
        'report_type',
        'account_type',
        'is_group',
        'parent_account',
        'lft',
        'rgt',
        'include_in_gross',
      )
      .orderBy('lft'),
  );
  return rows.map((row) => ({
    id: str(row.id),
    number: row.account_number ? str(row.account_number) : null,
    name: str(row.name ?? ''),
    rootType: row.root_type ? str(row.root_type) : null,
    reportType: row.report_type ? str(row.report_type) : null,
    accountType: row.account_type ? str(row.account_type) : null,
    isGroup: Boolean(row.is_group) && row.is_group !== '0',
    parent: row.parent_account ? str(row.parent_account) : null,
    lft: Number(row.lft),
    rgt: Number(row.rgt),
    includeInGross: Boolean(row.include_in_gross) && row.include_in_gross !== '0',
  }));
}

/** The chosen nodes and everything below them (`get_accounts_with_children`): by `lft` and `rgt`, no query. */
export function withChildren(
  nodes: readonly { id: string; lft: number; rgt: number }[],
  ids: readonly string[],
): string[] {
  const chosen = nodes.filter((node) => ids.includes(node.id));
  if (!chosen.length) return [];
  return nodes
    .filter((node) =>
      chosen.some((root) => node.lft >= root.lft && node.rgt <= root.rgt),
    )
    .map((node) => node.id);
}

/** The cost centres and what is below them (`get_cost_centers_with_children`). */
export async function costCentersWithChildren(
  ctx: ReportContext,
  ids: readonly string[],
): Promise<string[]> {
  if (!ids.length) return [];
  const all: { id: string; lft: number; rgt: number }[] = (
    await ctx.knex('cost_centers').select('id', 'lft', 'rgt')
  ).map((row: Record<string, unknown>) => ({
    id: str(row.id),
    lft: Number(row.lft),
    rgt: Number(row.rgt),
  }));
  return withChildren(all, ids);
}

/** A node of a catalog tree and everything below it, for the group filters (customer group, territory, supplier group). */
export async function treeIds(
  ctx: ReportContext,
  table: string,
  ids: readonly string[],
): Promise<string[]> {
  if (!ids.length) return [];
  const all: { id: string; lft: number; rgt: number }[] = (
    await ctx.knex(table).select('id', 'lft', 'rgt')
  ).map((row: Record<string, unknown>) => ({
    id: str(row.id),
    lft: Number(row.lft),
    rgt: Number(row.rgt),
  }));
  return withChildren(all, ids);
}

export interface FiscalYear {
  readonly id: string;
  readonly name: string;
  readonly start: string;
  readonly end: string;
}

export async function fiscalYearAt(
  ctx: ReportContext,
  date: string,
): Promise<FiscalYear | null> {
  const row: Row | undefined = (
    await rowsOf(
      ctx
        .knex('fiscal_years')
        .select(
          'id',
          'name',
          ctx.knex.raw(`${dateOf(ctx, 'year_start_date')} as start`),
          ctx.knex.raw(`${dateOf(ctx, 'year_end_date')} as "end"`),
        )
        .where('active', true)
        .where('year_start_date', '<=', date)
        .where('year_end_date', '>=', date)
        .orderBy('year_start_date', 'desc')
        .limit(1),
    )
  )[0];
  return row
    ? {
        id: str(row.id),
        name: str(row.name),
        start: str(row.start),
        end: str(row.end),
      }
    : null;
}

export async function fiscalYearById(
  ctx: ReportContext,
  id: string,
): Promise<FiscalYear | null> {
  const row: Row | undefined = (
    await rowsOf(
      ctx
        .knex('fiscal_years')
        .select(
          'id',
          'name',
          ctx.knex.raw(`${dateOf(ctx, 'year_start_date')} as start`),
          ctx.knex.raw(`${dateOf(ctx, 'year_end_date')} as "end"`),
        )
        .where('id', id)
        .limit(1),
    )
  )[0];
  return row
    ? {
        id: str(row.id),
        name: str(row.name),
        start: str(row.start),
        end: str(row.end),
      }
    : null;
}

/** The share of a result a person asked for: an opaque cursor over the sort keys of the last row. */
export const encodeCursor = (value: unknown): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

export function decodeCursor<T>(cursor: string | undefined): T | null {
  if (!cursor) return null;
  try {
    return JSON.parse(Buffer.from(cursor, 'base64url').toString()) as T;
  } catch {
    throw new ReportError(
      'ACCOUNTING_REPORT_CURSOR_INVALID',
      'The page marker is not valid. Start from the first page.',
    );
  }
}

/**
 * The keyset of a sorted page as a row value, `(a1, a2, ...) > (v1, v2, ...)`, over non-null columns: PostgreSQL walks an index on
 * the same columns from the key on, instead of filtering what lies before it. `after` true is the rows past the key, false the rows
 * up to and including it. SQLite (3.15 and later) reads the same text.
 */
export function lexical(
  columns: readonly string[],
  values: readonly unknown[],
  after: boolean,
): { sql: string; bindings: unknown[] } {
  const past = `(${columns.join(', ')}) > (${columns.map(() => '?').join(', ')})`;
  return {
    sql: after ? past : `NOT (${past})`,
    bindings: [...values],
  };
}

export const snake = (name: string): string =>
  name.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);

/** The names of the catalog records a report shows, in one statement for each catalog. */
export async function namesOf(
  ctx: ReportContext,
  table: string,
  ids: readonly (string | null | undefined)[],
  extra: readonly string[] = [],
): Promise<Map<string, Record<string, unknown>>> {
  const unique = [...new Set(ids.flatMap((id) => (id ? [id] : [])))];
  const found = new Map<string, Record<string, unknown>>();
  for (let at = 0; at < unique.length; at += 500) {
    const rows = await rowsOf(
      ctx
        .knex(table)
        .select('id', 'name', ...extra)
        .whereIn('id', unique.slice(at, at + 500)),
    );
    for (const row of rows) found.set(str(row.id), row);
  }
  return found;
}

export const PARTY_TABLES: Readonly<Record<string, string>> = {
  customer: 'customers',
  supplier: 'suppliers',
};

/** The party names of a set of `(type, id)` pairs. */
export async function partyNames(
  ctx: ReportContext,
  pairs: readonly { partyType: string | null; party: string | null }[],
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  for (const [type, table] of Object.entries(PARTY_TABLES)) {
    const found = await namesOf(
      ctx,
      table,
      pairs.map((pair) => (pair.partyType === type ? pair.party : null)),
    );
    for (const [id, row] of found) result.set(`${type}:${id}`, str(row.name));
  }
  return result;
}

export const clampLimit = (limit: number | undefined): number =>
  Math.min(Math.max(Math.trunc(limit ?? PAGE_DEFAULT), 1), PAGE_MAX);

/** A value of a row as text: what a driver gave for a column (a string, a number, a date), never `[object Object]`. */
export function str(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return '';
  if (
    typeof value === 'number' ||
    typeof value === 'bigint' ||
    typeof value === 'boolean'
  )
    return `${value}`;
  if (value instanceof Date) return value.toISOString();
  return JSON.stringify(value);
}

/** The rows a query answers: a driver gives `any`, the reports read them as records of unknown values. */
export type Row = Record<string, unknown>;
export async function rowsOf(query: PromiseLike<unknown>): Promise<Row[]> {
  return (await query) as Row[];
}

export const text = (value: unknown): string | null =>
  value === null || value === undefined || value === '' ? null : str(value);

/** One run of rows of a group that stands on a page. */
export interface GroupSegment {
  readonly key: string;
  /** Where the run starts and ends in the sorted rows (`end` is exclusive). */
  readonly start: number;
  readonly end: number;
  /** How many rows the whole group has, on every page it stands on. */
  readonly size: number;
  /** The run does not start at the group's first row: the page opens with the group's head again, "(tiếp)". */
  readonly continued: boolean;
  /** The run ends at the group's last row, so the group's total line belongs to this page. */
  readonly complete: boolean;
}

export interface GroupPage {
  /** The page, from 1, after it was held to the pages there are. */
  readonly page: number;
  readonly pageCount: number;
  /** The rows of the page are `rows.slice(start, end)` of the sorted rows. */
  readonly start: number;
  readonly end: number;
  readonly segments: readonly GroupSegment[];
}

/**
 * Cuts sorted rows into pages that never cut a group across (docs/design/accounting-ui.md, "Cắt trang không cắt ngang một
 * nhóm"): whole groups are added until the page holds `limit` rows, so a page may run past `limit` to the end of its last
 * group, at most `limit * 1.5`; a group larger than that is cut into pages of `limit` rows, the next page opening with the head
 * of the group again. The boundaries are worked out once on the whole sorted result, so page N is the same page every time.
 * `rows` must hold each group's rows together.
 */
export function pageByGroups<T>(
  rows: readonly T[],
  keyOf: (row: T) => string,
  page: number,
  limit: number,
): GroupPage {
  const max = Math.max(limit, Math.floor(limit * 1.5));
  const pages: GroupSegment[][] = [];
  let current: GroupSegment[] = [];
  let size = 0;
  const close = () => {
    if (current.length) pages.push(current);
    current = [];
    size = 0;
  };
  let at = 0;
  while (at < rows.length) {
    const key = keyOf(rows[at]);
    let end = at + 1;
    while (end < rows.length && keyOf(rows[end]) === key) end += 1;
    const total = end - at;
    if (total > max) {
      // A group too large for any page: pages of `limit` rows, the last one joining the groups that follow.
      close();
      for (let from = at; from < end; from += limit) {
        const to = Math.min(from + limit, end);
        const segment: GroupSegment = {
          key,
          start: from,
          end: to,
          size: total,
          continued: from > at,
          complete: to === end,
        };
        if (to === end && to - from < limit) {
          current = [segment];
          size = to - from;
        } else pages.push([segment]);
      }
    } else {
      if (size > 0 && size + total > max) close();
      current.push({
        key,
        start: at,
        end,
        size: total,
        continued: false,
        complete: true,
      });
      size += total;
      if (size >= limit) close();
    }
    at = end;
  }
  close();
  const pageCount = Math.max(1, pages.length);
  const shown = Math.min(Math.max(1, Math.trunc(page)), pageCount);
  const segments = pages[shown - 1] ?? [];
  return {
    page: shown,
    pageCount,
    start: segments[0]?.start ?? 0,
    end: segments.at(-1)?.end ?? 0,
    segments,
  };
}

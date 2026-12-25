/**
 * The report pages of the five modules (`.agents/rules/components.md`, "Trang Báo cáo"): every tab answers flat facts, mostly one
 * per source line, with the names the screen shows; the screen groups, filters and adds them up, so a number and the documents
 * behind it are the same rows. Money a person may not see is left `null` here, never only hidden on the screen.
 */
import type { AuthorizationContext } from '@nocobase/app-plugin-authorization/server';
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, text } from '../accounting/records.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';

export type Row = Record<string, unknown>;
export type Fact = Record<string, string | number | boolean | null>;

export const num = (value: unknown): number => numberOf(value);
export const str = (value: unknown): string | null => text(value) ?? null;
export const day = (value: unknown): string | null => dateText(value) ?? null;
export const round = (value: number, places = 6): number => roundTo(value, places);
export const unique = <T>(values: readonly T[]): T[] => [...new Set(values)];

export async function rows(query: Knex.QueryBuilder): Promise<Row[]> {
  return (await query) as Row[];
}

/** `whereIn` in pieces, for id lists longer than a statement takes. */
export async function byIds(
  ids: readonly unknown[],
  read: (part: string[]) => Knex.QueryBuilder,
): Promise<Row[]> {
  const list = unique(ids.filter((id) => id !== null && id !== undefined && id !== '').map(String));
  const out: Row[] = [];
  for (let at = 0; at < list.length; at += 500) out.push(...(await rows(read(list.slice(at, at + 500)))));
  return out;
}

export async function mapById(
  knex: Knex,
  table: string,
  ids: readonly unknown[],
  columns: string[],
): Promise<Map<string, Row>> {
  const found = await byIds(ids, (part) => knex(table).select('id', ...columns).whereIn('id', part));
  return new Map(found.map((row) => [String(row.id), row]));
}

export async function namesById(knex: Knex, table: string, ids: readonly unknown[]): Promise<Map<string, string>> {
  const found = await mapById(knex, table, ids, ['name']);
  return new Map([...found].map(([id, row]) => [id, str(row.name) ?? '']));
}

export interface ItemInfo {
  readonly name: string;
  readonly code: string | null;
  readonly image: string | null;
  readonly uom: string;
  /** The group the item stands under, just below the root of the tree. */
  readonly group: string;
}

/** What a row says of each item: one read of the items, one of their units, one of the (small) group tree. */
export async function itemInfo(knex: Knex, ids: readonly unknown[]): Promise<Map<string, ItemInfo>> {
  const items = await mapById(knex, 'items', ids, ['name', 'code', 'uom', 'item_group', 'image_file_id']);
  const uoms = await namesById(knex, 'uoms', [...items.values()].map((row) => row.uom));
  const groups = new Map(
    (await rows(knex('item_groups').select('id', 'name', 'parent_item_group'))).map((row) => [String(row.id), row]),
  );
  // The root of the tree names everything, so the group under it is the one shown.
  const top = (id: string | null): string => {
    let at = id ? groups.get(id) : undefined;
    for (let depth = 0; at && depth < 20; depth += 1) {
      const parent = at.parent_item_group ? groups.get(str(at.parent_item_group) ?? '') : undefined;
      if (!parent || !parent.parent_item_group) break;
      at = parent;
    }
    return at ? (str(at.name) ?? '') : '';
  };
  return new Map(
    [...items].map(([id, row]) => [
      id,
      {
        name: str(row.name) ?? '',
        code: str(row.code),
        image: str(row.image_file_id),
        uom: uoms.get(String(row.uom)) ?? '',
        group: top(str(row.item_group)),
      },
    ]),
  );
}

export function itemFields(items: Map<string, ItemInfo>, id: unknown, fallback?: unknown): Fact {
  const found = items.get(String(id));
  return {
    item: str(id),
    name: found?.name || str(fallback) || '',
    image: found?.image ?? null,
    uom: found?.uom ?? '',
    group: found?.group ?? '',
  };
}

export const addDays = (from: string, days: number): string =>
  new Date(Date.parse(`${from}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export interface Span {
  readonly from: string;
  readonly to: string;
}
export const PERIODS = ['month', 'lastMonth', 'quarter', 'year', 'range'] as const;
export type PeriodKey = (typeof PERIODS)[number];

const monthStart = (value: string, back = 0): string => {
  const total = Number(value.slice(0, 4)) * 12 + Number(value.slice(5, 7)) - 1 - back;
  return `${String(Math.floor(total / 12)).padStart(4, '0')}-${String((((total % 12) + 12) % 12) + 1).padStart(2, '0')}-01`;
};
const sameDayBack = (value: string, months: number): string => {
  const start = monthStart(value, months);
  const last = addDays(monthStart(start, -1), -1);
  const wanted = `${start.slice(0, 8)}${value.slice(8, 10)}`;
  return wanted > last ? last : wanted;
};

/** The period asked for and the one it is compared with (the same days one month, quarter or year before). */
export function spans(period: PeriodKey, today: string, from?: string, to?: string): { current: Span; before: Span } {
  if (period === 'range' && from && to) {
    const length = daysBetween(from, to);
    return { current: { from, to }, before: { from: addDays(from, -length - 1), to: addDays(from, -1) } };
  }
  if (period === 'lastMonth') {
    const start = monthStart(today, 1);
    return {
      current: { from: start, to: addDays(monthStart(today), -1) },
      before: { from: monthStart(today, 2), to: addDays(start, -1) },
    };
  }
  const step = period === 'quarter' ? 3 : period === 'year' ? 12 : 1;
  const month = Number(today.slice(5, 7));
  const start = monthStart(today, period === 'year' ? month - 1 : period === 'quarter' ? (month - 1) % 3 : 0);
  return {
    current: { from: start, to: today },
    before: { from: monthStart(start, step), to: sameDayBack(today, step) },
  };
}

export interface ReportContext {
  readonly knex: Knex;
  readonly connection: DatabaseConnection;
  readonly documents: DocumentService;
  readonly caller: DocumentCaller;
  readonly authz: AuthorizationContext;
  readonly today: string;
  readonly currency: string;
}

export interface ReportQuery {
  readonly period: PeriodKey;
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly warehouse?: string | undefined;
  readonly item?: string | undefined;
  readonly by?: string | undefined;
}

export interface Payload {
  readonly rows: Fact[];
  readonly span: Span | null;
  readonly before: Span | null;
  readonly today: string;
  readonly can: { money: boolean; cost: boolean; create: boolean };
  readonly truncated?: boolean;
  readonly options?: Record<string, { id: string; name: string }[]>;
}

export async function canDocument(ctx: ReportContext, type: string, action = 'view'): Promise<boolean> {
  try {
    return (await ctx.documents.roleScope(ctx.caller, ctx.documents.type(type), action)) !== false;
  } catch {
    // A switched-off module has no such document type.
    return false;
  }
}

export const canSetting = (ctx: ReportContext, id: string, action: string): Promise<boolean> =>
  ctx.authz.can({ resource: { type: 'settings', id }, action });

export const seesPrice = (ctx: ReportContext) => ctx.documents.seesMoney(ctx.caller, 'price');
export const seesCost = (ctx: ReportContext) => ctx.documents.seesMoney(ctx.caller, 'cost');

/** Keeps the rows whose document the person may open. */
export async function visible(ctx: ReportContext, type: string, list: Row[], key = 'doc'): Promise<Row[]> {
  const seen = await ctx.documents.viewable(ctx.caller, type, unique(list.map((row) => String(row[key]))));
  return list.filter((row) => seen.has(String(row[key])));
}

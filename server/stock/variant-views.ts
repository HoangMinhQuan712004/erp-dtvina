import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import {
  numericOptions,
  readAttributes,
  type AttributeInfo,
} from './variants.js';

/** A value read from a column as text; an object or an empty value is no text. */
const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

/**
 * What the Biến thể tab of a template and the report "Chi tiết biến thể" show (docs/design/kho-ui-k57.md, part 6; ERPNext report
 * `item_variant_details`): the template's attributes with the values a person may pick, and each variant with its value of each
 * attribute, its stock and what left in the last 30 days. Read only.
 */

export interface GridAttribute {
  readonly id: string;
  readonly name: string;
  readonly numeric: boolean;
  readonly fromRange: number | null;
  readonly toRange: number | null;
  readonly increment: number | null;
  /** The values to pick from: the rows of a list, or the steps of a numeric range (empty when there are too many). */
  readonly values: readonly { readonly value: string; readonly abbr: string }[];
}

export interface GridVariant {
  readonly id: string;
  readonly code: string | null;
  readonly name: string;
  readonly active: boolean;
  /** The value of each attribute, by attribute id. */
  readonly attributes: Readonly<Record<string, string>>;
  readonly stockQty: number;
  readonly issuedQty: number;
  /** How many days the stock lasts at the rate of the last 30 days; `null` when nothing left in them. */
  readonly coverDays: number | null;
}

export interface VariantGrid {
  readonly template: {
    readonly id: string;
    readonly code: string | null;
    readonly name: string;
    readonly stockUom: string | null;
    readonly stockUomName: string | null;
    readonly itemGroup: string | null;
    readonly itemGroupName: string | null;
  };
  readonly attributes: readonly GridAttribute[];
  readonly variants: readonly GridVariant[];
  readonly today: string;
}

const flag = (value: unknown): boolean =>
  value === true || value === 1 || value === '1' || value === 't';

const dayText = (date: Date): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    date,
  );

const attributeOf = (info: AttributeInfo): GridAttribute => ({
  id: info.id,
  name: info.name,
  numeric: info.numeric,
  fromRange: info.fromRange,
  toRange: info.toRange,
  increment: info.increment,
  values: info.numeric
    ? numericOptions(info).map((number) => ({
        value: String(number),
        abbr: String(number),
      }))
    : info.values.map((row) => ({ value: row.value, abbr: row.abbr })),
});

/** The quantity in stock and the quantity issued in the last 30 days of each item, over the warehouses asked (all when none). */
export async function movementOf(
  db: DatabaseConnection,
  items: readonly string[],
  warehouses: readonly string[] = [],
  today: string = dayText(new Date()),
): Promise<
  Map<string, { stockQty: number; issuedQty: number; stockValue: number }>
> {
  const found = new Map<
    string,
    { stockQty: number; issuedQty: number; stockValue: number }
  >();
  for (const id of items)
    found.set(id, { stockQty: 0, issuedQty: 0, stockValue: 0 });
  if (!items.length) return found;
  const knex = await db.client<Knex>();
  const since = dayText(
    new Date(Date.parse(`${today}T00:00:00+07:00`) - 29 * 864e5),
  );
  for (let at = 0; at < items.length; at += 500) {
    const chunk = items.slice(at, at + 500);
    const bins = knex('stock_bins')
      .whereIn('item_code', chunk)
      .groupBy('item_code')
      .select('item_code')
      .sum({ qty: 'actual_qty', value: 'stock_value' });
    if (warehouses.length) bins.whereIn('warehouse', [...warehouses]);
    for (const row of (await bins) as {
      item_code: string;
      qty: unknown;
      value: unknown;
    }[]) {
      const held = found.get(String(row.item_code))!;
      held.stockQty += Number(row.qty ?? 0);
      held.stockValue += Number(row.value ?? 0);
    }
    const out = knex('stock_ledger_entries')
      .whereIn('item_code', chunk)
      .where('actual_qty', '<', 0)
      .where('is_cancelled', false)
      .where('posting_date', '>=', since)
      .groupBy('item_code')
      .select('item_code')
      .sum({ qty: 'actual_qty' });
    if (warehouses.length) out.whereIn('warehouse', [...warehouses]);
    for (const row of (await out) as { item_code: string; qty: unknown }[])
      found.get(String(row.item_code))!.issuedQty += -Number(row.qty ?? 0);
  }
  return found;
}

async function attributesOf(
  db: DatabaseConnection,
  ids: readonly string[],
): Promise<{ rows: Record<string, unknown>[] }> {
  if (!ids.length) return { rows: [] };
  const rows = await db.query
    .selectFrom('itemVariantAttributes')
    .select(['documentId', 'attribute', 'attributeValue', 'sort'])
    .where('documentId', 'in', [...ids])
    .orderBy('sort')
    .execute<Record<string, unknown>>();
  return { rows };
}

const coverOf = (stock: number, issued: number): number | null =>
  issued > 0 ? Math.floor((stock / issued) * 30) : null;

/** The template's attributes and its variants; `undefined` when the item is not a template. */
export async function variantGrid(
  db: DatabaseConnection,
  templateId: string,
): Promise<VariantGrid | undefined> {
  const head = await db.query
    .selectFrom('items')
    .select(['id', 'code', 'name', 'uom', 'itemGroup', 'hasVariants'])
    .where('id', '=', templateId)
    .executeTakeFirst<Record<string, unknown>>();
  if (!head || !flag(head.hasVariants)) return undefined;
  const own = (await attributesOf(db, [templateId])).rows;
  const infos = await readAttributes(
    db,
    own.map((row) => String(row.attribute)),
  );
  const attributes = own
    .map((row) => infos.get(String(row.attribute)))
    .filter((info): info is AttributeInfo => Boolean(info?.active))
    .map(attributeOf);
  const variants = await db.query
    .selectFrom('items')
    .select(['id', 'code', 'name', 'active'])
    .where('variantOf', '=', templateId)
    .orderBy('createdAt')
    .execute<Record<string, unknown>>();
  const ids = variants.map((row) => String(row.id));
  const values = (await attributesOf(db, ids)).rows;
  const today = dayText(new Date());
  const moved = await movementOf(db, ids, [], today);
  const unit = head.uom
    ? await db.query
        .selectFrom('uoms')
        .select(['name'])
        .where('id', '=', text(head.uom))
        .executeTakeFirst<{ name: string }>()
    : undefined;
  const group = head.itemGroup
    ? await db.query
        .selectFrom('itemGroups')
        .select(['name'])
        .where('id', '=', text(head.itemGroup))
        .executeTakeFirst<{ name: string }>()
    : undefined;
  return {
    template: {
      id: templateId,
      code: (head.code as string | null) ?? null,
      name: String(head.name),
      stockUom: (head.uom as string | null) ?? null,
      stockUomName: unit?.name ?? null,
      itemGroup: (head.itemGroup as string | null) ?? null,
      itemGroupName: group?.name ?? null,
    },
    attributes,
    variants: variants.map((row) => {
      const id = String(row.id);
      const move = moved.get(id) ?? { stockQty: 0, issuedQty: 0, stockValue: 0 };
      return {
        id,
        code: (row.code as string | null) ?? null,
        name: String(row.name),
        active: flag(row.active),
        attributes: Object.fromEntries(
          values
            .filter((value) => value.documentId === id)
            .map((value) => [
              String(value.attribute),
              text(value.attributeValue),
            ]),
        ),
        stockQty: move.stockQty,
        issuedQty: move.issuedQty,
        coverDays: coverOf(move.stockQty, move.issuedQty),
      };
    }),
    today,
  };
}

/** What uses an attribute: the templates that vary by it, the variants that carry a value of it, and how many variants use each value. */
export interface AttributeUsage {
  readonly templates: readonly { readonly id: string; readonly name: string }[];
  readonly variants: number;
  readonly values: Readonly<Record<string, number>>;
}

export async function attributeUsage(
  db: DatabaseConnection,
  attributeId: string,
): Promise<AttributeUsage> {
  const rows = await db.query
    .selectFrom('itemVariantAttributes')
    .select(['documentId', 'attributeValue'])
    .where('attribute', '=', attributeId)
    .execute<Record<string, unknown>>();
  const owners = [...new Set(rows.map((row) => String(row.documentId)))];
  const items = owners.length
    ? await db.query
        .selectFrom('items')
        .select(['id', 'name', 'hasVariants', 'variantOf'])
        .where('id', 'in', owners)
        .execute<Record<string, unknown>>()
    : [];
  const kind = new Map(items.map((row) => [String(row.id), row]));
  const templates = items
    .filter((row) => flag(row.hasVariants))
    .map((row) => ({ id: String(row.id), name: String(row.name) }));
  const values: Record<string, number> = {};
  let variants = 0;
  for (const row of rows) {
    const owner = kind.get(String(row.documentId));
    if (!owner || !owner.variantOf) continue;
    variants += 1;
    const value = text(row.attributeValue);
    values[value] = (values[value] ?? 0) + 1;
  }
  return { templates, variants, values };
}

// ------------------------------------------------------------------------------------------------------------------ report

export interface VariantReportFilters {
  readonly templates: readonly string[];
  readonly itemGroups: readonly string[];
  readonly warehouses: readonly string[];
}

export interface VariantReportRow {
  readonly id: string;
  readonly code: string | null;
  readonly name: string;
  readonly itemGroupName: string | null;
  readonly stockUomName: string | null;
  /** The template's row is `parent`; a variant's names its template. */
  readonly parent: string | null;
  readonly attributes: Readonly<Record<string, string>>;
  readonly stockQty: number;
  readonly issuedQty: number;
  readonly coverDays: number | null;
  /** The average cost of what is in stock (the value over the quantity); null with no stock. */
  readonly avgRate: number | null;
}

export interface VariantReport {
  /** `false`: the caller lacks the item's group "Giá và chi phí"; every `avgRate` is null. */
  readonly priced?: boolean;
  /** The attribute columns: every attribute any listed template varies by. */
  readonly attributes: readonly { readonly id: string; readonly name: string }[];
  readonly rows: readonly VariantReportRow[];
}

/** The tree of templates with their variants (`item_variant_details`): one column per attribute, stock and what left in 30 days. */
export async function variantReport(
  db: DatabaseConnection,
  filters: VariantReportFilters,
): Promise<VariantReport> {
  let query = db.query
    .selectFrom('items')
    .select(['id', 'code', 'name', 'uom', 'itemGroup'])
    .where('hasVariants', '=', true)
    .where('active', '=', true);
  if (filters.templates.length)
    query = query.where('id', 'in', [...filters.templates]);
  if (filters.itemGroups.length)
    query = query.where('itemGroup', 'in', [...filters.itemGroups]);
  const templates = await query
    .orderBy('name')
    .limit(500)
    .execute<Record<string, unknown>>();
  const templateIds = templates.map((row) => String(row.id));
  if (!templateIds.length) return { attributes: [], rows: [] };
  const variants = await db.query
    .selectFrom('items')
    .select(['id', 'code', 'name', 'uom', 'itemGroup', 'variantOf'])
    .where('variantOf', 'in', templateIds)
    .where('active', '=', true)
    .orderBy('createdAt')
    .execute<Record<string, unknown>>();
  const all = [...templateIds, ...variants.map((row) => String(row.id))];
  const values = (await attributesOf(db, all)).rows;
  const infos = await readAttributes(db, [
    ...new Set(values.map((row) => String(row.attribute))),
  ]);
  const used = new Set(
    values
      .filter((row) => variants.some((v) => v.id === row.documentId))
      .map((row) => String(row.attribute)),
  );
  const attributes = [...used]
    .map((id) => infos.get(id))
    .filter((info): info is AttributeInfo => Boolean(info))
    .map((info) => ({ id: info.id, name: info.name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  const moved = await movementOf(db, all, filters.warehouses);
  const groupIds = [
    ...new Set(
      [...templates, ...variants]
        .map((row) => row.itemGroup)
        .filter((id): id is string => typeof id === 'string'),
    ),
  ];
  const groups = new Map<string, string>();
  if (groupIds.length)
    for (const row of await db.query
      .selectFrom('itemGroups')
      .select(['id', 'name'])
      .where('id', 'in', groupIds)
      .execute<{ id: string; name: string }>())
      groups.set(row.id, row.name);
  const unitIds = [
    ...new Set(
      [...templates, ...variants]
        .map((row) => row.uom)
        .filter((id): id is string => typeof id === 'string'),
    ),
  ];
  const units = new Map<string, string>();
  if (unitIds.length)
    for (const row of await db.query
      .selectFrom('uoms')
      .select(['id', 'name'])
      .where('id', 'in', unitIds)
      .execute<{ id: string; name: string }>())
      units.set(row.id, row.name);
  const rowOf = (item: Record<string, unknown>): VariantReportRow => {
    const id = String(item.id);
    const move = moved.get(id) ?? { stockQty: 0, issuedQty: 0, stockValue: 0 };
    return {
      id,
      code: (item.code as string | null) ?? null,
      name: String(item.name),
      itemGroupName: item.itemGroup ? (groups.get(text(item.itemGroup)) ?? null) : null,
      stockUomName: item.uom ? (units.get(text(item.uom)) ?? null) : null,
      parent: (item.variantOf as string | null | undefined) ?? null,
      attributes: Object.fromEntries(
        values
          .filter((value) => value.documentId === id)
          .map((value) => [
            String(value.attribute),
            text(value.attributeValue),
          ]),
      ),
      stockQty: move.stockQty,
      issuedQty: move.issuedQty,
      coverDays: coverOf(move.stockQty, move.issuedQty),
      avgRate: move.stockQty > 0 ? move.stockValue / move.stockQty : null,
    };
  };
  const rows: VariantReportRow[] = [];
  for (const template of templates) {
    const children = variants.filter((row) => row.variantOf === template.id);
    const head = rowOf(template);
    rows.push({
      ...head,
      // A template holds no stock: its row adds up its variants.
      stockQty: children.reduce(
        (sum, child) => sum + (moved.get(String(child.id))?.stockQty ?? 0),
        0,
      ),
      issuedQty: children.reduce(
        (sum, child) => sum + (moved.get(String(child.id))?.issuedQty ?? 0),
        0,
      ),
      attributes: {},
      avgRate: (() => {
        const qty = children.reduce(
          (sum, child) => sum + (moved.get(String(child.id))?.stockQty ?? 0),
          0,
        );
        const value = children.reduce(
          (sum, child) => sum + (moved.get(String(child.id))?.stockValue ?? 0),
          0,
        );
        return qty > 0 ? value / qty : null;
      })(),
    });
    for (const child of children) rows.push(rowOf(child));
  }
  const template = (id: string) => rows.find((row) => row.id === id);
  return {
    attributes,
    rows: rows.map((row) =>
      row.parent
        ? row
        : {
            ...row,
            coverDays: coverOf(
              template(row.id)?.stockQty ?? 0,
              template(row.id)?.issuedQty ?? 0,
            ),
          },
    ),
  };
}

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * What a scanned or typed code names (docs/design/kho-fields/k5-k6-ma-vach-se-ri-bien-the.md 3.3; ERPNext `scan_barcode`,
 * `get_barcode_matches`): an item (by a barcode of its table, or by its own code), a batch of an item, or a warehouse. A code that
 * names several things comes back as several matches and the person picks one. A part that knows another kind of code (the serial
 * numbers) adds a source with `addScanSource`; the voucher boxes read the same answer.
 */

export type ScanKind = 'item' | 'batch' | 'warehouse' | 'serial';

export interface ScanMatch {
  readonly kind: ScanKind;
  /** The item the code names (an item, a batch or a serial number); empty for a warehouse. */
  readonly itemCode: string | null;
  readonly itemName: string | null;
  /** The item's own code as people read it (`MH00012`). */
  readonly itemNumber: string | null;
  /** The unit the code stands for (a barcode of a case) and how many stock units one of it holds. */
  readonly uom: string | null;
  readonly uomName: string | null;
  readonly conversionFactor: number;
  /** The unit the item is counted in. */
  readonly stockUom: string | null;
  readonly barcode: string | null;
  readonly batchNo: string | null;
  readonly serialNo: string | null;
  readonly warehouse: string | null;
  readonly warehouseName: string | null;
  /** Why the code names this and not another: the table it was found in, for the pick list. */
  readonly source: 'barcode' | 'itemCode' | 'batch' | 'serial' | 'warehouse';
}

export type ScanSource = (
  tx: DatabaseConnection,
  code: string,
) => Promise<readonly ScanMatch[]>;

const sources: ScanSource[] = [];

/** Adds a kind of code the scan box understands; returns the removal. */
export function addScanSource(source: ScanSource): () => void {
  sources.push(source);
  return () => {
    const at = sources.indexOf(source);
    if (at >= 0) sources.splice(at, 1);
  };
}

interface ItemHead {
  readonly id: string;
  readonly code: string | null;
  readonly name: string;
  readonly uom: string | null;
  readonly active: boolean;
  readonly hasVariants: boolean;
}

const flag = (value: unknown): boolean =>
  value === true || value === 1 || value === '1' || value === 't';

async function itemHeads(
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<Map<string, ItemHead>> {
  const found = new Map<string, ItemHead>();
  if (!ids.length) return found;
  const rows = await tx.query
    .selectFrom('items')
    .select(['id', 'code', 'name', 'uom', 'active', 'hasVariants'])
    .where('id', 'in', [...new Set(ids)])
    .execute<Record<string, unknown>>();
  for (const row of rows)
    found.set(String(row.id), {
      id: String(row.id),
      code: (row.code as string | null) ?? null,
      name: String(row.name),
      uom: (row.uom as string | null) ?? null,
      active: flag(row.active),
      hasVariants: flag(row.hasVariants),
    });
  return found;
}

async function unitNames(
  tx: DatabaseConnection,
  ids: readonly (string | null)[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const names = new Map<string, string>();
  if (!wanted.length) return names;
  const rows = await tx.query
    .selectFrom('uoms')
    .select(['id', 'name'])
    .where('id', 'in', wanted)
    .execute<{ id: string; name: string }>();
  for (const row of rows) names.set(row.id, row.name);
  return names;
}

/** How many stock units one `uom` of the item holds (1 for the stock unit itself). */
async function factorOf(
  tx: DatabaseConnection,
  item: ItemHead,
  uom: string | null,
): Promise<number> {
  if (!uom || uom === item.uom) return 1;
  const row = await tx.query
    .selectFrom('itemUoms')
    .select(['conversionFactor'])
    .where('documentId', '=', item.id)
    .where('uom', '=', uom)
    .executeTakeFirst<{ conversionFactor: number | string }>();
  return row ? Number(row.conversionFactor) : 1;
}

const empty = {
  uom: null,
  uomName: null,
  conversionFactor: 1,
  stockUom: null,
  barcode: null,
  batchNo: null,
  serialNo: null,
  warehouse: null,
  warehouseName: null,
} as const;

/**
 * Every thing `code` names. Templates (items with variants) are never offered: they hold no stock. A disabled item is left out. The
 * barcode comes first, so a code that is a barcode and also somebody's item code lists the barcode first.
 */
export async function scanCode(
  tx: DatabaseConnection,
  code: string,
): Promise<ScanMatch[]> {
  const typed = code.trim();
  if (!typed) return [];
  const exact = await namedBy(tx, typed);
  if (exact.length) return exact;
  // A UPC code stored in one of its two spellings and read in the other.
  const twin = upcTwin(typed);
  const asTwin = twin ? await namedBy(tx, twin) : [];
  if (asTwin.length) return asTwin;
  // Typed in another case ("mh00002"): looked up again as the code is stored.
  const stored = await storedSpelling(tx, typed);
  return stored ? namedBy(tx, stored) : [];
}

/**
 * The other spelling of a UPC code: the 12 digits under the bars, or the same with a leading 0 (what a reader that sees it as an
 * EAN-13 gives, and what an iPhone's camera wrote into items before 2026-12-26).
 */
function upcTwin(code: string): string | undefined {
  if (/^\d{12}$/u.test(code)) return `0${code}`;
  return /^0\d{12}$/u.test(code) ? code.slice(1) : undefined;
}

/** The codes a scan box reads, each as its table and column. */
const CODE_COLUMNS = [
  ['item_barcodes', 'barcode'],
  ['items', 'code'],
  ['batches', 'name'],
  ['warehouses', 'name'],
] as const;

/** The stored code that differs from `typed` only by case, when there is one. */
async function storedSpelling(
  tx: DatabaseConnection,
  typed: string,
): Promise<string | undefined> {
  const knex = await tx.client<Knex>();
  for (const [table, column] of CODE_COLUMNS) {
    const found: unknown = await knex(table)
      .select(`${column} as code`)
      .whereRaw('lower(??) = ?', [column, typed.toLowerCase()])
      .first();
    const row = found as { readonly code?: string } | undefined;
    if (row?.code && row.code !== typed) return row.code;
  }
  return undefined;
}

async function namedBy(
  tx: DatabaseConnection,
  typed: string,
): Promise<ScanMatch[]> {
  const matches: ScanMatch[] = [];
  const barcodes = await tx.query
    .selectFrom('itemBarcodes')
    .select(['barcode', 'uom', 'documentId'])
    .where('barcode', '=', typed)
    .execute<{ barcode: string; uom: string | null; documentId: string }>();
  const byCode = await tx.query
    .selectFrom('items')
    .select(['id'])
    .where('code', '=', typed)
    .execute<{ id: string }>();
  const batches = await tx.query
    .selectFrom('batches')
    .select(['name', 'itemCode'])
    .where('name', '=', typed)
    .execute<{ name: string; itemCode: string }>();
  const heads = await itemHeads(tx, [
    ...barcodes.map((row) => row.documentId),
    ...byCode.map((row) => row.id),
    ...batches.map((row) => row.itemCode),
  ]);
  const units = await unitNames(tx, [
    ...[...heads.values()].map((head) => head.uom),
    ...barcodes.map((row) => row.uom),
  ]);
  const usable = (id: string): ItemHead | undefined => {
    const head = heads.get(id);
    return head && head.active && !head.hasVariants ? head : undefined;
  };
  for (const row of barcodes) {
    const head = usable(row.documentId);
    if (!head) continue;
    const uom = row.uom ?? head.uom;
    matches.push({
      ...empty,
      kind: 'item',
      source: 'barcode',
      itemCode: head.id,
      itemName: head.name,
      itemNumber: head.code,
      uom,
      uomName: uom ? (units.get(uom) ?? null) : null,
      conversionFactor: await factorOf(tx, head, uom),
      stockUom: head.uom,
      barcode: row.barcode,
    });
  }
  for (const row of byCode) {
    const head = usable(row.id);
    if (!head || matches.some((one) => one.itemCode === head.id)) continue;
    matches.push({
      ...empty,
      kind: 'item',
      source: 'itemCode',
      itemCode: head.id,
      itemName: head.name,
      itemNumber: head.code,
      uom: head.uom,
      uomName: head.uom ? (units.get(head.uom) ?? null) : null,
      stockUom: head.uom,
    });
  }
  for (const row of batches) {
    const head = usable(row.itemCode);
    if (!head) continue;
    matches.push({
      ...empty,
      kind: 'batch',
      source: 'batch',
      itemCode: head.id,
      itemName: head.name,
      itemNumber: head.code,
      uom: head.uom,
      uomName: head.uom ? (units.get(head.uom) ?? null) : null,
      stockUom: head.uom,
      batchNo: row.name,
    });
  }
  for (const source of sources) matches.push(...(await source(tx, typed)));
  // A warehouse named by this code: the boxes keep it as the warehouse they scan into.
  const warehouses = await tx.query
    .selectFrom('warehouses')
    .select(['id', 'name', 'isGroup'])
    .where('name', '=', typed)
    .execute<{ id: string; name: string; isGroup: unknown }>();
  for (const row of warehouses)
    if (!flag(row.isGroup))
      matches.push({
        ...empty,
        kind: 'warehouse',
        source: 'warehouse',
        itemCode: null,
        itemName: null,
        itemNumber: null,
        warehouse: row.id,
        warehouseName: row.name,
      });
  return matches;
}

export interface BatchSuggestion {
  readonly batchNo: string;
  readonly itemCode: string;
  readonly itemName: string;
}

/** The batches whose number holds `text`, newest first: what the scan box offers while a person types a lot number. */
export async function suggestBatches(
  tx: DatabaseConnection,
  text: string,
): Promise<BatchSuggestion[]> {
  // The wildcards of LIKE are dropped from what was typed.
  const typed = text.trim().toLowerCase().replace(/[%_]/gu, '');
  if (typed.length < 2) return [];
  const knex = await tx.client<import('knex').Knex>();
  const rows = (await knex('batches')
    .whereRaw('lower(name) like ?', [`%${typed}%`])
    .orderBy('created_at', 'desc')
    .limit(8)
    .select('name', 'item_code')) as { name: string; item_code: string }[];
  const heads = await itemHeads(
    tx,
    rows.map((row) => row.item_code),
  );
  return rows.flatMap((row) => {
    const head = heads.get(row.item_code);
    return head && head.active
      ? [{ batchNo: row.name, itemCode: head.id, itemName: head.name }]
      : [];
  });
}

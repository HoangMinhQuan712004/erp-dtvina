/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument --
   Like the ledger, this reads and writes with raw knex (the tables are the system's, the rows are untyped); each value is narrowed where read. */
import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { numberOf } from '../accounting/posting-math.js';
import { dateText } from '../accounting/records.js';
import { stockError } from './errors.js';
import { issueLotNumber } from './lot-numbering.js';
import { readLotSettings } from './lot-settings.js';
import { wallClock } from './wall-clock.js';

/**
 * The serial numbers of an item (docs/design/kho-fields/k5-k6-ma-vach-se-ri-bien-the.md part 2; ERPNext `Serial No`,
 * `Serial and Batch Bundle`). The bundle has no screen in ERPNext when `use_serial_batch_fields` is on and none here: a voucher line
 * carries its serials as text, one per line, and every move writes a row in `serialNoMoves`. The row of `serialNos` is read back from
 * the last live move of the serial (`refreshSerials`), the way `stockBins` is read back from the ledger, so a cancellation or a second
 * process cannot leave it stale.
 *
 * Status (serial_batch_bundle.py `get_serial_no_status`): the last live move puts it in a warehouse (`Active`) or takes it out
 * (`Consumed`, a stock issue); a serial with no live move is `Inactive` (its receipt was cancelled). `Delivered` comes with Bán hàng:
 * the delivery note is the hook, it will write the move with `deliver: true`.
 */

export const SERIAL_TABLE = 'serial_nos';
export const SERIAL_MOVE_TABLE = 'serial_no_moves';

export type SerialStatus = 'Active' | 'Inactive' | 'Consumed' | 'Delivered';

/** The serials a line holds: one per line of text (a comma or a semicolon also separates, so a pasted list works). Order kept. */
export function parseSerials(value: unknown): string[] {
  if (typeof value !== 'string') return [];
  return value
    .split(/[\r\n,;]+/u)
    .map((part) => part.trim())
    .filter(Boolean);
}

/** The text a line stores for a list of serials. */
export const serialText = (serials: readonly string[]): string =>
  serials.join('\n');

/** The key a serial is compared by: ERPNext does not tell `a1` from `A1` (serial_batch_identity.py). */
export const serialKey = (name: string): string => name.trim().toLowerCase();

/** One leg of a voucher that moves serials: its quantity says how many (a whole number), its sign which way. */
export interface SerialLeg {
  readonly itemCode: string;
  readonly warehouse: string;
  readonly actualQty: number;
  readonly incomingRate?: number | null | undefined;
  readonly batchNo?: string | null | undefined;
  readonly voucherDetailNo?: string | null | undefined;
  readonly serialNos?: readonly string[] | undefined;
  /** The receiving leg of a transfer takes the serials its issue leg took out. */
  readonly serialsFromIndex?: number | undefined;
  /** For a receiving leg, the transfer's issue leg (index) so its serials are known. */
  readonly index: number;
}

export interface SerialVoucherRef {
  readonly voucherType: string;
  readonly voucherId: string;
  readonly voucherNumber?: string | null;
  readonly postingDate: string;
  readonly datetime: Date;
  readonly actorId?: string | null;
}

export interface SerialItemInfo {
  readonly id: string;
  readonly hasSerialNo: boolean;
  readonly warrantyPeriod: number | null;
}

const isoNow = (): string => wallClock();

const wholeQty = (leg: SerialLeg, field: string): number => {
  const qty = Math.abs(leg.actualQty);
  if (Math.abs(qty - Math.round(qty)) > 1e-6)
    throw stockError(
      'ACCOUNTING_STOCK_SERIAL_COUNT',
      `${leg.itemCode} has serial numbers: the quantity is a whole number, ${qty} is not.`,
      field,
      { itemCode: leg.itemCode, qty, serials: leg.serialNos?.length ?? 0 },
    );
  return Math.round(qty);
};

/**
 * Validates the serials of every leg of a voucher and writes their moves, then reads the serials back. Call it inside the transaction
 * of the posting, after the legs are checked and before they are written, so a refusal leaves nothing. `legs` carry their serials; a
 * receipt that names none takes numbers from the series of the item (`nextSerials`), and a leg of an item that has no serials is skipped.
 * Returns the serials each leg ended up with (the generated ones included), by index.
 */
export async function writeSerialMoves(
  tx: DatabaseConnection,
  knex: Knex,
  voucher: SerialVoucherRef,
  legs: readonly SerialLeg[],
  items: ReadonlyMap<string, SerialItemInfo>,
): Promise<Map<number, string[]>> {
  const resolved = new Map<number, string[]>();
  const touched = new Map<string, Set<string>>();
  /** The serials this voucher already took, so two lines of one item do not take the same one. */
  const picked = new Set<string>();
  for (const leg of legs) {
    const item = items.get(leg.itemCode);
    if (!item?.hasSerialNo) continue;
    const field = `entries.${leg.index}.serialNo`;
    const count = wholeQty(leg, `entries.${leg.index}.actualQty`);
    const from =
      leg.serialsFromIndex === undefined ? undefined : resolved.get(leg.serialsFromIndex);
    let names = (from ?? leg.serialNos ?? []).map((name) => name.trim()).filter(Boolean);
    const inward = leg.actualQty > 0;
    if (!names.length && inward && leg.serialsFromIndex === undefined)
      names = await nextSerials(tx, knex, leg.itemCode, count, field);
    // An issue that names none takes the ones that came in first when Thiết lập kho says so (`pickSerialBy`); `none` keeps the refusal below.
    if (!names.length && !inward && leg.serialsFromIndex === undefined && (await readLotSettings(knex)).pickSerialBy === 'fifo')
      names = await oldestSerials(knex, leg, count, picked);
    for (const name of names) picked.add(serialKey(name));
    if (!names.length)
      throw stockError(
        'ACCOUNTING_STOCK_SERIAL_REQUIRED',
        `${leg.itemCode} has serial numbers: the row names none.`,
        field,
        { itemCode: leg.itemCode, count },
      );
    if (names.length !== count)
      throw stockError(
        'ACCOUNTING_STOCK_SERIAL_COUNT',
        `${leg.itemCode}: ${count} are moved and ${names.length} serial numbers are named.`,
        field,
        { itemCode: leg.itemCode, qty: count, serials: names.length },
      );
    const seen = new Set<string>();
    for (const name of names) {
      const key = serialKey(name);
      if (seen.has(key))
        throw stockError(
          'ACCOUNTING_STOCK_SERIAL_DUPLICATE',
          `Serial number ${name} is named twice.`,
          field,
          { serialNo: name },
        );
      seen.add(key);
    }
    resolved.set(leg.index, names);
    const keys = [...seen];
    const found = new Map<string, Record<string, unknown>>();
    for (let at = 0; at < keys.length; at += 500)
      for (const row of await knex(SERIAL_TABLE)
        .where({ item_code: leg.itemCode })
        .whereIn('name_lower', keys.slice(at, at + 500)))
        found.set(String(row.name_lower), row);
    const takesOut = leg.actualQty < 0;
    const movesIn = inward && leg.serialsFromIndex !== undefined;
    for (const name of names) {
      const row = found.get(serialKey(name));
      if (inward && !movesIn) {
        if (row && row.status === 'Active')
          throw stockError(
            'ACCOUNTING_STOCK_SERIAL_IN_STOCK',
            `Serial number ${name} is already in stock${typeof row.warehouse === 'string' && row.warehouse ? ` in ${row.warehouse}` : ''}.`,
            field,
            { serialNo: name, warehouse: row.warehouse ?? null },
          );
      } else {
        if (!row)
          throw stockError(
            'ACCOUNTING_STOCK_SERIAL_UNKNOWN',
            `Serial number ${name} does not exist for ${leg.itemCode}.`,
            field,
            { serialNo: name, itemCode: leg.itemCode },
          );
        if (takesOut) {
          if (row.status !== 'Active')
            throw stockError(
              'ACCOUNTING_STOCK_SERIAL_NOT_AVAILABLE',
              `Serial number ${name} is not in stock (${String(row.status)}).`,
              field,
              { serialNo: name, status: row.status },
            );
          if (row.warehouse !== leg.warehouse)
            throw stockError(
              'ACCOUNTING_STOCK_SERIAL_WAREHOUSE',
              `Serial number ${name} is in ${String(row.warehouse)}, not in ${leg.warehouse}.`,
              field,
              { serialNo: name, warehouse: row.warehouse, asked: leg.warehouse },
            );
          if (leg.batchNo && row.batch_no && row.batch_no !== leg.batchNo)
            throw stockError(
              'ACCOUNTING_STOCK_SERIAL_BATCH',
              `Serial number ${name} belongs to batch ${typeof row.batch_no === 'string' ? row.batch_no : ''}, not ${leg.batchNo}.`,
              field,
              { serialNo: name, batchNo: row.batch_no, asked: leg.batchNo },
            );
        }
      }
      // A move later than this voucher on the same serial would be undone by writing this one in the past.
      const later = await knex(SERIAL_MOVE_TABLE)
        .where({ item_code: leg.itemCode, serial_no_lower: serialKey(name), is_cancelled: false })
        .where('posting_datetime', '>', voucher.datetime)
        .whereNot({ voucher_type: voucher.voucherType, voucher_id: voucher.voucherId })
        .first('voucher_number', 'voucher_id');
      if (later)
        throw stockError(
          'ACCOUNTING_STOCK_SERIAL_LATER',
          `Serial number ${name} has a later movement (${String(later.voucher_number ?? later.voucher_id)}).`,
          field,
          { serialNo: name, voucherNo: later.voucher_number ?? later.voucher_id },
        );
    }
    const stamp = isoNow();
    const sign = inward ? 1 : -1;
    const rows = names.map((name) => ({
      id: randomUUID(),
      item_code: leg.itemCode,
      serial_no: name,
      serial_no_lower: serialKey(name),
      warehouse: leg.warehouse,
      batch_no: leg.batchNo ?? null,
      qty: sign,
      rate: inward ? (leg.incomingRate ?? 0) : 0,
      voucher_type: voucher.voucherType,
      voucher_id: voucher.voucherId,
      voucher_number: voucher.voucherNumber ?? null,
      voucher_detail_no: leg.voucherDetailNo ?? null,
      posting_date: voucher.postingDate,
      posting_datetime: voucher.datetime,
      is_cancelled: false,
      // The legs of one voucher keep their order: a transfer's receiving leg is after its issuing leg.
      seq: leg.index,
      created_at: stamp,
    }));
    for (let at = 0; at < rows.length; at += 200)
      await knex(SERIAL_MOVE_TABLE).insert(rows.slice(at, at + 200));
    const set = touched.get(leg.itemCode) ?? new Set<string>();
    for (const key of keys) set.add(key);
    touched.set(leg.itemCode, set);
  }
  for (const [itemCode, keys] of touched)
    await refreshSerials(knex, itemCode, [...keys], items.get(itemCode)?.warrantyPeriod ?? null, voucher.actorId ?? null);
  return resolved;
}

/**
 * Takes back the moves of a voucher (its cancellation). A serial that moved again afterwards stops the cancellation, as ERPNext's
 * `SerialNoExistsInFutureTransactionError` does: undo the later voucher first.
 */
export async function cancelSerialMoves(
  knex: Knex,
  ref: { readonly voucherType: string; readonly voucherId: string },
  items?: ReadonlyMap<string, SerialItemInfo>,
): Promise<number> {
  const moves = await knex(SERIAL_MOVE_TABLE)
    .where({ voucher_type: ref.voucherType, voucher_id: ref.voucherId, is_cancelled: false })
    .select('id', 'item_code', 'serial_no', 'serial_no_lower', 'posting_datetime');
  if (!moves.length) return 0;
  for (const move of moves) {
    const later = await knex(SERIAL_MOVE_TABLE)
      .where({ item_code: move.item_code, serial_no_lower: move.serial_no_lower, is_cancelled: false })
      .where('posting_datetime', '>=', move.posting_datetime)
      .whereNot({ voucher_type: ref.voucherType, voucher_id: ref.voucherId })
      .first('voucher_number', 'voucher_id');
    if (later)
      throw stockError(
        'ACCOUNTING_STOCK_SERIAL_LATER',
        `Serial number ${String(move.serial_no)} has a later movement (${String(later.voucher_number ?? later.voucher_id)}).`,
        'voucherId',
        { serialNo: move.serial_no, voucherNo: later.voucher_number ?? later.voucher_id },
      );
  }
  await knex(SERIAL_MOVE_TABLE)
    .whereIn(
      'id',
      moves.map((move) => String(move.id)),
    )
    .update({ is_cancelled: true });
  const byItem = new Map<string, Set<string>>();
  for (const move of moves) {
    const set = byItem.get(String(move.item_code)) ?? new Set<string>();
    set.add(String(move.serial_no_lower));
    byItem.set(String(move.item_code), set);
  }
  for (const [itemCode, keys] of byItem)
    await refreshSerials(knex, itemCode, [...keys], items?.get(itemCode)?.warrantyPeriod ?? null, null);
  return moves.length;
}

/** Reads the serials back from their live moves: where each is and what became of it. */
export async function refreshSerials(
  knex: Knex,
  itemCode: string,
  keys: readonly string[],
  warrantyPeriod: number | null,
  actorId: string | null,
): Promise<void> {
  for (const key of keys) {
    const moves = (await knex(SERIAL_MOVE_TABLE)
      .where({ item_code: itemCode, serial_no_lower: key, is_cancelled: false })
      .orderBy('posting_datetime')
      .orderBy('created_at')
      .orderBy('seq')) as Record<string, unknown>[];
    const existing = await knex(SERIAL_TABLE).where({ item_code: itemCode, name_lower: key }).first('id', 'name');
    const last = moves.at(-1);
    const firstIn = moves.find((move) => numberOf(move.qty) > 0);
    const status: SerialStatus = !last
      ? 'Inactive'
      : numberOf(last.qty) > 0
        ? 'Active'
        : 'Consumed';
    const fields = {
      warehouse: status === 'Active' ? String(last!.warehouse) : null,
      batch_no: last ? ((last.batch_no as string | null) ?? null) : null,
      status,
      purchase_rate: firstIn ? numberOf(firstIn.rate) : 0,
      reference_type: firstIn ? String(firstIn.voucher_type) : null,
      reference_no: firstIn ? String(firstIn.voucher_number ?? firstIn.voucher_id) : null,
      posting_date: firstIn ? dateText(firstIn.posting_date) : null,
      updated_at: isoNow(),
      updated_by_id: actorId,
    };
    if (existing) {
      await knex(SERIAL_TABLE).where({ id: existing.id }).update(fields);
      continue;
    }
    if (!last) continue;
    const name = String(last.serial_no);
    await knex(SERIAL_TABLE).insert({
      id: randomUUID(),
      name,
      name_lower: key,
      item_code: itemCode,
      active: true,
      warranty_period: warrantyPeriod,
      search_text: name,
      created_by_id: actorId,
      created_at: isoNow(),
      ...fields,
    });
  }
}

/**
 * `count` numbers for a receipt that names none, from the numbering page (type `serialNo`, pattern SR by default); a refusal when no pattern
 * applies. A number an item already holds, typed by hand, is passed over.
 */
export async function nextSerials(
  tx: DatabaseConnection,
  knex: Knex,
  itemCode: string,
  count: number,
  field: string,
): Promise<string[]> {
  const names: string[] = [];
  for (let at = 0; at < count; at += 1) {
    const name = await issueLotNumber(
      tx,
      'serialNo',
      itemCode,
      async (candidate) =>
        names.includes(candidate) ||
        (await knex(SERIAL_MOVE_TABLE)
          .where({ item_code: itemCode, serial_no_lower: serialKey(candidate) })
          .first('id')) !== undefined,
    );
    if (!name)
      throw stockError(
        'ACCOUNTING_STOCK_SERIAL_SERIES',
        `${itemCode} has serial numbers but the numbering gives none: enter the numbers.`,
        field,
        { itemCode },
      );
    names.push(name);
  }
  return names;
}

/** The `count` serials of an item that went into the warehouse first (and into the batch of the line, when it names one). */
async function oldestSerials(
  knex: Knex,
  leg: SerialLeg,
  count: number,
  taken: ReadonlySet<string>,
): Promise<string[]> {
  const query = knex(SERIAL_TABLE)
    .where({ item_code: leg.itemCode, warehouse: leg.warehouse, status: 'Active' })
    .orderBy([
      { column: 'posting_date', order: 'asc' },
      { column: 'created_at', order: 'asc' },
      { column: 'name_lower', order: 'asc' },
    ])
    .select('name', 'name_lower');
  if (leg.batchNo) query.where('batch_no', leg.batchNo);
  const rows = await query.limit(count + taken.size);
  return rows.filter((row) => !taken.has(String(row.name_lower))).slice(0, count).map((row) => String(row.name));
}

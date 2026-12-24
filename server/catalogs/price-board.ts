/**
 * "Bảng giá" of a project of short forms (mau-bang-gia, chủ dự án 2026-12-22): one table of every item over the two price
 * lists the documents read, the buying and the selling list of the settings. It adds no price rule: a row is one
 * `priceListLines` entry (or the empty stock-unit row of an item), and what a unit without a price of its own costs stays
 * `priceOf` (catalogs/uom.ts).
 *
 * Who sees what: the price list itself (view, update), and the money groups of the roles: `cost` for the buying price and
 * the last buying price, `price` for the selling price (`DocumentService.seesMoney`).
 */
import { randomUUID } from 'node:crypto';

import {
  isUniqueConstraintViolation,
  type DatabaseConnection,
} from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { flag, text } from '../accounting/records.js';
import type { AuditChanges, AuditService } from '../audit/service.js';
import type { DocumentRegistry } from '../documents/registry.js';
import { searchWords } from '../documents/search.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import { lastBaseRates } from '../purchasing/shared.js';
import {
  readSettingsGroup,
  updateSettingsGroup,
} from '../settings/erp-settings.js';
import {
  transactionUnder,
  type ReceiptCall,
} from '../shared/operation-receipt.js';
import { factorOf, itemUnits, type ItemUnit } from './uom.js';

type Row = Record<string, unknown>;

export const PRICE_SIDES = ['buying', 'selling'] as const;
export type PriceSide = (typeof PRICE_SIDES)[number];
/** `hidden`: the person sees no such price; `unset`: the settings name no list for the side. */
export type SideLevel = 'hidden' | 'unset' | 'view' | 'edit';

const MONEY = { buying: 'cost', selling: 'price' } as const;
const SETTING = {
  buying: ['buying', 'buyingPriceList'],
  selling: ['selling', 'sellingPriceList'],
} as const;
export const MAX_PAGE_SIZE = 200;
export const MAX_CHANGES = 500;

export interface PriceBoardDeps {
  readonly documents: DocumentService;
  readonly registry: DocumentRegistry;
  readonly audit?: AuditService;
}

interface Side {
  readonly level: SideLevel;
  readonly list: string | null;
  /** The list is not in the settings yet: the first save of a price writes it there. */
  readonly unlinked?: boolean;
}

/** The standard lists of the default data (migration 202612151000_default_masters). */
const STANDARD = {
  buying: 'default-pricelist-bang-gia-mua-chuan',
  selling: 'default-pricelist-bang-gia-ban-chuan',
} as const;

/**
 * A project of short forms hides the two settings that name the lists, so an empty setting is answered here: the standard
 * list of the default data, else the only list in use for that side. Never by name; with two or more, none is guessed.
 */
async function listInUse(
  connection: DatabaseConnection,
  side: PriceSide,
): Promise<string | null> {
  const rows = await connection.query
    .selectFrom('priceLists')
    .select(['id', 'active'])
    .where(side, '=', true)
    .execute<Row>();
  const active = rows
    .filter((row) => flag(row.active))
    .map((r) => String(r.id));
  if (active.includes(STANDARD[side])) return STANDARD[side];
  return active.length === 1 ? active[0] : null;
}

export type PriceSides = Readonly<Record<PriceSide, Side>>;

async function mayEditMoney(
  { documents, registry }: PriceBoardDeps,
  caller: DocumentCaller,
  key: 'price' | 'cost',
): Promise<boolean> {
  for (const type of registry.list())
    if (
      type.fieldGroups.some((group) => group.key === key) &&
      (await documents.groupLevels(caller, type)).get(key) === 'edit'
    )
      return true;
  return false;
}

/** The two lists and what this person may do with each. Refuses whoever may see no price at all. */
export async function priceSides(
  connection: DatabaseConnection,
  deps: PriceBoardDeps,
  caller: DocumentCaller,
): Promise<PriceSides> {
  const { documents } = deps;
  const type = documents.type('priceList');
  const refuse = () =>
    new DocumentError('ACTION_DENIED', 'You may not see the price lists.');
  if ((await documents.viewScope(caller, type)) === false) throw refuse();
  const out = {} as Record<PriceSide, Side>;
  for (const side of PRICE_SIDES) {
    const [group, field] = SETTING[side];
    const set = text((await readSettingsGroup(connection, group))[field]);
    const list = set ?? (await listInUse(connection, side));
    const sees = await documents.seesMoney(caller, MONEY[side]);
    let level: SideLevel = 'hidden';
    if (sees && !list) level = 'unset';
    else if (sees && (await documents.canAct(caller, type, list!, 'view'))) {
      level =
        (await documents.canAct(caller, type, list!, 'update')) &&
        (await mayEditMoney(deps, caller, MONEY[side]))
          ? 'edit'
          : 'view';
    }
    out[side] = {
      level,
      list: level === 'hidden' ? null : list,
      unlinked: !set && level === 'edit',
    };
  }
  if (out.buying.level === 'hidden' && out.selling.level === 'hidden')
    throw refuse();
  return out;
}

export interface PriceBoardQuery {
  readonly q?: string;
  readonly itemGroup?: string;
  readonly missing?: PriceSide;
  readonly page: number;
  readonly pageSize: number;
}

export interface PriceBoardRow {
  readonly item: string;
  readonly code: string;
  readonly name: string;
  /** The item's picture, drawn before its name as on the item list. */
  readonly imageFileId: string | null;
  readonly groupName: string | null;
  readonly uom: string;
  readonly uomName: string;
  /** The row of the item's stock unit; the other rows exist because a list has a price for them. */
  readonly stock: boolean;
  /** 1 unit = `factor` × the stock unit; null when no conversion is left for it. */
  readonly factor: number | null;
  readonly canBuy: boolean;
  readonly canSell: boolean;
  /** Present only for a side the person sees. */
  readonly buying?: number | null;
  readonly selling?: number | null;
  /** The stock unit's price on the same list: what `priceOf` converts from for a unit without its own. */
  readonly stockBuying?: number | null;
  readonly stockSelling?: number | null;
  /** The last buying price per this unit (the newest confirmed receipt). */
  readonly lastRate?: number | null;
  /** The units of the item with no row yet ("Thêm giá theo ĐVT khác"). */
  readonly moreUnits: readonly Pick<ItemUnit, 'uom' | 'name' | 'factor'>[];
}

export interface PriceBoardPage {
  readonly sides: Readonly<Record<PriceSide, SideLevel>>;
  /** The list behind each side the person sees; the "Nhật ký" tab reads their change logs. */
  readonly lists: Readonly<Record<PriceSide, string | null>>;
  readonly rows: readonly PriceBoardRow[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
}

/** The group and every group under it. */
async function groupAndBelow(
  connection: DatabaseConnection,
  root: string,
): Promise<readonly string[]> {
  const groups = await connection.query
    .selectFrom('itemGroups')
    .select(['id', 'parentItemGroup'])
    .execute<Row>();
  const found = new Set([root]);
  for (let grew = true; grew;) {
    grew = false;
    for (const group of groups) {
      const id = String(group.id);
      if (found.has(id) || !found.has(String(group.parentItemGroup))) continue;
      found.add(id);
      grew = true;
    }
  }
  return [...found];
}

const lineKey = (list: string, item: string, uom: string): string =>
  `${list}|${item}|${uom}`;

export async function priceBoard(
  connection: DatabaseConnection,
  deps: PriceBoardDeps,
  caller: DocumentCaller,
  query: PriceBoardQuery,
): Promise<PriceBoardPage> {
  const sides = await priceSides(connection, deps, caller);
  const shown = PRICE_SIDES.filter((side) => sides[side].list);
  const groups = query.itemGroup
    ? await groupAndBelow(connection, query.itemGroup)
    : undefined;

  let statement = connection.query
    .selectFrom('items')
    .select([
      'id',
      'code',
      'uom',
      'isPurchaseItem',
      'isSalesItem',
      'hasVariants',
    ])
    .where('active', '=', true);
  if (groups) statement = statement.where('itemGroup', 'in', groups);
  for (const word of searchWords(query.q))
    statement = statement.where(
      'searchText',
      'like',
      `%${word.replace(/[%_\\]/gu, '')}%`,
    );
  const items = (
    await statement.orderBy('code').orderBy('id').execute<Row>()
  ).filter((item) => !flag(item.hasVariants) && text(item.uom));

  const lists = [...new Set(shown.map((side) => sides[side].list!))];
  const lines = lists.length
    ? await connection.query
        .selectFrom('priceListLines')
        .select(['documentId', 'item', 'uom', 'price'])
        .where('documentId', 'in', lists)
        .execute<Row>()
    : [];
  const prices = new Map<string, number>();
  const otherUnits = new Map<string, Set<string>>();
  for (const line of lines) {
    const item = String(line.item);
    const uom = String(line.uom);
    prices.set(
      lineKey(String(line.documentId), item, uom),
      numberOf(line.price),
    );
    const held = otherUnits.get(item) ?? new Set<string>();
    held.add(uom);
    otherUnits.set(item, held);
  }
  const priceAt = (
    side: PriceSide,
    item: string,
    uom: string,
  ): number | null => {
    const list = sides[side].list;
    return list ? (prices.get(lineKey(list, item, uom)) ?? null) : null;
  };

  const missing =
    query.missing && sides[query.missing].level !== 'hidden'
      ? query.missing
      : undefined;
  const all: { item: Row; uom: string }[] = [];
  for (const item of items) {
    const id = String(item.id);
    const stockUom = String(item.uom);
    if (
      missing &&
      !flag(missing === 'buying' ? item.isPurchaseItem : item.isSalesItem)
    )
      continue;
    for (const uom of [
      stockUom,
      ...[...(otherUnits.get(id) ?? [])].filter((u) => u !== stockUom).sort(),
    ]) {
      // A unit without its own price is priced from the stock unit's: it is missing one only when neither exists.
      if (
        missing &&
        (priceAt(missing, id, uom) !== null ||
          (uom !== stockUom && priceAt(missing, id, stockUom) !== null))
      )
        continue;
      all.push({ item, uom });
    }
  }

  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, query.pageSize));
  const lastPage = Math.max(1, Math.ceil(all.length / pageSize));
  const page = Math.min(lastPage, Math.max(1, query.page));
  const slice = all.slice((page - 1) * pageSize, page * pageSize);

  const ids = [...new Set(slice.map(({ item }) => String(item.id)))];
  const named = ids.length
    ? await connection.query
        .selectFrom('items')
        .select(['id', 'name', 'itemGroup', 'imageFileId'])
        .where('id', 'in', ids)
        .execute<Row>()
    : [];
  const nameOf = new Map(named.map((row) => [String(row.id), row]));
  const groupIds = [
    ...new Set(named.flatMap((row) => text(row.itemGroup) ?? [])),
  ];
  const groupNames = new Map(
    (groupIds.length
      ? await connection.query
          .selectFrom('itemGroups')
          .select(['id', 'name'])
          .where('id', 'in', groupIds)
          .execute<Row>()
      : []
    ).map((row) => [String(row.id), String(row.name)]),
  );
  const units = await itemUnits(connection, ids);
  const lost = [
    ...new Set(
      slice
        .filter(
          ({ item, uom }) =>
            !units[String(item.id)]?.units.some((u) => u.uom === uom),
        )
        .map(({ uom }) => uom),
    ),
  ];
  const lostNames = new Map(
    (lost.length
      ? await connection.query
          .selectFrom('uoms')
          .select(['id', 'name'])
          .where('id', 'in', lost)
          .execute<Row>()
      : []
    ).map((row) => [String(row.id), String(row.name)]),
  );
  const last =
    sides.buying.level === 'hidden'
      ? new Map<string, number>()
      : await lastBaseRates(connection, ids);

  const rows = slice.map(({ item, uom }): PriceBoardRow => {
    const id = String(item.id);
    const stockUom = String(item.uom);
    const own = units[id]?.units ?? [];
    const unit = own.find((u) => u.uom === uom);
    const factor = unit?.factor ?? null;
    const held = otherUnits.get(id);
    const lastRate = last.get(id);
    return {
      item: id,
      code: String(item.code),
      name: text(nameOf.get(id)?.name) ?? '',
      imageFileId: text(nameOf.get(id)?.imageFileId) ?? null,
      groupName: groupNames.get(text(nameOf.get(id)?.itemGroup) ?? '') ?? null,
      uom,
      uomName: unit?.name ?? lostNames.get(uom) ?? uom,
      stock: uom === stockUom,
      factor,
      canBuy: flag(item.isPurchaseItem),
      canSell: flag(item.isSalesItem),
      ...(sides.buying.level === 'hidden'
        ? {}
        : {
            buying: priceAt('buying', id, uom),
            stockBuying: priceAt('buying', id, stockUom),
            lastRate:
              lastRate !== undefined && factor !== null
                ? roundTo(lastRate * factor, 2)
                : null,
          }),
      ...(sides.selling.level === 'hidden'
        ? {}
        : {
            selling: priceAt('selling', id, uom),
            stockSelling: priceAt('selling', id, stockUom),
          }),
      moreUnits: own
        .filter((u) => u.uom !== stockUom && !held?.has(u.uom))
        .map((u) => ({ uom: u.uom, name: u.name, factor: u.factor })),
    };
  });

  return {
    sides: { buying: sides.buying.level, selling: sides.selling.level },
    lists: { buying: sides.buying.list, selling: sides.selling.list },
    rows,
    total: all.length,
    page,
    pageSize,
  };
}

export interface PriceChange {
  readonly item: string;
  readonly uom: string;
  readonly side: PriceSide;
  /** Null takes the price away. */
  readonly price: number | null;
  /** The price the person saw when they started typing; the save is refused when it is no longer there. */
  readonly expected: number | null;
}

export interface PriceConflict {
  readonly item: string;
  readonly uom: string;
  readonly side: PriceSide;
  readonly current: number | null;
}

export class PriceChangedError extends Error {
  constructor(readonly conflicts: readonly PriceConflict[]) {
    super('Prices changed since they were read; nothing was saved.');
  }
}

const same = (a: number | null, b: number | null): boolean =>
  a === null || b === null ? a === b : Math.abs(a - b) < 0.005;

/** Writes the typed prices of one save in one transaction: all of them, or none. */
export async function savePrices(
  connection: DatabaseConnection,
  deps: PriceBoardDeps,
  caller: DocumentCaller,
  changes: readonly PriceChange[],
  call?: ReceiptCall,
): Promise<{ saved: number }> {
  const sides = await priceSides(connection, deps, caller);
  const wanted = new Map<string, PriceChange & { list: string }>();
  for (const change of changes) {
    const side = sides[change.side];
    if (side.level !== 'edit' || !side.list)
      throw new DocumentError(
        'ACTION_DENIED',
        'You may not change these prices.',
      );
    const key = lineKey(side.list, change.item, change.uom);
    const before = wanted.get(key);
    // Both settings may name one list: the two columns are then the same price.
    if (before && !same(before.price, change.price))
      throw new DocumentError(
        'INVALID_VALUE',
        'One list has one price for an item and unit.',
        'changes',
      );
    wanted.set(key, {
      ...change,
      price: change.price === null ? null : roundTo(change.price, 2),
      list: side.list,
    });
  }
  const itemIds = [...new Set([...wanted.values()].map((c) => c.item))];
  const lists = [...new Set([...wanted.values()].map((c) => c.list))].sort();

  try {
    return await transactionUnder(connection, call, async (tx) => {
      const now = new Date();
      // The list's own row first: two saves of one list then take turns, and the second reads what the first wrote.
      for (const list of lists)
        await tx.query
          .updateTable('priceLists')
          .set({ updatedById: caller.userId, updatedAt: now })
          .where('id', '=', list)
          .execute();
      const items = await tx.query
        .selectFrom('items')
        .select(['id', 'name', 'uom', 'isPurchaseItem', 'isSalesItem'])
        .where('id', 'in', itemIds)
        .execute<Row>();
      const itemOf = new Map(items.map((row) => [String(row.id), row]));
      const held = await tx.query
        .selectFrom('priceListLines')
        .select(['id', 'documentId', 'item', 'uom', 'price', 'sort'])
        .where('documentId', 'in', lists)
        .where('item', 'in', itemIds)
        .execute<Row>();
      const lineOf = new Map(
        held.map((row) => [
          lineKey(String(row.documentId), String(row.item), String(row.uom)),
          row,
        ]),
      );
      const conflicts = [...wanted].flatMap(([key, change]) => {
        const line = lineOf.get(key);
        const current = line ? numberOf(line.price) : null;
        return same(current, change.expected) || same(current, change.price)
          ? []
          : [
              {
                item: change.item,
                uom: change.uom,
                side: change.side,
                current,
              },
            ];
      });
      if (conflicts.length) throw new PriceChangedError(conflicts);

      // Documents read the list the settings name, so the first price typed also names it there.
      for (const side of PRICE_SIDES) {
        const { list, unlinked } = sides[side];
        if (!unlinked || ![...wanted.values()].some((c) => c.side === side))
          continue;
        const [group, field] = SETTING[side];
        await updateSettingsGroup(
          tx,
          group,
          { [field]: list },
          { userId: caller.userId, audit: deps.audit },
        );
      }

      const trail = new Map<string, Trail>();
      let saved = 0;
      for (const list of lists) {
        const found = await tx.query
          .selectFrom('priceListLines')
          .select(['sort'])
          .where('documentId', '=', list)
          .orderBy('sort', 'desc')
          .limit(1)
          .executeTakeFirst<Row>();
        let sort = Number(found?.sort ?? -1);
        const log: Trail = { added: [], removed: [], changed: [] };
        trail.set(list, log);
        for (const [key, change] of wanted) {
          if (change.list !== list) continue;
          const item = itemOf.get(change.item);
          if (!item)
            throw new DocumentError(
              'INVALID_VALUE',
              'The item no longer exists.',
              'changes',
            );
          const line = lineOf.get(key);
          const brief = { item: change.item, uom: change.uom };
          if (change.price === null) {
            if (!line) continue;
            await tx.query
              .deleteFrom('priceListLines')
              .where('id', '=', String(line.id))
              .execute();
            log.removed.push(brief);
            saved += 1;
            continue;
          }
          if (
            !flag(
              change.side === 'buying' ? item.isPurchaseItem : item.isSalesItem,
            )
          )
            throw new DocumentError(
              'INVALID_VALUE',
              `${text(item.name) ?? change.item} is not ${change.side === 'buying' ? 'bought' : 'sold'}.`,
              'changes',
            );
          if (line) {
            const before = numberOf(line.price);
            if (same(before, change.price)) continue;
            await tx.query
              .updateTable('priceListLines')
              .set({ price: change.price })
              .where('id', '=', String(line.id))
              .execute();
            log.changed.push({
              id: String(line.id),
              label: change.item,
              fields: { price: { from: before, to: change.price } },
            });
          } else {
            // Refuses a unit the item has no conversion for.
            await factorOf(tx, change.item, change.uom, 'changes');
            sort += 1;
            await tx.query
              .insertInto('priceListLines')
              .values({
                id: randomUUID(),
                documentId: list,
                sort,
                item: change.item,
                uom: change.uom,
                price: change.price,
              })
              .execute();
            log.added.push(brief);
          }
          saved += 1;
        }
      }
      for (const [list, log] of trail) {
        if (!log.added.length && !log.removed.length && !log.changed.length)
          continue;
        const rows: AuditChanges['rows'] = { items: log };
        await deps.audit?.record(tx, {
          category: 'data',
          action: 'record.update',
          objectType: 'priceList',
          objectId: list,
          changes: { rows, details: { typed: ['items'], lines: ['items'] } },
        });
      }
      return { saved };
    });
  } catch (error) {
    // Another save put a price for the same item and unit in between.
    if (isUniqueConstraintViolation(error)) throw new PriceChangedError([]);
    throw error;
  }
}

interface Trail {
  readonly added: unknown[];
  readonly removed: unknown[];
  readonly changed: {
    id: string;
    label: unknown;
    fields: Record<string, { from: unknown; to: unknown }>;
  }[];
}

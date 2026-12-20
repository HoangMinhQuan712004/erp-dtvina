/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access --
   Raw knex over the physical tables, as the rest of the stock core; each value is narrowed where it is read. */
import { randomUUID } from 'node:crypto';

import { ApiError } from '@nocobase/app-server/router';
import {
  isUniqueConstraintViolation,
  type DatabaseConnection,
} from '@nocobase/db';
import type { Knex } from 'knex';

import { companyToday } from '../accounting/company-today.js';
import { numberOf } from '../accounting/posting-math.js';
import { dateText } from '../accounting/records.js';
import type { AuditService } from '../audit/service.js';
import type { OperationReceipt } from '../shared/operation-receipt.js';
import { readStockContext, methodOfItem } from './context.js';
import { stockError } from './errors.js';
import { enqueueRepost, instantOf, LEDGER_TABLE } from './ledger.js';
import { lockedUpTo } from './lock.js';
import { COST_TABLE, MARGIN_TABLE, PricingReader } from './pricing.js';
import { receipted } from './receipted.js';

/**
 * The two tables the methods that price from a table read (docs/design/kho-fields/k1-phuong-phap.md 3.5, 3.6):
 * - `retailMarginRates`: the margin of a warehouse (and of an item group in it) from a day, for `Retail`;
 * - `itemStandardCosts`: the standard cost (`kind` standard) or the book price (`kind` book) of an item from a day.
 * Both are read as of the day of a ledger row and kept on the row, so a change reaches the rows from its day on: the rows' kept price is
 * cleared and the pairs they belong to are queued to be valued again. A day that stock vouchers are shut to (a closing voucher, a closed
 * or closing price period) cannot be changed: the rows of those days are final.
 * Every change is written to the audit trail (module Kế toán) in the transaction that makes it.
 */

export interface RetailMarginView {
  readonly id: string;
  readonly warehouse: string;
  readonly itemGroup: string;
  readonly marginPercent: number;
  readonly priceList: string | null;
  readonly effectiveFrom: string;
  readonly note: string | null;
}

export interface StandardCostView {
  readonly id: string;
  readonly itemCode: string;
  readonly kind: 'standard' | 'book';
  readonly rate: number;
  readonly effectiveDate: string;
  readonly note: string | null;
}

export interface RatesDeps {
  readonly database: () => DatabaseConnection;
  readonly audit: () => AuditService | undefined;
  readonly now?: () => Date;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/u;
const isDay = (value: unknown): value is string =>
  typeof value === 'string' &&
  DAY.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

const marginOf = (row: Record<string, unknown>): RetailMarginView => ({
  id: String(row.id),
  warehouse: String(row.warehouse),
  itemGroup: typeof row.item_group === 'string' ? row.item_group : '',
  marginPercent: numberOf(row.margin_percent),
  priceList: (row.price_list as string | null) ?? null,
  effectiveFrom: dateText(row.effective_from) ?? '',
  note: (row.note as string | null) ?? null,
});

const costOf = (row: Record<string, unknown>): StandardCostView => ({
  id: String(row.id),
  itemCode: String(row.item_code),
  kind: row.kind === 'book' ? 'book' : 'standard',
  rate: numberOf(row.rate),
  effectiveDate: dateText(row.effective_date) ?? '',
  note: (row.note as string | null) ?? null,
});

const exists = (target: string): ApiError =>
  new ApiError({
    status: 'ALREADY_EXISTS',
    reason: 'ALREADY_EXISTS',
    domain: 'accounting',
    message: `${target} already has a row for that day.`,
  });

export class StockRatesService {
  constructor(private readonly deps: RatesDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  private get connection(): DatabaseConnection {
    return this.deps.database();
  }

  private async shut(knex: Knex, day: string, field: string): Promise<void> {
    const locked = await lockedUpTo(knex);
    if (locked && day <= locked)
      throw stockError(
        'ACCOUNTING_STOCK_CLOSED',
        `Stock vouchers on or before ${locked} are closed, so a rate from ${day} cannot change.`,
        field,
        { closedTo: locked },
      );
  }

  // ------------------------------------------------------------------------------------------ retail margins

  /**
   * One worked example for the margin screen, from the data in the system: the first item priced by the retail method and the first
   * warehouse with a margin that gives it a price on `day`, read with the very rules a posting uses (`PricingReader.retail`). `undefined`
   * when no item uses the method or none has both a margin and a price.
   */
  async example(day: string = companyToday(this.now())): Promise<{
    retailItems: number;
    example:
      | {
          readonly itemCode: string;
          readonly itemName: string | null;
          readonly warehouse: string;
          readonly warehouseName: string | null;
          readonly day: string;
          readonly marginId: string;
          readonly marginPercent: number;
          readonly price: number;
          readonly priceSource: 'priceList' | 'standardPrice';
          readonly priceList: string | null;
          readonly priceListName: string | null;
          readonly rate: number;
        }
      | undefined;
  }> {
    const knex = await this.connection.client<Knex>();
    const reader = new PricingReader(knex);
    // Every item follows the company's method (owner order 20/12/2026); only an item that kept an older method of its own differs.
    const companyRow = await knex('companies').where('id', 'main').first('valuation_method');
    const byRetail = (query: Knex.QueryBuilder): Knex.QueryBuilder =>
      companyRow?.valuation_method === 'Retail'
        ? query.where((inner) => {
            inner.where('valuation_method', 'Retail').orWhereNull('valuation_method');
          })
        : query.where('valuation_method', 'Retail');
    const counted = await byRetail(knex('items')).count({ n: 'id' }).first();
    const retailItems = numberOf(counted?.n);
    const items = await byRetail(knex('items'))
      .orderBy('id')
      .limit(30)
      .select('id', 'name', 'item_group', 'standard_price');
    const houses = (await knex(MARGIN_TABLE)
      .distinct('warehouse')
      .limit(30)) as { warehouse: string }[];
    for (const item of items)
      for (const house of houses) {
        try {
          const found = await reader.retail(
            {
              id: String(item.id),
              standardPrice: numberOf(item.standard_price),
              itemGroup:
                typeof item.item_group === 'string' ? item.item_group : null,
            },
            house.warehouse,
            day,
          );
          const margin = await knex(MARGIN_TABLE)
            .where('id', found.marginRateId)
            .first('price_list');
          const listId = (margin?.price_list as string | null) ?? null;
          const list = listId
            ? await knex('price_lists').where('id', listId).first('name')
            : undefined;
          const warehouse = await knex('warehouses')
            .where('id', house.warehouse)
            .first('name');
          return {
            retailItems,
            example: {
              itemCode: String(item.id),
              itemName: typeof item.name === 'string' ? item.name : null,
              warehouse: house.warehouse,
              warehouseName: (warehouse?.name as string | undefined) ?? null,
              day,
              marginId: found.marginRateId,
              marginPercent: found.marginPercent,
              price: found.price,
              priceSource: found.priceSource,
              priceList: listId,
              priceListName: (list?.name as string | undefined) ?? null,
              rate: found.rate,
            },
          };
        } catch {
          // This pair has no margin or no price; the next one may.
        }
      }
    return { retailItems, example: undefined };
  }

  async listMargins(
    filter: { warehouse?: string } = {},
  ): Promise<RetailMarginView[]> {
    const knex = await this.connection.client<Knex>();
    const query = knex(MARGIN_TABLE)
      .orderBy('warehouse')
      .orderBy('item_group')
      .orderBy('effective_from', 'desc');
    if (filter.warehouse) query.where('warehouse', filter.warehouse);
    return ((await query.limit(1000)) as Record<string, unknown>[]).map(
      marginOf,
    );
  }

  private async checkMargin(
    knex: Knex,
    input: {
      readonly warehouse: string;
      readonly itemGroup: string;
      readonly marginPercent: number;
      readonly priceList: string | null;
      readonly effectiveFrom: string;
    },
  ): Promise<void> {
    if (!isDay(input.effectiveFrom))
      throw stockError(
        'ACCOUNTING_STOCK_RATE_INVALID',
        'The day is a date.',
        'effectiveFrom',
      );
    if (!(input.marginPercent >= 0 && input.marginPercent < 100))
      throw stockError(
        'ACCOUNTING_STOCK_RATE_INVALID',
        'The margin is from 0 up to, but not including, 100 percent.',
        'marginPercent',
      );
    if (!(await knex('warehouses').where('id', input.warehouse).first('id')))
      throw stockError(
        'ACCOUNTING_STOCK_UNKNOWN_WAREHOUSE',
        `Warehouse ${input.warehouse} does not exist.`,
        'warehouse',
      );
    if (
      input.itemGroup &&
      !(await knex('item_groups').where('id', input.itemGroup).first('id'))
    )
      throw stockError(
        'ACCOUNTING_STOCK_RATE_NOT_FOUND',
        `Item group ${input.itemGroup} does not exist.`,
        'itemGroup',
      );
    if (
      input.priceList &&
      !(await knex('price_lists').where('id', input.priceList).first('id'))
    )
      throw stockError(
        'ACCOUNTING_STOCK_RATE_NOT_FOUND',
        `Price list ${input.priceList} does not exist.`,
        'priceList',
      );
  }

  /**
   * The rows of Retail issues from `from` on, in the warehouses under `warehouse` and the item group, lose the price they kept; the pairs
   * are queued to be valued again, which reads the tables once more.
   */
  private async retailChanged(
    tx: DatabaseConnection,
    knex: Knex,
    warehouse: string,
    itemGroup: string,
    from: string,
  ): Promise<void> {
    const house = await knex('warehouses')
      .where('id', warehouse)
      .first('lft', 'rgt');
    if (!house) return;
    const pairs = await knex(LEDGER_TABLE)
      .join('warehouses', 'warehouses.id', `${LEDGER_TABLE}.warehouse`)
      .join('items', 'items.id', `${LEDGER_TABLE}.item_code`)
      .where(`${LEDGER_TABLE}.is_cancelled`, false)
      .whereNotNull(`${LEDGER_TABLE}.retail_price`)
      .where(`${LEDGER_TABLE}.posting_date`, '>=', from)
      .where('warehouses.lft', '>=', numberOf(house.lft))
      .where('warehouses.rgt', '<=', numberOf(house.rgt))
      .modify((q) => {
        if (itemGroup) q.where('items.item_group', itemGroup);
      })
      .distinct(
        `${LEDGER_TABLE}.item_code as item_code`,
        `${LEDGER_TABLE}.warehouse as warehouse`,
      );
    for (const pair of pairs) {
      await knex(LEDGER_TABLE)
        .where({
          item_code: pair.item_code,
          warehouse: pair.warehouse,
          is_cancelled: false,
        })
        .whereNotNull('retail_price')
        .where('posting_date', '>=', from)
        .update({ retail_price: null, outgoing_rate: 0 });
      await enqueueRepost(tx, {
        itemCode: pair.item_code,
        warehouse: pair.warehouse,
        from: { postingDatetime: instantOf(from, '00:00:00'), seq: 0 },
        reason: 'Retail margin',
      });
    }
  }

  async createMargin(
    input: {
      readonly warehouse: string;
      readonly itemGroup?: string | null;
      readonly marginPercent: number;
      readonly priceList?: string | null;
      readonly effectiveFrom: string;
      readonly note?: string | null;
    },
    actorId: string | null,
    receipt?: OperationReceipt,
  ): Promise<RetailMarginView> {
    return receipted(
      this.connection,
      receipt,
      'stock.retailMarginCreate',
      input,
      async (tx) => {
        const knex = await tx.client<Knex>();
        const row = {
          warehouse: input.warehouse,
          itemGroup: input.itemGroup ?? '',
          marginPercent: input.marginPercent,
          priceList: input.priceList ?? null,
          effectiveFrom: input.effectiveFrom,
        };
        await this.checkMargin(knex, row);
        await this.shut(knex, row.effectiveFrom, 'effectiveFrom');
        const id = randomUUID();
        const now = this.now();
        try {
          await knex(MARGIN_TABLE).insert({
            id,
            warehouse: row.warehouse,
            item_group: row.itemGroup,
            margin_percent: row.marginPercent,
            price_list: row.priceList,
            effective_from: row.effectiveFrom,
            note: input.note ?? null,
            created_by_id: actorId,
            updated_by_id: actorId,
            created_at: now,
            updated_at: now,
          });
        } catch (error) {
          if (isUniqueConstraintViolation(error)) throw exists(row.warehouse);
          throw error;
        }
        await this.retailChanged(
          tx,
          knex,
          row.warehouse,
          row.itemGroup,
          row.effectiveFrom,
        );
        await this.deps.audit()?.record(tx, {
          category: 'admin',
          action: 'accounting.stockMarginCreate',
          objectType: 'accounting.retailMargin',
          objectId: id,
          objectLabel: `${row.warehouse} ${row.itemGroup || '*'} ${row.effectiveFrom}`,
          changes: {
            fields: {
              marginPercent: { from: null, to: row.marginPercent },
              priceList: { from: null, to: row.priceList },
              effectiveFrom: { from: null, to: row.effectiveFrom },
            },
          },
        });
        return marginOf(
          (await knex(MARGIN_TABLE).where({ id }).first()) as Record<
            string,
            unknown
          >,
        );
      },
    );
  }

  async updateMargin(
    id: string,
    changes: {
      readonly marginPercent?: number;
      readonly priceList?: string | null;
      readonly note?: string | null;
    },
    actorId: string | null,
    receipt?: OperationReceipt,
  ): Promise<RetailMarginView> {
    return receipted(
      this.connection,
      receipt,
      `stock.retailMarginUpdate:${id}`,
      changes,
      async (tx) => {
        const knex = await tx.client<Knex>();
        const before = (await knex(MARGIN_TABLE).where({ id }).first()) as
          Record<string, unknown> | undefined;
        if (!before)
          throw stockError(
            'ACCOUNTING_STOCK_RATE_NOT_FOUND',
            'The margin does not exist.',
            'id',
          );
        const old = marginOf(before);
        const next = {
          warehouse: old.warehouse,
          itemGroup: old.itemGroup,
          marginPercent: changes.marginPercent ?? old.marginPercent,
          priceList:
            changes.priceList === undefined ? old.priceList : changes.priceList,
          effectiveFrom: old.effectiveFrom,
        };
        await this.checkMargin(knex, next);
        await this.shut(knex, old.effectiveFrom, 'effectiveFrom');
        await knex(MARGIN_TABLE)
          .where({ id })
          .update({
            margin_percent: next.marginPercent,
            price_list: next.priceList,
            note: changes.note === undefined ? old.note : changes.note,
            updated_by_id: actorId,
            updated_at: this.now(),
          });
        await this.retailChanged(
          tx,
          knex,
          old.warehouse,
          old.itemGroup,
          old.effectiveFrom,
        );
        await this.deps.audit()?.record(tx, {
          category: 'admin',
          action: 'accounting.stockMarginUpdate',
          objectType: 'accounting.retailMargin',
          objectId: id,
          objectLabel: `${old.warehouse} ${old.itemGroup || '*'} ${old.effectiveFrom}`,
          changes: {
            fields: {
              marginPercent: {
                from: old.marginPercent,
                to: next.marginPercent,
              },
              priceList: { from: old.priceList, to: next.priceList },
            },
          },
        });
        return marginOf(
          (await knex(MARGIN_TABLE).where({ id }).first()) as Record<
            string,
            unknown
          >,
        );
      },
    );
  }

  async deleteMargin(id: string, receipt?: OperationReceipt): Promise<void> {
    await receipted(
      this.connection,
      receipt,
      `stock.retailMarginDelete:${id}`,
      {},
      async (tx) => {
        const knex = await tx.client<Knex>();
        const before = (await knex(MARGIN_TABLE).where({ id }).first()) as
          Record<string, unknown> | undefined;
        if (!before)
          throw stockError(
            'ACCOUNTING_STOCK_RATE_NOT_FOUND',
            'The margin does not exist.',
            'id',
          );
        const old = marginOf(before);
        await this.shut(knex, old.effectiveFrom, 'effectiveFrom');
        await knex(MARGIN_TABLE).where({ id }).delete();
        await this.retailChanged(
          tx,
          knex,
          old.warehouse,
          old.itemGroup,
          old.effectiveFrom,
        );
        await this.deps.audit()?.record(tx, {
          category: 'admin',
          action: 'accounting.stockMarginDelete',
          objectType: 'accounting.retailMargin',
          objectId: id,
          objectLabel: `${old.warehouse} ${old.itemGroup || '*'} ${old.effectiveFrom}`,
          changes: {
            fields: {
              marginPercent: { from: old.marginPercent, to: null },
              effectiveFrom: { from: old.effectiveFrom, to: null },
            },
          },
        });
      },
    );
  }

  // ------------------------------------------------------------------------------------------ standard cost and book price

  async listCosts(
    filter: { itemCode?: string; kind?: 'standard' | 'book' } = {},
  ): Promise<StandardCostView[]> {
    const knex = await this.connection.client<Knex>();
    const query = knex(COST_TABLE)
      .orderBy('item_code')
      .orderBy('kind')
      .orderBy('effective_date', 'desc');
    if (filter.itemCode) query.where('item_code', filter.itemCode);
    if (filter.kind) query.where('kind', filter.kind);
    return ((await query.limit(1000)) as Record<string, unknown>[]).map(costOf);
  }

  /** The rows of an item from `from` on lose the rate they kept; the pairs are queued to be valued again. */
  private async costChanged(
    tx: DatabaseConnection,
    knex: Knex,
    itemCode: string,
    from: string,
  ): Promise<void> {
    const pairs = await knex(LEDGER_TABLE)
      .where({ item_code: itemCode, is_cancelled: false })
      .where('posting_date', '>=', from)
      .distinct('warehouse');
    await knex(LEDGER_TABLE)
      .where({ item_code: itemCode, is_cancelled: false })
      .where('posting_date', '>=', from)
      .whereNotNull('book_rate')
      .update({ book_rate: null, book_value_difference: null });
    for (const pair of pairs)
      await enqueueRepost(tx, {
        itemCode,
        warehouse: pair.warehouse,
        from: { postingDatetime: instantOf(from, '00:00:00'), seq: 0 },
        reason: 'Standard cost',
      });
  }

  /** The method an item is valued by now, and whether it is kept in stock. */
  private async itemMethod(
    tx: DatabaseConnection,
    knex: Knex,
    itemCode: string,
  ): Promise<string> {
    const item = await knex('items')
      .where('id', itemCode)
      .first('is_stock_item', 'valuation_method');
    if (!item)
      throw stockError(
        'ACCOUNTING_STOCK_UNKNOWN_ITEM',
        `Item ${itemCode} does not exist.`,
        'itemCode',
      );
    if (!(item.is_stock_item === true || item.is_stock_item === 1))
      throw stockError(
        'ACCOUNTING_STOCK_NOT_STOCK_ITEM',
        `Item ${itemCode} is not kept in stock.`,
        'itemCode',
      );
    return methodOfItem(
      {
        id: itemCode,
        valuationMethod: (item.valuation_method as string | null) ?? null,
      },
      await readStockContext(tx),
    );
  }

  async createCost(
    input: {
      readonly itemCode: string;
      readonly kind: 'standard' | 'book';
      readonly rate: number;
      readonly effectiveDate: string;
      readonly note?: string | null;
    },
    actorId: string | null,
    receipt?: OperationReceipt,
  ): Promise<StandardCostView> {
    return receipted(
      this.connection,
      receipt,
      'stock.standardCostCreate',
      input,
      (tx) => this.insertCost(tx, input, actorId),
    );
  }

  /** The body of {@link createCost}, for a transaction that is already open (the change of method gives its first rate this way). */
  async insertCost(
    tx: DatabaseConnection,
    input: {
      readonly itemCode: string;
      readonly kind: 'standard' | 'book';
      readonly rate: number;
      readonly effectiveDate: string;
      readonly note?: string | null;
    },
    actorId: string | null,
  ): Promise<StandardCostView> {
    const knex = await tx.client<Knex>();
    if (!(input.rate > 0))
      throw stockError(
        'ACCOUNTING_STOCK_RATE_INVALID',
        'The rate is above zero.',
        'rate',
      );
    if (!isDay(input.effectiveDate))
      throw stockError(
        'ACCOUNTING_STOCK_RATE_INVALID',
        'The day is a date.',
        'effectiveDate',
      );
    if (input.effectiveDate > companyToday(this.now()))
      throw stockError(
        'ACCOUNTING_STOCK_RATE_INVALID',
        'The day is not in the future.',
        'effectiveDate',
      );
    const want = input.kind === 'book' ? 'Book Rate' : 'Standard Cost';
    const method = await this.itemMethod(tx, knex, input.itemCode);
    if (method !== want)
      throw stockError(
        'ACCOUNTING_STOCK_RATE_INVALID',
        `${input.itemCode} is valued by ${method}; a ${input.kind === 'book' ? 'book price' : 'standard cost'} is for ${want}.`,
        'itemCode',
        { method },
      );
    await this.shut(knex, input.effectiveDate, 'effectiveDate');
    // As ERPNext `Item Standard Cost` asks: the days go forward, one after the other.
    const last = await knex(COST_TABLE)
      .where({ item_code: input.itemCode, kind: input.kind })
      .orderBy('effective_date', 'desc')
      .first('effective_date');
    const lastDay = dateText(last?.effective_date);
    if (lastDay && input.effectiveDate < lastDay)
      throw stockError(
        'ACCOUNTING_STOCK_RATE_INVALID',
        `The day is after the last one (${lastDay}).`,
        'effectiveDate',
        { lastDay },
      );
    const id = randomUUID();
    const now = this.now();
    try {
      await knex(COST_TABLE).insert({
        id,
        item_code: input.itemCode,
        kind: input.kind,
        rate: input.rate,
        effective_date: input.effectiveDate,
        note: input.note ?? null,
        created_by_id: actorId,
        updated_by_id: actorId,
        created_at: now,
        updated_at: now,
      });
    } catch (error) {
      if (isUniqueConstraintViolation(error)) throw exists(input.itemCode);
      throw error;
    }
    await this.costChanged(tx, knex, input.itemCode, input.effectiveDate);
    await this.deps.audit()?.record(tx, {
      category: 'admin',
      action: 'accounting.stockCostCreate',
      objectType: 'accounting.standardCost',
      objectId: id,
      objectLabel: `${input.itemCode} ${input.kind} ${input.effectiveDate}`,
      changes: {
        fields: {
          rate: { from: null, to: input.rate },
          effectiveDate: { from: null, to: input.effectiveDate },
        },
      },
    });
    return costOf(
      (await knex(COST_TABLE).where({ id }).first()) as Record<string, unknown>,
    );
  }

  async updateCost(
    id: string,
    changes: { readonly rate?: number; readonly note?: string | null },
    actorId: string | null,
    receipt?: OperationReceipt,
  ): Promise<StandardCostView> {
    return receipted(
      this.connection,
      receipt,
      `stock.standardCostUpdate:${id}`,
      changes,
      async (tx) => {
        const knex = await tx.client<Knex>();
        const before = (await knex(COST_TABLE).where({ id }).first()) as
          Record<string, unknown> | undefined;
        if (!before)
          throw stockError(
            'ACCOUNTING_STOCK_RATE_NOT_FOUND',
            'The rate does not exist.',
            'id',
          );
        const old = costOf(before);
        const rate = changes.rate ?? old.rate;
        if (!(rate > 0))
          throw stockError(
            'ACCOUNTING_STOCK_RATE_INVALID',
            'The rate is above zero.',
            'rate',
          );
        await this.shut(knex, old.effectiveDate, 'effectiveDate');
        await knex(COST_TABLE)
          .where({ id })
          .update({
            rate,
            note: changes.note === undefined ? old.note : changes.note,
            updated_by_id: actorId,
            updated_at: this.now(),
          });
        await this.costChanged(tx, knex, old.itemCode, old.effectiveDate);
        await this.deps.audit()?.record(tx, {
          category: 'admin',
          action: 'accounting.stockCostUpdate',
          objectType: 'accounting.standardCost',
          objectId: id,
          objectLabel: `${old.itemCode} ${old.kind} ${old.effectiveDate}`,
          changes: { fields: { rate: { from: old.rate, to: rate } } },
        });
        return costOf(
          (await knex(COST_TABLE).where({ id }).first()) as Record<
            string,
            unknown
          >,
        );
      },
    );
  }

  async deleteCost(id: string, receipt?: OperationReceipt): Promise<void> {
    await receipted(
      this.connection,
      receipt,
      `stock.standardCostDelete:${id}`,
      {},
      async (tx) => {
        const knex = await tx.client<Knex>();
        const before = (await knex(COST_TABLE).where({ id }).first()) as
          Record<string, unknown> | undefined;
        if (!before)
          throw stockError(
            'ACCOUNTING_STOCK_RATE_NOT_FOUND',
            'The rate does not exist.',
            'id',
          );
        const old = costOf(before);
        await this.shut(knex, old.effectiveDate, 'effectiveDate');
        await knex(COST_TABLE).where({ id }).delete();
        await this.costChanged(tx, knex, old.itemCode, old.effectiveDate);
        await this.deps.audit()?.record(tx, {
          category: 'admin',
          action: 'accounting.stockCostDelete',
          objectType: 'accounting.standardCost',
          objectId: id,
          objectLabel: `${old.itemCode} ${old.kind} ${old.effectiveDate}`,
          changes: { fields: { rate: { from: old.rate, to: null } } },
        });
      },
    );
  }
}

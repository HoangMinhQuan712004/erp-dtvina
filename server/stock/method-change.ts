/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access --
   Raw knex over the physical tables, as the rest of the stock core; each value is narrowed where it is read. */
import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { companyToday } from '../accounting/company-today.js';
import { dateText } from '../accounting/records.js';
import type { AuditService } from '../audit/service.js';
import type { OperationReceipt } from '../shared/operation-receipt.js';
import { readStockContext, methodOfItem } from './context.js';
import { stockError } from './errors.js';
import { kindOfItem } from './item-rules.js';
import { LEDGER_TABLE, enqueueRepost, instantOf } from './ledger.js';
import { lockedUpTo } from './lock.js';
import {
  INVENTORY_METHODS,
  allowedMethods,
  assertMethodAllowed,
  type InventoryMethod,
} from './methods.js';
import { COST_TABLE } from './pricing.js';
import type { StockRatesService } from './rates.js';
import { receipted } from './receipted.js';

/**
 * Changing a method from the first day of a fiscal year (docs/design/kho-fields/k1-phuong-phap.md 4.9, Q12): the way of valuing the issues
 * of one item, and the inventory accounting method of the company (perpetual or periodic). The circulars ask the choice to be kept from
 * period to period "trừ khi có sự thay đổi chính sách kế toán" (TT99 khoản 9) and through the fiscal year (TT133), so:
 *
 * - the day is the first day of a fiscal year that has begun (`fiscalYears.yearStartDate`);
 * - no stock voucher of the item (of the company) is written on or after that day except the opening stock (`OPENING_STOCK_TYPES`);
 *   and the day is not shut by a closing voucher or a price period;
 * - nothing is valued again backwards: the rows before the day keep the method they were valued by (`valuationMethod` of the row), the
 *   opening rows of the day are valued by the new one; the change is logged in `inventoryMethodChanges` and in the audit trail.
 * The generic save of an item still refuses to change the method once the item has rows (`item-rules.ts`); this command writes the column.
 */

/** The voucher types that put opening stock in, which a change of method does not count as stock after the first day (K2 writes them). */
export const OPENING_STOCK_TYPES: readonly string[] = [
  'openingStock',
  'stockOpening',
];

export interface MethodChangeView {
  readonly id: string;
  readonly scope: 'item' | 'company' | 'companyValuation';
  readonly itemCode: string | null;
  readonly effectiveDate: string;
  readonly fiscalYear: string | null;
  readonly fromMethod: string | null;
  readonly toMethod: string;
  readonly reason: string | null;
  readonly changedById: string | null;
  readonly createdAt: string;
  /** Set for a day to come: the day has not come, the method of the column is still the old one (it is read by the posting day). */
  readonly pending: boolean;
  readonly appliedAt: string | null;
}

/** A stored instant as text; SQLite hands a timestamp back as the digits of its milliseconds. */
const instantText = (value: unknown): string => {
  const raw =
    typeof value === 'string' && /^\d+(\.\d+)?$/u.test(value)
      ? Number(value)
      : value;
  return new Date(raw as string | number | Date).toISOString();
};

const viewOf = (row: Record<string, unknown>): MethodChangeView => ({
  id: String(row.id),
  scope:
    row.scope === 'company'
      ? 'company'
      : row.scope === 'companyValuation'
        ? 'companyValuation'
        : 'item',
  itemCode: (row.item_code as string | null) ?? null,
  effectiveDate: dateText(row.effective_date) ?? '',
  fiscalYear: (row.fiscal_year as string | null) ?? null,
  fromMethod: (row.from_method as string | null) ?? null,
  toMethod: String(row.to_method),
  reason: (row.reason as string | null) ?? null,
  changedById: (row.changed_by_id as string | null) ?? null,
  createdAt: instantText(row.created_at),
  pending: row.applied_at === null || row.applied_at === undefined,
  appliedAt:
    row.applied_at === null || row.applied_at === undefined
      ? null
      : instantText(row.applied_at),
});

export interface MethodChangeDeps {
  readonly database: () => DatabaseConnection;
  readonly audit: () => AuditService | undefined;
  readonly rates: () => StockRatesService;
  readonly now?: () => Date;
}

export class StockMethodChangeService {
  constructor(private readonly deps: MethodChangeDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  private get connection(): DatabaseConnection {
    return this.deps.database();
  }

  /**
   * The first days of the fiscal years, newest first: the days a change may take effect on. `future` days have not come: a change set
   * for one waits (Q12). The day after the end of the last fiscal year is offered too, as the start of the year that follows it.
   */
  async dates(): Promise<
    {
      id: string | null;
      startDate: string;
      endDate: string | null;
      future: boolean;
    }[]
  > {
    await this.applyDue();
    const knex = await this.connection.client<Knex>();
    const today = companyToday(this.now());
    const rows = await knex('fiscal_years')
      .orderBy('year_start_date', 'desc')
      .select('id', 'year_start_date', 'year_end_date');
    const out: {
      id: string | null;
      startDate: string;
      endDate: string | null;
      future: boolean;
    }[] = rows.map((row) => ({
      id: String(row.id),
      startDate: dateText(row.year_start_date) ?? '',
      endDate: dateText(row.year_end_date) ?? '',
      future: (dateText(row.year_start_date) ?? '') > today,
    }));
    const last = out[0]?.endDate;
    if (last) {
      const next = new Date(`${last}T00:00:00Z`);
      next.setUTCDate(next.getUTCDate() + 1);
      const day = next.toISOString().slice(0, 10);
      if (day > today && !out.some((row) => row.startDate === day))
        out.unshift({ id: null, startDate: day, endDate: null, future: true });
    }
    return out;
  }

  async list(
    filter: {
      scope?: 'item' | 'company' | 'companyValuation';
      itemCode?: string;
    } = {},
  ): Promise<MethodChangeView[]> {
    await this.applyDue();
    const knex = await this.connection.client<Knex>();
    const query = knex('inventory_method_changes')
      .orderBy('effective_date', 'desc')
      .orderBy('created_at', 'desc');
    if (filter.scope) query.where('scope', filter.scope);
    if (filter.itemCode) query.where('item_code', filter.itemCode);
    return ((await query.limit(500)) as Record<string, unknown>[]).map(viewOf);
  }

  /**
   * The day must be the first day of a fiscal year, or the day after the last one ends (the year that follows it). A day that has not
   * come is allowed: the change waits for it (Q12). Answers that fiscal year's id, or null for the year not made yet; `future` says
   * whether the day is yet to come.
   */
  private async fiscalYearOf(
    knex: Knex,
    day: string,
  ): Promise<{ id: string | null; future: boolean }> {
    if (
      !/^\d{4}-\d{2}-\d{2}$/u.test(day) ||
      Number.isNaN(Date.parse(`${day}T00:00:00Z`))
    )
      throw stockError(
        'ACCOUNTING_STOCK_METHOD_CHANGE_INVALID',
        'The day is a date.',
        'effectiveDate',
      );
    const today = companyToday(this.now());
    const year = await knex('fiscal_years')
      .where('year_start_date', day)
      .first('id');
    let id: string | null = year ? String(year.id) : null;
    if (!year) {
      const last = await knex('fiscal_years')
        .orderBy('year_end_date', 'desc')
        .first('year_end_date');
      const end = last ? dateText(last.year_end_date) : null;
      const next = end ? new Date(`${end}T00:00:00Z`) : null;
      next?.setUTCDate((next?.getUTCDate() ?? 0) + 1);
      if (!(next && next.toISOString().slice(0, 10) === day && day > today))
        throw stockError(
          'ACCOUNTING_STOCK_METHOD_CHANGE_INVALID',
          'A method changes only from the first day of a fiscal year.',
          'effectiveDate',
          { day },
        );
      id = null;
    }
    const locked = await lockedUpTo(knex);
    if (locked && day <= locked)
      throw stockError(
        'ACCOUNTING_STOCK_CLOSED',
        `Stock vouchers on or before ${locked} are closed.`,
        'effectiveDate',
        { closedTo: locked },
      );
    return { id, future: day > today };
  }

  private async stockAfter(
    knex: Knex,
    day: string,
    itemCode?: string,
  ): Promise<{ voucherType: string; voucherNo: string } | undefined> {
    const query = knex(LEDGER_TABLE)
      .where('is_cancelled', false)
      .where('posting_date', '>=', day)
      .whereNotIn('voucher_type', OPENING_STOCK_TYPES as string[])
      // An opening stock is a Stock Reconciliation of purpose "openingStock" (K2s): its rows carry the voucher type of the count.
      .whereNotExists(
        knex('stock_reconciliations')
          .select(knex.raw('1'))
          .whereRaw(
            'stock_reconciliations.id = stock_ledger_entries.voucher_no',
          )
          .where('stock_reconciliations.purpose', 'openingStock'),
      );
    if (itemCode) query.where('item_code', itemCode);
    const row = await query.first('voucher_type', 'voucher_no');
    return row
      ? {
          voucherType: String(row.voucher_type),
          voucherNo: String(row.voucher_no),
        }
      : undefined;
  }

  /** Changes the valuation method of an item from the first day of a fiscal year. */
  async changeItem(
    input: {
      readonly itemCode: string;
      readonly toMethod: string;
      readonly effectiveDate: string;
      readonly reason?: string | null;
      /** The first book price or standard cost, when the new method needs one and the item has none in force on the day. */
      readonly rate?: number;
    },
    actorId: string | null,
    receipt?: OperationReceipt,
  ): Promise<MethodChangeView> {
    return receipted(
      this.connection,
      receipt,
      `stock.itemMethodChange:${input.itemCode}`,
      input,
      async (tx) => {
        const knex = await tx.client<Knex>();
        const context = await readStockContext(tx);
        const item = await knex('items')
          .where('id', input.itemCode)
          .first('id', 'is_stock_item', 'valuation_method', 'item_group');
        if (!item)
          throw stockError(
            'ACCOUNTING_STOCK_UNKNOWN_ITEM',
            `Item ${input.itemCode} does not exist.`,
            'itemCode',
          );
        if (!(item.is_stock_item === true || item.is_stock_item === 1))
          throw stockError(
            'ACCOUNTING_STOCK_NOT_STOCK_ITEM',
            `Item ${input.itemCode} is not kept in stock.`,
            'itemCode',
          );
        const year = await this.fiscalYearOf(knex, input.effectiveDate);
        const fiscalYear = year.id;
        const waiting = await knex('inventory_method_changes')
          .where({ scope: 'item', item_code: input.itemCode })
          .whereNull('applied_at')
          .first('id');
        if (waiting)
          throw stockError(
            'ACCOUNTING_STOCK_METHOD_CHANGE_INVALID',
            `${input.itemCode} has a change set for a day to come already: cancel it first.`,
            'effectiveDate',
          );
        const from = methodOfItem(
          {
            id: input.itemCode,
            valuationMethod: (item.valuation_method as string | null) ?? null,
          },
          context,
        );
        if (from === input.toMethod)
          throw stockError(
            'ACCOUNTING_STOCK_METHOD_CHANGE_INVALID',
            `${input.itemCode} is valued by ${from} already.`,
            'toMethod',
          );
        const kind = await kindOfItem(
          knex,
          input.itemCode,
          { itemGroup: item.item_group },
          context.company.defaultInventoryAccount,
        );
        assertMethodAllowed(input.toMethod, {
          framework: context.company.framework,
          kind,
          inventoryMethod: context.company.inventoryMethod,
          field: 'toMethod',
        });
        const used = await this.stockAfter(
          knex,
          input.effectiveDate,
          input.itemCode,
        );
        if (used)
          throw stockError(
            'ACCOUNTING_STOCK_METHOD_CHANGE_USED',
            `${input.itemCode} has stock vouchers from ${input.effectiveDate} on other than the opening stock (${used.voucherType} ${used.voucherNo}).`,
            'effectiveDate',
            used,
          );
        const wantsRate =
          input.toMethod === 'Book Rate' || input.toMethod === 'Standard Cost';
        const rateKind = input.toMethod === 'Book Rate' ? 'book' : 'standard';
        let needsRate = false;
        if (wantsRate) {
          const costs = await knex(COST_TABLE)
            .where({ item_code: input.itemCode, kind: rateKind })
            .where('effective_date', '<=', input.effectiveDate)
            .first('id');
          needsRate = !costs;
          if (needsRate && !(input.rate && input.rate > 0))
            throw stockError(
              'ACCOUNTING_STOCK_BOOK_RATE_MISSING',
              `Give the ${rateKind === 'book' ? 'book price' : 'standard cost'} from ${input.effectiveDate}: ${input.toMethod} cannot value a row without one.`,
              'rate',
              { itemCode: input.itemCode, kind: rateKind },
            );
        }
        const now = this.now();
        if (!year.future)
          await this.writeItem(
            tx,
            input.itemCode,
            input.toMethod,
            input.effectiveDate,
            actorId,
          );
        if (wantsRate && needsRate)
          await this.deps.rates().insertCost(
            tx,
            {
              itemCode: input.itemCode,
              kind: rateKind,
              rate: input.rate as number,
              effectiveDate: input.effectiveDate,
              note: null,
            },
            actorId,
          );
        const id = randomUUID();
        await knex('inventory_method_changes').insert({
          id,
          scope: 'item',
          item_code: input.itemCode,
          effective_date: input.effectiveDate,
          fiscal_year: fiscalYear,
          from_method: from,
          to_method: input.toMethod,
          reason: input.reason ?? null,
          changed_by_id: actorId,
          created_at: now,
          applied_at: year.future ? null : now,
        });
        await this.deps.audit()?.record(tx, {
          category: 'admin',
          action: 'accounting.stockMethodChange',
          objectType: 'accounting.itemMethod',
          objectId: input.itemCode,
          objectLabel: input.itemCode,
          changes: {
            fields: {
              valuationMethod: { from, to: input.toMethod },
              effectiveDate: { from: null, to: input.effectiveDate },
            },
            details: { reason: input.reason ?? null, fiscalYear },
          },
        });
        return viewOf(
          (await knex('inventory_method_changes')
            .where({ id })
            .first()) as Record<string, unknown>,
        );
      },
    );
  }

  /** Writes the method of an item and values its rows of the day on again (the opening stock of the day). */
  private async writeItem(
    tx: DatabaseConnection,
    itemCode: string,
    toMethod: string,
    day: string,
    actorId: string | null,
  ): Promise<void> {
    const knex = await tx.client<Knex>();
    await knex('items')
      .where('id', itemCode)
      .update({ valuation_method: toMethod, updated_at: this.now() });
    await this.restate(tx, itemCode, day, actorId);
  }

  /** The rows of the day on forget the method and the prices of the old one; the pairs are valued again. */
  private async restate(
    tx: DatabaseConnection,
    itemCode: string,
    day: string,
    actorId: string | null,
  ): Promise<void> {
    const knex = await tx.client<Knex>();
    const pairs = await knex(LEDGER_TABLE)
      .where({ item_code: itemCode, is_cancelled: false })
      .where('posting_date', '>=', day)
      .distinct('warehouse');
    await knex(LEDGER_TABLE)
      .where({ item_code: itemCode, is_cancelled: false })
      .where('posting_date', '>=', day)
      .whereNotNull('retail_price')
      .update({ outgoing_rate: 0 });
    await knex(LEDGER_TABLE)
      .where({ item_code: itemCode, is_cancelled: false })
      .where('posting_date', '>=', day)
      .update({
        valuation_method: null,
        is_provisional_rate: false,
        period_rate: null,
        retail_price: null,
        book_rate: null,
        book_value_difference: null,
      });
    for (const pair of pairs)
      await enqueueRepost(tx, {
        itemCode,
        warehouse: pair.warehouse,
        from: { postingDatetime: instantOf(day, '00:00:00'), seq: 0 },
        reason: 'Method change',
        actorId,
      });
  }

  /**
   * Changes the default valuation method of the company ("Cách tính giá xuất mặc định") from the first day of a fiscal year, or for a day to
   * come. The items that follow it (no method of their own) must keep a method the circular allows; the rows of the day on of those
   * items are valued again when the change is written.
   */
  async changeCompanyValuation(
    input: {
      readonly toMethod: string;
      readonly effectiveDate: string;
      readonly reason?: string | null;
    },
    actorId: string | null,
    receipt?: OperationReceipt,
  ): Promise<MethodChangeView> {
    return receipted(
      this.connection,
      receipt,
      'stock.companyValuationChange',
      input,
      async (tx) => {
        const knex = await tx.client<Knex>();
        const context = await readStockContext(tx);
        const year = await this.fiscalYearOf(knex, input.effectiveDate);
        const from = methodOfItem({ valuationMethod: null }, context);
        if (from === input.toMethod)
          throw stockError(
            'ACCOUNTING_STOCK_METHOD_CHANGE_INVALID',
            `The company values by ${from} already.`,
            'toMethod',
          );
        const waiting = await knex('inventory_method_changes')
          .where({ scope: 'companyValuation' })
          .whereNull('applied_at')
          .first('id');
        if (waiting)
          throw stockError(
            'ACCOUNTING_STOCK_METHOD_CHANGE_INVALID',
            'The company has a change set for a day to come already: cancel it first.',
            'effectiveDate',
          );
        const used = await this.stockAfter(knex, input.effectiveDate);
        if (used)
          throw stockError(
            'ACCOUNTING_STOCK_METHOD_CHANGE_USED',
            `There are stock vouchers from ${input.effectiveDate} on other than the opening stock (${used.voucherType} ${used.voucherNo}).`,
            'effectiveDate',
            used,
          );
        const followers = (await knex('items')
          .where('is_stock_item', true)
          .where((builder) => {
            builder
              .whereNull('valuation_method')
              .orWhere('valuation_method', '');
          })
          .orderBy('id')
          .select('id', 'name', 'item_group'));
        const lost: { id: string; name: string | null }[] = [];
        for (const row of followers) {
          const kind = await kindOfItem(
            knex,
            String(row.id),
            { itemGroup: row.item_group },
            context.company.defaultInventoryAccount,
          );
          if (
            !allowedMethods(
              context.company.framework,
              kind,
              context.company.inventoryMethod,
            ).includes(input.toMethod as never)
          )
            lost.push({
              id: String(row.id),
              name: typeof row.name === 'string' ? row.name : null,
            });
        }
        if (lost.length)
          throw stockError(
            'ACCOUNTING_STOCK_METHOD_INVALID',
            `${input.toMethod} is not allowed for: ${lost
              .slice(0, 20)
              .map((row) => row.name ?? row.id)
              .join(', ')}. Give those items a method of their own first.`,
            'toMethod',
            { items: lost.slice(0, 50) },
          );
        const now = this.now();
        if (!year.future)
          await this.writeCompanyValuation(
            tx,
            input.toMethod,
            input.effectiveDate,
            actorId,
          );
        const id = randomUUID();
        await knex('inventory_method_changes').insert({
          id,
          scope: 'companyValuation',
          item_code: null,
          effective_date: input.effectiveDate,
          fiscal_year: year.id,
          from_method: from,
          to_method: input.toMethod,
          reason: input.reason ?? null,
          changed_by_id: actorId,
          created_at: now,
          applied_at: year.future ? null : now,
        });
        await this.deps.audit()?.record(tx, {
          category: 'admin',
          action: 'accounting.stockCompanyValuationChange',
          objectType: 'accounting.companyValuation',
          objectId: 'main',
          objectLabel: input.toMethod,
          changes: {
            fields: {
              valuationMethod: { from, to: input.toMethod },
              effectiveDate: { from: null, to: input.effectiveDate },
            },
            details: { reason: input.reason ?? null, fiscalYear: year.id },
          },
        });
        return viewOf(
          (await knex('inventory_method_changes')
            .where({ id })
            .first()) as Record<string, unknown>,
        );
      },
    );
  }

  private async writeCompanyValuation(
    tx: DatabaseConnection,
    toMethod: string,
    day: string,
    actorId: string | null,
  ): Promise<void> {
    const knex = await tx.client<Knex>();
    await knex('companies')
      .where('id', 'main')
      .update({ valuation_method: toMethod, updated_at: this.now() });
    const followers = await knex('items')
      .where('is_stock_item', true)
      .where((builder) => {
        builder.whereNull('valuation_method').orWhere('valuation_method', '');
      })
      .select('id');
    for (const row of followers)
      await this.restate(tx, String(row.id), day, actorId);
  }

  /** Cancels a change that waits for its day (one already in force is history, not undone). */
  async cancel(id: string, actorId: string | null): Promise<void> {
    const knex = await this.connection.client<Knex>();
    const row = (await knex('inventory_method_changes')
      .where({ id })
      .first()) as Record<string, unknown> | undefined;
    if (!row)
      throw stockError(
        'ACCOUNTING_STOCK_METHOD_CHANGE_INVALID',
        'The change does not exist.',
        'id',
      );
    if (row.applied_at !== null && row.applied_at !== undefined)
      throw stockError(
        'ACCOUNTING_STOCK_METHOD_CHANGE_INVALID',
        'The change is in force already.',
        'id',
      );
    await this.connection.transaction(async (tx) => {
      const inner = await tx.client<Knex>();
      await inner('inventory_method_changes').where({ id }).delete();
      await this.deps.audit()?.record(tx, {
        category: 'admin',
        action: 'accounting.stockMethodChangeCancelled',
        objectType: 'accounting.itemMethod',
        objectId: typeof row.item_code === 'string' ? row.item_code : 'main',
        objectLabel: typeof row.item_code === 'string' ? row.item_code : 'main',
        changes: {
          fields: {
            effectiveDate: { from: dateText(row.effective_date), to: null },
          },
          details: {
            toMethod: String(row.to_method),
            scope: String(row.scope),
            actorId,
          },
        },
      });
    });
  }

  /**
   * Writes the columns of the changes whose day has come (the posting gate reads them by day, so nothing waits on this; it keeps the
   * item and the company showing the method that applies). Safe to repeat: a change is written once.
   */
  async applyDue(): Promise<void> {
    const knex = await this.connection.client<Knex>();
    const today = companyToday(this.now());
    const due = (await knex('inventory_method_changes')
      .whereNull('applied_at')
      .where('effective_date', '<=', today)
      .whereIn('scope', ['item', 'companyValuation'])
      .orderBy('effective_date')
      .select('*')) as Record<string, unknown>[];
    for (const row of due) {
      await this.connection.transaction(async (tx) => {
        const inner = await tx.client<Knex>();
        const day = dateText(row.effective_date) ?? today;
        if (row.scope === 'item')
          await this.writeItem(
            tx,
            String(row.item_code),
            String(row.to_method),
            day,
            null,
          );
        else
          await this.writeCompanyValuation(
            tx,
            String(row.to_method),
            day,
            null,
          );
        await inner('inventory_method_changes')
          .where({ id: row.id })
          .update({ applied_at: this.now() });
      });
    }
  }

  /** Changes the inventory accounting method of the company from the first day of a fiscal year. */
  async changeCompany(
    input: {
      readonly toMethod: string;
      readonly effectiveDate: string;
      readonly reason?: string | null;
    },
    actorId: string | null,
    receipt?: OperationReceipt,
  ): Promise<MethodChangeView> {
    return receipted(
      this.connection,
      receipt,
      'stock.companyMethodChange',
      input,
      async (tx) => {
        const knex = await tx.client<Knex>();
        const context = await readStockContext(tx);
        if (!(INVENTORY_METHODS as readonly string[]).includes(input.toMethod))
          throw stockError(
            'ACCOUNTING_STOCK_METHOD_CHANGE_INVALID',
            `${input.toMethod} is not an inventory accounting method.`,
            'toMethod',
          );
        const to = input.toMethod as InventoryMethod;
        const year = await this.fiscalYearOf(knex, input.effectiveDate);
        if (year.future)
          throw stockError(
            'ACCOUNTING_STOCK_METHOD_CHANGE_INVALID',
            'The inventory accounting method changes from a fiscal year that has begun: the postings of a day depend on it.',
            'effectiveDate',
            { day: input.effectiveDate },
          );
        const fiscalYear = year.id;
        if (to === context.company.inventoryMethod)
          throw stockError(
            'ACCOUNTING_STOCK_METHOD_CHANGE_INVALID',
            `The company keeps stock by ${to} already.`,
            'toMethod',
          );
        const used = await this.stockAfter(knex, input.effectiveDate);
        if (used)
          throw stockError(
            'ACCOUNTING_STOCK_METHOD_CHANGE_USED',
            `There are stock vouchers from ${input.effectiveDate} on other than the opening stock (${used.voucherType} ${used.voucherNo}).`,
            'effectiveDate',
            used,
          );
        // A method the circular does not allow under the new one (4.10) stops the change, naming the items.
        const stockItems = (await knex('items')
          .where('is_stock_item', true)
          .orderBy('id')
          .select('*')) as Record<string, unknown>[];
        const lost: { id: string; name: string | null; method: string }[] = [];
        for (const row of stockItems) {
          const method = methodOfItem(
            {
              id: String(row.id),
              valuationMethod: (row.valuation_method as string | null) ?? null,
            },
            context,
          );
          const kind = await kindOfItem(
            knex,
            String(row.id),
            { itemGroup: row.item_group },
            context.company.defaultInventoryAccount,
          );
          if (
            !allowedMethods(context.company.framework, kind, to).includes(
              method as never,
            )
          )
            lost.push({
              id: String(row.id),
              name: typeof row.name === 'string' ? row.name : null,
              method,
            });
        }
        if (lost.length)
          throw stockError(
            'ACCOUNTING_STOCK_METHOD_INVALID',
            `Keeping stock by ${to} does not allow the method of: ${lost
              .slice(0, 20)
              .map((row) => `${row.name ?? row.id} (${row.method})`)
              .join(', ')}. Change those items first.`,
            'toMethod',
            { items: lost.slice(0, 50) },
          );
        const now = this.now();
        await knex('companies')
          .where('id', 'main')
          .update({ inventory_accounting_method: to, updated_at: now });
        const id = randomUUID();
        await knex('inventory_method_changes').insert({
          id,
          scope: 'company',
          item_code: null,
          effective_date: input.effectiveDate,
          fiscal_year: fiscalYear,
          from_method: context.company.inventoryMethod,
          to_method: to,
          reason: input.reason ?? null,
          changed_by_id: actorId,
          created_at: now,
          applied_at: now,
        });
        await this.deps.audit()?.record(tx, {
          category: 'admin',
          action: 'accounting.stockInventoryMethodChange',
          objectType: 'accounting.inventoryMethod',
          objectId: 'main',
          objectLabel: to,
          changes: {
            fields: {
              inventoryAccountingMethod: {
                from: context.company.inventoryMethod,
                to,
              },
              effectiveDate: { from: null, to: input.effectiveDate },
            },
            details: { reason: input.reason ?? null, fiscalYear },
          },
        });
        return viewOf(
          (await knex('inventory_method_changes')
            .where({ id })
            .first()) as Record<string, unknown>,
        );
      },
    );
  }
}

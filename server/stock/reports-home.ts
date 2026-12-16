/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-base-to-string --
   Raw knex rows, narrowed where they are read (as in `panels.ts`). */
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { readStockContext } from './context.js';
import { accountDifferences } from './reports-books.js';
import {
  BINS,
  LEDGER,
  accountMap,
  daysBetween,
  dateOf,
  moneyOf,
  restrict,
  shiftDay,
  text,
  type Reach,
  type Row,
} from './reports-shared.js';

/**
 * The home of Kho (K3; docs/design/kho-ui.md, mục 5): the figures "Cần chú ý", "Mới cập nhật" and "Giá trị tồn kho" in ONE answer
 * (performance.md: a page asks once). A figure the caller may not read is left out of the answer, not zero. The line "dưới mức tồn tối
 * thiểu" is K5 and is not here.
 */

export interface HomeFlags {
  /** `stock.ledger` read: the value card and the figures read from the ledger. */
  readonly ledger: boolean;
  /** View of the stock entries and counts: the drafts, the transfers in transit and the recent list. */
  readonly vouchers: boolean;
  /** `stock.comparison` read: the gap with the general ledger. */
  readonly comparison: boolean;
}

export interface StockHome {
  readonly framework: string;
  readonly perpetual: boolean;
  readonly isNew: boolean;
  readonly attention: {
    readonly inTransit?: {
      readonly count: number;
      readonly oldestDays: number;
      /** What the transfers carry (the amount of their lines). */
      readonly value: number;
    };
    readonly unclosedMonth?: {
      readonly period: string;
      /** Items and ledger rows still on a provisional price. */
      readonly items: number;
      readonly rows: number;
    };
    readonly drafts?: {
      readonly count: number;
      readonly entries: number;
      readonly counts: number;
    };
    readonly glGap?: {
      readonly count: number;
      /** The sum of the differences' sizes, and the day the stock was read up to. */
      readonly amount: number;
      readonly upTo: string;
      readonly accounts: readonly {
        readonly number: string | null;
        readonly difference: number;
      }[];
    };
    readonly noOpening?: boolean;
    readonly noMethod?: boolean;
  };
  readonly recent?: readonly {
    readonly type: 'stockEntry' | 'stockReconciliation';
    readonly id: string;
    readonly number: string | null;
    readonly status: string;
    readonly purpose: string | null;
    readonly typeName: string | null;
    readonly warehouseName: string | null;
    readonly remark: string | null;
    readonly transitStatus: string | null;
    readonly updatedAt: string | null;
  }[];
  readonly value?: {
    readonly total: number;
    readonly items: number;
    readonly warehouses: number;
    readonly lastMonthEnd: string;
    readonly asOf: string;
    readonly lastMonthValue: number | null;
    /** The items still on a provisional price and the month whose close settles them. */
    readonly provisionalItems: number;
    readonly provisionalMonth: string | null;
    readonly groups: readonly {
      readonly name: string | null;
      readonly value: number;
      readonly accounts: readonly string[];
    }[];
  };
}

export async function stockHome(
  connection: DatabaseConnection,
  flags: HomeFlags,
  reach: Reach,
): Promise<StockHome> {
  const knex = await connection.client<Knex>();
  const context = await readStockContext(connection);
  const today = context.today;
  const attention: {
    -readonly [K in keyof StockHome['attention']]: StockHome['attention'][K];
  } = {};
  const ledgerRow = await knex<Row>(LEDGER).first('id');
  const hasLedger = Boolean(ledgerRow);
  const anyVoucher =
    Boolean(await knex<Row>('stock_entries').first('id')) ||
    Boolean(await knex<Row>('stock_reconciliations').first('id'));
  const isNew = !hasLedger && !anyVoucher;
  if (!hasLedger) attention.noOpening = true;
  if (!context.settings.valuationMethod && !context.company.valuationMethod)
    attention.noMethod = true;
  let recent: StockHome['recent'];
  if (flags.vouchers) {
    const transit: Row | undefined = await knex<Row>('stock_entries')
      .where('status', 'approved')
      .whereIn('transit_status', ['inTransit', 'partlyReceived'])
      .select(
        knex.raw('count(*) as count'),
        knex.raw('min(posting_date) as oldest'),
      )
      .first();
    const transitCount = Number(transit?.count ?? 0);
    if (transitCount > 0) {
      const carried: Row | undefined = await knex<Row>('stock_entry_items as l')
        .join('stock_entries as e', 'e.id', 'l.document_id')
        .where('e.status', 'approved')
        .whereIn('e.transit_status', ['inTransit', 'partlyReceived'])
        .select(knex.raw('coalesce(sum(l.amount), 0) as total'))
        .first();
      attention.inTransit = {
        value: moneyOf(carried?.total),
        count: transitCount,
        oldestDays: Math.max(
          0,
          daysBetween(dateOf(transit?.oldest) ?? today, today),
        ),
      };
    }
    const draftEntries = Number(
      (
        (await knex<Row>('stock_entries')
          .where('status', 'draft')
          .count({ n: '*' })
          .first()) as Row
      ).n ?? 0,
    );
    const draftCounts = Number(
      (
        (await knex<Row>('stock_reconciliations')
          .where('status', 'draft')
          .count({ n: '*' })
          .first()) as Row
      ).n ?? 0,
    );
    if (draftEntries + draftCounts > 0)
      attention.drafts = {
        count: draftEntries + draftCounts,
        entries: draftEntries,
        counts: draftCounts,
      };
    const entries: Row[] = await knex<Row>('stock_entries')
      .orderBy('updated_at', 'desc')
      .limit(5)
      .select(
        'id',
        'number',
        'status',
        'purpose',
        'updated_at',
        'stock_entry_type',
        'from_warehouse',
        'to_warehouse',
        'remarks',
        'transit_status',
      );
    const counts: Row[] = await knex<Row>('stock_reconciliations')
      .orderBy('updated_at', 'desc')
      .limit(5)
      .select(
        'id',
        'number',
        'status',
        'purpose',
        'updated_at',
        'set_warehouse',
        'remarks',
      );
    const merged: (Row & { type: 'stockEntry' | 'stockReconciliation' })[] = [
      ...entries.map((row) => ({ ...row, type: 'stockEntry' as const })),
      ...counts.map((row) => ({
        ...row,
        type: 'stockReconciliation' as const,
      })),
    ];
    const shown = merged
      .sort((a, b) =>
        String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')),
      )
      .slice(0, 5);
    const typeIds = [
      ...new Set(
        shown
          .map((row) => text(row.stock_entry_type))
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const typeNames = new Map<string, string | null>(
      (typeIds.length
        ? ((await knex<Row>('stock_entry_types')
            .whereIn('id', typeIds)
            .select('id', 'name')))
        : []
      ).map((row) => [String(row.id), text(row.name)]),
    );
    const warehouseIds = [
      ...new Set(
        shown
          .flatMap((row) => [
            text(row.to_warehouse) ?? text(row.from_warehouse),
            text(row.set_warehouse),
          ])
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const warehouseNames = new Map<string, string | null>(
      (warehouseIds.length
        ? ((await knex<Row>('warehouses')
            .whereIn('id', warehouseIds)
            .select('id', 'name')))
        : []
      ).map((row) => [String(row.id), text(row.name)]),
    );
    recent = shown
      .sort((a, b) =>
        String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')),
      )
      .slice(0, 5)
      .map((row) => ({
        type: row.type,
        id: String(row.id),
        number: text(row.number),
        status: String(row.status),
        purpose: text(row.purpose),
        typeName: text(row.stock_entry_type)
          ? (typeNames.get(String(row.stock_entry_type)) ?? null)
          : null,
        warehouseName:
          warehouseNames.get(
            text(row.to_warehouse) ??
              text(row.from_warehouse) ??
              text(row.set_warehouse) ??
              '',
          ) ?? null,
        remark: text(row.remarks),
        transitStatus: text(row.transit_status),
        updatedAt: row.updated_at
          ? new Date(row.updated_at as string).toISOString()
          : null,
      }));
  }
  let value: StockHome['value'];
  if (flags.ledger) {
    const month = today.slice(0, 7);
    const previousEnd = shiftDay(`${month}-01`, -1);
    // The oldest provisional row: its month, once it is over, is a month whose price is not settled.
    const oldest = await restrict(knex<Row>(LEDGER), reach)
      .where({ is_provisional_rate: true, is_cancelled: false })
      .select(
        knex.raw('min(posting_date) as day'),
        knex.raw('count(*) as rows'),
        knex.raw('count(distinct item_code) as items'),
      )
      .first();
    const day = dateOf(oldest?.day);
    if (day && day.slice(0, 7) < month)
      attention.unclosedMonth = {
        period: day.slice(0, 7),
        items: Number(oldest?.items ?? 0),
        rows: Number(oldest?.rows ?? 0),
      };
    const bins: Row[] = await restrict(knex(`${BINS} as b`), reach, 'b')
      .join('items as i', 'i.id', 'b.item_code')
      .groupBy(
        ...(context.company.itemWiseAccounts
          ? ['i.item_group', 'b.warehouse', 'b.item_code']
          : ['i.item_group', 'b.warehouse']),
      )
      .select(
        'i.item_group as item_group',
        'b.warehouse as warehouse',
        context.company.itemWiseAccounts
          ? knex.raw('b.item_code as item_code')
          : knex.raw("'' as item_code"),
        knex.raw('coalesce(sum(b.stock_value), 0) as value'),
        knex.raw('count(*) as pairs'),
      );
    const groupNames = new Map<string, string | null>(
      (await knex<Row>('item_groups').select('id', 'name')).map((row) => [
        String(row.id),
        text(row.name),
      ]),
    );
    const accounts = await accountMap(knex, context);
    const grouped = new Map<
      string,
      { name: string | null; value: number; accounts: Set<string> }
    >();
    for (const row of bins) {
      const key = String(row.item_group ?? '');
      const entry = grouped.get(key) ?? {
        name: groupNames.get(key) ?? null,
        value: 0,
        accounts: new Set<string>(),
      };
      entry.value += moneyOf(row.value);
      const account = accounts.of(
        String(row.item_code ?? ''),
        String(row.warehouse),
      );
      if (account?.number) entry.accounts.add(account.number);
      grouped.set(key, entry);
    }
    const distinct = await restrict(knex<Row>(BINS), reach)
      .where((builder) => {
        builder.where('actual_qty', '!=', 0).orWhere('stock_value', '!=', 0);
      })
      .select(
        knex.raw('count(distinct item_code) as items'),
        knex.raw('count(distinct warehouse) as warehouses'),
        knex.raw('coalesce(sum(stock_value), 0) as total'),
      )
      .first();
    const last = await restrict(knex<Row>(LEDGER), reach)
      .where('is_cancelled', false)
      .where('posting_date', '<=', previousEnd)
      .select(knex.raw('coalesce(sum(stock_value_difference), 0) as total'))
      .first();
    value = {
      total: moneyOf(distinct.total),
      items: Number(distinct.items ?? 0),
      warehouses: Number(distinct.warehouses ?? 0),
      lastMonthEnd: previousEnd,
      asOf: today,
      lastMonthValue: hasLedger ? moneyOf(last.total) : null,
      provisionalItems: Number(oldest?.items ?? 0),
      provisionalMonth: day ? day.slice(0, 7) : null,
      groups: [...grouped.values()]
        .filter((entry) => entry.value !== 0)
        .sort((a, b) => b.value - a.value)
        .map((entry) => ({
          name: entry.name,
          value: moneyOf(entry.value),
          accounts: [...entry.accounts].sort(),
        })),
    };
  }
  if (flags.comparison && context.company.perpetual && hasLedger) {
    const differences = (
      await accountDifferences(
        knex,
        context,
        await accountMap(knex, context),
        today,
        reach,
      )
    ).filter((entry) => Math.abs(entry.difference) > 0.1);
    if (differences.length)
      attention.glGap = {
        count: differences.length,
        amount: moneyOf(
          differences.reduce(
            (sum, entry) => sum + Math.abs(entry.difference),
            0,
          ),
        ),
        upTo: today,
        accounts: differences.map((entry) => ({
          number: entry.account.number,
          difference: entry.difference,
        })),
      };
  }
  return {
    framework: context.company.framework,
    perpetual: context.company.perpetual,
    isNew,
    attention,
    ...(recent ? { recent } : {}),
    ...(value ? { value } : {}),
  };
}

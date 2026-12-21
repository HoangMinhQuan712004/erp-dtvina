/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- raw knex rows, narrowed by numberOf() and text() */
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { readStockContext } from '../stock/context.js';
import { gather, readHead, type Head } from './costing.js';
import { numberOf, roundTo, text, type Row } from './material-common.js';

/**
 * The two books of the cost of production of a period, read from a costing (docs/design/san-xuat-fields/dot-6-gia-thanh-ky.md, "Sổ"):
 *
 * - the cost card, one for each product: "Thẻ tính giá thành sản phẩm, dịch vụ" (S37-DN of Thông tư 99, S18-DNN of Thông tư 133), the four
 *   rows of the form (work in progress at the start, cost of the period, cost of the products, work in progress at the end) in the columns
 *   Tổng số tiền, Nguyên liệu vật liệu, Nhân công, Sản xuất chung. Row 3 is row 1 + row 2 - row 4, as the form says, so it is worked out
 *   here from the other three;
 * - the cost ledger, one for each account: "Sổ chi phí sản xuất, kinh doanh" (S36-DN, S17-DNN), the entries of the account in the period
 *   with the opening balance, the totals and the closing balance, the debit split into the columns "Chia ra".
 */

export type CostFramework = 'tt99' | 'tt133';

export interface CardRow {
  readonly total: number;
  readonly material: number;
  readonly labor: number;
  readonly overhead: number;
}

export interface CostCard {
  readonly itemId: string | null;
  readonly itemName: string;
  readonly orders: readonly { readonly id: string; readonly number: string }[];
  /** What the entries of the period put into stock. */
  readonly completedQty: number;
  readonly opening: CardRow;
  readonly incurred: CardRow;
  readonly cost: CardRow;
  readonly ending: CardRow;
}

export interface LedgerColumn {
  readonly key: string;
  readonly label: string;
}

export interface LedgerLine {
  readonly postingDate: string;
  readonly voucherType: string;
  readonly voucherNo: string;
  readonly voucherNumber: string;
  readonly voucherDate: string;
  readonly remarks: string;
  /** The numbers of the accounts against it. */
  readonly contra: string;
  readonly debit: number;
  readonly credit: number;
  /** The debit in the columns of the form: `columns[n].key` to its share. */
  readonly parts: Readonly<Record<string, number>>;
}

export interface CostLedger {
  readonly framework: CostFramework;
  readonly account: string;
  readonly accountName: string;
  readonly from: string;
  readonly to: string;
  readonly costCenterName: string | null;
  readonly columns: readonly LedgerColumn[];
  readonly opening: number;
  readonly lines: readonly LedgerLine[];
  readonly debit: number;
  readonly credit: number;
  readonly closing: number;
  /** The credit by account against it ("Ghi Có TK ..."). */
  readonly credits: readonly { readonly account: string; readonly amount: number }[];
  /** The debit of the period by column. */
  readonly columnTotals: Readonly<Record<string, number>>;
}

export interface CostBooks {
  readonly framework: CostFramework;
  readonly from: string;
  readonly to: string;
  readonly costCenterName: string | null;
  readonly cards: readonly CostCard[];
  /** The use of the workstations behind the overhead the costing takes in: null when no workstation has a normal capacity. */
  readonly capacity: { readonly hours: number; readonly normalHours: number } | null;
  /** The accounts that have a ledger for this costing, in the order of the form. */
  readonly accounts: readonly { readonly number: string; readonly name: string }[];
}

const MAX_COLUMNS = 7;

const row = (material: number, labor: number, overhead: number): CardRow => ({
  total: roundTo(material + labor + overhead, 9),
  material,
  labor,
  overhead,
});

async function frameworkOf(tx: DatabaseConnection): Promise<CostFramework> {
  const stock = await readStockContext(tx);
  return stock.company.framework === 'tt99' ? 'tt99' : 'tt133';
}

/** The accounts the ledger is kept for: the costs and 154 under Thông tư 99, 154 under Thông tư 133 (the form's own list). */
const LEDGER_PREFIXES: Readonly<Record<CostFramework, readonly string[]>> = {
  tt99: ['621', '622', '627', '154'],
  tt133: ['154'],
};

/** What a ledger line says when its entry carries no words of its own (the printed book is Vietnamese only, as the forms are). */
const VOUCHER_TEXT: Readonly<Record<string, string>> = {
  manufactureEntry: 'Nhập thành phẩm',
  manufactureTransfer: 'Xuất nguyên liệu',
  manufactureConsumption: 'Tiêu hao nguyên liệu',
  productionCosting: 'Giá thành kỳ',
  jobCard: 'Phiếu công đoạn',
  stockEntry: 'Phiếu kho',
  journalEntry: 'Bút toán',
  deliveryNote: 'Phiếu giao hàng',
  purchaseReceipt: 'Phiếu nhập mua',
  purchaseInvoice: 'Hoá đơn mua',
};

async function costCenterName(knex: Knex, id: string | null): Promise<string | null> {
  if (!id) return null;
  const found = (await knex('cost_centers').where({ id }).first('name'));
  return text(found?.name);
}

export async function costBooks(
  tx: DatabaseConnection,
  costingId: string,
): Promise<CostBooks> {
  const knex = await tx.client<Knex>();
  const head = await readHead(tx, costingId);
  const framework = await frameworkOf(tx);
  const lines = (await knex('production_costing_lines')
    .where('document_id', head.id)
    .orderBy('sort')) as Row[];
  const orderIds = [...new Set(lines.map((line) => String(line.work_order_id)))];
  const numbers = new Map<string, string>();
  const items = new Map<string, string>();
  if (orderIds.length)
    for (const order of (await knex('work_orders')
      .whereIn('id', orderIds)
      .select('id', 'number')))
      numbers.set(String(order.id), text(order.number) ?? String(order.id));
  const itemIds = [
    ...new Set(lines.map((line) => text(line.item_id)).filter((id) => !!id)),
  ] as string[];
  if (itemIds.length)
    for (const item of (await knex('items')
      .whereIn('id', itemIds)
      .select('id', 'name')))
      items.set(String(item.id), text(item.name) ?? String(item.id));

  const cards = new Map<string, CostCard>();
  const add = (a: CardRow, b: CardRow): CardRow =>
    row(
      a.material + b.material,
      a.labor + b.labor,
      a.overhead + b.overhead,
    );
  for (const line of lines) {
    const itemId = text(line.item_id);
    const key = itemId ?? `order:${String(line.work_order_id)}`;
    const opening = row(
      numberOf(line.opening_wip_material),
      numberOf(line.opening_wip_labor),
      numberOf(line.opening_wip_overhead),
    );
    // What was charged to the order: what the cost card calls "phát sinh trong kỳ", before the fixed overhead the low use of the workstations
    // keeps out of the cost (it is already out of `overhead_cost`).
    const incurred = row(
      numberOf(line.direct_material_cost),
      numberOf(line.direct_labor_cost),
      numberOf(line.overhead_cost),
    );
    const ending = row(
      numberOf(line.ending_wip_material),
      numberOf(line.ending_wip_labor),
      numberOf(line.ending_wip_overhead),
    );
    const before = cards.get(key);
    const orders = [
      ...(before?.orders ?? []),
      {
        id: String(line.work_order_id),
        number: numbers.get(String(line.work_order_id)) ?? String(line.work_order_id),
      },
    ];
    const openingAll = before ? add(before.opening, opening) : opening;
    const incurredAll = before ? add(before.incurred, incurred) : incurred;
    const endingAll = before ? add(before.ending, ending) : ending;
    cards.set(key, {
      itemId,
      itemName: itemId ? (items.get(itemId) ?? itemId) : '',
      orders,
      completedQty: roundTo(
        (before?.completedQty ?? 0) + numberOf(line.completed_qty),
        9,
      ),
      opening: openingAll,
      incurred: incurredAll,
      // Row 3 of the form: row 1 + row 2 - row 4.
      cost: row(
        openingAll.material + incurredAll.material - endingAll.material,
        openingAll.labor + incurredAll.labor - endingAll.labor,
        openingAll.overhead + incurredAll.overhead - endingAll.overhead,
      ),
      ending: endingAll,
    });
  }

  const accounts: { number: string; name: string }[] = [];
  for (const prefix of LEDGER_PREFIXES[framework]) {
    const found = (await knex('accounts')
      .where('account_number', prefix)
      .first('name'));
    accounts.push({ number: prefix, name: text(found?.name) ?? prefix });
  }
  return {
    framework,
    from: head.from,
    to: head.to,
    costCenterName: await costCenterName(knex, head.costCenter),
    cards: [...cards.values()],
    capacity: (await gather(tx, head)).capacity,
    accounts,
  };
}

/** The numbers of the accounts a ledger line is against: the ids `posting.ts` wrote in `against`, as the chart's numbers. */
function contraOf(
  against: string | null,
  numbers: ReadonlyMap<string, string>,
): string {
  if (!against) return '';
  const found = against
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => numbers.get(part) ?? part);
  return [...new Set(found)].join(', ');
}

export async function costLedger(
  tx: DatabaseConnection,
  costingId: string,
  prefix: string,
): Promise<CostLedger> {
  const knex = await tx.client<Knex>();
  const head: Head = await readHead(tx, costingId);
  const framework = await frameworkOf(tx);
  if (!LEDGER_PREFIXES[framework].includes(prefix))
    throw new Error(`No cost ledger for account ${prefix}.`);
  const accounts = (await knex('accounts')
    .where('account_number', 'like', `${prefix}%`)
    .select('id', 'account_number', 'name', 'is_group'));
  const numbers = new Map(
    (
      (await knex('accounts').select('id', 'account_number'))
    ).map((one) => [String(one.id), String(one.account_number)]),
  );
  const ids = accounts.map((one) => String(one.id));
  const own = accounts.find((one) => String(one.account_number) === prefix);
  const detail = accounts
    .filter((one) => !one.is_group && String(one.account_number) !== prefix)
    .sort((a, b) => String(a.account_number).localeCompare(String(b.account_number)));

  const scope = (query: Knex.QueryBuilder): Knex.QueryBuilder => {
    query.whereIn('account', ids).where({ is_cancelled: false });
    if (head.costCenter) query.where('cost_center', head.costCenter);
    return query;
  };
  const before = (await scope(knex('gl_entries'))
    .where('posting_date', '<', head.from)
    .sum({ debit: 'debit', credit: 'credit' })
    .first()) as Row | undefined;
  const opening = roundTo(numberOf(before?.debit) - numberOf(before?.credit), 9);
  const entries: Row[] = (await scope(knex('gl_entries'))
    .whereBetween('posting_date', [head.from, head.to])
    .orderBy([
      { column: 'posting_date' },
      { column: 'voucher_type' },
      { column: 'voucher_no' },
    ])
    .select(
      'account',
      'posting_date',
      'voucher_type',
      'voucher_no',
      'voucher_number',
      'remarks',
      'against',
      'debit',
      'credit',
    ));

  // The columns of "Chia ra": the detail accounts of the account when two or more of them took a debit in the period, else the accounts the
  // debits are against (154 takes 621, 622 and 627). What fits no column goes to the last one.
  const debitOnDetail = new Set(
    entries
      .filter((one) => numberOf(one.debit) > 0)
      .map((one) => String(one.account)),
  );
  const splitByDetail =
    detail.filter((one) => debitOnDetail.has(String(one.id))).length >= 2;
  const contraNumbers = new Set<string>();
  for (const one of entries)
    if (numberOf(one.debit) > 0)
      for (const number of contraOf(text(one.against), numbers).split(', '))
        if (number) contraNumbers.add(number);
  const columnKeys: LedgerColumn[] = splitByDetail
    ? detail
        .filter((one) => debitOnDetail.has(String(one.id)))
        .slice(0, MAX_COLUMNS)
        .map((one) => ({
          key: String(one.id),
          label: `${String(one.account_number)} ${text(one.name) ?? ''}`.trim(),
        }))
    : [...contraNumbers].sort().slice(0, MAX_COLUMNS).map((number) => ({
        key: number,
        label: number,
      }));
  const columnOf = (one: Row): string | null => {
    if (!columnKeys.length) return null;
    const wanted = splitByDetail
      ? String(one.account)
      : (contraOf(text(one.against), numbers).split(', ')[0] ?? '');
    return (
      columnKeys.find((column) => column.key === wanted)?.key ??
      columnKeys[columnKeys.length - 1].key
    );
  };

  const lines: LedgerLine[] = entries.map((one) => {
    const debit = numberOf(one.debit);
    const column = debit > 0 ? columnOf(one) : null;
    return {
      postingDate: String(one.posting_date).slice(0, 10),
      voucherType: String(one.voucher_type),
      voucherNo: String(one.voucher_no),
      voucherNumber: text(one.voucher_number) ?? String(one.voucher_no),
      voucherDate: String(one.posting_date).slice(0, 10),
      remarks: text(one.remarks) ?? VOUCHER_TEXT[text(one.voucher_type) ?? ''] ?? text(one.voucher_type) ?? '',
      contra: contraOf(text(one.against), numbers),
      debit,
      credit: numberOf(one.credit),
      parts: column ? { [column]: debit } : {},
    };
  });
  const debit = roundTo(lines.reduce((all, one) => all + one.debit, 0), 9);
  const credit = roundTo(lines.reduce((all, one) => all + one.credit, 0), 9);
  const credits = new Map<string, number>();
  for (const one of lines)
    if (one.credit > 0)
      credits.set(one.contra, (credits.get(one.contra) ?? 0) + one.credit);
  const columnTotals: Record<string, number> = {};
  for (const one of lines)
    for (const [key, value] of Object.entries(one.parts))
      columnTotals[key] = roundTo((columnTotals[key] ?? 0) + value, 9);
  return {
    framework,
    account: prefix,
    accountName: text(own?.name) ?? prefix,
    from: head.from,
    to: head.to,
    costCenterName: await costCenterName(knex, head.costCenter),
    columns: columnKeys,
    opening,
    lines,
    debit,
    credit,
    closing: roundTo(opening + debit - credit, 9),
    credits: [...credits.entries()].map(([account, amount]) => ({
      account,
      amount: roundTo(amount, 9),
    })),
    columnTotals,
  };
}


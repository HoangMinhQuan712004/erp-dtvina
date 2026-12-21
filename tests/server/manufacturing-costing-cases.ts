import type { Application } from '@nocobase/app-server/application';
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import type { PostingBuildContext } from '../../server/accounting/posting-types.js';
import {
  buildCostingLines,
  confirmCosting,
  runCosting,
  type CostedLine,
} from '../../server/manufacturing/costing.js';
import { defaultEntryRows } from '../../server/manufacturing/finished-goods.js';
import {
  buildStockGl,
  useStockGlComposer as registerComposer,
} from '../../server/stock/gl.js';
import { stockLedgerServiceToken } from '../../server/stock/ledger.js';
import {
  MANUFACTURE_CONSUMPTION,
  consumptionVoucher,
} from '../../server/manufacturing/consumption.js';
import { MANUFACTURE_ENTRY } from '../../server/manufacturing/finished-goods.js';
import { MANUFACTURE_TRANSFER } from '../../server/manufacturing/material-issue.js';
import {
  entryComposer,
  issueToCostComposer,
  transferComposer,
} from '../../server/manufacturing/material-register.js';
import { connectionOf, create } from './accounting-fx-world.js';
import {
  ID,
  TYPE_OF,
  approvePaper,
  insert,
  paper,
  shop,
  today,
  transferRows,
  type Shop,
  type World,
} from './manufacturing-material-world.js';

void consumptionVoucher;

/** The composers of the three papers; a test that does not boot the application's own registration names them itself. */
let joined = false;
export function joinComposers(): void {
  if (joined) return;
  joined = true;
  registerComposer(MANUFACTURE_TRANSFER, transferComposer());
  registerComposer(MANUFACTURE_CONSUMPTION, issueToCostComposer());
  registerComposer(MANUFACTURE_ENTRY, entryComposer());
}

/** Each scenario has its own day, after the day the stock comes in, so the periods of the scenarios never meet. */
let counter = 0;
export function nextDay(): string {
  counter += 1;
  const day = new Date(`${today}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + counter);
  return day.toISOString().slice(0, 10);
}

const names = async (app: Application) => {
  const knex = await connectionOf(app).client<Knex>();
  const rows = (await knex('accounts').select(
    'id',
    'account_number',
    'is_group',
  )) as { id: string; account_number: string; is_group: boolean }[];
  return rows;
};

/** The id of the one detail account of a number (or the first detail account starting with it). */
export async function leaf(app: Application, prefix: string): Promise<string> {
  const rows = (await names(app)).filter(
    (row) => !row.is_group && row.account_number.startsWith(prefix),
  );
  expect(rows.length, `account ${prefix} of the chart`).toBeGreaterThan(0);
  return rows.sort((a, b) =>
    a.account_number.localeCompare(b.account_number),
  )[0]!.id;
}

/** The lines of a list of entries as "Nợ 154 1000" / "Có 621 1000", the same account merged, sorted. */
export async function textOf(
  app: Application,
  lines: readonly { account: string; debit?: number; credit?: number }[],
): Promise<string[]> {
  const number = new Map(
    (await names(app)).map((row) => [row.id, row.account_number]),
  );
  const sums = new Map<string, number>();
  for (const line of lines) {
    const side = line.debit ? 'Nợ' : 'Có';
    const key = `${side} ${number.get(line.account)}`;
    sums.set(key, (sums.get(key) ?? 0) + (line.debit || line.credit || 0));
  }
  return [...sums].map(([key, amount]) => `${key} ${amount}`).sort();
}

export interface Scene {
  readonly app: Application;
  readonly world: World;
  readonly framework: 'tt99' | 'tt133';
}

/** A work order for 20 finished goods on 152/155 whose bill (10 per 2 and 3 of the materials, each 1,000) has a loss norm of `lossPercentage`. */
export async function order(
  scene: Scene,
  lossPercentage: number,
): Promise<Shop> {
  joinComposers();
  const stock152 = await leaf(scene.app, '152');
  const s = await shop(scene.app, scene.world, {
    extra: 25,
    accounts: {
      source: stock152,
      wip: stock152,
      fg: await leaf(scene.app, '155'),
    },
  });
  await connectionOf(scene.app).transaction(async (tx) => {
    const head = await tx.query
      .selectFrom('workOrders')
      .select(['bomId'])
      .where('id', '=', s.order)
      .executeTakeFirst<{ bomId: string }>();
    await tx.query
      .updateTable('boms')
      .set({ processLossPercentage: lossPercentage })
      .where('id', '=', head!.bomId)
      .execute();
  });
  // The material is in the workshop: 4 and 6 (the bill for 20), the order's whole need.
  await approvePaper(
    scene.app,
    'transfer',
    await paper(
      scene.app,
      'transfer',
      { workOrderId: s.order },
      transferRows(s, [4, 6]),
    ),
  );
  return s;
}

/** Writes the entries of a posted paper into the books, as the posting path would (what `buildStockGl` gives). */
export async function bookPaper(
  app: Application,
  type: string,
  id: string,
  day: string,
): Promise<void> {
  const lines = await connectionOf(app).transaction((tx) =>
    buildStockGl(tx, { type, id }),
  );
  await connectionOf(app).transaction(async (tx) => {
    let sort = 0;
    for (const line of lines)
      await insert(tx, 'glEntries', {
        postingDate: day,
        account: line.account,
        debit: line.debit ?? 0,
        credit: line.credit ?? 0,
        voucherType: type,
        voucherNo: id,
        voucherDetailNo: line.voucherDetailNo ?? null,
        isCancelled: false,
        sort: sort++,
        createdAt: new Date(),
      });
  });
}

/** An entry of finished goods on `day`: `made` of them, `loss` of those lost; its books written. Returns the paper's id. */
export async function entry(
  scene: Scene,
  s: Shop,
  day: string,
  made: number,
  loss: number,
  book = true,
): Promise<string> {
  const id = await paper(
    scene.app,
    'entry',
    {
      workOrderId: s.order,
      itemId: s.item,
      fromWarehouseId: s.wip,
      toWarehouseId: s.fg,
      fgCompletedQty: made,
      processLossQty: loss,
      postingDate: day,
    },
    await connectionOf(scene.app).transaction((tx) =>
      defaultEntryRows(tx, s.order, made),
    ),
  );
  await approvePaper(scene.app, 'entry', id);
  // A company that counts stock at the end of the period writes no entry for the paper.
  if (book) await bookPaper(scene.app, TYPE_OF.entry, id, day);
  return id;
}

/** A journal of the books: `amount` debited to `account` (the other side is a payable account). */
export async function journal(
  scene: Scene,
  day: string,
  account: string,
  amount: number,
): Promise<void> {
  const other = await leaf(scene.app, '334');
  await connectionOf(scene.app).transaction(async (tx) => {
    const voucherNo = ID();
    for (const [at, line] of [
      { account, debit: amount, credit: 0 },
      { account: other, debit: 0, credit: amount },
    ].entries())
      await insert(tx, 'glEntries', {
        postingDate: day,
        ...line,
        voucherType: 'journalEntry',
        voucherNo,
        isCancelled: false,
        sort: at,
        createdAt: new Date(),
      });
  });
}

/** An approved job card of `minutes` on the order, the hours that labour and overhead are shared by. */
export async function card(
  scene: Scene,
  s: Shop,
  day: string,
  minutes: number,
  workstationId: string | null = null,
): Promise<void> {
  await connectionOf(scene.app).transaction((tx) =>
    insert(tx, 'jobCards', {
      workstationId,
      status: 'approved',
      postingDate: day,
      workOrderId: s.order,
      totalTimeInMins: minutes,
      createdAt: new Date(),
      updatedAt: new Date(),
    }),
  );
}

/** A draft costing of a period; the lines are the run's. */
export async function costing(
  scene: Scene,
  from: string,
  to: string,
): Promise<string> {
  return connectionOf(scene.app).transaction((tx) =>
    insert(tx, 'productionCostings', {
      status: 'draft',
      periodFrom: from,
      periodTo: to,
      postingDate: to,
      createdAt: new Date(),
      updatedAt: new Date(),
    }),
  );
}

export const run = (scene: Scene, id: string): Promise<CostedLine[]> =>
  connectionOf(scene.app).transaction((tx) => runCosting(tx, id));

/** The approval: the status, then what the step does (`confirmCosting`); returns the entries the books get, as text. */
export async function approve(scene: Scene, id: string): Promise<string[]> {
  const connection = connectionOf(scene.app);
  const deps = {
    stock: () => scene.app.container.resolve(stockLedgerServiceToken),
  };
  await connection.transaction(async (tx) => {
    await tx.query
      .updateTable('productionCostings')
      .set({ status: 'approved' })
      .where('id', '=', id)
      .execute();
    await confirmCosting(tx, deps, id, null);
  });
  return linesOf(scene, id);
}

/** The entries a costing builds, from what its approval kept. */
export async function linesOf(scene: Scene, id: string): Promise<string[]> {
  const lines = await connectionOf(scene.app).transaction(
    (tx: DatabaseConnection) =>
      buildCostingLines({
        connection: tx,
        type: 'productionCosting',
        record: { id },
        lines: {},
      } as unknown as PostingBuildContext),
  );
  return textOf(scene.app, lines as never);
}

/** The step that cancels an approved costing: the entries are given back and the stock rows too. */
export async function cancel(scene: Scene, id: string): Promise<void> {
  await connectionOf(scene.app).transaction(async (tx) => {
    await tx.query
      .updateTable('productionCostings')
      .set({ status: 'cancelled' })
      .where('id', '=', id)
      .execute();
    await scene.app.container
      .resolve(stockLedgerServiceToken)
      .cancel(tx, { voucherType: 'productionCosting', voucherId: id });
  });
}

/** The value and quantity the finished-goods warehouse holds of the item. */
export async function bin(
  scene: Scene,
  s: Shop,
): Promise<{ qty: number; value: number }> {
  const knex = await connectionOf(scene.app).client<Knex>();
  const row = await knex('stock_bins')
    .where({ item_code: s.item, warehouse: s.fg })
    .first('actual_qty', 'stock_value');
  return {
    qty: Number(row?.actual_qty ?? 0),
    value: Number(row?.stock_value ?? 0),
  };
}

export const lineOf = (lines: readonly CostedLine[], s: Shop): CostedLine => {
  const found = lines.find((line) => line.orderId === s.order);
  expect(found, 'a line for the order').toBeDefined();
  return found!;
};

/** The number of an account of the chart, for the text of an expected entry. */
export async function numberOfAccount(
  app: Application,
  id: string,
): Promise<string> {
  return (await names(app)).find((row) => row.id === id)!.account_number;
}

/** Runs `body` with the company counting stock at the end of the period (kiểm kê định kỳ), and puts the method back. */
export async function periodic<T>(
  scene: Scene,
  body: () => Promise<T>,
): Promise<T> {
  const knex = await connectionOf(scene.app).client<Knex>();
  const was = (await knex('companies')
    .where({ id: 'main' })
    .first('inventory_accounting_method')) as
    { inventory_accounting_method: string | null } | undefined;
  await knex('companies')
    .where({ id: 'main' })
    .update({ inventory_accounting_method: 'periodic' });
  try {
    return await body();
  } finally {
    await knex('companies')
      .where({ id: 'main' })
      .update({
        inventory_accounting_method: was?.inventory_accounting_method ?? null,
      });
  }
}

/** A book entry of the closing voucher or a journal: `amount` debited to the account and credited to another, on a voucher of `type`. */
export async function booked(
  scene: Scene,
  type: string,
  day: string,
  account: string,
  amount: number,
): Promise<void> {
  const other = await leaf(scene.app, '334');
  await connectionOf(scene.app).transaction(async (tx) => {
    const voucherNo = ID();
    for (const [at, line] of [
      { account, debit: amount, credit: 0 },
      { account: other, debit: 0, credit: amount },
    ].entries())
      await insert(tx, 'glEntries', {
        postingDate: day,
        ...line,
        voucherType: type,
        voucherNo,
        isCancelled: false,
        sort: at,
        createdAt: new Date(),
      });
  });
}

/** The net of an account (debit less credit) over every entry of the books of a voucher type, and the entries a costing builds. */
export async function netOn(
  scene: Scene,
  number: string,
  lines: readonly string[],
  types: readonly string[],
  day: string,
): Promise<number> {
  const account = await leaf(scene.app, number);
  const knex = await connectionOf(scene.app).client<Knex>();
  const rows = (await knex('gl_entries')
    .where({ account, is_cancelled: false, posting_date: day })
    .whereIn('voucher_type', [...types])
    .select('debit', 'credit')) as { debit: number; credit: number }[];
  const own = rows.reduce(
    (all, row) => all + Number(row.debit) - Number(row.credit),
    0,
  );
  const sum = (side: string) =>
    lines
      .filter((one) => one.startsWith(`${side} ${number} `))
      .reduce((all, one) => all + Number(one.split(' ')[2]), 0);
  return own + sum('Nợ') - sum('Có');
}

/** A workstation with a normal capacity of `hours` a month, and what puts it away again. */
export async function station(
  scene: Scene,
  hours: number,
): Promise<{ id: string; clear: () => Promise<void> }> {
  const id = await create(scene.world.admin, 'workstation', {
    name: `Tram ${ID().slice(0, 6)}`,
    normalCapacityHours: hours,
  });
  const knex = await connectionOf(scene.app).client<Knex>();
  return {
    id,
    clear: async () => {
      await knex('workstations')
        .where({ id })
        .update({ normal_capacity_hours: null });
    },
  };
}

/** Marks an account or a cost centre as fixed overhead; the way back deletes the mark. */
export async function markFixed(
  scene: Scene,
  kind: 'account' | 'costCenter',
  targetId: string,
): Promise<() => Promise<void>> {
  const knex = await connectionOf(scene.app).client<Knex>();
  const id = ID();
  await knex('manufacturing_fixed_overheads').insert({
    id,
    kind,
    target_id: targetId,
    created_at: new Date(),
  });
  return async () => {
    await knex('manufacturing_fixed_overheads').where({ id }).delete();
  };
}

export const daysInMonth = (day: string): number =>
  new Date(
    Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 0),
  ).getUTCDate();

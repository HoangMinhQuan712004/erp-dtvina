import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';

import { defaultEntryRows } from '../../server/manufacturing/finished-goods.js';
import { buildStockGl } from '../../server/stock/gl.js';
import { connectionOf } from './accounting-fx-world.js';
import { joinComposers } from './manufacturing-material-gl-cases.js';
import {
  approvePaper,
  insert,
  paper,
  shop,
  transferRows,
  type Shop,
} from './manufacturing-material-world.js';
import type { World } from './purchasing-cases.js';

/** The operating cost of an entry of finished goods, shared by `manufacturing-operating-cost-gl-*.test.ts`. */
async function accountIds(app: Application, numbers: readonly string[]) {
  const knex = await connectionOf(app).client<Knex>();
  const ids = new Map<string, string>();
  for (const number of numbers) {
    const row = await knex('accounts')
      .where({ account_number: number, is_group: false })
      .first('id');
    if (row) ids.set(number, String(row.id));
  }
  return ids;
}

/** An order for 20 with 4 000 of operating cost and an entry of 10 of them: its materials are 2 and 3 at 1,000, so 5,000. */
export async function entryWithCost(app: Application, w: World) {
  joinComposers();
  const ids = await accountIds(app, ['152', '155']);
  const stock152 = ids.get('152')!;
  const s: Shop = await shop(app, w, {
    extra: 25,
    accounts: { source: stock152, wip: stock152, fg: ids.get('155')! },
  });
  await approvePaper(
    app,
    'transfer',
    await paper(
      app,
      'transfer',
      { workOrderId: s.order },
      transferRows(s, [4, 6]),
    ),
  );
  await connectionOf(app)
    .query.updateTable('workOrders')
    .set({ totalOperatingCost: 4000 })
    .where('id', '=', s.order)
    .execute();
  const rows = await connectionOf(app).transaction((tx) =>
    defaultEntryRows(tx, s.order, 10),
  );
  const id = await paper(
    app,
    'entry',
    {
      workOrderId: s.order,
      itemId: s.item,
      fromWarehouseId: s.wip,
      toWarehouseId: s.fg,
      fgCompletedQty: 10,
      processLossQty: 0,
    },
    rows,
  );
  // A cost typed on the entry, with no expense account of its own.
  await connectionOf(app).transaction((tx) =>
    insert(tx, 'manufactureEntryCosts', { documentId: id, sort: 1, amount: 500 }),
  );
  return { s, id };
}

export const glOf = async (app: Application, id: string) => {
  const knex = await connectionOf(app).client<Knex>();
  const names = new Map(
    (
      (await knex('accounts').select('id', 'account_number')) as {
        id: string;
        account_number: string;
      }[]
    ).map((row) => [String(row.id), row.account_number]),
  );
  const lines = await connectionOf(app).transaction((tx) =>
    buildStockGl(tx, { type: 'manufactureEntry', id }),
  );
  const net = new Map<string, number>();
  for (const line of lines)
    net.set(
      names.get(line.account)!,
      (net.get(names.get(line.account)!) ?? 0) + line.debit - line.credit,
    );
  const value = (await knex('stock_ledger_entries')
    .where({ voucher_type: 'manufactureEntry', voucher_no: id, is_cancelled: false })
    .where('actual_qty', '>', 0)
    .sum({ value: 'stock_value_difference' })
    .first()) as { value: number };
  return { lines, net, finishedValue: Number(value.value) };
};


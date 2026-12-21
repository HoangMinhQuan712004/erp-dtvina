import type { PostingBuildContext } from '../../server/accounting/posting-types.js';
import { buildCostingLines } from '../../server/manufacturing/costing.js';
import { expect } from 'vitest';
import type { Knex } from 'knex';

import { create, connectionOf } from './accounting-fx-world.js';
import {
  approve,
  bookPaper,
  card,
  costing,
  leaf,
  nextDay,
  order,
  run,
  type Scene,
} from './manufacturing-costing-cases.js';
import { defaultEntryRows } from '../../server/manufacturing/finished-goods.js';
import {
  ID,
  TYPE_OF,
  approvePaper,
  insert,
  paper,
} from './manufacturing-material-world.js';

/**
 * Sản xuất, the books of one work order from the issue of materials to the costing of the period, on one order and clean data:
 * the materials (10,000 for 20 made), the operating cost of a workstation by its hour rate (4,000, of it 40 % labour), a cost typed on
 * the entry (500) and one real overhead expense of the period (Nợ 627 Có 111, 1,000) and the real labour (Nợ 622 Có 334, 800); both on 154 itself under TT133.
 *
 * The entry takes the operating cost at the estimate (the value of the goods and the books move together, ERPNext `add_additional_cost`);
 * the costing then takes the real cost of the period instead. The books of the order after the costing must be what the circulars say:
 * TT99 TK 154 mục 6.b to 6.d (622 and 627 carried to 154, 154 to 155 for what is finished: `59637-1-20251567-156899.txt:625-651`), and
 * the estimate corrected to the real cost. TT133 collects everything on 154 (`tt133full.txt:7757`, Điều 26 :1151-1186).
 */
export interface Balances {
  readonly before: Record<string, number>;
  readonly after: Record<string, number>;
  readonly debit: number;
  readonly credit: number;
}

async function netsOf(
  scene: Scene,
  day: string,
  types: readonly string[],
): Promise<{ nets: Record<string, number>; debit: number; credit: number }> {
  const knex = await connectionOf(scene.app).client<Knex>();
  const numbers = new Map(
    (
      (await knex('accounts').select('id', 'account_number')) as {
        id: string;
        account_number: string;
      }[]
    ).map((row) => [String(row.id), row.account_number]),
  );
  const rows = (await knex('gl_entries')
    .where({ is_cancelled: false, posting_date: day })
    .whereIn('voucher_type', [...types])
    .select('account', 'debit', 'credit')) as {
    account: string;
    debit: number;
    credit: number;
  }[];
  const nets: Record<string, number> = {};
  let debit = 0;
  let credit = 0;
  for (const row of rows) {
    const number = numbers.get(String(row.account)) ?? String(row.account);
    nets[number] =
      Math.round(
        ((nets[number] ?? 0) + Number(row.debit) - Number(row.credit)) * 1e6,
      ) / 1e6;
    debit += Number(row.debit);
    credit += Number(row.credit);
  }
  return { nets, debit, credit };
}

export async function costOneOrder(scene: Scene): Promise<Balances> {
  const tt99 = scene.framework === 'tt99';
  const day = nextDay();
  const s = await order(scene, 0);
  // A workstation of 100 an hour of which 40 is labour; one operation of it costs 4,000; the order's operating cost is that.
  const stationId = await create(scene.world.admin, 'workstation', {
    name: `Tram ${ID().slice(0, 6)}`,
  });
  const knex = await connectionOf(scene.app).client<Knex>();
  await knex('workstations')
    .where({ id: stationId })
    .update({ hour_rate: 100, hour_rate_labour: 40 });
  await connectionOf(scene.app).transaction(async (tx) => {
    await insert(tx, 'workOrderOperations', {
      documentId: s.order,
      sort: 1,
      sequence: 1,
      workstationId: stationId,
      hourRate: 100,
      actualOperatingCost: 4000,
      status: 'completed',
    });
    await tx.query
      .updateTable('workOrders')
      .set({ totalOperatingCost: 4000 })
      .where('id', '=', s.order)
      .execute();
  });
  // The entry of the 20: the materials, the operating cost, and a cost typed on it.
  const rows = await connectionOf(scene.app).transaction((tx) =>
    defaultEntryRows(tx, s.order, 20),
  );
  const id = await paper(
    scene.app,
    'entry',
    {
      workOrderId: s.order,
      itemId: s.item,
      fromWarehouseId: s.wip,
      toWarehouseId: s.fg,
      fgCompletedQty: 20,
      processLossQty: 0,
      postingDate: day,
    },
    rows,
  );
  await connectionOf(scene.app).transaction((tx) =>
    insert(tx, 'manufactureEntryCosts', {
      documentId: id,
      sort: 1,
      amount: 500,
    }),
  );
  await approvePaper(scene.app, 'entry', id);
  await bookPaper(scene.app, TYPE_OF.entry, id, day);
  // The real overhead of the period, paid in cash: Nợ 627 (TT133: 154) Có 111.
  const expense = await leaf(scene.app, tt99 ? '627' : '154');
  const cash = await leaf(scene.app, '111');
  // And the real labour of the period, owed to the workers: Nợ 622 (TT133: 154) Có 334.
  const labour = await leaf(scene.app, tt99 ? '622' : '154');
  const wages = await leaf(scene.app, '334');
  await connectionOf(scene.app).transaction(async (tx) => {
    for (const pair of [
      [expense, 1000, cash],
      [labour, 800, wages],
    ] as const) {
      const voucherNo = ID();
      for (const [at, line] of [
        { account: pair[0], debit: pair[1], credit: 0 },
        { account: pair[2], debit: 0, credit: pair[1] },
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
    }
  });
  await card(scene, s, day, 60, stationId);
  const types = [TYPE_OF.entry, 'journalEntry', 'productionCosting'];
  const before = await netsOf(scene, day, types);
  const costingId = await costing(scene, day, day);
  await run(scene, costingId);
  await approve(scene, costingId);
  // The books the approval gives: what the costing builds, written as the posting path would.
  const lines = await connectionOf(scene.app).transaction((tx) =>
    buildCostingLines({
      connection: tx,
      type: 'productionCosting',
      record: { id: costingId },
      lines: {},
    } as unknown as PostingBuildContext),
  );
  await connectionOf(scene.app).transaction(async (tx) => {
    let sort = 0;
    for (const line of lines as readonly {
      account: string;
      debit?: number;
      credit?: number;
    }[])
      await insert(tx, 'glEntries', {
        postingDate: day,
        account: line.account,
        debit: line.debit ?? 0,
        credit: line.credit ?? 0,
        voucherType: 'productionCosting',
        voucherNo: costingId,
        isCancelled: false,
        sort: sort++,
        createdAt: new Date(),
      });
  });
  const after = await netsOf(scene, day, types);
  expect(Math.round(after.debit * 100)).toBe(Math.round(after.credit * 100));
  return {
    before: before.nets,
    after: after.nets,
    debit: after.debit,
    credit: after.credit,
  };
}

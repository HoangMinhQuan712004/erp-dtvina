import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';

import {
  MANUFACTURE_CONSUMPTION,
  consumptionVoucher,
} from '../../server/manufacturing/consumption.js';
import {
  MANUFACTURE_ENTRY,
  defaultEntryRows,
} from '../../server/manufacturing/finished-goods.js';
import { MANUFACTURE_TRANSFER } from '../../server/manufacturing/material-issue.js';
import {
  entryComposer,
  issueToCostComposer,
  transferComposer,
} from '../../server/manufacturing/material-register.js';
import {
  buildStockGl,
  useStockGlComposer as registerComposer,
} from '../../server/stock/gl.js';
import { connectionOf } from './accounting-fx-world.js';
import {
  TYPE_OF,
  approvePaper,
  paper,
  shop,
  transferRows,
  type Shop,
} from './manufacturing-material-world.js';
import type { World } from './purchasing-cases.js';

void consumptionVoucher;

/** One step of the story: what the paper is and the lines it enters, each "Nợ 621 1000" or "Có 152 1000", sorted. */
export interface Step {
  readonly paper: string;
  readonly lines: readonly string[];
}

/** The composers the application registers for the three papers (`registerMaterialPapers`); a test that does not boot the full types names them itself. */
export function joinComposers(): void {
  registerComposer(MANUFACTURE_TRANSFER, transferComposer());
  registerComposer(MANUFACTURE_CONSUMPTION, issueToCostComposer());
  registerComposer(MANUFACTURE_ENTRY, entryComposer());
}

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

/** The number of each account of a line, read back from the chart. */
async function numbers(app: Application): Promise<Map<string, string>> {
  const knex = await connectionOf(app).client<Knex>();
  const rows = (await knex('accounts').select('id', 'account_number')) as {
    id: string;
    account_number: string;
  }[];
  return new Map(rows.map((row) => [String(row.id), row.account_number]));
}

async function linesOf(
  app: Application,
  type: string,
  id: string,
): Promise<string[]> {
  const names = await numbers(app);
  const lines = await connectionOf(app).transaction((tx) =>
    buildStockGl(tx, { type, id }),
  );
  return lines
    .map((line) =>
      line.debit
        ? `Nợ ${names.get(line.account)} ${line.debit}`
        : `Có ${names.get(line.account)} ${line.credit}`,
    )
    .sort();
}

/**
 * The story of one work order for 20 finished goods (a bill of 10 takes 2 and 3 of the materials, each 1,000), all four kinds of paper,
 * with the workshop and the store keeping their stock on 152 and the finished goods on 155:
 *   1. transfer 5 and 7 to the workshop, 2. consumption of 1 of the first, 3. entry of 10, 4. entry of the other 10, 5. return of the 1 of the
 *   second that the workshop still holds (the order is completed by then).
 * Returns the lines each paper entered.
 */
export async function story(app: Application, w: World): Promise<Step[]> {
  joinComposers();
  const ids = await accountIds(app, ['152', '155']);
  const stock152 = ids.get('152')!;
  const s: Shop = await shop(app, w, {
    extra: 25,
    consumption: true,
    accounts: { source: stock152, wip: stock152, fg: ids.get('155')! },
  });
  const steps: Step[] = [];
  const record = async (
    name: string,
    kind: keyof typeof TYPE_OF,
    id: string,
  ) => {
    await approvePaper(app, kind, id);
    steps.push({ paper: name, lines: await linesOf(app, TYPE_OF[kind], id) });
  };
  await record(
    'transfer',
    'transfer',
    await paper(
      app,
      'transfer',
      { workOrderId: s.order },
      transferRows(s, [5, 7]),
    ),
  );
  await record(
    'consumption',
    'consumption',
    await paper(
      app,
      'consumption',
      { workOrderId: s.order, fromWarehouseId: s.wip },
      [
        {
          itemId: s.materials[0],
          qty: 1,
          stockQty: 1,
          sourceWarehouseId: s.wip,
        },
      ],
    ),
  );
  for (const name of ['entry 1', 'entry 2'])
    await record(
      name,
      'entry',
      await paper(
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
        await connectionOf(app).transaction((tx) =>
          defaultEntryRows(tx, s.order, 10),
        ),
      ),
    );
  await record(
    'return',
    'transfer',
    await paper(app, 'transfer', { workOrderId: s.order, isReturn: true }, [
      {
        itemId: s.materials[1],
        qty: 1,
        stockQty: 1,
        sourceWarehouseId: s.wip,
        targetWarehouseId: s.source,
      },
    ]),
  );
  return steps;
}

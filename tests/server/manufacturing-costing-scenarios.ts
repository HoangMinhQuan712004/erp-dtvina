/* eslint-disable vitest/no-standalone-expect -- the scenarios are run by the test files of the two charts, which own the test blocks */
import { expect } from 'vitest';

import { closedBy } from '../../server/features/closed.js';
import { connectionOf } from './accounting-fx-world.js';
import {
  approve,
  bin,
  booked,
  daysInMonth,
  markFixed,
  netOn,
  periodic,
  station,
  cancel,
  card,
  costing,
  entry,
  journal,
  leaf,
  lineOf,
  nextDay,
  numberOfAccount,
  order,
  run,
  type Scene,
} from './manufacturing-costing-cases.js';
import { cancelPaper, reasonOf } from './manufacturing-material-world.js';

/**
 * Sản xuất đợt 6, the period costing, scenario by scenario, for TT99 and TT133 alike (the two test files run the same list). The materials of
 * the order cost 10,000 for 20 finished goods (a bill of 10 takes 2 and 3 of two materials at 1,000), so 500 for one made. The basis of each
 * entry is in docs/design/san-xuat-fields/dot-6-gia-thanh-ky.md ("Căn cứ thông tư").
 */
export interface Scenario {
  readonly name: string;
  readonly run: (scene: Scene) => Promise<void>;
}

const TT99 = (scene: Scene) => scene.framework === 'tt99';

/** What the books get for a costing whose only change is `excess` of excess loss: TT99 first carries 621 to 154. */
const forExcess = (scene: Scene, excess: number): string[] =>
  [
    ...(TT99(scene) ? ['Có 621 10000', 'Nợ 154 10000'] : []),
    ...(excess ? [`Có 155 ${excess}`, `Nợ 632 ${excess}`] : []),
  ].sort();

export const scenarios: Scenario[] = [
  {
    name: '1. a loss at the norm (10%): no excess, no 632, the value of the finished goods does not change',
    async run(scene) {
      const day = nextDay();
      const s = await order(scene, 10);
      await entry(scene, s, day, 20, 2);
      const before = await bin(scene, s);
      const id = await costing(scene, day, day);
      const line = lineOf(await run(scene, id), s);
      expect(line.normalLossQty).toBe(2);
      expect(line.excessLossQty).toBe(0);
      expect(line.excessLossValue).toBe(0);
      expect(await approve(scene, id)).toEqual(forExcess(scene, 0));
      expect(await bin(scene, s)).toEqual(before);
    },
  },
  {
    name: '2. a loss above the norm: the excess (3 of 20) goes to 632 at its cost and leaves the value of the finished goods; the quantity stays',
    async run(scene) {
      const day = nextDay();
      const s = await order(scene, 10);
      await entry(scene, s, day, 20, 5);
      const before = await bin(scene, s);
      expect(before.qty).toBe(15);
      const id = await costing(scene, day, day);
      const line = lineOf(await run(scene, id), s);
      // 3 of the 20 made cost 3 x 10,000 / 20.
      expect(line.excessLossQty).toBe(3);
      expect(line.excessLossValue).toBe(1500);
      expect(line.totalCost).toBe(10000);
      expect(line.variance).toBe(-1500);
      expect(await approve(scene, id)).toEqual(forExcess(scene, 1500));
      const after = await bin(scene, s);
      expect(after.qty).toBe(before.qty);
      expect(after.value).toBeCloseTo(before.value - 1500, 4);
    },
  },
  {
    name: '3. the entries balance and leave TK 154 empty (the cost carried in equals the cost of what was made)',
    async run(scene) {
      const day = nextDay();
      const s = await order(scene, 10);
      const paperId = await entry(scene, s, day, 20, 5);
      const id = await costing(scene, day, day);
      await run(scene, id);
      const lines = await approve(scene, id);
      const amount = (side: string, number: string) =>
        lines
          .filter((one) => one.startsWith(`${side} ${number} `))
          .reduce((all, one) => all + Number(one.split(' ')[2]), 0);
      const debit = lines
        .filter((one) => one.startsWith('Nợ'))
        .reduce((all, one) => all + Number(one.split(' ')[2]), 0);
      const credit = lines
        .filter((one) => one.startsWith('Có'))
        .reduce((all, one) => all + Number(one.split(' ')[2]), 0);
      expect(debit).toBe(credit);
      // The papers' own books: what the entry debited and credited to 154 (and 621), with the costing's.
      const knex = await connectionOf(scene.app).client<import('knex').Knex>();
      const rows = (await knex('gl_entries')
        .where({ voucher_no: paperId })
        .select('account', 'debit', 'credit')) as {
        account: string;
        debit: number;
        credit: number;
      }[];
      const net = async (number: string) => {
        const account = await leaf(scene.app, number);
        return (
          rows
            .filter((row) => row.account === account)
            .reduce(
              (all, row) => all + Number(row.debit) - Number(row.credit),
              0,
            ) +
          amount('Nợ', number) -
          amount('Có', number)
        );
      };
      expect(await net('154')).toBe(0);
      if (TT99(scene)) {
        expect(await net('621')).toBe(0);
        // Nợ TK 154, Nợ TK 632 (the excess) / Có TK 621: what 621 was debited by the papers, carried whole.
        expect(amount('Có', '621')).toBe(10000);
      } else {
        expect(lines).toEqual(['Có 155 1500', 'Nợ 632 1500']);
      }
      expect(amount('Nợ', '632')).toBe(1500);
      expect(amount('Có', '155')).toBe(1500);
    },
  },
  {
    name: '4. a bill with no loss norm (0%): every loss is excess',
    async run(scene) {
      const day = nextDay();
      const s = await order(scene, 0);
      await entry(scene, s, day, 20, 2);
      const id = await costing(scene, day, day);
      const line = lineOf(await run(scene, id), s);
      expect(line.normalLossQty).toBe(0);
      expect(line.excessLossQty).toBe(2);
      expect(line.excessLossValue).toBe(1000);
      expect(await approve(scene, id)).toEqual(forExcess(scene, 1000));
    },
  },
  {
    name: '5. two entries in the period, one over its norm and one under: only the excess goes to 632, the other does not make up for it',
    async run(scene) {
      const day = nextDay();
      const s = await order(scene, 10);
      await entry(scene, s, day, 10, 1);
      await entry(scene, s, day, 10, 3);
      const id = await costing(scene, day, day);
      const line = lineOf(await run(scene, id), s);
      expect(line.completedQty).toBe(20);
      expect(line.lossQty).toBe(4);
      // The norms are 1 and 1; the losses 1 and 3: the excess is 0 and 2, not 4 - 2.
      expect(line.normalLossQty).toBe(2);
      expect(line.excessLossQty).toBe(2);
      expect(line.excessLossValue).toBe(1000);
      expect(await approve(scene, id)).toEqual(forExcess(scene, 1000));
    },
  },
  {
    name: '6. a run again gives the same lines; a second costing of the period is refused until the first is cancelled; the cancel gives the value back',
    async run(scene) {
      const day = nextDay();
      const s = await order(scene, 10);
      const made = await entry(scene, s, day, 20, 5);
      const before = await bin(scene, s);
      const id = await costing(scene, day, day);
      const first = await run(scene, id);
      const again = await run(scene, id);
      expect(again).toEqual(first);
      const rows = await connectionOf(scene.app)
        .query.selectFrom('productionCostingLines')
        .selectAll()
        .where('documentId', '=', id)
        .execute();
      expect(rows).toHaveLength(1);
      await approve(scene, id);
      const posted = await bin(scene, s);
      expect(posted.value).toBeCloseTo(before.value - 1500, 4);

      const other = await costing(scene, day, day);
      expect(await reasonOf(() => run(scene, other))).toBe(
        'ACCOUNTING_MFG_COSTING_OVERLAP',
      );
      await cancel(scene, id);
      expect((await bin(scene, s)).value).toBeCloseTo(before.value, 4);
      // Once the first is cancelled the period is free; the value leaves the finished goods once, not twice.
      await run(scene, other);
      await approve(scene, other);
      expect((await bin(scene, s)).value).toBeCloseTo(before.value - 1500, 4);

      // The entry itself cancelled: its books are given back, so a costing of the period has nothing to take.
      await cancelPaper(scene.app, 'entry', made);
      const knex = await connectionOf(scene.app).client<import('knex').Knex>();
      await knex('gl_entries')
        .where({ voucher_no: made })
        .update({ is_cancelled: true });
      await cancel(scene, other);
      const empty = await costing(scene, day, day);
      expect(await reasonOf(() => run(scene, empty))).toBe(
        'ACCOUNTING_MFG_COSTING_NO_LINES',
      );
    },
  },
  {
    name: '7. labour and overhead are shared between the orders by the hours of their job cards, and the finished goods take what they cost',
    async run(scene) {
      const day = nextDay();
      const a = await order(scene, 0);
      const b = await order(scene, 0);
      await entry(scene, a, day, 20, 0);
      await entry(scene, b, day, 20, 0);
      await card(scene, a, day, 60);
      await card(scene, b, day, 180);
      let labour = 0;
      let overhead: number;
      if (TT99(scene)) {
        labour = 4000;
        overhead = 8000;
        await journal(scene, day, await leaf(scene.app, '622'), labour);
        await journal(scene, day, await leaf(scene.app, '627'), overhead);
      } else {
        // TT133 has neither: the charges are debited to 154.
        overhead = 12000;
        await journal(scene, day, await leaf(scene.app, '154'), overhead);
      }
      const id = await costing(scene, day, day);
      const lines = await run(scene, id);
      const one = lineOf(lines, a);
      const two = lineOf(lines, b);
      // 1 hour to 3: a quarter and three quarters.
      expect(one.labor + two.labor).toBe(labour);
      expect(one.overhead + two.overhead).toBe(overhead);
      expect(one.overhead).toBe(overhead / 4);
      expect(two.overhead).toBe((overhead * 3) / 4);
      expect(one.hours).toBe(1);
      // 10,000 of material and a quarter of the charges against 10,000 put into stock: the finished goods take the rest.
      expect(one.totalCost).toBe(10000 + (labour + overhead) / 4);
      expect(one.variance).toBe((labour + overhead) / 4);
      const text = await approve(scene, id);
      const charges = labour + overhead;
      const moved = charges; // what the two entries add to the finished goods
      expect(text).toEqual(
        (TT99(scene)
          ? [
              'Có 621 20000',
              `Có ${await numberOfAccount(scene.app, await leaf(scene.app, '622'))} ${labour}`,
              `Có ${await numberOfAccount(scene.app, await leaf(scene.app, '627'))} ${overhead}`,
              `Nợ 154 ${20000 + charges - moved}`,
              `Nợ 155 ${moved}`,
            ]
          : [`Có 154 ${moved}`, `Nợ 155 ${moved}`]
        ).sort(),
      );
    },
  },
  {
    name: "8. the work in progress left at the end of the period is the next one's opening, and the next costing takes it into the cost",
    async run(scene) {
      const d1 = nextDay();
      const d2 = nextDay();
      const s = await order(scene, 0);
      await entry(scene, s, d1, 10, 0);
      const first = await costing(scene, d1, d1);
      await run(scene, first);
      // The count of the workshop at the end of the period: 10 on the way, half finished.
      await connectionOf(scene.app).transaction((tx) =>
        tx.query
          .updateTable('productionCostingLines')
          .set({ endingWipQty: 10, endingWipMaterialPercent: 50, endingWipLaborPercent: 50, endingWipOverheadPercent: 50 })
          .where('documentId', '=', first)
          .execute(),
      );
      const one = lineOf(await run(scene, first), s);
      // 5,000 over 10 made and 5 equivalent: a third of it is left in progress.
      expect(one.endingWipValue).toBeCloseTo(5000 / 3, 0);
      expect(one.totalCost).toBeCloseTo(5000 - 5000 / 3, 0);
      await approve(scene, first);

      await entry(scene, s, d2, 10, 0);
      const second = await costing(scene, d2, d2);
      const two = lineOf(await run(scene, second), s);
      expect(two.opening).toBeCloseTo(one.endingWipValue, 4);
      // The work in progress is kept by khoản mục (S37-DN, S18-DNN): the parts add up, and the next period opens with the same parts.
      const parts = (p: { material: number; labor: number; overhead: number }) =>
        p.material + p.labor + p.overhead;
      expect(parts(one.endingParts)).toBeCloseTo(one.endingWipValue, 6);
      expect(two.openingParts.material).toBeCloseTo(one.endingParts.material, 6);
      expect(two.openingParts.labor).toBeCloseTo(one.endingParts.labor, 6);
      expect(two.openingParts.overhead).toBeCloseTo(one.endingParts.overhead, 6);
      expect(two.totalCost).toBeCloseTo(one.endingWipValue + 5000, 0);
      expect(two.variance).toBeCloseTo(one.endingWipValue, 0);
    },
  },
  {
    name: '9. with Kế toán off the costing is closed: it is a type of the books, so no entry is made and the cost stays the provisional one of dot 5',
    async run() {
      expect(closedBy([]).types.has('productionCosting')).toBe(false);
      expect(closedBy(['accounting']).types.has('productionCosting')).toBe(
        true,
      );
    },
  },
  {
    name: '10. fixed overhead: a workstation used a quarter of its normal capacity takes a quarter of the fixed overhead into the cost, the rest is 632',
    async run(scene) {
      const day = nextDay();
      const s = await order(scene, 0);
      await entry(scene, s, day, 20, 0);
      // Normal capacity 4 hours a day for the days of the month; the card is of 1 hour.
      const ws = await station(scene, 4 * daysInMonth(day));
      const account = await leaf(scene.app, TT99(scene) ? '627' : '154');
      const unmark = await markFixed(scene, 'account', account);
      try {
        await card(scene, s, day, 60, ws.id);
        await journal(scene, day, account, 8000);
        const id = await costing(scene, day, day);
        const line = lineOf(await run(scene, id), s);
        expect(line.overhead).toBe(2000);
        expect(line.unabsorbed).toBe(6000);
        expect(line.totalCost).toBe(12000);
        expect(line.variance).toBe(2000);
        const number = await numberOfAccount(scene.app, account);
        expect(await approve(scene, id)).toEqual(
          (TT99(scene)
            ? [
                'Có 621 10000',
                `Có ${number} 8000`,
                'Nợ 154 10000',
                'Nợ 155 2000',
                'Nợ 632 6000',
              ]
            : ['Có 154 8000', 'Nợ 155 2000', 'Nợ 632 6000']
          ).sort(),
        );
      } finally {
        await unmark();
        await ws.clear();
      }
    },
  },
  {
    name: '11. fixed overhead: the capacity reached, or nothing marked fixed, leaves nothing to 632',
    async run(scene) {
      const account = await leaf(scene.app, TT99(scene) ? '627' : '154');
      for (const [minutes, marked] of [
        [240, true],
        [60, false],
      ] as const) {
        const day = nextDay();
        const s = await order(scene, 0);
        await entry(scene, s, day, 20, 0);
        const ws = await station(scene, 4 * daysInMonth(day));
        const unmark = marked
          ? await markFixed(scene, 'account', account)
          : async () => {};
        try {
          await card(scene, s, day, minutes, ws.id);
          await journal(scene, day, account, 8000);
          const line = lineOf(
            await run(scene, await costing(scene, day, day)),
            s,
          );
          expect(line.overhead).toBe(8000);
          expect(line.unabsorbed).toBe(0);
        } finally {
          await unmark();
          await ws.clear();
        }
      }
    },
  },
];

/**
 * The costing of a company that counts stock at the end of the period (kiểm kê định kỳ). TT133 books the costs on TK 631 (Điều 61): Nợ 631 the
 * work in progress of the start, Có 631 the cost of what was made to 632 and the work in progress of the end to 154. TT99 has no 631
 * (docs/design/kho-fields/k1-phuong-phap.md 4.5): the papers post nothing, so the costing writes the finished goods itself, Nợ 155 and Có 154.
 * The closing voucher puts the material on 621 or 631 from the ledger; the tests book that as a voucher of type `stockPeriodClosing`.
 */
export const periodicScenarios: Scenario[] = [
  {
    name: 'P1. stock counted at the end of the period: the excess loss is in the cost of goods sold, the value of the finished goods in the ledger is lower by it, the quantity stays',
    async run(scene) {
      await periodic(scene, async () => {
        const day = nextDay();
        const s = await order(scene, 10);
        await entry(scene, s, day, 20, 5, false);
        const before = await bin(scene, s);
        await booked(
          scene,
          'stockPeriodClosing',
          day,
          await leaf(scene.app, TT99(scene) ? '621' : '631'),
          10000,
        );
        const id = await costing(scene, day, day);
        const line = lineOf(await run(scene, id), s);
        expect(line.excessLossValue).toBe(1500);
        const text = await approve(scene, id);
        const after = await bin(scene, s);
        expect(after.qty).toBe(before.qty);
        expect(after.value).toBeCloseTo(before.value - 1500, 4);
        if (TT99(scene)) {
          // No 631: Nợ 154 / Có 621 to carry the material, then Nợ 155 for what stays, Nợ 632 for the excess, Có 154.
          expect(text).toEqual(['Có 621 10000', 'Nợ 155 8500', 'Nợ 632 1500']);
          expect(
            await netOn(scene, '621', text, ['stockPeriodClosing'], day),
          ).toBe(0);
          expect(await netOn(scene, '154', text, [], day)).toBe(0);
        } else {
          // Bên Có 631: the cost of what was made to 632; the material the closing voucher put there leaves 631 empty.
          expect(text).toEqual(['Có 631 10000', 'Nợ 632 10000']);
          expect(
            await netOn(scene, '631', text, ['stockPeriodClosing'], day),
          ).toBe(0);
        }
      });
    },
  },
  {
    name: "P2. stock counted at the end of the period: the work in progress left is the next period's opening",
    async run(scene) {
      await periodic(scene, async () => {
        const d1 = nextDay();
        const d2 = nextDay();
        const s = await order(scene, 0);
        const material = await leaf(scene.app, TT99(scene) ? '621' : '631');
        await entry(scene, s, d1, 10, 0, false);
        await booked(scene, 'stockPeriodClosing', d1, material, 5000);
        const first = await costing(scene, d1, d1);
        await run(scene, first);
        await connectionOf(scene.app).transaction((tx) =>
          tx.query
            .updateTable('productionCostingLines')
            .set({ endingWipQty: 10, endingWipMaterialPercent: 50, endingWipLaborPercent: 50, endingWipOverheadPercent: 50 })
            .where('documentId', '=', first)
            .execute(),
        );
        const one = lineOf(await run(scene, first), s);
        const wip = one.endingWipValue;
        const cost = one.totalCost;
        expect(wip).toBeCloseTo(5000 / 3, 0);
        const text = await approve(scene, first);
        if (TT99(scene)) {
          expect(text).toEqual(
            ['Có 621 5000', `Nợ 154 ${wip}`, `Nợ 155 ${cost}`].sort(),
          );
          expect(await netOn(scene, '154', text, [], d1)).toBe(wip);
        } else {
          expect(text).toEqual(
            [`Nợ 154 ${wip}`, `Có 631 ${wip + cost}`, `Nợ 632 ${cost}`].sort(),
          );
          expect(
            await netOn(scene, '631', text, ['stockPeriodClosing'], d1),
          ).toBe(0);
        }
        // The next period opens with it.
        await entry(scene, s, d2, 10, 0, false);
        await booked(scene, 'stockPeriodClosing', d2, material, 5000);
        const second = await costing(scene, d2, d2);
        const two = lineOf(await run(scene, second), s);
        expect(two.opening).toBe(wip);
        expect(two.totalCost).toBe(wip + 5000);
        const next = await approve(scene, second);
        if (!TT99(scene))
          expect(next).toEqual(
            // Nợ 631 and Có 631 of the same order merge: the opening is paid back by the cost, which is the opening and the 5,000.
            [`Có 154 ${wip}`, 'Có 631 5000', `Nợ 632 ${wip + 5000}`].sort(),
          );
        else
          expect(next).toEqual(
            ['Có 621 5000', `Nợ 155 ${wip + 5000}`, `Có 154 ${wip}`].sort(),
          );
      });
    },
  },
  {
    name: 'P3. a costing is not cancelled while the stock closing of its period is approved; once the closing is cancelled it can be',
    async run(scene) {
      await periodic(scene, async () => {
        const day = nextDay();
        const s = await order(scene, 10);
        await entry(scene, s, day, 20, 5, false);
        await booked(
          scene,
          'stockPeriodClosing',
          day,
          await leaf(scene.app, TT99(scene) ? '621' : '631'),
          10000,
        );
        const id = await costing(scene, day, day);
        await run(scene, id);
        await approve(scene, id);
        // The closing voucher of the same days (a row of the stock closing, approved) stands.
        const closing = `closing-${id.slice(0, 8)}`;
        const knex = await connectionOf(scene.app).client<import('knex').Knex>();
        await knex('stock_period_closings').insert({
          id: closing,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          status: 'approved',
          start_date: day,
          end_date: day,
        });
        expect(await reasonOf(() => cancel(scene, id))).toBe(
          'ACCOUNTING_STOCK_CLOSED',
        );
        await knex('stock_period_closings').where({ id: closing }).update({ status: 'cancelled' });
        await cancel(scene, id);
      });
    },
  },
];

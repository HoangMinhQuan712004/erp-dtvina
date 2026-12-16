import { randomUUID } from 'node:crypto';

import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import ExcelJS from 'exceljs';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { balanceReport, ledgerReport } from '../../server/stock/reports.js';
import {
  call,
  connectionOf,
  create,
  send,
  step,
  type Row,
  type Session,
} from './accounting-fx-world.js';

/**
 * The stock reports (K3) on a chart: Sổ kho and the card of one item, Tồn kho on a day, the two books of the circular, the comparison
 * with the general ledger, the home, the Excel file, and the checks of every route. The numbers are worked out by hand in the
 * comments: item A takes 10 at 100 and 10 at 130 in warehouse 1, and gives 5 out at the average 115.
 */
type Fixture = Parameters<typeof signIn>[0];
type Runner = (
  name: string,
  body: (context: { app: Application; testApp: Fixture }) => Promise<void>,
) => void;

interface World {
  admin: Session;
  uom: string;
  itemGroup: string;
  mark: string;
}

const year = new Date().getUTCFullYear();
const D1 = `${year}-03-05`;
const D2 = `${year}-03-20`;
const D3 = `${year}-04-10`;

export function defineStockReportTests(
  test: Runner,
  chart: 'vn_tt99_2025' | 'vn_tt133_2016',
): void {
  let built: Promise<World> | undefined;
  const world = (testApp: Fixture): Promise<World> => {
    built ??= (async () => {
      const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
      expect(
        (
          await call(
            admin,
            '/accounting/charts/load',
            send({ template: chart }),
          )
        ).status,
      ).toBe(200);
      await create(admin, 'fiscalYear', {
        name: String(year),
        yearStartDate: `${year}-01-01`,
        yearEndDate: `${year}-12-31`,
      });
      const mark = randomUUID().slice(0, 6);
      return {
        admin,
        mark,
        uom: await create(admin, 'uom', { name: `Cái ${mark}` }),
        itemGroup: await create(admin, 'itemGroup', { name: `Nhóm ${mark}` }),
      };
    })();
    return built;
  };
  const accountId = async (
    app: Application,
    number: string,
  ): Promise<string> => {
    const knex = await connectionOf(app).client<Knex>();
    const row = await knex('accounts')
      .where({ account_number: number, is_group: false })
      .first('id');
    if (!row) throw new Error(`No account ${number}`);
    return String(row.id);
  };
  const newItem = (w: World, name: string) =>
    create(w.admin, 'item', {
      name: `${name} ${w.mark}`,
      uom: w.uom,
      itemGroup: w.itemGroup,
      valuationMethod: 'Moving Average',
    });
  const entry = (
    w: World,
    type: 'receipt' | 'issue',
    postingDate: string,
    lines: Row[],
  ) =>
    call(
      w.admin,
      '/documents/stockEntry/records',
      send({
        values: {
          stockEntryType: `stock-entry-type-${type}`,
          postingDate,
          setPostingTime: true,
          postingTime: '09:00:00',
        },
        lines: { items: lines.map((values) => ({ values })) },
      }),
    );
  const approved = async (
    w: World,
    type: 'receipt' | 'issue',
    postingDate: string,
    lines: Row[],
  ): Promise<string> => {
    const made = await entry(w, type, postingDate, lines);
    expect(made.status).toBe(201);
    const id = made.body.data!.id;
    expect((await step(w.admin, 'stockEntry', id, 'submit')).status).toBe(200);
    return id;
  };
  const data = <T>(reply: { body: { data?: unknown } }): T =>
    reply.body.data as T;

  interface Scene {
    w: World;
    a: string;
    b: string;
    w1: string;
    w2: string;
    receipt1: string;
    receipt2: string;
    issue: string;
  }
  let scene: Promise<Scene> | undefined;
  const sceneOf = (app: Application, testApp: Fixture): Promise<Scene> => {
    scene ??= (async () => {
      const w = await world(testApp);
      const counter = await accountId(app, '3388');
      const expense = await accountId(app, '632');
      const w1 = await create(w.admin, 'warehouse', {
        name: `Kho 1 ${w.mark}`,
      });
      const w2 = await create(w.admin, 'warehouse', {
        name: `Kho 2 ${w.mark}`,
      });
      const a = await newItem(w, 'Hàng A');
      const b = await newItem(w, 'Hàng B');
      // A: 10 at 100 (1.000), then 10 at 130 (average 115, value 2.300), then 5 out at 115 (575; 15 left, 1.725).
      const receipt1 = await approved(w, 'receipt', D1, [
        {
          itemCode: a,
          qty: 10,
          tWarehouse: w1,
          basicRate: 100,
          expenseAccount: counter,
        },
        {
          itemCode: b,
          qty: 4,
          tWarehouse: w1,
          basicRate: 50,
          expenseAccount: counter,
        },
      ]);
      const receipt2 = await approved(w, 'receipt', D2, [
        {
          itemCode: a,
          qty: 10,
          tWarehouse: w1,
          basicRate: 130,
          expenseAccount: counter,
        },
        {
          itemCode: a,
          qty: 5,
          tWarehouse: w2,
          basicRate: 100,
          expenseAccount: counter,
        },
      ]);
      const issue = await approved(w, 'issue', D3, [
        { itemCode: a, qty: 5, sWarehouse: w1, expenseAccount: expense },
      ]);
      return { w, a, b, w1, w2, receipt1, receipt2, issue };
    })();
    return scene;
  };

  test('Sổ kho: the card of one item in one warehouse has the opening, each voucher, the totals and the closing', async ({
    app,
    testApp,
  }) => {
    const s = await sceneOf(app, testApp);
    const card = await call(
      s.w.admin,
      `/stock/reports/ledger?item=${s.a}&warehouse=${s.w1}&from=${D1}&to=${D3}`,
    );
    expect(card.status).toBe(200);
    const report = data<{
      mode: string;
      total: number;
      rows: {
        inQty: number;
        outQty: number;
        qtyAfter: number;
        valueChange: number;
        valueAfter: number;
        rate: number;
        voucherNo: string;
      }[];
      card: {
        openingQty: number;
        openingValue: number;
        closingQty: number;
        closingValue: number;
        inQty: number;
        outQty: number;
      };
    }>(card);
    expect(report.mode).toBe('the');
    expect(report.total).toBe(3);
    expect(
      report.rows.map((row) => [
        row.inQty,
        row.outQty,
        row.qtyAfter,
        row.valueChange,
        row.valueAfter,
        row.rate,
      ]),
    ).toEqual([
      [10, 0, 10, 1000, 1000, 100],
      [10, 0, 20, 1300, 2300, 130],
      [0, 5, 15, -575, 1725, 115],
    ]);
    expect(report.rows[0].voucherNo).toBe(s.receipt1);
    expect(report.card).toMatchObject({
      openingQty: 0,
      openingValue: 0,
      closingQty: 15,
      closingValue: 1725,
      inQty: 20,
      outQty: 5,
    });
    // From the second day on, the opening is what the first left.
    const later = data<typeof report>(
      await call(
        s.w.admin,
        `/stock/reports/ledger?item=${s.a}&warehouse=${s.w1}&from=${D2}&to=${D3}`,
      ),
    );
    expect(later.card).toMatchObject({
      openingQty: 10,
      openingValue: 1000,
      closingQty: 15,
      closingValue: 1725,
      inQty: 10,
      outQty: 5,
    });
    expect(later.total).toBe(2);
    // Every item of one warehouse is the `all` form; a page is cut by the offset and the count stays whole.
    const all = data<typeof report & { rows: unknown[]; offset: number }>(
      await call(
        s.w.admin,
        `/stock/reports/ledger?warehouse=${s.w1}&limit=2&offset=2`,
      ),
    );
    expect(all.mode).toBe('all');
    expect(all.total).toBe(4);
    expect(all.rows).toHaveLength(2);
    expect(all.offset).toBe(2);
  });

  test('Sổ kho leaves out the rows of a cancelled voucher and a range that makes no sense is refused', async ({
    app,
    testApp,
  }) => {
    const s = await sceneOf(app, testApp);
    const item = await newItem(s.w, 'Hàng huỷ');
    const id = await approved(s.w, 'receipt', D1, [
      {
        itemCode: item,
        qty: 3,
        tWarehouse: s.w2,
        basicRate: 10,
        expenseAccount: await accountId(app, '3388'),
      },
    ]);
    const before = data<{ total: number }>(
      await call(s.w.admin, `/stock/reports/ledger?item=${item}`),
    );
    expect(before.total).toBe(1);
    expect((await step(s.w.admin, 'stockEntry', id, 'cancel')).status).toBe(
      200,
    );
    const after = data<{ total: number; rows: unknown[] }>(
      await call(s.w.admin, `/stock/reports/ledger?item=${item}`),
    );
    expect(after.total).toBe(0);
    expect(after.rows).toHaveLength(0);
    expect(
      (await call(s.w.admin, `/stock/reports/ledger?from=${D3}&to=${D1}`))
        .status,
    ).toBe(400);
    expect(
      (await call(s.w.admin, '/stock/reports/ledger?from=yesterday')).status,
    ).toBe(400);
  });

  test('Tồn kho: today reads the bins, a past day reads the ledger, and both trees add up', async ({
    app,
    testApp,
  }) => {
    const s = await sceneOf(app, testApp);
    const search = `?warehouse=${s.w1}`;
    const now = data<{
      strip: {
        value: number;
        items: number;
        pairs: number;
        warehouses: number;
      };
      nodes: {
        itemCode: string;
        qty: number;
        value: number;
        rate: number;
        children: { qty: number; value: number }[];
      }[];
      today: boolean;
    }>(await call(s.w.admin, `/stock/reports/balance${search}`));
    expect(now.today).toBe(true);
    // A holds 15 for 1.725 in warehouse 1 (average 115) and B 4 for 200: 1.925 in two items.
    expect(now.strip).toMatchObject({
      value: 1925,
      items: 2,
      pairs: 2,
      warehouses: 1,
    });
    const a = now.nodes.find((node) => node.itemCode === s.a)!;
    expect(a).toMatchObject({ qty: 15, value: 1725, rate: 115 });
    // The whole stock of A is 15 in warehouse 1 and 5 for 500 in warehouse 2.
    const wide = data<typeof now>(
      await call(s.w.admin, `/stock/reports/balance?group=${s.w.itemGroup}`),
    );
    const whole = wide.nodes.find((node) => node.itemCode === s.a)!;
    expect(whole).toMatchObject({ qty: 20, value: 2225 });
    expect(whole.children.map((child) => child.value).sort()).toEqual([
      1725, 500,
    ]);
    // On the day of the second receipt A holds 20 for 2.300 in warehouse 1 (the issue has not happened).
    const past = data<typeof now>(
      await call(
        s.w.admin,
        `/stock/reports/balance?asOf=${D2}&warehouse=${s.w1}`,
      ),
    );
    expect(past.today).toBe(false);
    expect(past.nodes.find((node) => node.itemCode === s.a)).toMatchObject({
      qty: 20,
      value: 2300,
    });
    expect(past.strip.value).toBe(2500);
    // Before anything happened there is nothing.
    const none = data<typeof now>(
      await call(
        s.w.admin,
        `/stock/reports/balance?asOf=${year}-01-02&warehouse=${s.w1}`,
      ),
    );
    expect(none.nodes).toHaveLength(0);
    // The other tree: the warehouse and its items.
    const byWarehouse = data<typeof now>(
      await call(
        s.w.admin,
        `/stock/reports/balance?view=warehouse&warehouse=${s.w2}`,
      ),
    );
    expect(byWarehouse.nodes).toHaveLength(1);
    expect(byWarehouse.nodes[0]).toMatchObject({ qty: 5, value: 500 });
    expect(
      (await call(s.w.admin, '/stock/reports/balance?view=nope')).status,
    ).toBe(400);
  });

  test('the reach of the caller cuts what the reports read', async ({
    app,
    testApp,
  }) => {
    const s = await sceneOf(app, testApp);
    const connection = connectionOf(app);
    const onlySecond = { items: null, warehouses: new Set([s.w2]) };
    const ledger = await ledgerReport(connection, {
      offset: 0,
      limit: 50,
      reach: onlySecond,
    });
    expect(ledger.rows.every((row) => row.warehouse === s.w2)).toBe(true);
    expect(ledger.total).toBe(ledger.rows.length);
    const balance = await balanceReport(connection, {
      view: 'item',
      offset: 0,
      limit: 50,
      reach: onlySecond,
    });
    expect(balance.strip.warehouses).toBe(1);
    const noB = { items: new Set([s.a]), warehouses: null };
    const items = await balanceReport(connection, {
      view: 'item',
      warehouse: s.w1,
      offset: 0,
      limit: 50,
      reach: noB,
    });
    expect(items.nodes.map((node) => node.itemCode)).toEqual([s.a]);
    const card = await ledgerReport(connection, {
      item: s.b,
      warehouse: s.w1,
      offset: 0,
      limit: 50,
      reach: noB,
    });
    expect(card.rows).toHaveLength(0);
  });

  test('Sổ chi tiết (S10-DN, S06-DNN): opening, vouchers with the opposite account, totals by month and the closing', async ({
    app,
    testApp,
  }) => {
    const s = await sceneOf(app, testApp);
    const reply = await call(
      s.w.admin,
      `/stock/reports/book?item=${s.a}&warehouse=${s.w1}&from=${D1}&to=${D3}`,
    );
    expect(reply.status).toBe(200);
    const book = data<{
      framework: string;
      opening: { qty: number; value: number };
      lines: {
        kind: string;
        month: string | null;
        counterAccounts: string;
        inQty: number;
        inValue: number;
        outQty: number;
        outValue: number | null;
        qtyAfter: number | null;
        valueAfter: number | null;
        rate: number | null;
      }[];
      totals: {
        inQty: number;
        inValue: number;
        outQty: number;
        outValue: number;
        closingQty: number;
        closingValue: number;
      };
      account: { number: string } | null;
    }>(reply);
    expect(book.framework).toBe(chart === 'vn_tt99_2025' ? 'tt99' : 'tt133');
    expect(book.opening).toEqual({ qty: 0, value: 0 });
    expect(book.account?.number).toBe('156');
    const rows = book.lines.map((line) => [
      line.kind,
      line.month,
      line.inQty,
      line.inValue,
      line.outQty,
      line.outValue,
      line.qtyAfter,
      line.valueAfter,
    ]);
    expect(rows).toEqual([
      ['voucher', `${year}-03`, 10, 1000, 0, 0, 10, 1000],
      ['voucher', `${year}-03`, 10, 1300, 0, 0, 20, 2300],
      ['monthTotal', `${year}-03`, 20, 2300, 0, 0, null, null],
      ['voucher', `${year}-04`, 0, 0, 5, 575, 15, 1725],
      ['monthTotal', `${year}-04`, 0, 0, 5, 575, null, null],
    ]);
    expect(book.lines[0].counterAccounts).toBe('3388');
    expect(book.lines[3].counterAccounts).toBe('632');
    expect(book.lines[3].rate).toBe(115);
    expect(book.totals).toEqual({
      inQty: 20,
      inValue: 2300,
      outQty: 5,
      outValue: 575,
      closingQty: 15,
      closingValue: 1725,
    });
    // A book that starts on the second day opens with what the first left.
    const later = data<typeof book>(
      await call(
        s.w.admin,
        `/stock/reports/book?item=${s.a}&warehouse=${s.w1}&from=${D2}&to=${D3}`,
      ),
    );
    expect(later.opening).toEqual({ qty: 10, value: 1000 });
    expect(later.totals.closingValue).toBe(1725);
    expect(
      (
        await call(
          s.w.admin,
          `/stock/reports/book?item=${s.a}&from=${D1}&to=${D3}`,
        )
      ).status,
    ).toBe(400);
  });

  test('Bảng tổng hợp chi tiết (S11-DN, S07-DNN): a row for each item and the totals that equal the ledger of the account', async ({
    app,
    testApp,
  }) => {
    const s = await sceneOf(app, testApp);
    const reply = await call(
      s.w.admin,
      `/stock/reports/summary?warehouse=${s.w1}&from=${D1}&to=${D3}`,
    );
    expect(reply.status).toBe(200);
    const summary = data<{
      rows: {
        itemCode: string;
        opening: number;
        inValue: number;
        outValue: number;
        closing: number;
      }[];
      totals: {
        opening: number;
        inValue: number;
        outValue: number;
        closing: number;
      };
      check: unknown;
      account: { number: string } | null;
    }>(reply);
    expect(summary.account?.number).toBe('156');
    expect(
      summary.rows.map((row) => [
        row.itemCode === s.a ? 'A' : 'B',
        row.opening,
        row.inValue,
        row.outValue,
        row.closing,
      ]),
    ).toEqual([
      ['A', 0, 2300, 575, 1725],
      ['B', 0, 200, 0, 200],
    ]);
    expect(summary.totals).toEqual({
      opening: 0,
      inValue: 2500,
      outValue: 575,
      closing: 1925,
    });
    // A warehouse filter is not the whole account, so the circular's check against the ledger is not offered.
    expect(summary.check).toBeNull();
    const second = data<typeof summary>(
      await call(
        s.w.admin,
        `/stock/reports/summary?warehouse=${s.w1}&from=${D2}&to=${D3}`,
      ),
    );
    expect(second.rows.find((row) => row.itemCode === s.a)).toMatchObject({
      opening: 1000,
      inValue: 1300,
      outValue: 575,
      closing: 1725,
    });
    // The whole account: every number of the book is the general ledger's number.
    const whole = data<
      typeof summary & { check: { differences: Record<string, number> } }
    >(
      await call(
        s.w.admin,
        `/stock/reports/summary?from=${year}-01-01&to=${year}-12-31`,
      ),
    );
    expect(whole.check.differences).toEqual({
      opening: 0,
      debit: 0,
      credit: 0,
      closing: 0,
    });
  });

  test('the comparison with the general ledger lists the voucher that differs and nothing else', async ({
    app,
    testApp,
  }) => {
    const s = await sceneOf(app, testApp);
    const clean = data<{
      available: boolean;
      total: number;
      rows: { voucherNo: string }[];
      byAccount: { difference: number }[];
    }>(await call(s.w.admin, '/stock/reports/comparison'));
    expect(clean.available).toBe(true);
    expect(clean.rows.map((row) => row.voucherNo)).not.toContain(s.receipt1);
    expect(clean.byAccount.every((entry) => entry.difference === 0)).toBe(true);
    // Take the ledger entries of the first receipt away: its stock rows are worth 1.200 (A 1.000 and B 200) and the account shows none.
    const knex = await connectionOf(app).client<Knex>();
    await knex('gl_entries')
      .where({ voucher_no: s.receipt1 })
      .update({ is_cancelled: true });
    try {
      const broken = data<
        typeof clean & {
          rows: {
            voucherNo: string;
            stockValue: number;
            accountValue: number;
            difference: number;
            kind: string;
          }[];
        }
      >(await call(s.w.admin, '/stock/reports/comparison'));
      const row = broken.rows.find((entry) => entry.voucherNo === s.receipt1)!;
      expect(row).toMatchObject({
        kind: 'stock',
        stockValue: 1200,
        accountValue: 0,
        difference: 1200,
      });
      expect(broken.byAccount.some((entry) => entry.difference === 1200)).toBe(
        true,
      );
      // The range starts after the voucher: it is not in it.
      const later = data<typeof broken>(
        await call(s.w.admin, `/stock/reports/comparison?from=${D2}`),
      );
      expect(later.rows.map((entry) => entry.voucherNo)).not.toContain(
        s.receipt1,
      );
    } finally {
      await knex('gl_entries')
        .where({ voucher_no: s.receipt1 })
        .update({ is_cancelled: false });
    }
    // A company that counts by period can compare only after the close: the report says so instead of listing.
    await knex('companies')
      .where({ id: 'main' })
      .update({ inventory_accounting_method: 'periodic' });
    try {
      const periodic = data<{ available: boolean; reason: string }>(
        await call(s.w.admin, '/stock/reports/comparison'),
      );
      expect(periodic).toMatchObject({ available: false, reason: 'periodic' });
    } finally {
      await knex('companies')
        .where({ id: 'main' })
        .update({ inventory_accounting_method: 'perpetual' });
    }
  });

  test('the home answers once with the attention lines, the recent vouchers and the value', async ({
    app,
    testApp,
  }) => {
    const s = await sceneOf(app, testApp);
    expect(
      (
        await entry(s.w, 'receipt', D3, [
          { itemCode: s.a, qty: 1, tWarehouse: s.w1, basicRate: 1 },
        ])
      ).status,
    ).toBe(201);
    const home = data<{
      isNew: boolean;
      attention: {
        drafts?: { count: number };
        glGap?: unknown;
        noOpening?: boolean;
      };
      recent: { type: string; number: string | null }[];
      value: {
        total: number;
        items: number;
        warehouses: number;
        groups: { name: string; value: number }[];
      };
    }>(await call(s.w.admin, '/stock/reports/home'));
    expect(home.isNew).toBe(false);
    expect(home.attention.drafts?.count).toBeGreaterThanOrEqual(1);
    expect(home.attention.noOpening).toBeUndefined();
    expect(home.attention.glGap).toBeUndefined();
    expect(home.recent.length).toBeGreaterThan(0);
    expect(home.recent.length).toBeLessThanOrEqual(5);
    expect(home.value.items).toBeGreaterThanOrEqual(2);
    expect(
      home.value.groups.find((group) => group.name === `Nhóm ${s.w.mark}`)
        ?.value,
    ).toBe(2425);
  });

  test('the Excel file holds the same rows as the screen', async ({
    app,
    testApp,
  }) => {
    const s = await sceneOf(app, testApp);
    // The file is made in the background (the jobs service) like every export: 202 with the task, then the file of the finished task.
    const file = async (
      body: Record<string, unknown>,
    ): Promise<{ status: number; bytes?: ArrayBuffer }> => {
      const started = await s.w.admin.fetch(
        '/stock/reports/export',
        send(body),
      );
      if (started.status !== 202) return { status: started.status };
      const id = ((await started.json()) as { data: { id: string } }).data.id;
      for (let tries = 0; tries < 600; tries += 1) {
        const task = (
          (await (await s.w.admin.fetch(`/excel/tasks/${id}`)).json()) as {
            data: { status: string };
          }
        ).data;
        if (task.status === 'completed') {
          const download = await s.w.admin.fetch(`/excel/tasks/${id}/file`);
          expect(download.headers.get('content-type')).toContain(
            'spreadsheetml',
          );
          return { status: 200, bytes: await download.arrayBuffer() };
        }
        if (!['queued', 'running'].includes(task.status))
          throw new Error(`The export ended as ${task.status}.`);
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      throw new Error('The export did not finish.');
    };
    const response = await file({
      report: 'ledger',
      filters: { item: s.a, warehouse: s.w1, from: D1, to: D3 },
      language: 'vi',
    });
    expect(response.status).toBe(200);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(
      Buffer.from(response.bytes!) as unknown as ArrayBuffer,
    );
    const sheet = book.worksheets[0];
    expect(String(sheet.getRow(1).getCell(1).value)).toBe('Sổ kho');
    // Title, the days, an empty row, the heading, then the three rows of the card.
    const head = sheet.getRow(4);
    expect(String(head.getCell(1).value)).toBe('Ngày');
    expect(sheet.rowCount).toBe(4 + 3);
    expect(Number(sheet.getRow(7).getCell(8).value)).toBe(15);
    expect(Number(sheet.getRow(7).getCell(11).value)).toBe(1725);
    for (const report of [
      'balance',
      'book',
      'summary',
      'comparison',
    ] as const) {
      const other = await file({
        report,
        filters: { item: s.a, warehouse: s.w1, from: D1, to: D3 },
        language: 'en',
      });
      expect(other.status).toBe(200);
    }
    expect(
      (
        await call(
          s.w.admin,
          '/stock/reports/export',
          send({ report: 'nope', filters: {} }),
        )
      ).status,
    ).toBe(400);
  });

  test('the pickers list only what the filter names, by search or by id, and a saved report keeps its filters', async ({
    app,
    testApp,
  }) => {
    const s = await sceneOf(app, testApp);
    const items = data<{ id: string; name: string }[]>(
      await call(
        s.w.admin,
        `/stock/reports/options/item?search=${encodeURIComponent(`Hàng A ${s.w.mark}`)}`,
      ),
    );
    expect(items.map((row) => row.id)).toEqual([s.a]);
    const byId = data<{ id: string }[]>(
      await call(s.w.admin, `/stock/reports/options/item?ids=${s.a},${s.b}`),
    );
    expect(byId.map((row) => row.id).sort()).toEqual([s.a, s.b].sort());
    const warehouses = data<{ id: string }[]>(
      await call(
        s.w.admin,
        `/stock/reports/options/warehouse?search=${encodeURIComponent(`Kho 2 ${s.w.mark}`)}`,
      ),
    );
    expect(warehouses.map((row) => row.id)).toEqual([s.w2]);
    const accounts = data<{ id: string; number: string | null }[]>(
      await call(s.w.admin, '/stock/reports/options/account'),
    );
    expect(accounts.length).toBeGreaterThan(0);
    expect(accounts.every((row) => /^15/u.test(row.number ?? ''))).toBe(true);
    expect((await call(s.w.admin, '/stock/reports/options/nope')).status).toBe(
      400,
    );
    // "Báo cáo đã lưu": the key of a Kho report is saved and read back with the grant of Sổ kho.
    const filters = `item=${s.a}&warehouse=${s.w1}`;
    const saved = await call(
      s.w.admin,
      '/accounting/customReports',
      send({ report: 'stock.ledger', name: `Thẻ kho A ${s.w.mark}`, filters }),
    );
    expect(saved.status).toBe(200);
    const listed = data<{ name: string; filters: string; report: string }[]>(
      await call(s.w.admin, '/accounting/customReports?report=stock.ledger'),
    );
    expect(
      listed.find((row) => row.name === `Thẻ kho A ${s.w.mark}`)?.filters,
    ).toBe(filters);
  });

  test('every route refuses a visitor and a person with no grant', async ({
    app,
    testApp,
  }) => {
    const s = await sceneOf(app, testApp);
    const paths = [
      '/stock/reports/ledger',
      '/stock/reports/balance',
      `/stock/reports/book?item=${s.a}&warehouse=${s.w1}&from=${D1}&to=${D3}`,
      `/stock/reports/summary?from=${D1}&to=${D3}`,
      '/stock/reports/comparison',
      '/stock/reports/home',
      '/stock/reports/options/item',
      '/accounting/customReports?report=stock.ledger',
    ];
    for (const path of paths) {
      const anonymous = await testApp.fetch(
        new Request(`http://localhost${testApp.publicBasePath}/api${path}`),
      );
      expect({ path, status: anonymous.status }).toEqual({ path, status: 401 });
    }
    const name = `khongquyenbc${s.w.mark}`;
    const created = await s.w.admin.fetch(
      '/users',
      send({
        name: 'Không quyền báo cáo kho',
        username: name,
        email: `${name}@example.test`,
        password: 'Member-test-123!',
      }),
    );
    expect(created.status).toBe(201);
    const member = await signIn(testApp, {
      username: name,
      password: 'Member-test-123!',
    });
    for (const path of paths)
      expect({ path, status: (await call(member, path)).status }).toEqual({
        path,
        status: 403,
      });
    expect(
      (
        await call(
          member,
          '/stock/reports/export',
          send({ report: 'ledger', filters: {} }),
        )
      ).status,
    ).toBe(403);
    void app;
  });
}

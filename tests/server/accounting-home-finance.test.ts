// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import { expect } from 'vitest';

import { companyToday } from '../../server/accounting/company-today.js';
import { addDays, dateDiff } from '../../server/accounting/date-math.js';
import { clearResultCache } from '../../server/accounting/reports/result-cache.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { withItemCode } from './item-code';

/**
 * The home page's money figures (`GET /api/accounting/homeFinance`) and the totals of its to-do rows
 * (`GET /api/accounting/homeSummary?detail=true`), under each circular with its shipped chart: nothing while the books are
 * empty, then every figure equal to the one the existing report answers, before and after a period closing.
 */
const options = {
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
};
const PASSWORD = 'Member-test-123!';
const TODAY = companyToday();
const YEAR = TODAY.slice(0, 4);
type Session = Awaited<ReturnType<typeof signIn>>;
type Row = Record<string, unknown>;

const send = (body: unknown) => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});

async function data<T = any>(
  session: Session,
  url: string,
  init?: Parameters<Session['fetch']>[1],
): Promise<T> {
  const response = await session.fetch(url, init);
  const body = (await response.json()) as { data?: T; error?: unknown };
  if (response.status >= 300)
    throw new Error(`${url}: ${response.status} ${JSON.stringify(body.error)}`);
  return body.data as T;
}
const create = async (
  session: Session,
  type: string,
  values: Row,
  lines?: Row,
): Promise<string> =>
  (
    await data<{ id: string }>(
      session,
      `/documents/${type}/records`,
      send({ values, ...withItemCode(type, lines ? { lines } : {}) }),
    )
  ).id;
const approve = (session: Session, type: string, id: string) =>
  data(
    session,
    `/documents/${type}/records/${id}/transitions/submit`,
    send({}),
  );

const CHARTS = [
  {
    chart: 'vn_tt99_2025',
    cash: '111',
    bank: '112',
    equity: '41111',
  },
  {
    chart: 'vn_tt133_2016',
    cash: '1111',
    bank: '1121',
    equity: '4111',
  },
] as const;

for (const spec of CHARTS) {
  const test = createAppTest(options);

  test(`${spec.chart}: the home figures are the reports' figures`, async ({
    app,
    testApp,
    request,
  }) => {
    expect((await request('/accounting/homeFinance')).status).toBe(401);
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const connection = (app as Application).container
      .resolve(databaseManagerToken)
      .connection();
    // A blank installation, then the first setup of the home page.
    for (const table of ['fiscalYears', 'costCenters', 'accounts'])
      await connection.query.deleteFrom(table).allowAllRows().execute();
    await connection.query
      .updateTable('companies')
      .set({
        chartOfAccounts: null,
        costCenter: null,
        roundOffCostCenter: null,
      })
      .where('id', '=', 'main')
      .execute();
    await data(
      admin,
      '/erp/setup',
      send({
        companyName: 'Công ty Thử',
        chart: spec.chart,
        fiscalYearStart: `${YEAR}-01-01`,
      }),
    );

    // Nobody without `accounting.reports` reads the money.
    const username = `home${randomUUID().replaceAll('-', '').slice(0, 6)}`;
    await data(
      admin,
      '/users',
      send({
        name: 'home',
        username,
        email: `${username}@example.test`,
        password: PASSWORD,
      }),
    );
    const stranger = await signIn(testApp, { username, password: PASSWORD });
    expect((await stranger.fetch('/accounting/homeFinance')).status).toBe(403);

    // No entry yet: no figures at all, not noughts.
    expect(await data(admin, '/accounting/homeFinance')).toBeNull();

    const accounts = await connection.query
      .selectFrom('accounts')
      .select(['id', 'accountNumber'])
      .execute<{ id: string; accountNumber: string | null }>();
    const acc = (number: string): string => {
      const found = accounts.find((row) => row.accountNumber === number);
      if (!found) throw new Error(`no account ${number}`);
      return found.id;
    };
    const costCenter = String(
      (
        await connection.query
          .selectFrom('companies')
          .select(['costCenter'])
          .executeTakeFirstOrThrow<{ costCenter: string }>()
      ).costCenter,
    );
    const journal = async (
      postingDate: string,
      debit: string,
      credit: string,
      amount: number,
      remark?: string,
    ) => {
      const line = (account: string, d: number, c: number) => ({
        values: {
          account: acc(account),
          costCenter,
          ...(remark ? { userRemark: remark } : {}),
          debitInAccountCurrency: d,
          creditInAccountCurrency: c,
        },
      });
      const id = await create(
        admin,
        'journalEntry',
        { postingDate },
        { accounts: [line(debit, amount, 0), line(credit, 0, amount)] },
      );
      await approve(admin, 'journalEntry', id);
    };
    const customer = await create(admin, 'customer', { name: 'Khách A' });
    const supplier = await create(admin, 'supplier', {
      name: 'Nhà cung cấp B',
    });
    const uom = await create(admin, 'uom', { name: 'Cái thử' });
    const itemGroup = await create(admin, 'itemGroup', { name: 'Nhóm thử' });
    const item = await create(admin, 'item', {
      name: 'Hàng thử',
      uom,
      itemGroup,
    });
    const invoice = async (
      type: 'salesInvoice' | 'purchaseInvoice',
      postingDate: string,
      dueDate: string,
      rate: number,
      submit = true,
    ) => {
      const id = await create(
        admin,
        type,
        {
          ...(type === 'salesInvoice' ? { customer } : { supplier }),
          postingDate,
          dueDate,
          setPostingTime: true,
        },
        { items: [{ values: { itemCode: item, qty: 1, rate } }] },
      );
      if (submit) await approve(admin, type, id);
      return id;
    };

    await journal(`${YEAR}-01-05`, spec.bank, spec.equity, 100_000_000);
    await journal(`${YEAR}-01-06`, spec.cash, spec.equity, 20_000_000);
    await journal(`${YEAR}-01-10`, '632', spec.cash, 1_000_000);
    await invoice('salesInvoice', `${YEAR}-01-15`, `${YEAR}-01-20`, 4_000_000);
    await invoice('salesInvoice', `${YEAR}-02-15`, `${YEAR}-02-20`, 5_000_000);
    await invoice('salesInvoice', TODAY, addDays(TODAY, 30), 2_000_000);
    await invoice(
      'purchaseInvoice',
      `${YEAR}-02-10`,
      `${YEAR}-02-25`,
      3_000_000,
    );
    await invoice('purchaseInvoice', TODAY, addDays(TODAY, 3), 800_000);
    await invoice('salesInvoice', TODAY, TODAY, 100_000, false);
    const payment = await create(admin, 'paymentEntry', {
      paymentType: 'receive',
      postingDate: TODAY,
      paidAmount: 700_000,
      partyType: 'customer',
      party: customer,
      paidTo: acc(spec.cash),
    });
    await approve(admin, 'paymentEntry', payment);

    const summary = await data<Row & Record<string, any>>(
      admin,
      '/accounting/homeSummary?detail=true',
    );
    expect(summary.currency).toBe('VND');
    expect(summary.overdueSales).toMatchObject({
      count: 2,
      amount: 9_000_000,
    });
    expect(summary.overduePurchase).toMatchObject({
      count: 1,
      amount: 3_000_000,
    });
    expect(summary.purchaseDueSoon).toMatchObject({
      count: 1,
      amount: 800_000,
    });
    // The earliest due day under each row owed: past due for the overdue ones, the nearest for those falling due.
    expect(summary.overdueSales.oldestDue).toBe(`${YEAR}-01-20`);
    expect(summary.overduePurchase.oldestDue).toBe(`${YEAR}-02-25`);
    expect(summary.purchaseDueSoon.oldestDue).toBe(addDays(TODAY, 3));
    expect(summary.unallocatedPayments).not.toHaveProperty('oldestDue');
    expect(summary.unallocatedPayments).toMatchObject({
      count: 1,
      amount: 700_000,
    });
    // "Còn dở", not "Đang chờ bạn": an unmatched payment is unfinished work, nobody waits on this person for it.
    expect(summary.unallocatedPayments.group).toBe('open');
    expect(summary.draftSales).toMatchObject({ count: 1 });
    expect(Date.parse(summary.draftSales.oldest)).not.toBeNaN();
    // A kind of work with nothing in it is not in the detail answer.
    expect(summary).not.toHaveProperty('approvals');
    expect(summary.overdueSales).toMatchObject({
      module: 'sales',
      group: 'overdue',
      urgency: 'high',
    });
    expect(summary.draftSales).toMatchObject({
      module: 'sales',
      group: 'open',
      urgency: 'low',
    });
    // Most urgent first, the card "làm trước" is the first and the groups do not repeat it.
    expect(summary.order[0]).toBe(summary.focus.key);
    expect(summary.order).toHaveLength(
      Object.values(summary.groups as Record<string, string[]>).flat().length +
        1,
    );
    expect(
      Object.values(summary.groups as Record<string, string[]>).flat(),
    ).not.toContain(summary.focus.key);
    // The module homes' answer is unchanged: counts only.
    const plain = await data<Row>(admin, '/accounting/homeSummary');
    expect(plain.overdueSales).toEqual({ count: 2, capped: false });
    expect(plain).not.toHaveProperty('overduePurchase');
    // A person with no role gets no document rows, only their own (empty) approvals.
    const none = await data<Row>(
      stranger,
      '/accounting/homeSummary?detail=true',
    );
    expect(Object.keys(none).sort()).toEqual([
      'currency',
      'focus',
      'groups',
      'order',
    ]);
    expect(none.order).toEqual([]);
    expect(none.focus).toBeNull();

    /** Every figure of the home page beside what the reports answer. */
    const compare = async () => {
      clearResultCache();
      const home = await data(admin, '/accounting/homeFinance');
      const trial = await data(
        admin,
        `/accounting/reports/trialBalance?from=${YEAR}-01-01&to=${TODAY}`,
      );
      const closingOf = (number: string) => {
        const row = trial.rows.find(
          (item: { account: string }) => item.account === acc(number),
        );
        return (row?.closingDebit ?? 0) - (row?.closingCredit ?? 0);
      };
      const sumOf = (ids: string[]) =>
        trial.rows
          .filter((row: { account: string }) => ids.includes(row.account))
          .reduce(
            (
              sum: number,
              row: { closingDebit: number; closingCredit: number },
            ) => sum + row.closingDebit - row.closingCredit,
            0,
          );
      expect(home.cash.accounts).toContain(acc(spec.cash));
      expect(home.bank.accounts).toContain(acc(spec.bank));
      expect(home.cash.amount).toBe(sumOf(home.cash.accounts));
      expect(home.bank.amount).toBe(sumOf(home.bank.accounts));
      expect(home.cash.amount).toBe(closingOf(spec.cash));
      expect(home.bank.amount).toBe(100_000_000);
      for (const [side, accountType] of [
        ['receivable', 'receivable'],
        ['payable', 'payable'],
      ] as const) {
        const aging = await data(
          admin,
          `/accounting/reports/aging?accountType=${accountType}&reportDate=${TODAY}&mode=summary`,
        );
        expect(home[side].outstanding).toBe(aging.totals.outstanding);
        expect(home[side].overdue).toBe(
          aging.totals.buckets.reduce((a: number, b: number) => a + b, 0),
        );
      }
      expect(home.payable).toEqual({
        outstanding: 3_800_000,
        overdue: 3_000_000,
        notDue: 800_000,
        topOverdue: {
          partyType: 'supplier',
          party: expect.any(String),
          name: 'Nhà cung cấp B',
          amount: 3_000_000,
        },
      });
      expect(home.receivable.notDue + home.receivable.overdue).toBe(
        home.receivable.outstanding,
      );
      expect(home.receivable.topOverdue).toMatchObject({
        partyType: 'customer',
        name: 'Khách A',
      });
      // The balances at the start of the month: nothing before the books begin in January, else what January left.
      const january = TODAY.slice(5, 7) === '01';
      expect(home.bank.monthStart).toBe(january ? 0 : 100_000_000);
      expect(home.cash.monthStart).toBe(january ? 0 : 19_000_000);
      const running = home.months.filter(
        (month: { current: boolean }) => month.current,
      );
      expect(running).toHaveLength(1);
      expect(running[0].through).toBe(TODAY);
      const profit = await data(
        admin,
        '/accounting/financial/profitAndLoss',
        send({
          filterBasedOn: 'fiscalYear',
          fromFiscalYear: home.fiscalYear.id,
          toFiscalYear: home.fiscalYear.id,
          periodicity: 'monthly',
          accumulatedValues: false,
        }),
      );
      const series = (name: string) =>
        profit.chart.datasets.find(
          (item: { name: string }) => item.name === name,
        ).values;
      expect(home.months).toHaveLength(12);
      expect(home.months.map((m: { revenue: number }) => m.revenue)).toEqual(
        series('Income').map((value: number | null) => value ?? 0),
      );
      expect(home.months.map((m: { expense: number }) => m.expense)).toEqual(
        series('Expense').map((value: number | null) => value ?? 0),
      );
      // The daily balance of cash and bank: thirty days ending today, the last point the money on hand, each day the opening
      // plus what was posted up to it.
      expect(home.daily).toHaveLength(
        Math.min(30, dateDiff(TODAY, `${YEAR}-01-05`) + 1),
      );
      expect(home.daily.at(-1)).toEqual({
        date: TODAY,
        balance: home.cash.amount + home.bank.amount,
      });
      const bankCash = [...home.cash.accounts, ...home.bank.accounts];
      for (const point of [home.daily[0], home.daily.at(-1)]) {
        const ledger = await data(
          admin,
          `/accounting/reports/trialBalance?from=${YEAR}-01-01&to=${point.date}`,
        );
        const closing = ledger.rows
          .filter((row: { account: string }) => bankCash.includes(row.account))
          .reduce(
            (
              sum: number,
              row: { closingDebit: number; closingCredit: number },
            ) => sum + row.closingDebit - row.closingCredit,
            0,
          );
        expect(point.balance).toBe(closing);
      }
      // A day that took money out is the largest fall, with the remarks of its voucher; none when no day fell.
      if (home.dropDay) {
        expect(home.dropDay.amount).toBeLessThan(0);
        expect(
          home.daily.some(
            (point: { date: string }) => point.date === home.dropDay.date,
          ),
        ).toBe(true);
      }
      return home;
    };

    const before = await compare();
    expect(before.months[0]).toMatchObject({
      revenue: 4_000_000,
      expense: 1_000_000,
    });

    // The books of January are closed: its profit moves to equity, its revenue and expense stay on the chart.
    const closing = await create(admin, 'periodClosingVoucher', {
      fiscalYear: before.fiscalYear.id,
      closingAccountHead: acc('4212'),
      remarks: 'Kết chuyển tháng 1',
      periodStartDate: `${YEAR}-01-01`,
      periodEndDate: `${YEAR}-01-31`,
    });
    await approve(admin, 'periodClosingVoucher', closing);
    const until = Date.now() + 20_000;
    for (;;) {
      const row = await connection.query
        .selectFrom('periodClosingVouchers')
        .select(['gleProcessingStatus'])
        .where('id', '=', closing)
        .executeTakeFirstOrThrow<{ gleProcessingStatus: string }>();
      if (row.gleProcessingStatus === 'completed') break;
      if (Date.now() > until) throw new Error('the closing did not finish');
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const after = await compare();
    expect(after.months[0]).toMatchObject({
      revenue: 4_000_000,
      expense: 1_000_000,
    });
    expect(after.cash.amount).toBe(before.cash.amount);
    expect(after.receivable).toEqual(before.receivable);

    // The books of the last days: a payroll paid from the bank is the day cash and bank fell the most, with its remarks.
    const payday = TODAY > `${YEAR}-01-13` ? addDays(TODAY, -2) : TODAY;
    await journal(payday, '632', spec.bank, 5_000_000, 'Trả lương');
    clearResultCache();
    const paid = await data(admin, '/accounting/homeFinance');
    expect(paid.bank.amount).toBe(95_000_000);
    expect(paid.daily.at(-1).balance).toBe(paid.cash.amount + paid.bank.amount);
    expect(paid.dropDay).toEqual({
      date: payday,
      amount: payday === TODAY ? -4_300_000 : -5_000_000,
      note: 'Trả lương',
    });
    expect(
      paid.daily.find((p: { date: string }) => p.date === payday),
    ).toBeDefined();
    // Nobody without `accounting.reports` reads the series either.
    expect((await stranger.fetch('/accounting/homeFinance')).status).toBe(403);
  });
}

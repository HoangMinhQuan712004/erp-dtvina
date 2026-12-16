import { randomUUID } from 'node:crypto';
import path from 'node:path';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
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
 * Switching parts off, stage 2b (docs/design/tat-phan-he.md): a new installation whose project has neither Kế toán nor
 * Nhóm hàng. The company is declared with its name and tax code, every stock voucher posts underneath, and no answer
 * shows the books.
 */
const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
}).format(new Date());
const lastYear = Number(today.slice(0, 4)) - 1;
const mark = randomUUID().slice(0, 6);

const appOf = (regime: 'TT99' | 'TT133') =>
  createAppTest({
    createServer: createStandaloneServer,
    config: {
      app: { publicOrigin: 'http://localhost' },
      auth: { secret: 'test-auth-secret-at-least-32-characters' },
      features: {
        disabled: ['accounting', 'itemGroup'],
        accountingRegime: regime,
      },
    },
  });

/** Words of the books nobody who keeps stock may read in a refusal. */
const BOOK_WORDS =
  /account|cost cent|fiscal|accounting period|tài khoản|trung tâm chi phí|năm tài chính|kỳ kế toán/iu;

const numberOf = (value: unknown) => Number(value ?? 0);
const round = (value: number) => Math.round(value * 100) / 100;

/** Debits equal credits, and the stock ledger's value is what the stock accounts hold. */
async function booksAgree(app: Application, after: string) {
  const knex = await connectionOf(app).client<Knex>();
  const gl = await knex('gl_entries as g')
    .join('accounts as a', 'a.id', 'g.account')
    .where('g.is_cancelled', false)
    .select('a.account_type as type', 'g.debit as debit', 'g.credit as credit');
  const debit = gl.reduce((sum, row) => sum + numberOf(row.debit), 0);
  const credit = gl.reduce((sum, row) => sum + numberOf(row.credit), 0);
  const stockAccounts = gl
    .filter((row) => row.type === 'stock')
    .reduce((sum, row) => sum + numberOf(row.debit) - numberOf(row.credit), 0);
  const ledger = await knex('stock_ledger_entries')
    .where('is_cancelled', false)
    .sum({ value: 'stock_value_difference' })
    .first();
  expect([after, round(debit)]).toEqual([after, round(credit)]);
  expect([after, round(stockAccounts)]).toEqual([
    after,
    round(numberOf(ledger?.value)),
  ]);
}

async function onHand(app: Application, item: string, warehouse: string) {
  const knex = await connectionOf(app).client<Knex>();
  const row = await knex('stock_bins')
    .where({ item_code: item, warehouse })
    .first('actual_qty', 'stock_value');
  return [numberOf(row?.actual_qty), round(numberOf(row?.stock_value))];
}

/** `TK D amount` lines of a voucher. */
async function entries(app: Application, id: string): Promise<string[]> {
  const knex = await connectionOf(app).client<Knex>();
  const rows = await knex('gl_entries as g')
    .join('accounts as a', 'a.id', 'g.account')
    .where('g.voucher_no', id)
    .where('g.is_cancelled', false)
    .select(
      'a.account_number as number',
      'g.debit as debit',
      'g.credit as credit',
    );
  return rows
    .map(
      (row) =>
        `${String(row.number)} ${numberOf(row.debit) ? `D ${numberOf(row.debit)}` : `C ${numberOf(row.credit)}`}`,
    )
    .sort();
}

async function voucher(
  app: Application,
  admin: Session,
  type: 'stockEntry' | 'stockReconciliation',
  values: Row,
  items: Row[],
) {
  const made = await call(
    admin,
    `/documents/${type}/records`,
    send({
      values: { postingDate: today, ...values },
      lines: { items: items.map((row) => ({ values: row })) },
    }),
  );
  expect([type, made.status, made.body.error]).toEqual([type, 201, undefined]);
  // What comes back names no account.
  expect(JSON.stringify(made.body.data)).not.toMatch(
    /expenseAccount|costCenter|shortageAccount|surplusAccount|itemGroup/u,
  );
  const id = made.body.data!.id;
  const done = await step(admin, type, id, 'submit');
  expect([type, done.status, done.body.error]).toEqual([type, 200, undefined]);
  await booksAgree(app, `${type} ${JSON.stringify(values)}`);
  return id;
}

async function scenario(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
  regime: 'TT99' | 'TT133',
) {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);

  // The company: name and tax code only.
  const declared = await call(
    admin,
    '/erp/setup',
    send({ companyName: `Công ty ${mark}`, taxId: '0101234567' }),
  );
  expect([declared.status, declared.body.error]).toEqual([200, undefined]);
  expect(declared.body.data).toMatchObject({ declared: true, guide: null });
  const company = await connectionOf(app)
    .query.selectFrom('companies')
    .selectAll()
    .where('id', '=', 'main')
    .executeTakeFirstOrThrow<Row>();
  const stockSettings = await connectionOf(app)
    .query.selectFrom('stockSettings')
    .select(['valuationMethod'])
    .where('id', '=', 'main')
    .executeTakeFirstOrThrow<Row>();
  expect([
    company.chartOfAccounts,
    stockSettings.valuationMethod,
    Boolean(company.enableItemWiseInventoryAccount),
  ]).toEqual([
    regime === 'TT99' ? 'vn_tt99_2025' : 'vn_tt133_2016',
    'Moving Average',
    true,
  ]);

  const shown = await call(admin, '/accounting/company');
  expect(shown.status).toBe(200);
  expect(shown.body.data).not.toHaveProperty('defaultInventoryAccount');

  const uom = await create(admin, 'uom', { name: `Cái ${mark}` });
  const store = await create(admin, 'warehouse', { name: `Kho A ${mark}` });
  const shop = await create(admin, 'warehouse', { name: `Kho B ${mark}` });
  const transit = await create(admin, 'warehouse', {
    name: `Kho đang đi ${mark}`,
    warehouseType: 'Kho đang đi đường',
  });
  const item = await create(admin, 'item', { name: `Hàng ${mark}`, uom });
  const refused = await call(
    admin,
    '/documents/item/records',
    send({ values: { name: 'x', uom, itemGroup: 'x' }, code: 'X-1' }),
  );
  expect([refused.status, refused.body.error?.reason]).toEqual([
    400,
    'FIELD_NOT_ALLOWED',
  ]);
  const read = await call(admin, `/documents/item/records/${item}`);
  expect(read.body.data).not.toHaveProperty('itemGroup');
  expect(read.body.data).not.toHaveProperty('lines.taxes');

  const results: Record<string, string[]> = {};
  const note = async (name: string, id: string) => {
    results[name] = await entries(app, id);
  };

  const opening = await voucher(
    app,
    admin,
    'stockReconciliation',
    { purpose: 'openingStock' },
    [{ itemCode: item, warehouse: store, qty: 10, valuationRate: 100 }],
  );
  await note('Tồn đầu kỳ', opening);
  // An item nobody grouped is goods: 156 in both regimes.
  expect(results['Tồn đầu kỳ']).toEqual(['156 D 1000', '3388 C 1000']);
  expect(await onHand(app, item, store)).toEqual([10, 1000]);

  const receipt = await voucher(
    app,
    admin,
    'stockEntry',
    { stockEntryType: 'stock-entry-type-receipt' },
    [{ itemCode: item, qty: 10, tWarehouse: store, basicRate: 200 }],
  );
  await note('Nhập kho', receipt);
  expect(await onHand(app, item, store)).toEqual([20, 3000]);

  const issue = await voucher(
    app,
    admin,
    'stockEntry',
    { stockEntryType: 'stock-entry-type-issue' },
    [{ itemCode: item, qty: 4, sWarehouse: store }],
  );
  await note('Xuất kho', issue);
  expect(await onHand(app, item, store)).toEqual([16, 2400]);

  const moved = await voucher(
    app,
    admin,
    'stockEntry',
    { stockEntryType: 'stock-entry-type-transfer' },
    [{ itemCode: item, qty: 2, sWarehouse: store, tWarehouse: shop }],
  );
  await note('Chuyển một bước', moved);
  expect(await onHand(app, item, shop)).toEqual([2, 300]);

  const sent = await voucher(
    app,
    admin,
    'stockEntry',
    { stockEntryType: 'stock-entry-type-transit', toWarehouse: shop },
    [{ itemCode: item, qty: 2, sWarehouse: store, tWarehouse: transit }],
  );
  await note('Chuyển hai bước, gửi', sent);
  const draft = await call(admin, `/stock/entries/${sent}/receive-draft`);
  expect(draft.status).toBe(200);
  const { header, items } = draft.body.data as unknown as {
    header: Row;
    items: Row[];
  };
  expect(header).not.toHaveProperty('costCenter');
  const received = await voucher(
    app,
    admin,
    'stockEntry',
    { ...header, toWarehouse: shop },
    items.map((row) => ({ ...row, tWarehouse: shop })),
  );
  await note('Chuyển hai bước, nhận', received);
  expect(await onHand(app, item, shop)).toEqual([4, 600]);
  expect(await onHand(app, item, store)).toEqual([12, 1800]);

  // With stock moved, the default method changes only from a set day.
  const locked = await call(
    admin,
    '/settings/stock',
    send({ valuationMethod: 'FIFO' }, 'PUT'),
  );
  expect([locked.status, locked.body.error?.reason]).toEqual([
    400,
    'ACCOUNTING_STOCK_METHOD_LOCKED',
  ]);

  const short = await voucher(
    app,
    admin,
    'stockReconciliation',
    { purpose: 'stockReconciliation' },
    [{ itemCode: item, warehouse: store, qty: 11 }],
  );
  await note('Kiểm kê thiếu', short);
  const over = await voucher(
    app,
    admin,
    'stockReconciliation',
    { purpose: 'stockReconciliation' },
    [{ itemCode: item, warehouse: store, qty: 13 }],
  );
  await note('Kiểm kê thừa', over);
  expect(await onHand(app, item, store)).toEqual([13, 1950]);

  const cancelled = await step(admin, 'stockEntry', issue, 'cancel');
  expect([cancelled.status, cancelled.body.error]).toEqual([200, undefined]);
  await booksAgree(app, 'cancel');
  expect((await onHand(app, item, store))[0]).toBe(17);

  // A voucher of the year before: its fiscal year is made on the way.
  const older = await voucher(
    app,
    admin,
    'stockEntry',
    {
      stockEntryType: 'stock-entry-type-receipt',
      setPostingTime: true,
      postingDate: `${lastYear}-06-15`,
    },
    [{ itemCode: item, qty: 1, tWarehouse: store, basicRate: 100 }],
  );
  await note('Phiếu lùi năm trước', older);
  const years = await connectionOf(app)
    .query.selectFrom('fiscalYears')
    .select(['name'])
    .orderBy('name')
    .execute<{ name: string }>();
  expect(years.map((row) => row.name)).toEqual([
    String(lastYear),
    String(lastYear + 1),
  ]);

  // Refusals a stock keeper meets speak of no book.
  const tooMany = await call(
    admin,
    '/documents/stockEntry/records',
    send({
      values: {
        stockEntryType: 'stock-entry-type-issue',
        postingDate: today,
      },
      lines: {
        items: [{ values: { itemCode: item, qty: 999, sWarehouse: store } }],
      },
    }),
  );
  const rejected = await step(
    admin,
    'stockEntry',
    tooMany.body.data!.id,
    'submit',
  );
  expect(rejected.status).toBeGreaterThanOrEqual(400);
  expect(rejected.body.error?.message).not.toMatch(BOOK_WORDS);

  // Shown to nobody: the entries a draft would make, the accounts of the panels.
  const preview = await call(
    admin,
    `/stock/entries/${tooMany.body.data!.id}/preview`,
  );
  expect(
    (preview.body.data as unknown as { entries: unknown[] }).entries,
  ).toEqual([]);
  const panel = await call(admin, `/stock/items/${item}/panel`);
  expect(panel.body.data).toMatchObject({
    stockAccount: null,
    groupName: null,
  });
  expect(
    (await call(admin, `/accounting/ledger/entries/stockEntry/${receipt}`))
      .status,
  ).toBe(404);

  return { item, store, receipt, results };
}

for (const regime of ['TT133', 'TT99'] as const) {
  const test = appOf(regime);
  test(
    `${regime}: without Kế toán and Nhóm hàng every stock voucher posts and nothing shows the books`,
    { timeout: 240_000 },
    async ({ app, testApp }) => {
      const world = await scenario(app, testApp, regime);

      // Switching Kế toán on again is a change of the configuration: the same database, a server without that ceiling.
      const base = `http://localhost${testApp.publicBasePath.replace(/\/$/u, '')}/api`;
      const peer = await createStandaloneServer({
        viteDevUrl: false,
        configPath: testApp.config.path,
        env: {
          APP_STORAGE_DIR: path.join(
            testApp.config.directory,
            `storage-${mark}-${regime}`,
          ),
          SNOWFLAKE_WORKER_ID: '1',
          FEATURES_DISABLED: 'itemGroup',
        },
      });
      try {
        const signedIn = await peer.fetch(
          new Request(`${base}/auth/sign-in/username`, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              origin: 'http://localhost',
            },
            body: JSON.stringify(DEFAULT_ADMIN_CREDENTIALS),
          }),
        );
        const cookie = signedIn.headers
          .getSetCookie()
          .map((value) => value.split(';')[0])
          .join('; ');
        const response = await peer.fetch(
          new Request(
            `${base}/accounting/ledger/entries/stockEntry/${world.receipt}`,
            { headers: { cookie } },
          ),
        );
        expect(response.status).toBe(200);
        const read = JSON.stringify(await response.json());
        for (const line of world.results['Nhập kho'])
          expect(read).toContain(line.split(' ')[0]);
      } finally {
        await peer.close();
      }
    },
  );
}

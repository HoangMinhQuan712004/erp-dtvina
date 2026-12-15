import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import {
  call,
  connectionOf,
  create,
  glOf,
  send,
  step,
  type Row,
  type Session,
} from './accounting-fx-world.js';

/**
 * Prints of real stock vouchers on the standard forms 01 - VT, 02 - VT and 05 - VT, for one regime: the template is the one of the
 * company's circular, the number, the date, the warehouse, the lines, the total, the total in words and the accounts Nợ and Có
 * are the voucher's own (the entries it made), and what the application does not hold stays dots.
 */

export type Regime = 'tt99' | 'tt133';
type TestApp = Parameters<typeof signIn>[0];

const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
}).format(new Date());
const mark = randomUUID().slice(0, 6);

interface World {
  admin: Session;
  uom: string;
  itemGroup: string;
  warehouse: string;
  other: string;
  nameA: string;
  nameB: string;
}

export async function build(testApp: TestApp, chart: string): Promise<World> {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  expect(
    (await call(admin, '/accounting/charts/load', send({ template: chart })))
      .status,
  ).toBe(200);
  const year = Number(today.slice(0, 4));
  await create(admin, 'fiscalYear', {
    name: String(year),
    yearStartDate: `${year}-01-01`,
    yearEndDate: `${year}-12-31`,
  });
  const nameA = `Kho A ${mark}`;
  const nameB = `Kho B ${mark}`;
  return {
    admin,
    uom: await create(admin, 'uom', { name: `Cái ${mark}` }),
    itemGroup: await create(admin, 'itemGroup', { name: `Nhóm ${mark}` }),
    warehouse: await create(admin, 'warehouse', {
      name: nameA,
      addressLine1: '12 Nguyễn Huệ',
      city: 'Quận 1',
    }),
    other: await create(admin, 'warehouse', { name: nameB }),
    nameA,
    nameB,
  };
}

const newItem = (w: World, name: string) =>
  create(w.admin, 'item', {
    name,
    uom: w.uom,
    itemGroup: w.itemGroup,
    valuationMethod: 'Moving Average',
  });

async function accountId(app: Application, number: string): Promise<string> {
  const knex = await connectionOf(app).client<Knex>();
  const row = await knex('accounts')
    .where({ account_number: number, is_group: false })
    .first('id');
  if (!row) throw new Error(`No account ${number}`);
  return String(row.id);
}

async function entry(
  w: World,
  type: 'receipt' | 'issue' | 'transfer',
  items: Row[],
  extra: Row = {},
): Promise<string> {
  const made = await call(
    w.admin,
    '/documents/stockEntry/records',
    send({
      values: {
        stockEntryType: `stock-entry-type-${type}`,
        postingDate: today,
        ...extra,
      },
      lines: { items: items.map((values) => ({ values })) },
    }),
  );
  expect(made.status).toBe(201);
  const id = made.body.data!.id as string;
  expect((await step(w.admin, 'stockEntry', id, 'submit')).status).toBe(200);
  return id;
}

/** The text of a print (`pdftotext -layout`), with the file kept out of the way. */
async function printed(
  w: World,
  type: string,
  id: string,
  label: string,
  regime: Regime,
): Promise<string> {
  const response = await w.admin.fetch(`/print/documents/${type}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost',
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: JSON.stringify({
      ids: [id],
      labels: {},
      output: 'pdf',
      letterhead: true,
    }),
  });
  expect(response.status).toBe(200);
  const bytes = Buffer.from(await response.arrayBuffer());
  expect(bytes.subarray(0, 4).toString()).toBe('%PDF');
  const dir = mkdtempSync(path.join(tmpdir(), 'stock-print-'));
  try {
    const file = path.join(dir, 'voucher.pdf');
    writeFileSync(file, bytes);
    // `STOCK_PRINT_OUT=<folder>` keeps the PDFs, to look at them next to the pages of the circular (storage/ui-workflow/kho/k2p/).
    if (process.env.STOCK_PRINT_OUT)
      writeFileSync(
        path.join(process.env.STOCK_PRINT_OUT, `${regime}-${label}.pdf`),
        bytes,
      );
    return execFileSync('pdftotext', ['-layout', file, '-'], {
      encoding: 'utf8',
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The text with runs of spaces made one, so a label and its value are found whatever the layout spaced between them. */
const flat = (text: string): string => text.replace(/[ \t]+/gu, ' ');

/** The accounts the live entries of a voucher debit and credit, each once with the sum written on it. */
async function sides(app: Application, id: string) {
  const knex = await connectionOf(app).client<Knex>();
  const add = (list: [string, number][], number: string, amount: number) => {
    const found = list.find(([key]) => key === number);
    if (found) found[1] += amount;
    else list.push([number, amount]);
  };
  const debit: [string, number][] = [];
  const credit: [string, number][] = [];
  for (const row of (await glOf(app, id)) as Row[]) {
    if (row.isCancelled === true || row.isCancelled === 1) continue;
    const found = await knex('accounts')
      .where({ id: String(row.account) })
      .first('account_number');
    const number = String(found?.account_number);
    if (Number(row.debit ?? 0) > 0) add(debit, number, Number(row.debit));
    if (Number(row.credit ?? 0) > 0) add(credit, number, Number(row.credit));
  }
  return { debit, credit };
}

const CIRCULAR: Record<Regime, string> = {
  tt99: '99/2025/TT-BTC',
  tt133: '133/2016/TT-BTC',
};
const OTHER: Record<Regime, string> = {
  tt99: '133/2016/TT-BTC',
  tt133: '99/2025/TT-BTC',
};

export async function runStockPrints(
  app: Application,
  testApp: TestApp,
  chart: string,
  regime: Regime,
): Promise<void> {
  const w = await build(testApp, chart);
  const tin = await newItem(w, `Thép tấm ${mark}`);
  const bolt = await newItem(w, `Bu lông ${mark}`);
  const counter = await accountId(app, '3388');

  // ---------------------------------------------------------------- 01 - VT
  const receipt = await entry(w, 'receipt', [
    {
      itemCode: tin,
      qty: 10,
      tWarehouse: w.warehouse,
      basicRate: 100,
      expenseAccount: counter,
    },
    {
      itemCode: bolt,
      qty: 5,
      tWarehouse: w.warehouse,
      basicRate: 200,
      expenseAccount: counter,
    },
  ]);
  const receiptText = flat(
    await printed(w, 'stockEntry', receipt, 'phieu-nhap-kho', regime),
  );
  expect(receiptText).toContain('PHIẾU NHẬP KHO');
  expect(receiptText).toContain('Mẫu số 01 - VT');
  expect(receiptText).toContain(CIRCULAR[regime]);
  expect(receiptText).not.toContain(OTHER[regime]);
  expect(receiptText).toMatch(/Số: PNK-\d{4}-\d{5}/u);
  // The title's date is the posting date, the place is the warehouse of the rows with its address.
  const [year, month, day] = today.split('-');
  expect(receiptText).toContain(`Ngày ${day} tháng ${month} năm ${year}`);
  expect(receiptText).toContain(`Nhập tại kho: ${w.nameA}`);
  expect(receiptText).toContain('12 Nguyễn Huệ, Quận 1');
  // Nợ and Có are the accounts of the entries the voucher made.
  const made = await sides(app, receipt);
  expect(made.debit.map(([number]) => number)).toEqual(['156']);
  expect(made.credit.map(([number]) => number)).toEqual(['3388']);
  expect(receiptText).toMatch(/Nợ 156\b/u);
  expect(receiptText).toMatch(/Có 3388\b/u);
  // The rows and the total: the total is the sum the ledger made, and it is written in words.
  expect(receiptText).toContain(`Thép tấm ${mark}`);
  expect(receiptText).toContain(`Bu lông ${mark}`);
  expect(receiptText).toContain('1.000');
  expect(receiptText).toMatch(/Cộng x x x x x 2\.000/u);
  expect(made.debit.reduce((sum, [, amount]) => sum + amount, 0)).toBe(2000);
  expect(receiptText).toMatch(
    /Tổng số tiền \(viết bằng chữ\): Hai nghìn đồng/u,
  );
  // What the application does not keep is dots: the deliverer, "theo", the original documents.
  expect(receiptText).toMatch(/Họ và tên người giao:\.{5,}/u);
  expect(receiptText).toMatch(/Số chứng từ gốc kèm theo:\.{5,}/u);
  expect(receiptText).toContain(
    regime === 'tt99' ? 'Ghi chú: Tùy theo đặc điểm' : 'Kế toán trưởng',
  );
  if (regime === 'tt133') expect(receiptText).not.toContain('Ghi chú');

  // ---------------------------------------------------------------- 02 - VT
  const issue = await entry(w, 'issue', [
    { itemCode: tin, qty: 4, sWarehouse: w.warehouse },
  ]);
  const issueText = flat(
    await printed(w, 'stockEntry', issue, 'phieu-xuat-kho', regime),
  );
  expect(issueText).toContain('PHIẾU XUẤT KHO');
  expect(issueText).toContain('Mẫu số 02 - VT');
  expect(issueText).toContain(CIRCULAR[regime]);
  expect(issueText).toMatch(/Số: PXK-\d{4}-\d{5}/u);
  expect(issueText).toContain(`Xuất tại kho (ngăn lô): ${w.nameA}`);
  const out = await sides(app, issue);
  expect(out.debit.map(([number]) => number)).toEqual(['632']);
  expect(out.credit.map(([number]) => number)).toEqual(['156']);
  expect(issueText).toMatch(/Nợ 632\b/u);
  expect(issueText).toMatch(/Có 156\b/u);
  expect(issueText).toMatch(/Cộng x x x x x 400/u);
  expect(issueText).toMatch(/Bốn trăm đồng/u);
  expect(issueText).toMatch(/Họ và tên người nhận hàng:\.{3,}/u);
  // The reason is the voucher's own remarks; with none it is the name of its type, never the dots and never the bare purpose.
  expect(issueText).toMatch(/Lý do xuất kho: [\p{L}]/u);
  expect(issueText).not.toMatch(/Lý do xuất kho:\s*\.{3,}/u);
  expect(issueText).toContain('Giám đốc');

  // ------------------------------------------------- a transfer on 02 - VT
  const transfer = await entry(
    w,
    'transfer',
    [{ itemCode: bolt, qty: 3, sWarehouse: w.warehouse, tWarehouse: w.other }],
    { remarks: 'Điều kho cho cửa hàng' },
  );
  const transferText = flat(
    await printed(w, 'stockEntry', transfer, 'phieu-chuyen-kho', regime),
  );
  expect(transferText).toContain('PHIẾU XUẤT KHO');
  expect(transferText).toMatch(/Số: PCK-\d{4}-\d{5}/u);
  expect(transferText).toContain(`Xuất tại kho (ngăn lô): ${w.nameA}`);
  // The circular has no form for a transfer: the warehouse it goes to is written in the reason.
  expect(transferText).toContain(`chuyển đến ${w.nameB}`);
  // The remarks lead the reason, the destination follows.
  expect(transferText).toContain(
    `Lý do xuất kho: Điều kho cho cửa hàng, chuyển đến ${w.nameB}`,
  );
  // A transfer between two warehouses of one unit makes no entry: Nợ and Có are dots.
  expect((await sides(app, transfer)).debit).toEqual([]);
  expect(transferText).not.toMatch(/Nợ \d/u);
  expect(transferText).not.toMatch(/Có \d/u);

  // ---------------------------------------------------------------- 05 - VT
  // The books hold 6 steel (10 in, 4 out) and 5 bolts of which 3 moved to the other warehouse: 2 left here.
  const made5 = await call(
    w.admin,
    '/documents/stockReconciliation/records',
    send({
      values: {
        purpose: 'stockReconciliation',
        postingDate: today,
        setWarehouse: w.warehouse,
      },
      lines: {
        items: [
          { values: { itemCode: tin, warehouse: w.warehouse, qty: 4 } },
          { values: { itemCode: bolt, warehouse: w.warehouse, qty: 3 } },
        ],
      },
    }),
  );
  expect(made5.status).toBe(201);
  const count = made5.body.data!.id as string;
  expect(
    (await step(w.admin, 'stockReconciliation', count, 'submit')).status,
  ).toBe(200);
  const countText = flat(
    await printed(w, 'stockReconciliation', count, 'bien-ban-kiem-ke', regime),
  );
  expect(countText).toContain(
    regime === 'tt99'
      ? 'BIÊN BẢN TỔNG HỢP KIỂM KÊ VẬT TƯ'
      : 'BIÊN BẢN KIỂM KÊ VẬT TƯ',
  );
  expect(countText).toContain('Mẫu số 05 - VT');
  expect(countText).toContain(CIRCULAR[regime]);
  expect(countText).not.toContain(OTHER[regime]);
  if (regime === 'tt99') expect(countText).toMatch(/Số: KK-\d{4}-\d{5}/u);
  else expect(countText).not.toMatch(/Số:/u);
  expect(countText).toContain(
    regime === 'tt99' ? 'Ban kiểm kê/Hội đồng kiểm kê gồm' : 'Ban kiểm kê gồm',
  );
  expect(countText).toContain(
    regime === 'tt99' ? 'Trưởng ban/Chủ tịch Hội đồng' : 'Trưởng ban kiểm kê',
  );
  // The circular has no place for the warehouse of a count; "Bộ phận" (bộ phận sử dụng) of the corner holds it.
  expect(countText).toContain(`Bộ phận: ${w.nameA}`);
  expect(countText).toContain(`Thép tấm ${mark}`);
  // Steel: book 6 × 100 = 600, counted 4 × 100 = 400, short by 2 (200). Bolts: book 2 × 200 = 400, counted 3 × 200 = 600, over by 1 (200).
  expect(countText).toMatch(
    new RegExp(`Thép tấm ${mark}.*100 6 600 4 400 2 200`, 'u'),
  );
  expect(countText).toMatch(
    new RegExp(`Bu lông ${mark}.*200 2 400 3 600 1 200`, 'u'),
  );
  // Totals of the money columns: book 1.000, counted 1.000, over 200, short 200.
  expect(countText).toMatch(/Cộng x x x x 1\.000 x 1\.000 x 200 x 200 x x x/u);
  // The quality columns have no data: nothing is invented there, only the crosses of the form.
  expect(countText).not.toMatch(/Còn tốt 100%\s+\d/u);

  // ------------------------------------------------- an opening stock: not 05 - VT
  const fresh = await newItem(w, `Đinh vít ${mark}`);
  const opened = await call(
    w.admin,
    '/documents/stockReconciliation/records',
    send({
      values: {
        purpose: 'openingStock',
        postingDate: today,
        setWarehouse: w.warehouse,
      },
      lines: {
        items: [
          {
            values: {
              itemCode: fresh,
              warehouse: w.warehouse,
              qty: 7,
              valuationRate: 50,
            },
          },
        ],
      },
    }),
  );
  expect(opened.status).toBe(201);
  const opening = opened.body.data!.id as string;
  expect(
    (await step(w.admin, 'stockReconciliation', opening, 'submit')).status,
  ).toBe(200);
  const openingText = flat(
    await printed(
      w,
      'stockReconciliation',
      opening,
      'phieu-ton-dau-ky',
      regime,
    ),
  );
  expect(openingText).toContain('PHIẾU NHẬP TỒN ĐẦU KỲ');
  expect(openingText).not.toContain('BIÊN BẢN');
  expect(openingText).not.toContain('Mẫu số 05 - VT');
  expect(openingText).toMatch(/Số: KK-\d{4}-\d{5}/u);
  for (const head of [
    'Mã hàng',
    'Tên mặt hàng',
    'Kho',
    'Số lượng',
    'Đơn giá',
    'Thành tiền',
  ])
    expect(openingText).toContain(head);
  expect(openingText).toMatch(
    new RegExp(`Đinh vít ${mark}.*${w.nameA}.*7 50 350`, 'u'),
  );
  expect(openingText).toMatch(/Cộng 350/u);
}

// @vitest-environment node
import type { Application } from '@nocobase/app-server/application';
import { createAppTest } from '@nocobase/app-testing/server';
import ExcelJS from 'exceljs';
import { expect, vi } from 'vitest';

import { excelServiceToken } from '../../server/excel/service.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  send,
  TODAY,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import {
  DTV_CONFIG,
  dtvWorld,
  ISSUE,
  issued,
  newCustomer,
  newItem,
  newSupplier,
  ordered,
  personWith,
  RECEIPT,
  received,
  slipRow,
  sold,
  type DtvWorld,
} from './project-dtv-world.js';

/**
 * "Xuất Excel" of the debts and of the reports: the right asked for is the one on the slips, and the file, written in the
 * background, holds the slips' numbers and their money.
 */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: DTV_CONFIG,
});

let built: Promise<Papers> | undefined;
interface Papers {
  readonly w: DtvWorld;
  readonly receipt: string;
  readonly issue: string;
}
const papers = (
  app: Application,
  testApp: Parameters<typeof dtvWorld>[1],
): Promise<Papers> =>
  (built ??= (async () => {
    const w = await dtvWorld(app, testApp);
    const item = await newItem(w);
    const order = await ordered(app, w, await newSupplier(w), [
      { itemCode: item, qty: 10, rate: 1000 },
    ]);
    const receipt = await received(w, [{ itemId: item, qty: 10 }], order);
    const sale = await sold(app, w, await newCustomer(w), [
      { itemCode: item, qty: 4, rate: 2000 },
    ]);
    const issue = await issued(w, [{ itemId: item, qty: 4 }], sale);
    return {
      w,
      receipt: String((await slipRow(app, receipt)).number),
      issue: String((await slipRow(app, issue, ISSUE)).number),
    };
  })());

const PAYABLES = '/purchasing/payables/export';
const RECEIVABLES = '/sales/receivables/export';
const asked = (session: Session, path: string, body: Row = {}) =>
  call(session, path, send({ language: 'vi-VN', ...body }));

/** The rows of every sheet of the finished file, each as its cells. */
async function fileOf(session: Session, taskId: string): Promise<unknown[][]> {
  for (let tries = 0; ; tries += 1) {
    const task = (await call(session, `/excel/tasks/${taskId}`)).body
      .data as unknown as Row;
    if (task.status === 'completed') break;
    expect([task.status, task.message]).toEqual([
      expect.stringMatching(/^(?:queued|running)$/u),
      task.message,
    ]);
    if (tries > 600) throw new Error('The export did not finish.');
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const file = await session.fetch(`/excel/tasks/${taskId}/file`);
  expect(file.status).toBe(200);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await file.arrayBuffer());
  return book.worksheets.flatMap((sheet) =>
    (sheet.getSheetValues() as unknown[]).flatMap((row) =>
      Array.isArray(row) ? [row] : [],
    ),
  );
}
async function exported(
  session: Session,
  path: string,
  body: Row = {},
): Promise<unknown[][]> {
  const started = await asked(session, path, body);
  expect([path, started.body.error]).toEqual([path, undefined]);
  return fileOf(session, String(started.body.data!.id));
}

const BUYER = {
  [RECEIPT]: ['view', 'export'],
  purchaseOrder: ['view', 'group.cost.view'],
  supplier: ['view'],
  'settings:purchasing.reports': ['view'],
};
const SELLER = {
  [ISSUE]: ['view', 'export'],
  salesOrder: ['view', 'group.price.view'],
  customer: ['view'],
  'settings:sales.reports': ['view'],
};

test('tệp công nợ phải trả, phải thu ghi số phiếu và số tiền', async ({
  app,
  testApp,
}) => {
  const { w, receipt, issue } = await papers(app, testApp);
  const buyer = await personWith(app, testApp, w, BUYER);
  const seller = await personWith(app, testApp, w, SELLER);
  for (const [session, path, number, owed] of [
    [w.admin, PAYABLES, receipt, 11000],
    [buyer, PAYABLES, receipt, 11000],
    [w.admin, RECEIVABLES, issue, 8000],
    [seller, RECEIVABLES, issue, 8000],
  ] as const) {
    const rows = await exported(session, path);
    const line = rows.find((row) => row.includes(number));
    expect([path, line]).toEqual([path, expect.arrayContaining([owed])]);
  }
});

test('ai không xem được giá, không xem được phiếu hoặc không được xuất phiếu thì không xuất được', async ({
  app,
  testApp,
}) => {
  const { w } = await papers(app, testApp);
  for (const [path, rights, slip, order] of [
    [PAYABLES, BUYER, RECEIPT, 'purchaseOrder'],
    [RECEIVABLES, SELLER, ISSUE, 'salesOrder'],
  ] as const) {
    const { [slip as keyof typeof rights]: _, ...without } = rights as Record<
      string,
      readonly string[]
    >;
    for (const [why, less] of [
      ['không xem giá', { ...rights, [order]: ['view'] }],
      ['không xem phiếu', without],
      ['không xuất phiếu', { ...rights, [slip]: ['view'] }],
    ] as const) {
      const person = await personWith(app, testApp, w, less);
      expect([path, why, (await asked(person, path)).status]).toEqual([
        path,
        why,
        403,
      ]);
    }
  }
});

test('việc nền tự biết đang đọc số liệu, không nhờ yêu cầu đã gọi nó', async ({
  app,
  testApp,
}) => {
  const { w, receipt } = await papers(app, testApp);
  const excel = app.container.resolve(excelServiceToken);
  // Queued, and left for another process: nothing of the request that asked reaches it.
  const dispatch = vi
    .spyOn(excel['deps'], 'dispatch')
    .mockResolvedValue(undefined);
  const started = await asked(w.admin, PAYABLES);
  dispatch.mockRestore();
  expect(started.body.error).toBeUndefined();
  const id = String(started.body.data!.id);
  await excel.run(id);
  const rows = await fileOf(w.admin, id);
  expect(rows.some((row) => row.includes(receipt))).toBe(true);
});

test('báo cáo mua và bán xuất được, đọc cùng số với màn hình', async ({
  app,
  testApp,
}) => {
  const { w } = await papers(app, testApp);
  const bought = await exported(w.admin, '/purchasing/reports/analysis/export');
  expect(bought.flat()).toEqual(expect.arrayContaining([10000]));
  const year = TODAY.slice(0, 4);
  const owed = await exported(w.admin, '/sales/reports/export', {
    report: 'partySummary',
    format: 'xlsx',
    language: undefined,
    filters: { from: `${year}-01-01`, to: `${year}-12-31` },
  });
  expect(owed.flat()).toEqual(expect.arrayContaining([8000]));
});

test('xuất phiếu trả hàng vẫn đóng', async ({ app, testApp }) => {
  const { w } = await papers(app, testApp);
  for (const path of ['/purchasing/returns/export', '/sales/returns/export'])
    expect([path, (await asked(w.admin, path)).status]).toEqual([
      path,
      expect.toSatisfy((status: number) => status === 403 || status === 404),
    ]);
});

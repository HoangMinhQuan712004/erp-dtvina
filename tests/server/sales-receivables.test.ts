// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import ExcelJS from 'exceljs';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { anonymous, call, until, type Row } from './accounting-fx-world.js';
import { buildWorld, strangerOf, today } from './purchasing-cases.js';
import { customerOf } from './sales-invoice-cases.js';
import {
  billOf,
  ok,
  post,
  returnOf,
  serviceOf,
} from './sales-receipts-cases.js';

/** The receivables screen: by week and by how late, returns below zero, a page by cursor, and who may read it. */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const daysFrom = (day: string, n: number) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
};

test('receivables: late buckets, a return below zero, the page and the doors', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const a = await customerOf(w);
  const b = await customerOf(w);
  const service = await serviceOf(w);
  const late = await billOf(w, a, service, 2, daysFrom(today, -40));
  const later = await billOf(w, a, service, 1, daysFrom(today, -5));
  const ahead = await billOf(w, a, service, 3, daysFrom(today, 40));
  const ret = await returnOf(w, a, service, late, 1);
  await billOf(w, b, service, 4, daysFrom(today, 2));

  const byInvoice = await ok(
    w,
    `/sales/receivables?customer=${a}&view=invoice`,
  );
  const rows = byInvoice.invoices as Row[];
  const of = (id: string) => rows.find((row) => row.invoice === id);
  expect(of(late)).toMatchObject({
    outstanding: 200_000,
    bucket: 'overdue31_60',
  });
  expect(of(later)).toMatchObject({
    outstanding: 100_000,
    bucket: 'overdue1_30',
  });
  expect(of(ahead)).toMatchObject({ outstanding: 300_000, bucket: 'notDue' });
  expect(of(ret)).toMatchObject({ outstanding: -100_000, isReturn: true });
  expect(byInvoice.totals).toMatchObject({ receivable: 500_000 });

  const byCustomer = await ok(w, '/sales/receivables?view=customer');
  const lines = byCustomer.customers as Row[];
  expect(JSON.stringify(lines.find((line) => line.customer === a))).toContain(
    '500000',
  );
  expect(lines.some((line) => line.customer === b)).toBe(true);

  // Only the overdue ones, and a page of one by cursor.
  const overdue = await ok(
    w,
    `/sales/receivables?customer=${a}&view=invoice&due=overdue`,
  );
  expect((overdue.invoices as Row[]).some((row) => row.invoice === ahead)).toBe(
    false,
  );
  const first = await ok(w, '/sales/receivables?view=customer&limit=1');
  expect((first.customers as Row[]).length).toBe(1);
  expect(first.nextCursor).toBeTruthy();
  const second = await ok(
    w,
    `/sales/receivables?view=customer&limit=1&cursor=${String(first.nextCursor)}`,
  );
  expect((second.customers as Row[])[0]?.customer).not.toBe(
    (first.customers as Row[])[0]?.customer,
  );
  const bad = await call(w.admin, '/sales/receivables?cursor=not-a-cursor');
  expect(bad.status).toBe(400);

  // The preview says which orders held by the credit limit the receipt lets through: none here, no limit is set.
  const preview = await post(w, '/sales/collect/preview', {
    customer: a,
    select: 'all',
    source: 'cash',
  });
  expect(preview.status).toBe(200);
  const shown = preview.body.data as unknown as Row;
  expect(shown.frees).toEqual([]);
  // What confirming would write: the money account takes what is received, the receivable account gives the same.
  const entries = shown.entries as Row[];
  expect(entries.length).toBeGreaterThanOrEqual(2);
  expect(entries.reduce((sum, row) => sum + Number(row.debit), 0)).toBe(
    entries.reduce((sum, row) => sum + Number(row.credit), 0),
  );
  expect(entries.find((row) => Number(row.debit) > 0)?.debit).toBe(shown.total);

  // Excel: a sheet by customer and a sheet by invoice, the return below zero.
  const task = await ok(w, '/sales/receivables/export', { language: 'vi-VN' });
  const finished = await until(
    () => call(w.admin, `/excel/tasks/${String(task.id)}`),
    (reply) =>
      ['completed', 'failed'].includes(
        String((reply.body.data as unknown as Row).status),
      ),
  );
  expect((finished.body.data as unknown as Row).status).toBe('completed');
  const file = await w.admin.fetch(`/excel/tasks/${String(task.id)}/file`);
  expect(file.status).toBe(200);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await file.arrayBuffer());
  expect(book.worksheets.map((sheet) => sheet.name)).toEqual([
    'Theo khách hàng',
    'Theo hoá đơn',
  ]);
  const amounts: unknown[] = [];
  book.worksheets[1]?.eachRow((row) => amounts.push(row.getCell(10).value));
  expect(amounts).toContain(-100_000);
  expect(amounts).toContain(300_000);

  // "Thu tiền" before a customer is chosen: who owes or is owed for a return, by numbered page, and where money lands.
  const owing = await ok(
    w,
    '/sales/receivables?view=customer&owing=debt&page=2&limit=1',
  );
  expect(owing.total).toBe(2);
  expect(owing.customers as Row[]).toHaveLength(1);
  const refundable = await ok(
    w,
    '/sales/receivables?view=customer&owing=refund&page=1&limit=20',
  );
  expect(refundable.customers).toMatchObject([
    { customer: a, own: { returns: -100_000 } },
  ]);
  expect((await ok(w, '/sales/collect/sources')).sources).toContainEqual(
    expect.objectContaining({ id: 'cash' }),
  );

  // Doors: no session, and a person with no right.
  expect((await anonymous(testApp, '/sales/receivables')).status).toBe(401);
  const stranger = await strangerOf(testApp, w);
  expect((await call(stranger, '/sales/receivables')).status).toBe(403);
  expect((await call(stranger, '/sales/collect/sources')).status).toBe(403);
  expect((await anonymous(testApp, '/sales/collect/sources')).status).toBe(401);
  expect(
    (
      await post({ ...w, admin: stranger }, '/sales/receivables/export', {
        language: 'vi-VN',
      })
    ).status,
  ).toBe(403);
  expect(
    (await call(stranger, `/sales/collect/open?customer=${a}`)).status,
  ).toBe(403);
  const refusedPost = await post({ ...w, admin: stranger }, '/sales/collect', {
    customer: a,
    source: 'cash',
    date: today,
    amount: 1,
  });
  expect(refusedPost.status).toBe(403);
  expect(
    (await anonymous(testApp, `/sales/collect/open?customer=${a}`)).status,
  ).toBe(401);
});

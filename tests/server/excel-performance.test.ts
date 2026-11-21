// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { Readable } from 'node:stream';
import { expect } from 'vitest';
import ExcelJS from 'exceljs';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';

import { createStandaloneServer } from '../../server/standalone.js';
import { registerFakeTypes } from './documents-fixture.js';

/**
 * The budgets of build-plan.md, phase 12, "Hiệu năng": an export of 100,000 rows grows memory by less than 100 MB (the
 * file is streamed, read 1,000 rows at a time), and an import of 5,000 rows finishes in less than 2 minutes on the dev
 * machine. Catalog X, filled directly in its table.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const send = (body: unknown, method = 'POST') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});
const MB = 1024 * 1024;
// Memory is measured after a forced collection: what the export holds, not the garbage V8 has not collected yet (the
// heap saws between 180 and 590 MB of garbage during a fast export while what it holds stays under 20 MB).
setFlagsFromString('--expose_gc');
const gc = runInNewContext('gc') as () => void;
/** The numbers, for the record (`EXCEL_PERF_OUT=<file>`): a passing test's console is not shown. */
/** The app and its database live for the whole file: the fake types are registered once. */
let registered: Promise<unknown> | undefined;
const numbers: Record<string, unknown> = {
  dialect: process.env.NOCOBASE_TEST_DB_DIALECT ?? 'sqlite',
};

async function waitTask(
  session: Awaited<ReturnType<typeof signIn>>,
  id: string,
  timeout: number,
): Promise<{ status: string; counts: Record<string, number> }> {
  const started = Date.now();
  for (;;) {
    const task = (
      (await (await session.fetch(`/excel/tasks/${id}`)).json()) as {
        data: { status: string; counts: Record<string, number> };
      }
    ).data;
    if (!['queued', 'running', 'undoing'].includes(task.status)) return task;
    if (Date.now() - started > timeout)
      throw new Error(`Task ${id} still ${task.status}.`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

test('export of 100,000 rows grows memory < 100 MB; import of 5,000 rows < 2 min', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  await (registered ??= registerFakeTypes(app, database));
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const username = `perf${randomUUID().replaceAll('-', '').slice(0, 6)}`;
  const created = await admin.fetch(
    '/users',
    send({
      name: 'Perf',
      username,
      email: `${username}@example.test`,
      password: 'Member-test-123!',
    }),
  );
  const userId = ((await created.json()) as { data: { id: string } }).data.id;
  const authz = app.container.resolve(authorizationToken);
  await authz.permissionSets.create({
    key: 'perf',
    grants: [
      {
        resource: { type: 'composite', id: 'doc.X' },
        actions: [
          'view',
          'create',
          'update',
          'export',
          'import',
          'group.N2.edit',
        ].map((action) => ({
          action,
          policy: {
            type: 'composite',
            scopes: ['view', 'update', 'group.N2.edit'].includes(action)
              ? { records: 'erp.all' }
              : {},
          },
        })),
      },
    ] as never,
  });
  await authz.permissionSets.assign({
    permissionSet: 'perf',
    subject: { type: 'user', id: userId },
  });
  const session = await signIn(testApp, {
    username,
    password: 'Member-test-123!',
  });

  // 100,000 rows, written straight into the table.
  const now = new Date();
  for (let at = 0; at < 100_000; at += 500)
    await connection.query
      .insertInto('testCatalogX')
      .values(
        Array.from({ length: 500 }, (_, index) => {
          const n = at + index;
          return {
            id: randomUUID(),
            code: `P${String(n).padStart(6, '0')}`,
            active: true,
            ownerId: userId,
            createdById: userId,
            updatedById: userId,
            searchText: `khach hang ${n}`,
            name: `Khách hàng số ${n} có tên khá dài để giống dữ liệu thật`,
            phone: `09${String(n).padStart(8, '0')}`,
            createdAt: now,
            updatedAt: now,
          };
        }),
      )
      .execute();

  gc();
  const baseline = process.memoryUsage();
  let peak = baseline;
  const sampler = setInterval(() => {
    gc();
    const usage = process.memoryUsage();
    if (usage.heapUsed + usage.external > peak.heapUsed + peak.external)
      peak = usage;
  }, 500);
  // Another request while the export runs, and the longest the event loop was held.
  const delay = monitorEventLoopDelay({ resolution: 10 });
  delay.enable();
  const waits: number[] = [];
  let exporting = true;
  const other = (async () => {
    while (exporting) {
      const at = performance.now();
      await (await admin.fetch('/excel/settings')).arrayBuffer();
      waits.push(performance.now() - at);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  })();
  const exportStarted = Date.now();
  const started = await session.fetch(
    '/excel/types/X/exports',
    send({
      mode: 'all',
      columns: [
        { field: 'code', title: 'Mã' },
        { field: 'name', title: 'Tên' },
        { field: 'phone', title: 'Điện thoại' },
        { field: 'createdAt', title: 'Ngày tạo' },
      ],
    }),
  );
  expect(started.status).toBe(202);
  const exportId = ((await started.json()) as { data: { id: string } }).data.id;
  const exported = await waitTask(session, exportId, 400_000);
  clearInterval(sampler);
  const exportMs = Date.now() - exportStarted;
  exporting = false;
  await other;
  delay.disable();
  const loopMaxMs = Math.round(delay.max / 1e6);
  const otherMaxMs = Math.round(Math.max(...waits));
  const grew =
    (peak.heapUsed + peak.external - baseline.heapUsed - baseline.external) /
    MB;
  console.info(
    `excel export: 100000 rows in ${exportMs} ms; retained heap+external grew ${grew.toFixed(1)} MB; event loop held ${loopMaxMs} ms at most; rss ${(
      (peak.rss - baseline.rss) /
      MB
    ).toFixed(1)} MB`,
  );
  expect(exported).toMatchObject({
    status: 'completed',
    counts: { rows: 100_000 },
  });
  Object.assign(numbers, {
    exportMs,
    exportRetainedGrowthMb: Number(grew.toFixed(1)),
    exportLoopMaxMs: loopMaxMs,
    exportOtherRequestMaxMs: otherMaxMs,
    exportOtherRequests: waits.length,
  });
  expect(grew).toBeLessThan(100);
  // The longest hold is the one read of every id in order (about 0.9 s for 100 000 rows on SQLite).
  expect(loopMaxMs).toBeLessThan(2000);
  expect(otherMaxMs).toBeLessThan(2000);
  // The file has every row (read back in streaming mode, so the check does not hold it all either).
  const response = await session.fetch(`/excel/tasks/${exportId}/file`);
  expect(response.status).toBe(200);
  let rows = 0;
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(
    Readable.from(Buffer.from(await response.arrayBuffer())),
    {},
  );
  for await (const sheet of reader) for await (const _row of sheet) rows += 1;
  expect(rows).toBe(100_001);

  // 5,000 new records, from the upload to the end of the run.
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Data');
  sheet.addRow(['code', 'name', 'phone']);
  // No title row: type X's titles are untranslated keys here, so "Mã/Tên" would be read as a 5,001st row.
  for (let n = 0; n < 5000; n += 1)
    sheet.addRow([
      `N${String(n).padStart(5, '0')}`,
      `Khách mới ${n}`,
      `08${String(n).padStart(8, '0')}`,
    ]);
  const bytes = new Uint8Array(await workbook.xlsx.writeBuffer());
  const importStarted = Date.now();
  const form = new FormData();
  form.append('file', new Blob([bytes]), 'perf.xlsx');
  const uploaded = await session.fetch('/excel/types/X/imports', {
    method: 'POST',
    headers: {
      origin: 'http://localhost',
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: form,
  });
  expect(uploaded.status).toBe(201);
  const importId = ((await uploaded.json()) as { data: { id: string } }).data
    .id;
  const previewMs = Date.now() - importStarted;
  expect(
    (await session.fetch(`/excel/imports/${importId}/confirm`, send({})))
      .status,
  ).toBe(202);
  const imported = await waitTask(session, importId, 300_000);
  const importMs = Date.now() - importStarted;
  console.info(
    `excel import: 5000 rows, preview ${previewMs} ms, total ${importMs} ms`,
  );
  expect(imported).toMatchObject({
    status: 'completed',
    counts: { created: 5000, failed: 0 },
  });
  Object.assign(numbers, { previewMs, importMs });
  if (process.env.EXCEL_PERF_OUT)
    writeFileSync(process.env.EXCEL_PERF_OUT, JSON.stringify(numbers, null, 2));
  expect(importMs).toBeLessThan(120_000);
}, 900_000);

test('import of 5,000 documents of type A, 2 lines each, < 2 min', async ({
  app,
  testApp,
  database,
}) => {
  await (registered ??= registerFakeTypes(app, database));
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const username = `perfa${randomUUID().replaceAll('-', '').slice(0, 6)}`;
  const created = await admin.fetch(
    '/users',
    send({
      name: 'Perf A',
      username,
      email: `${username}@example.test`,
      password: 'Member-test-123!',
    }),
  );
  const userId = ((await created.json()) as { data: { id: string } }).data.id;
  const authz = app.container.resolve(authorizationToken);
  await authz.permissionSets.create({
    key: 'perfA',
    grants: [
      {
        resource: { type: 'composite', id: 'doc.A' },
        actions: ['view', 'create', 'update', 'import', 'group.N1.edit'].map(
          (action) => ({
            action,
            policy: {
              type: 'composite',
              scopes: ['view', 'update', 'group.N1.edit'].includes(action)
                ? { records: 'erp.all' }
                : {},
            },
          }),
        ),
      },
    ] as never,
  });
  await authz.permissionSets.assign({
    permissionSet: 'perfA',
    subject: { type: 'user', id: userId },
  });
  const session = await signIn(testApp, {
    username,
    password: 'Member-test-123!',
  });

  // Each document: a header row with its first line, and a row with its second line (one transaction per document,
  // through its lifecycle, numbering, chain registry, audit and the import's own record).
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Data');
  sheet.addRow([
    'referenceNo',
    'title',
    'amount',
    'items.product',
    'items.qty',
  ]);
  for (let n = 0; n < 5000; n += 1) {
    sheet.addRow([`R${n}`, `Đơn hàng ${n}`, n, 'P1', 2]);
    sheet.addRow([`R${n}`, null, null, 'P2', 3]);
  }
  const bytes = new Uint8Array(await workbook.xlsx.writeBuffer());
  // 10 000 rows: past the default limit of 5 000 rows, which counts rows, not records.
  expect(
    (
      await admin.fetch(
        '/excel/settings',
        send({ maxImportRows: 10_000 }, 'PUT'),
      )
    ).status,
  ).toBe(200);
  const started = Date.now();
  const form = new FormData();
  form.append('file', new Blob([bytes]), 'perf-a.xlsx');
  const uploaded = await session.fetch('/excel/types/A/imports', {
    method: 'POST',
    headers: {
      origin: 'http://localhost',
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: form,
  });
  expect(uploaded.status).toBe(201);
  const importId = ((await uploaded.json()) as { data: { id: string } }).data
    .id;
  const previewMs = Date.now() - started;
  expect(
    (await session.fetch(`/excel/imports/${importId}/confirm`, send({})))
      .status,
  ).toBe(202);
  const imported = await waitTask(session, importId, 600_000);
  const importMs = Date.now() - started;
  console.info(
    `excel import: 5000 documents with 10000 lines, preview ${previewMs} ms, total ${importMs} ms`,
  );
  expect(imported).toMatchObject({
    status: 'completed',
    counts: { created: 5000, failed: 0 },
  });
  Object.assign(numbers, {
    documentPreviewMs: previewMs,
    documentImportMs: importMs,
  });
  if (process.env.EXCEL_PERF_OUT)
    writeFileSync(process.env.EXCEL_PERF_OUT, JSON.stringify(numbers, null, 2));
  expect(importMs).toBeLessThan(120_000);
}, 900_000);

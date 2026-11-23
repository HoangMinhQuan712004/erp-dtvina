// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { expect, vi } from 'vitest';
import ExcelJS from 'exceljs';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';

import { excelServiceToken } from '../../server/excel/service.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { keyed, operationKey } from './submission-fixture.js';
import {
  FAKE_TYPES,
  registerFakeTypes,
  setStatus,
} from './documents-fixture.js';

/**
 * The "Tình huống" of build-plan.md, phase 12 (permissions.md, "Xuất Excel" and "Nhập Excel"), through the routes, on
 * the fake type A (lines `items`, group N1 = amount, price) and catalog X. Lan may write N1; Hùng may not see it.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const headers = () => ({
  origin: 'http://localhost',
  'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
});
const send = (body: unknown, method = 'POST') => ({
  method,
  headers: { 'content-type': 'application/json', ...headers() },
  body: body === undefined ? undefined : JSON.stringify(body),
});
type Session = Awaited<ReturnType<typeof signIn>>;
const PASSWORD = 'Member-test-123!';
const typeA = FAKE_TYPES[0]!;

interface Task {
  id: string;
  status: string;
  counts: Record<string, number>;
  hasErrors: boolean;
  seq: number | null;
}
interface World {
  admin: Session;
  ids: Record<string, string>;
  as: Record<string, Session>;
}
let built: Promise<World> | undefined;

function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
  database: DatabaseManager,
) {
  built ??= (async () => {
    await registerFakeTypes(app, database);
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const ids: Record<string, string> = {};
    const usernames: Record<string, string> = {};
    for (const name of ['lan', 'hung', 'mai']) {
      const username = `${name}${randomUUID().replaceAll('-', '').slice(0, 6)}`;
      const response = await admin.fetch(
        '/users',
        send({
          name,
          username,
          email: `${username}@example.test`,
          password: PASSWORD,
        }),
      );
      expect(response.status).toBe(201);
      ids[name] = ((await response.json()) as { data: { id: string } }).data.id;
      usernames[name] = username;
    }
    expect(
      (await admin.fetch('/org/units', send({ id: 'u1', title: 'Đơn vị 1' })))
        .status,
    ).toBe(201);
    expect(
      (
        await admin.fetch(
          '/org/units/u1/members',
          send({ userIds: [ids.lan!, ids.hung!, ids.mai!] }),
        )
      ).status,
    ).toBe(200);
    const authz = app.container.resolve(authorizationToken);
    const grant = (type: string, actions: Record<string, string | null>) => ({
      resource: { type: 'composite', id: `doc.${type}` },
      actions: Object.entries(actions).map(([action, scope]) => ({
        action,
        policy: { type: 'composite', scopes: scope ? { records: scope } : {} },
      })),
    });
    const sets: Record<string, unknown[]> = {
      importer: [
        grant('A', {
          view: 'erp.all',
          create: null,
          update: 'erp.all',
          delete: 'erp.all',
          export: null,
          import: null,
          'group.N1.edit': 'erp.all',
        }),
        grant('X', {
          view: 'erp.all',
          create: null,
          update: 'erp.all',
          delete: 'erp.all',
          export: null,
          import: null,
        }),
      ],
      noGroup: [
        grant('A', {
          view: 'erp.all',
          create: null,
          update: 'erp.all',
          export: null,
          import: null,
        }),
      ],
      viewer: [grant('A', { view: 'erp.all' })],
    };
    for (const [key, grants] of Object.entries(sets))
      await authz.permissionSets.create({ key, grants: grants as never });
    for (const [set, user] of [
      ['importer', ids.lan!],
      ['noGroup', ids.hung!],
      ['viewer', ids.mai!],
    ] as const)
      await authz.permissionSets.assign({
        permissionSet: set,
        subject: { type: 'user', id: user },
      });
    const as: Record<string, Session> = {};
    for (const name of Object.keys(ids))
      as[name] = await signIn(testApp, {
        username: usernames[name]!,
        password: PASSWORD,
      });
    for (const type of ['A', 'X']) {
      const template = await as.lan!.fetch(
        `/excel/types/${type}/template`,
        send({ locale: 'en-US' }),
      );
      const sheet = (await workbookOf(template)).worksheets[0]!;
      rowValues(sheet, 1).forEach((key, at) =>
        heading.set(String(key), [
          rowValues(sheet, 2)[at],
          rowValues(sheet, 3)[at],
        ]),
      );
    }
    return { admin, ids, as };
  })();
  return built;
}

async function waitTask(
  session: Session,
  id: string,
  timeout = 60_000,
): Promise<Task> {
  const started = Date.now();
  for (;;) {
    const response = await session.fetch(`/excel/tasks/${id}`);
    expect(response.status).toBe(200);
    const task = ((await response.json()) as { data: Task }).data;
    if (!['queued', 'running', 'undoing'].includes(task.status)) return task;
    if (Date.now() - started > timeout)
      throw new Error(`Task ${id} still ${task.status}.`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

async function workbookOf(response: Response): Promise<ExcelJS.Workbook> {
  expect(response.status).toBe(200);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(
    Buffer.from(await response.arrayBuffer()) as unknown as ExcelJS.Buffer,
  );
  return workbook;
}

const rowValues = (sheet: ExcelJS.Worksheet, number: number) =>
  (sheet.getRow(number).values as unknown[])
    .slice(1)
    .map((value) => (value === undefined ? null : value));

/** The titles and guidance of the templates of A and X, by column key, as the server writes them. */
const heading = new Map<string, [unknown, unknown]>();

/** A file in the template's layout: the hidden row of keys, the titles, the guidance, then `rows` by key. */
async function fileOf(
  keys: readonly string[],
  rows: readonly Record<string, unknown>[],
): Promise<Uint8Array<ArrayBuffer>> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Data');
  sheet.addRow([...keys]);
  sheet.addRow(keys.map((key) => heading.get(key)?.[0] ?? key));
  sheet.addRow(keys.map((key) => heading.get(key)?.[1] ?? null));
  for (const row of rows) sheet.addRow(keys.map((key) => row[key] ?? null));
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

async function upload(
  session: Session,
  type: string,
  bytes: Uint8Array<ArrayBuffer>,
) {
  const form = new FormData();
  form.append('file', new Blob([bytes]), 'import.xlsx');
  form.append('locale', 'en-US');
  const response = await session.fetch(`/excel/types/${type}/imports`, {
    method: 'POST',
    headers: headers(),
    body: form,
  });
  return {
    status: response.status,
    body: (await response.json()) as {
      data?: Task;
      error?: { reason: string; metadata?: Record<string, string> };
    },
  };
}

async function preview(session: Session, id: string, outcome?: string) {
  const response = await session.fetch(
    `/excel/imports/${id}/preview${outcome ? `?outcome=${outcome}` : ''}`,
  );
  expect(response.status).toBe(200);
  return (
    (await response.json()) as {
      data: {
        items: {
          key: string;
          outcome: string;
          recordId?: string;
          changes: { field: string; before: unknown; after: unknown }[];
          lines?: { index: number; kind: string }[];
          errors: { row: number; column?: string; code: string }[];
        }[];
      };
    }
  ).data.items;
}

async function runImport(
  session: Session,
  id: string,
  body: Record<string, unknown> = {},
) {
  const response = await session.fetch(
    `/excel/imports/${id}/confirm`,
    send(body),
  );
  expect(response.status).toBe(202);
  return waitTask(session, id);
}

async function byReference(
  connection: DatabaseConnection,
  referenceNo: string,
) {
  const rows = await connection.query
    .selectFrom(typeA.collection)
    .selectAll()
    .where('referenceNo', '=', referenceNo)
    .execute<Record<string, unknown>>();
  return rows[0];
}

async function linesOf(connection: DatabaseConnection, documentId: string) {
  return connection.query
    .selectFrom(typeA.lines![0]!.collection)
    .selectAll()
    .where('documentId', '=', documentId)
    .orderBy('sort', 'asc')
    .execute<Record<string, unknown>>();
}

const A_KEYS = [
  'referenceNo',
  'unitId',
  'title',
  'amount',
  'price',
  'note',
  'reviewerId',
  'items.product',
  'items.qty',
  'items.remark',
];

test('routes: 401 without a session, 403 without import or export on the type', async ({
  app,
  testApp,
  database,
}) => {
  const { as } = await world(app, testApp, database);
  const anonymous = await testApp.request('/excel/tasks');
  expect(anonymous.status).toBe(401);
  expect(
    (await as.mai!.fetch('/excel/types/A/template', send({}))).status,
  ).toBe(403);
  expect(
    (await as.mai!.fetch('/excel/types/A/exports', send({ mode: 'all' })))
      .status,
  ).toBe(403);
  expect(
    (
      await upload(
        as.mai!,
        'A',
        await fileOf(A_KEYS, [{ referenceNo: 'M1', title: 'x' }]),
      )
    ).status,
  ).toBe(403);
  // Settings of everyone's history: the settings item, not a type's import.
  expect((await as.lan!.fetch('/excel/tasks?scope=all')).status).toBe(403);
  expect(
    (await as.lan!.fetch('/excel/settings', send({ maxImportRows: 10 }, 'PUT')))
      .status,
  ).toBe(403);
  // The picker lists only what the person may export or import.
  const types = (
    (await (await as.hung!.fetch('/excel/types')).json()) as {
      data: { key: string; import: boolean }[];
    }
  ).data;
  expect(types.map((type) => type.key)).toEqual(['A']);
});

test('a hidden group column is absent from the template and from the export', async ({
  app,
  testApp,
  database,
}) => {
  const { as } = await world(app, testApp, database);
  const keysOf = async (session: Session) => {
    const sheet = (
      await workbookOf(
        await session.fetch(
          '/excel/types/A/template',
          send({ locale: 'en-US' }),
        ),
      )
    ).worksheets[0]!;
    expect(sheet.getRow(1).hidden).toBe(true);
    return rowValues(sheet, 1);
  };
  expect(await keysOf(as.lan!)).toEqual(A_KEYS);
  const hung = await keysOf(as.hung!);
  expect(hung).not.toContain('amount');
  expect(hung).not.toContain('price');
  expect(hung).toContain('title');

  const created = await as.lan!.fetch(
    '/documents/A/records',
    send({ values: { title: 'G-1', amount: 42, price: 3 } }),
  );
  expect(created.status).toBe(201);
  const id = ((await created.json()) as { data: { id: string } }).data.id;
  const columns = ['number', 'title', 'amount', 'price'].map((field) => ({
    field,
    title: field.toUpperCase(),
  }));
  for (const [session, expected] of [
    [as.lan!, ['NUMBER', 'TITLE', 'AMOUNT', 'PRICE']],
    [as.hung!, ['NUMBER', 'TITLE']],
  ] as const) {
    const started = await session.fetch(
      '/excel/types/A/exports',
      send({ mode: 'rows', ids: [id], columns }),
    );
    expect(started.status).toBe(202);
    const task = await waitTask(
      session,
      ((await started.json()) as { data: Task }).data.id,
    );
    expect(task).toMatchObject({ status: 'completed', counts: { rows: 1 } });
    const sheet = (
      await workbookOf(await session.fetch(`/excel/tasks/${task.id}/file`))
    ).worksheets[0]!;
    expect(rowValues(sheet, 1)).toEqual(expected);
    expect(rowValues(sheet, 2)[1]).toBe('G-1');
    if (expected.length === 4) expect(rowValues(sheet, 2)[2]).toBe(42);
  }
  // Someone else's task is not theirs to read.
  const lanTasks = (
    (await (await as.lan!.fetch('/excel/tasks?kind=export')).json()) as {
      data: Task[];
    }
  ).data;
  expect((await as.hung!.fetch(`/excel/tasks/${lanTasks[0]!.id}`)).status).toBe(
    404,
  );
});

test('one bad line drops the whole document; the audit has one row for the import and one per record', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as } = await world(app, testApp, database);
  const file = await fileOf(A_KEYS, [
    {
      referenceNo: 'R1',
      title: 'Đơn R1',
      amount: 100,
      'items.product': 'P1',
      'items.qty': 2,
    },
    { referenceNo: 'R1', 'items.product': 'P2', 'items.qty': 3 },
    {
      referenceNo: 'R2',
      title: 'Đơn R2',
      'items.product': 'P1',
      'items.qty': 1,
    },
    { referenceNo: 'R2', 'items.product': 'P2', 'items.qty': 'abc' },
    { referenceNo: 'R3', title: 'Đơn R3' },
  ]);
  const uploaded = await upload(as.lan!, 'A', file);
  expect(uploaded.status).toBe(201);
  const task = uploaded.body.data!;
  expect(task).toMatchObject({
    status: 'previewed',
    counts: { created: 2, failed: 1, updated: 0 },
    hasErrors: true,
  });
  const failed = await preview(as.lan!, task.id, 'failed');
  expect(failed).toHaveLength(1);
  expect(failed[0]).toMatchObject({
    key: 'R2',
    errors: [{ row: 7, column: 'items.qty', code: 'NOT_A_NUMBER' }],
  });
  // Nothing is written by the preview.
  expect(await byReference(connection, 'R1')).toBeUndefined();
  // The error file: the template's layout, with the reason in the last column.
  const errors = (
    await workbookOf(await as.lan!.fetch(`/excel/tasks/${task.id}/errors`))
  ).worksheets[0]!;
  expect(rowValues(errors, 1).at(-1)).toBe('@error');
  expect(String(rowValues(errors, 5).at(-1))).toContain('is not a number');

  const done = await runImport(as.lan!, task.id);
  expect(done).toMatchObject({
    status: 'completed',
    counts: { created: 2, failed: 1 },
  });
  expect(done.seq).toBeGreaterThan(0);
  // Confirmed once only.
  expect(
    (await as.lan!.fetch(`/excel/imports/${task.id}/confirm`, send({}))).status,
  ).toBe(400);
  const r1 = await byReference(connection, 'R1');
  expect(r1).toMatchObject({ title: 'Đơn R1', status: 'draft' });
  expect(Number(r1!.amount)).toBe(100);
  expect(
    (await linesOf(connection, String(r1!.id))).map((line) => [
      line.product,
      Number(line.qty),
    ]),
  ).toEqual([
    ['P1', 2],
    ['P2', 3],
  ]);
  expect(await byReference(connection, 'R2')).toBeUndefined();

  const audit = await connection.query
    .selectFrom('auditEvents')
    .select(['action', 'source', 'objectId'])
    .where('importId', '=', task.id)
    .execute<{ action: string; source: string; objectId: string }>();
  expect(audit.filter((row) => row.action === 'excel.import')).toHaveLength(1);
  expect(
    audit
      .filter((row) => row.action !== 'excel.import')
      .map((row) => row.action)
      .sort(),
  ).toEqual(['record.create', 'record.create']);
  expect(new Set(audit.map((row) => row.source))).toEqual(new Set(['import']));
  // The history lists it with its number; a person sees only their own.
  const history = (
    (await (await as.lan!.fetch('/excel/tasks?kind=import')).json()) as {
      data: Task[];
    }
  ).data;
  expect(history.map((item) => item.id)).toContain(task.id);
  const hungHistory = (
    (await (await as.hung!.fetch('/excel/tasks?kind=import')).json()) as {
      data: Task[];
    }
  ).data;
  expect(hungHistory.map((item) => item.id)).not.toContain(task.id);
});

test('an empty cell keeps the old value; a document sent for approval is not updated', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as } = await world(app, testApp, database);
  const seed = await upload(
    as.lan!,
    'A',
    await fileOf(A_KEYS, [
      {
        referenceNo: 'E1',
        title: 'Cũ',
        note: 'giữ nguyên',
        amount: 5,
        'items.product': 'P1',
        'items.qty': 1,
      },
      { referenceNo: 'E2', title: 'Gửi duyệt', note: 'n' },
    ]),
  );
  await runImport(as.lan!, seed.body.data!.id);
  const e2 = await byReference(connection, 'E2');
  await setStatus(connection, typeA, String(e2!.id), 'review');

  // "Xuất để sửa": the template's layout with the data, so the file goes back as it came.
  const e1 = await byReference(connection, 'E1');
  const started = await as.lan!.fetch(
    '/excel/types/A/exports',
    send({ mode: 'rows', ids: [String(e1!.id)], forEdit: true }),
  );
  const exported = await waitTask(
    as.lan!,
    ((await started.json()) as { data: Task }).data.id,
  );
  const sheet = (
    await workbookOf(await as.lan!.fetch(`/excel/tasks/${exported.id}/file`))
  ).worksheets[0]!;
  expect(rowValues(sheet, 1)).toEqual(A_KEYS);
  expect(rowValues(sheet, 4).slice(0, 3)).toEqual(['E1', 'u1', 'Cũ']);

  const update = await upload(
    as.lan!,
    'A',
    await fileOf(A_KEYS, [
      { referenceNo: 'E1', title: 'Mới' },
      { referenceNo: 'E2', title: 'Không được' },
    ]),
  );
  expect(update.body.data).toMatchObject({
    counts: { updated: 1, failed: 1, created: 0 },
  });
  const items = await preview(as.lan!, update.body.data!.id);
  expect(items.find((item) => item.key === 'E1')).toMatchObject({
    outcome: 'updated',
    changes: [{ field: 'title', before: 'Cũ', after: 'Mới' }],
  });
  // No line cell: the lines are left alone.
  expect(items.find((item) => item.key === 'E1')?.lines).toBeUndefined();
  expect(items.find((item) => item.key === 'E2')).toMatchObject({
    outcome: 'failed',
    errors: [{ code: 'NOT_EDITABLE' }],
  });
  await runImport(as.lan!, update.body.data!.id);
  const after = await byReference(connection, 'E1');
  expect(after).toMatchObject({ title: 'Mới', note: 'giữ nguyên' });
  expect(Number(after!.amount)).toBe(5);
  expect(await linesOf(connection, String(after!.id))).toHaveLength(1);
  expect(await byReference(connection, 'E2')).toMatchObject({
    title: 'Gửi duyệt',
  });

  // A file whose rows change nothing is "Không đổi", and cannot be confirmed.
  const same = await upload(
    as.lan!,
    'A',
    await fileOf(A_KEYS, [{ referenceNo: 'E1', title: 'Mới' }]),
  );
  expect(same.body.data).toMatchObject({ counts: { unchanged: 1 } });
  expect(
    (
      await as.lan!.fetch(
        `/excel/imports/${same.body.data!.id}/confirm`,
        send({}),
      )
    ).status,
  ).toBe(400);
});

test('undo skips a record edited since and says why', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as } = await world(app, testApp, database);
  const seed = await upload(
    as.lan!,
    'A',
    await fileOf(A_KEYS, [{ referenceNo: 'U0', title: 'Trước' }]),
  );
  await runImport(as.lan!, seed.body.data!.id);
  const imported = await upload(
    as.lan!,
    'A',
    await fileOf(A_KEYS, [
      { referenceNo: 'U0', title: 'Sau' },
      { referenceNo: 'U1', title: 'Mới 1' },
      { referenceNo: 'U2', title: 'Mới 2' },
    ]),
  );
  const task = await runImport(as.lan!, imported.body.data!.id);
  expect(task.counts).toMatchObject({ created: 2, updated: 1 });
  const u2 = await byReference(connection, 'U2');
  // Someone edits U2 after the import.
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(
    (
      await as.hung!.fetch(
        `/documents/A/records/${String(u2!.id)}`,
        send({ values: { title: 'Sửa tay' } }, 'PATCH'),
      )
    ).status,
  ).toBe(200);
  // Not someone else's import to undo.
  expect(
    (await as.hung!.fetch(`/excel/imports/${task.id}/undo`, send({}))).status,
  ).toBe(404);

  expect(
    (await as.lan!.fetch(`/excel/imports/${task.id}/undo`, send({}))).status,
  ).toBe(202);
  const undone = await waitTask(as.lan!, task.id);
  expect(undone).toMatchObject({
    status: 'undone',
    counts: { undone: 2, skipped: 1 },
  });
  expect(await byReference(connection, 'U0')).toMatchObject({ title: 'Trước' });
  expect(await byReference(connection, 'U1')).toBeUndefined();
  expect(await byReference(connection, 'U2')).toMatchObject({
    title: 'Sửa tay',
  });
  const skipped = (
    (await (
      await as.lan!.fetch(`/excel/imports/${task.id}/records?undo=skipped`)
    ).json()) as {
      data: { recordId: string; undoReason: string }[];
    }
  ).data;
  expect(skipped).toEqual([
    expect.objectContaining({
      recordId: String(u2!.id),
      undoReason: 'EDITED_SINCE',
    }),
  ]);
  // Once.
  expect(
    (await as.lan!.fetch(`/excel/imports/${task.id}/undo`, send({}))).status,
  ).toBe(400);
  const audit = await connection.query
    .selectFrom('auditEvents')
    .select(['action'])
    .where('importId', '=', task.id)
    .where('action', '=', 'excel.importUndo')
    .execute();
  expect(audit).toHaveLength(1);
});

test("each record and the import's row of it commit together; a record changed after the preview is not written", async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as } = await world(app, testApp, database);
  const seed = await upload(
    as.lan!,
    'A',
    await fileOf(A_KEYS, [
      {
        referenceNo: 'S1',
        title: 'Một',
        'items.product': 'P1',
        'items.qty': 1,
      },
      { referenceNo: 'S1', 'items.product': 'P2', 'items.qty': 2 },
      { referenceNo: 'S2', title: 'Hai' },
    ]),
  );
  expect((await runImport(as.lan!, seed.body.data!.id)).counts).toMatchObject({
    created: 2,
  });
  const rowsOf = (taskId: string) =>
    connection.query
      .selectFrom('excelImportRecords')
      .select(['recordId', 'action'])
      .where('taskId', '=', taskId)
      .execute<{ recordId: string; action: string }>();
  const s1 = await byReference(connection, 'S1');
  const s2 = await byReference(connection, 'S2');
  // One row per record written, naming it: what undo reads.
  expect(
    (await rowsOf(seed.body.data!.id)).map((row) => row.recordId).sort(),
  ).toEqual([String(s1!.id), String(s2!.id)].sort());
  expect(await linesOf(connection, String(s1!.id))).toHaveLength(2);

  const update = await upload(
    as.lan!,
    'A',
    await fileOf(A_KEYS, [
      { referenceNo: 'S1', title: 'Một mới' },
      { referenceNo: 'S2', title: 'Hai mới' },
    ]),
  );
  expect(update.body.data).toMatchObject({ counts: { updated: 2 } });
  // S1 is changed by someone else between the preview and the run.
  await connection.query
    .updateTable(typeA.collection)
    .set({ title: 'Sửa tay', updatedAt: new Date(Date.now() + 60_000) })
    .where('id', '=', String(s1!.id))
    .execute();
  const ran = await runImport(as.lan!, update.body.data!.id);
  expect(ran.counts).toMatchObject({ updated: 1, failed: 1 });
  expect(await byReference(connection, 'S1')).toMatchObject({
    title: 'Sửa tay',
  });
  expect(await byReference(connection, 'S2')).toMatchObject({
    title: 'Hai mới',
  });
  expect(await rowsOf(update.body.data!.id)).toEqual([
    { recordId: String(s2!.id), action: 'updated' },
  ]);
  const failed = await preview(as.lan!, update.body.data!.id, 'failed');
  expect(failed[0]).toMatchObject({
    key: 'S1',
    errors: [{ code: 'CHANGED_SINCE_PREVIEW' }],
  });
});

test('5,001 rows are refused; the limit is an administrator setting', async ({
  app,
  testApp,
  database,
}) => {
  const { as, admin } = await world(app, testApp, database);
  const rows = Array.from({ length: 5001 }, (_, index) => ({
    code: `K${index}`,
    name: `Tên ${index}`,
  }));
  const refused = await upload(
    as.lan!,
    'X',
    await fileOf(['code', 'name'], rows),
  );
  expect(refused.status).toBe(400);
  expect(refused.body.error).toMatchObject({
    reason: 'TOO_MANY_ROWS',
    metadata: { max: '5000' },
  });
  const accepted = await upload(
    as.lan!,
    'X',
    await fileOf(['code', 'name'], rows.slice(0, 5000)),
  );
  expect(accepted.status).toBe(201);
  expect(accepted.body.data?.counts).toMatchObject({ created: 5000 });

  expect(
    (await admin.fetch('/excel/settings', send({ maxImportRows: 10 }, 'PUT')))
      .status,
  ).toBe(200);
  const small = await upload(
    as.lan!,
    'X',
    await fileOf(['code', 'name'], rows.slice(0, 11)),
  );
  expect(small.body.error).toMatchObject({
    reason: 'TOO_MANY_ROWS',
    metadata: { max: '10' },
  });
  expect(
    (await admin.fetch('/excel/settings', send({ maxImportRows: 5000 }, 'PUT')))
      .status,
  ).toBe(200);
});

test('the audit trail exports to Excel with the filter of the list', async ({
  app,
  testApp,
  database,
}) => {
  const { admin, as } = await world(app, testApp, database);
  const started = await admin.fetch(
    '/audit/events/export?actions=excel.import',
    send({
      columns: [
        { field: 'occurredAt', title: 'Time' },
        { field: 'action', title: 'Action' },
      ],
      labels: { 'excel.import': 'Nhập Excel' },
    }),
  );
  expect(started.status).toBe(202);
  const task = await waitTask(
    admin,
    ((await started.json()) as { data: Task }).data.id,
  );
  expect(task.status).toBe('completed');
  const sheet = (
    await workbookOf(await admin.fetch(`/excel/tasks/${task.id}/file`))
  ).worksheets[0]!;
  expect(rowValues(sheet, 1)).toEqual(['Time', 'Action']);
  expect(task.counts.rows).toBeGreaterThan(0);
  for (let row = 2; row <= task.counts.rows! + 1; row += 1)
    expect(rowValues(sheet, row)[1]).toBe('Nhập Excel');
  // Without the export action of the audit settings.
  expect(
    (
      await as.lan!.fetch(
        '/audit/events/export',
        send({ columns: [{ field: 'action', title: 'A' }] }),
      )
    ).status,
  ).toBe(403);
});

test('an export follows the data scope, filter, sort, page and columns of the list', async ({
  app,
  testApp,
  database,
}) => {
  const { admin, as } = await world(app, testApp, database);
  // Tú sees only what he made (`erp.personal`) and may export it, not import.
  const username = `tu${randomUUID().replaceAll('-', '').slice(0, 6)}`;
  const made = await admin.fetch(
    '/users',
    send({
      name: 'tu',
      username,
      email: `${username}@example.test`,
      password: PASSWORD,
    }),
  );
  expect(made.status).toBe(201);
  const tuId = ((await made.json()) as { data: { id: string } }).data.id;
  expect(
    (await admin.fetch('/org/units/u1/members', send({ userIds: [tuId] })))
      .status,
  ).toBe(200);
  const authz = app.container.resolve(authorizationToken);
  await authz.permissionSets.create({
    key: 'personalExport',
    grants: [
      {
        resource: { type: 'composite', id: 'doc.A' },
        actions: [
          {
            action: 'view',
            policy: { type: 'composite', scopes: { records: 'erp.personal' } },
          },
          { action: 'create', policy: { type: 'composite', scopes: {} } },
          { action: 'export', policy: { type: 'composite', scopes: {} } },
        ],
      },
    ] as never,
  });
  await authz.permissionSets.assign({
    permissionSet: 'personalExport',
    subject: { type: 'user', id: tuId },
  });
  const tu = await signIn(testApp, { username, password: PASSWORD });

  const prefix = `SC${randomUUID().slice(0, 4)}`;
  for (const [title, amount] of [
    [`${prefix}-a`, 10],
    [`${prefix}-b`, 30],
    [`${prefix}-c`, 20],
  ] as const)
    expect(
      (
        await as.lan!.fetch(
          '/documents/A/records',
          send({ values: { title, amount } }),
        )
      ).status,
    ).toBe(201);
  expect(
    (
      await tu.fetch(
        '/documents/A/records',
        send({ values: { title: `${prefix}-tu` } }),
      )
    ).status,
  ).toBe(201);

  const exported = async (session: Session, body: Record<string, unknown>) => {
    const started = await session.fetch('/excel/types/A/exports', send(body));
    expect(started.status).toBe(202);
    const task = await waitTask(
      session,
      ((await started.json()) as { data: Task }).data.id,
    );
    expect(task.status).toBe('completed');
    const sheet = (
      await workbookOf(await session.fetch(`/excel/tasks/${task.id}/file`))
    ).worksheets[0]!;
    return Array.from({ length: sheet.rowCount }, (_, at) =>
      rowValues(sheet, at + 1),
    );
  };
  const query = {
    filter: [{ field: 'title', op: 'contains', value: prefix }],
    sort: ['-amount'],
    columns: [
      { field: 'title', title: 'Title' },
      { field: 'amount', title: 'Amount' },
    ],
  };
  // Every match, in the list's order, with only the columns shown, in their order.
  const all = await exported(as.lan!, { ...query, mode: 'all' });
  expect(all[0]).toEqual(['Title', 'Amount']);
  expect(all.slice(1).map((row) => row[0])).toEqual([
    `${prefix}-b`,
    `${prefix}-c`,
    `${prefix}-a`,
    `${prefix}-tu`,
  ]);
  // The page shown: the same query, offset and limit.
  const page = await exported(as.lan!, {
    ...query,
    mode: 'page',
    offset: 1,
    limit: 2,
  });
  expect(page.slice(1).map((row) => row[0])).toEqual([
    `${prefix}-c`,
    `${prefix}-a`,
  ]);
  // The search box narrows it as the list does.
  const searched = await exported(as.lan!, {
    ...query,
    mode: 'all',
    q: `${prefix}-tu`,
  });
  expect(searched.slice(1).map((row) => row[0])).toEqual([`${prefix}-tu`]);
  // A sort on a field of a group Tú cannot see is refused at once, as his list refuses it, not as a failed task.
  const hidden = await tu.fetch(
    '/excel/types/A/exports',
    send({ ...query, mode: 'all' }),
  );
  expect(hidden.status).toBe(400);
  expect(
    ((await hidden.json()) as { error: { reason: string } }).error.reason,
  ).toBe('FIELD_NOT_ALLOWED');
  // Tú's scope: his own document only, whatever the filter.
  const own = await exported(tu, { ...query, sort: ['title'], mode: 'all' });
  expect(own.slice(1).map((row) => row[0])).toEqual([`${prefix}-tu`]);
  // Rows picked outside his scope are not in the file either.
  const ids = (
    (await (
      await as.lan!.fetch(
        `/documents/A/records?filter=${encodeURIComponent(JSON.stringify(query.filter))}`,
      )
    ).json()) as { data: { items: { id: string }[] } }
  ).data.items.map((row) => row.id);
  expect(ids).toHaveLength(4);
  const picked = await exported(tu, {
    ...query,
    sort: ['title'],
    mode: 'rows',
    ids,
  });
  expect(picked.slice(1).map((row) => row[0])).toEqual([`${prefix}-tu`]);
  // Without `import` there is no "Xuất để sửa".
  expect(
    (
      await tu.fetch(
        '/excel/types/A/exports',
        send({ mode: 'all', forEdit: true }),
      )
    ).status,
  ).toBe(403);
});

test('the preview shows lines old → new, and a catalog row is matched by its code', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as } = await world(app, testApp, database);
  const reference = `L${randomUUID().slice(0, 6)}`;
  const seed = await upload(
    as.lan!,
    'A',
    await fileOf(A_KEYS, [
      {
        referenceNo: reference,
        title: 'Hàng',
        'items.product': 'P1',
        'items.qty': 1,
      },
      { referenceNo: reference, 'items.product': 'P2', 'items.qty': 5 },
      { referenceNo: reference, 'items.product': 'P3', 'items.qty': 7 },
    ]),
  );
  await runImport(as.lan!, seed.body.data!.id);
  // Line 2 changes its quantity and line 3 is gone; line 1 stays as it was.
  const update = await upload(
    as.lan!,
    'A',
    await fileOf(A_KEYS, [
      { referenceNo: reference, 'items.product': 'P1', 'items.qty': 1 },
      { referenceNo: reference, 'items.product': 'P2', 'items.qty': 4 },
    ]),
  );
  const [item] = await preview(as.lan!, update.body.data!.id, 'updated');
  expect(item).toMatchObject({
    key: reference,
    outcome: 'updated',
    changes: [],
  });
  expect(item!.lines).toEqual([
    expect.objectContaining({
      index: 2,
      kind: 'changed',
      changes: [{ field: 'qty', before: 5, after: 4 }],
    }),
    expect.objectContaining({ index: 3, kind: 'removed' }),
  ]);
  await runImport(as.lan!, update.body.data!.id);
  const document = await byReference(connection, reference);
  expect(
    (await linesOf(connection, String(document!.id))).map((line) => [
      line.product,
      Number(line.qty),
    ]),
  ).toEqual([
    ['P1', 1],
    ['P2', 4],
  ]);

  // A catalog: a code already there updates that record, a new code adds one with that code.
  const code = `C${randomUUID().slice(0, 6)}`;
  const first = await upload(
    as.lan!,
    'X',
    await fileOf(['code', 'name'], [{ code, name: 'Tên cũ' }]),
  );
  expect(first.body.data?.counts).toMatchObject({ created: 1 });
  await runImport(as.lan!, first.body.data!.id);
  const second = await upload(
    as.lan!,
    'X',
    await fileOf(
      ['code', 'name'],
      [
        { code, name: 'Tên mới' },
        { code: `${code}-2`, name: 'Thêm' },
      ],
    ),
  );
  expect(second.body.data?.counts).toMatchObject({ created: 1, updated: 1 });
  const [changed] = await preview(as.lan!, second.body.data!.id, 'updated');
  expect(changed).toMatchObject({
    key: code,
    changes: [{ field: 'name', before: 'Tên cũ', after: 'Tên mới' }],
  });
});

test('other requests stay fast while a large export runs', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  // On SQLite the driver is synchronous: an export that only awaited queries held every other request until it
  // finished (56 s for 100 000 rows; 2.7 s for these 20 000), and reading by offset re-sorted the table for every page.
  const { as, ids } = await world(app, testApp, database);
  const now = new Date();
  const ROWS = 20_000;
  for (let at = 0; at < ROWS; at += 500)
    await connection.query
      .insertInto('testCatalogX')
      .values(
        Array.from({ length: 500 }, (_, index) => {
          const n = at + index;
          return {
            id: randomUUID(),
            code: `LOOP${String(n).padStart(6, '0')}`,
            active: true,
            ownerId: ids.lan!,
            createdById: ids.lan!,
            updatedById: ids.lan!,
            searchText: `loop ${n}`,
            name: `Khách hàng số ${n} có tên khá dài để giống dữ liệu thật`,
            phone: `09${String(n).padStart(8, '0')}`,
            createdAt: now,
            updatedAt: now,
          };
        }),
      )
      .execute();
  try {
    const delay = monitorEventLoopDelay({ resolution: 10 });
    const started = await as.lan!.fetch(
      '/excel/types/X/exports',
      send({
        mode: 'all',
        filter: [{ field: 'code', op: 'contains', value: 'LOOP' }],
        columns: [
          { field: 'code', title: 'Mã' },
          { field: 'name', title: 'Tên' },
        ],
      }),
    );
    expect(started.status).toBe(202);
    const id = ((await started.json()) as { data: { id: string } }).data.id;
    delay.enable();
    // Another request, again and again while the export runs: each answers within a bound, not after the export.
    const waits: number[] = [];
    let task: Task;
    for (;;) {
      const at = performance.now();
      const response = await as.hung!.fetch('/excel/tasks');
      expect(response.status).toBe(200);
      waits.push(performance.now() - at);
      task = (
        (await (await as.lan!.fetch(`/excel/tasks/${id}`)).json()) as {
          data: Task;
        }
      ).data;
      if (!['queued', 'running'].includes(task.status)) break;
    }
    delay.disable();
    expect(task).toMatchObject({ status: 'completed', counts: { rows: ROWS } });
    expect(waits.length).toBeGreaterThan(3);
    expect(Math.max(...waits)).toBeLessThan(1000);
    expect(delay.max / 1e6).toBeLessThan(1000);
  } finally {
    await connection.query
      .deleteFrom('testCatalogX')
      .where('code', 'like', 'LOOP%')
      .execute();
  }
}, 180_000);

test('one operation key queues one export, one preview, one import and one undo', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as } = await world(app, testApp, database);
  const session = as.lan!;
  const tasksOf = (kind: string) =>
    connection.query
      .selectFrom('excelTasks')
      .select(['id'])
      .where('kind', '=', kind)
      .execute<{ id: string }>();

  // An export: no key is refused; the same key twice is one task; a new key a second one.
  const exports = '/excel/types/A/exports';
  const request = { mode: 'all', columns: [{ field: 'title' }] };
  expect((await keyed(session, exports, request, null)).status).toBe(400);
  const before = (await tasksOf('export')).length;
  const key = operationKey();
  const first = await keyed(session, exports, request, key);
  const again = await keyed(session, exports, request, key);
  expect([first.status, again.status, again.replayed]).toEqual([
    202,
    202,
    'true',
  ]);
  expect((again.body.data as Task).id).toBe((first.body.data as Task).id);
  expect(await tasksOf('export')).toHaveLength(before + 1);
  await waitTask(session, (first.body.data as Task).id);
  expect((await keyed(session, exports, request, operationKey())).status).toBe(
    202,
  );
  expect(await tasksOf('export')).toHaveLength(before + 2);

  // A preview: the same upload retried is the same task, its file stored once.
  const bytes = await fileOf(A_KEYS, [{ referenceNo: 'K1', title: 'Một lần' }]);
  const send = (uploadKey: string | null) => {
    const form = new FormData();
    form.append('file', new Blob([bytes]), 'import.xlsx');
    form.append('locale', 'en-US');
    return session.fetch('/excel/types/A/imports', {
      method: 'POST',
      headers: {
        origin: 'http://localhost',
        ...(uploadKey ? { 'Idempotency-Key': uploadKey } : {}),
      },
      body: form,
    });
  };
  expect((await send(null)).status).toBe(400);
  const imports = (await tasksOf('import')).length;
  const uploaded = operationKey();
  const shown = await send(uploaded);
  const reshown = await send(uploaded);
  expect([shown.status, reshown.status]).toEqual([201, 201]);
  expect(reshown.headers.get('idempotency-replayed')).toBe('true');
  const task = ((await shown.json()) as { data: Task }).data;
  expect(((await reshown.json()) as { data: Task }).data.id).toBe(task.id);
  expect(await tasksOf('import')).toHaveLength(imports + 1);

  // Its confirmation retried: one import, one number; a new key finds it confirmed.
  const confirm = `/excel/imports/${task.id}/confirm`;
  const confirmed = operationKey();
  const run = await keyed(session, confirm, {}, confirmed);
  const rerun = await keyed(session, confirm, {}, confirmed);
  expect([run.status, rerun.status, rerun.replayed]).toEqual([
    202,
    202,
    'true',
  ]);
  expect(rerun.body).toEqual(run.body);
  const late = await keyed(session, confirm, {}, operationKey());
  expect([late.status, late.body.error?.reason]).toEqual([
    400,
    'NOT_PREVIEWED',
  ]);
  expect(await waitTask(session, task.id)).toMatchObject({
    status: 'completed',
  });
  expect(await byReference(connection, 'K1')).toMatchObject({
    title: 'Một lần',
  });

  // Its undo retried: one undo; a new key is refused once it ran.
  const undo = `/excel/imports/${task.id}/undo`;
  const undone = operationKey();
  const one = await keyed(session, undo, {}, undone);
  const two = await keyed(session, undo, {}, undone);
  expect([one.status, two.status, two.replayed]).toEqual([202, 202, 'true']);
  expect(await waitTask(session, task.id)).toMatchObject({ status: 'undone' });
  expect((await keyed(session, undo, {}, operationKey())).status).toBe(400);
  const audit = await connection.query
    .selectFrom('auditEvents')
    .select(['action'])
    .where('importId', '=', task.id)
    .where('action', '=', 'excel.importUndo')
    .execute();
  expect(audit).toHaveLength(1);
});

test('a retry hands over a task whose first hand-over failed, and only then; two at once queue one task', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as } = await world(app, testApp, database);
  const session = as.lan!;
  const service = app.container.resolve(excelServiceToken);
  // The jobs hand-over, watched: `deps` is the service's own wiring.
  const deps = (
    service as unknown as { deps: { dispatch(id: string): Promise<void> } }
  ).deps;
  const dispatch = vi.spyOn(deps, 'dispatch');
  const exports = '/excel/types/A/exports';
  const request = { mode: 'all', columns: [{ field: 'title' }] };
  const handed = (id: string) =>
    dispatch.mock.calls.filter(([taskId]) => taskId === id).length;
  try {
    // An ordinary replay hands nothing over again.
    const key = operationKey();
    const first = await keyed(session, exports, request, key);
    const id = (first.body.data as Task).id;
    expect(handed(id)).toBe(1);
    const again = await keyed(session, exports, request, key);
    expect([again.status, again.replayed]).toEqual([202, 'true']);
    expect(handed(id)).toBe(1);
    await waitTask(session, id);

    // The hand-over fails after the commit: the task waits, and the retry under the same key hands it over.
    dispatch.mockRejectedValueOnce(new Error('jobs backend down'));
    const lost = operationKey();
    const failed = await keyed(session, exports, request, lost);
    expect(failed.status).toBe(500);
    const waiting = await connection.query
      .selectFrom('excelTasks')
      .select(['id', 'status', 'dispatchedAt'])
      .where('kind', '=', 'export')
      .where('status', '=', 'queued')
      .execute<{ id: string; status: string; dispatchedAt: unknown }>();
    expect(waiting).toHaveLength(1);
    expect(waiting[0]!.dispatchedAt).toBeNull();
    const retried = await keyed(session, exports, request, lost);
    expect([retried.status, retried.replayed]).toEqual([202, 'true']);
    expect((retried.body.data as Task).id).toBe(waiting[0]!.id);
    expect(handed(waiting[0]!.id)).toBe(2);
    expect(await waitTask(session, waiting[0]!.id)).toMatchObject({
      status: 'completed',
    });
    // Once handed over, another retry hands over nothing.
    await keyed(session, exports, request, lost);
    expect(handed(waiting[0]!.id)).toBe(2);

    // Two requests with one key at the same time: one task, handed over once, the same answer to both.
    const count = async () =>
      (
        await connection.query
          .selectFrom('excelTasks')
          .select(['id'])
          .where('kind', '=', 'export')
          .execute()
      ).length;
    const before = await count();
    const together = operationKey();
    const [one, two] = await Promise.all([
      keyed(session, exports, request, together),
      keyed(session, exports, request, together),
    ]);
    expect([one.status, two.status]).toEqual([202, 202]);
    expect([one.replayed, two.replayed].sort()).toEqual([null, 'true'].sort());
    const both = (one.body.data as Task).id;
    expect((two.body.data as Task).id).toBe(both);
    expect(await count()).toBe(before + 1);
    expect(handed(both)).toBe(1);
    await waitTask(session, both);
  } finally {
    dispatch.mockRestore();
  }

  // A preview the sweep removed is not answered as if it were there.
  const bytes = await fileOf(A_KEYS, [{ referenceNo: 'K9', title: 'Quét' }]);
  const upload = (key: string) => {
    const form = new FormData();
    form.append('file', new Blob([bytes]), 'swept.xlsx');
    form.append('locale', 'en-US');
    return session.fetch('/excel/types/A/imports', {
      method: 'POST',
      headers: { origin: 'http://localhost', 'Idempotency-Key': key },
      body: form,
    });
  };
  const previewKey = operationKey();
  const shown = await upload(previewKey);
  expect(shown.status).toBe(201);
  const preview = ((await shown.json()) as { data: Task }).data;
  await service.sweep(new Date(Date.now() + 365 * 24 * 60 * 60 * 1000));
  const gone = await upload(previewKey);
  expect(gone.status).toBe(400);
  expect(
    ((await gone.json()) as { error: { reason: string } }).error.reason,
  ).toBe('PREVIEW_EXPIRED');
  expect(
    await connection.query
      .selectFrom('excelTasks')
      .select(['id'])
      .where('id', '=', preview.id)
      .execute(),
  ).toEqual([]);
});

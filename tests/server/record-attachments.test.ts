// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { driveManagerToken } from '@nocobase/app-server/drive';
import type { DatabaseManager } from '@nocobase/db';

import { documentServiceToken } from '../../server/documents/service.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  FAKE_TYPES,
  registerFakeTypes,
  setStatus,
} from './documents-fixture.js';

/**
 * Record attachments (record-page.md, block 7; build-plan.md, phase 11) on the fake document type A and catalog X:
 * an editor who may update, a viewer who may only view, and an outsider without any role.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const ORIGIN = 'http://localhost';
const PDF = '%PDF-1.4\n%test\n';
const ascii = (text: string) => new TextEncoder().encode(text);
/** The first bytes of a zip (OOXML) and of an OLE file (legacy Office), followed by `rest`. */
const zipWith = (rest: string) =>
  new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...ascii(rest)]);
const oleWith = (rest: Uint8Array) =>
  new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...rest]);
const utf16 = (text: string) =>
  Uint8Array.from([...text].flatMap((char) => [char.charCodeAt(0), 0]));
const json = (body: unknown) => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    origin: ORIGIN,
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});
/** An upload is one operation: a fresh key each time, as each click of "Đính kèm" makes. */
const upload = (file: File) => {
  const form = new FormData();
  form.append('file', file);
  return {
    method: 'POST',
    headers: {
      origin: ORIGIN,
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: form,
  };
};
const remove = () => ({ method: 'DELETE', headers: { origin: ORIGIN } });
type Session = Awaited<ReturnType<typeof signIn>>;
const PASSWORD = 'Member-test-123!';
const typeA = FAKE_TYPES[0]!;

interface Attachment {
  id: string;
  filename: string;
  ext: string;
  mimeType: string;
  size: number;
  uploadedBy: { id: string; name: string };
  createdAt: string;
  contentUrl: string;
}

interface World {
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
    for (const name of ['editor', 'viewer', 'outsider']) {
      const username = `${name}${randomUUID().replaceAll('-', '').slice(0, 6)}`;
      const response = await admin.fetch(
        '/users',
        json({
          name: `${name} name`,
          username,
          email: `${username}@example.test`,
          password: PASSWORD,
        }),
      );
      expect(response.status).toBe(201);
      ids[name] = ((await response.json()) as { data: { id: string } }).data.id;
      usernames[name] = username;
    }
    const authz = app.container.resolve(authorizationToken);
    const grant = (type: string, actions: Record<string, string | null>) => ({
      resource: { type: 'composite', id: `doc.${type}` },
      actions: Object.entries(actions).map(([action, scope]) => ({
        action,
        policy: { type: 'composite', scopes: scope ? { records: scope } : {} },
      })),
    });
    await authz.permissionSets.create({
      key: 'attEditor',
      grants: [
        grant('A', {
          view: 'erp.all',
          create: null,
          update: 'erp.all',
          delete: 'erp.all',
        }),
        grant('X', { view: 'erp.all', create: null, update: 'erp.all' }),
      ] as never,
    });
    await authz.permissionSets.create({
      key: 'attViewer',
      grants: [grant('A', { view: 'erp.all' })] as never,
    });
    for (const [set, user] of [
      ['attEditor', ids.editor!],
      ['attViewer', ids.viewer!],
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
    return { ids, as };
  })();
  return built;
}

async function create(
  session: Session,
  type: string,
  values: Record<string, unknown>,
): Promise<string> {
  const response = await session.fetch(
    `/documents/${type}/records`,
    json({ values }),
  );
  const body = (await response.json()) as { data: { id: string } };
  expect({ status: response.status, body }).toMatchObject({ status: 201 });
  return body.data.id;
}

const base = (type: string, id: string) =>
  `/documents/${type}/records/${id}/attachments`;
const reasonOf = async (response: Response) =>
  ((await response.json()) as { error?: { reason?: string } }).error?.reason;
/** `contentUrl` carries the base path; a session's fetch is relative to `/api`. */
const apiPath = (contentUrl: string) =>
  contentUrl.slice(contentUrl.indexOf('/api/') + 4);

test('a session is required on every attachment path', async ({
  app,
  testApp,
  database,
}) => {
  await world(app, testApp, database);
  const id = randomUUID();
  expect((await testApp.request(base('A', id))).status).toBe(401);
  expect(
    (
      await testApp.request(base('A', id), {
        method: 'POST',
        headers: { origin: ORIGIN },
        body: new FormData(),
      })
    ).status,
  ).toBe(401);
  expect(
    (await testApp.request(`${base('A', id)}/${randomUUID()}/content`)).status,
  ).toBe(401);
  expect(
    (
      await testApp.request(`${base('A', id)}/${randomUUID()}`, {
        method: 'DELETE',
        headers: { origin: ORIGIN },
      })
    ).status,
  ).toBe(401);
});

test('upload, list, download and remove a file, with the audit rows', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as, ids } = await world(app, testApp, database);
  const record = await create(as.editor!, 'A', { title: 'With files' });
  const bytes = new TextEncoder().encode('hello, attachments');
  const uploaded = await as.editor!.fetch(
    base('A', record),
    upload(new File([bytes], 'báo giá.txt', { type: 'text/plain' })),
  );
  expect(uploaded.status).toBe(201);
  const file = ((await uploaded.json()) as { data: Attachment }).data;
  expect(file).toMatchObject({
    filename: 'báo giá.txt',
    ext: 'txt',
    mimeType: 'text/plain',
    size: bytes.length,
    uploadedBy: { id: ids.editor, name: 'editor name' },
  });
  expect(file.contentUrl).toBe(
    `${app.publicBasePath.replace(/\/$/u, '')}/api${base('A', record)}/${file.id}/content`,
  );
  // The upload time is the time of the upload, on a host that is not on UTC too (the File Repository wrote the UTC clock into a
  // `datetime` column, which the database layer reads as the host's clock: 7 hours early on UTC+7; patches/@nocobase__app-plugin-file).
  expect(Math.abs(Date.now() - Date.parse(file.createdAt))).toBeLessThan(
    60_000,
  );

  // The viewer lists and downloads; the bytes come back unchanged, as an attachment.
  const listed = await as.viewer!.fetch(base('A', record));
  expect(listed.status).toBe(200);
  const items = ((await listed.json()) as { data: { items: Attachment[] } })
    .data.items;
  expect(items.map((item) => item.id)).toEqual([file.id]);
  // Read back from the table, not from the upload's own reply.
  expect(Math.abs(Date.now() - Date.parse(items[0]!.createdAt))).toBeLessThan(
    60_000,
  );
  expect(items[0]).toMatchObject({
    filename: 'báo giá.txt',
    uploadedBy: { id: ids.editor, name: 'editor name' },
  });
  const content = await as.viewer!.fetch(apiPath(file.contentUrl));
  expect(content.status).toBe(200);
  expect(new Uint8Array(await content.arrayBuffer())).toEqual(bytes);
  // An ASCII fallback for old clients, then the UTF-8 name (RFC 6266).
  expect(content.headers.get('content-disposition')).toBe(
    'attachment; filename="bao gia.txt"; filename*=UTF-8\'\'b%C3%A1o%20gi%C3%A1.txt',
  );
  expect(content.headers.get('x-content-type-options')).toBe('nosniff');
  // The type comes from the allowlist, not from what the browser declared.
  expect(content.headers.get('content-type')).toBe('text/plain; charset=utf-8');
  expect(content.headers.get('content-security-policy')).toContain('sandbox');

  // Another record's path does not reach this file.
  const other = await create(as.editor!, 'A', { title: 'Without files' });
  expect(
    (await as.viewer!.fetch(`${base('A', other)}/${file.id}/content`)).status,
  ).toBe(404);
  expect(
    (await as.editor!.fetch(`${base('A', other)}/${file.id}`, remove())).status,
  ).toBe(404);

  const removed = await as.editor!.fetch(
    `${base('A', record)}/${file.id}`,
    remove(),
  );
  expect(removed.status).toBe(204);
  const after = await as.editor!.fetch(base('A', record));
  expect(
    ((await after.json()) as { data: { items: Attachment[] } }).data.items,
  ).toEqual([]);
  expect((await as.viewer!.fetch(apiPath(file.contentUrl))).status).toBe(404);

  const rows = await connection.query
    .selectFrom('auditEvents')
    .select([
      'action',
      'category',
      'objectType',
      'objectId',
      'actorId',
      'changes',
    ])
    .where('objectId', '=', record)
    .where('action', 'in', ['record.attach', 'record.detach'])
    .orderBy('occurredAt', 'asc')
    .execute<{
      action: string;
      category: string;
      objectType: string;
      objectId: string;
      actorId: string;
      changes: unknown;
    }>();
  expect(rows.map((row) => row.action)).toEqual([
    'record.attach',
    'record.detach',
  ]);
  for (const row of rows) {
    expect(row).toMatchObject({
      category: 'data',
      objectType: 'A',
      objectId: record,
      actorId: ids.editor,
    });
    expect(JSON.stringify(row.changes)).toContain('báo giá.txt');
  }
});

test('outside the view scope every path is 404; viewing without update is 403', async ({
  app,
  testApp,
  database,
}) => {
  const { as } = await world(app, testApp, database);
  const record = await create(as.editor!, 'A', { title: 'Scoped' });
  const uploaded = await as.editor!.fetch(
    base('A', record),
    upload(new File(['x'], 'note.txt', { type: 'text/plain' })),
  );
  expect(uploaded.status).toBe(201);
  const file = ((await uploaded.json()) as { data: Attachment }).data;

  expect((await as.outsider!.fetch(base('A', record))).status).toBe(404);
  expect((await as.outsider!.fetch(apiPath(file.contentUrl))).status).toBe(404);
  expect(
    (
      await as.outsider!.fetch(
        base('A', record),
        upload(new File(['y'], 'y.txt', { type: 'text/plain' })),
      )
    ).status,
  ).toBe(404);
  expect(
    (await as.outsider!.fetch(`${base('A', record)}/${file.id}`, remove()))
      .status,
  ).toBe(404);
  // A type that does not exist is 404 too.
  expect((await as.editor!.fetch(base('Nope', record))).status).toBe(404);

  const denied = await as.viewer!.fetch(
    base('A', record),
    upload(new File(['y'], 'y.txt', { type: 'text/plain' })),
  );
  expect(denied.status).toBe(403);
  expect(await reasonOf(denied)).toBe('ACTION_DENIED');
  const deniedRemove = await as.viewer!.fetch(
    `${base('A', record)}/${file.id}`,
    remove(),
  );
  expect(deniedRemove.status).toBe(403);
});

test('a document in review or approved takes no files; a turned-off catalog record neither', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as } = await world(app, testApp, database);
  const record = await create(as.editor!, 'A', { title: 'Reviewed' });
  const uploaded = await as.editor!.fetch(
    base('A', record),
    upload(new File(['x'], 'kept.txt', { type: 'text/plain' })),
  );
  const file = ((await uploaded.json()) as { data: Attachment }).data;
  for (const status of ['review', 'approved']) {
    await setStatus(connection, typeA, record, status);
    const refused = await as.editor!.fetch(
      base('A', record),
      upload(new File(['y'], 'late.txt', { type: 'text/plain' })),
    );
    expect(refused.status).toBe(400);
    expect(await reasonOf(refused)).toBe('NOT_EDITABLE');
    const refusedRemove = await as.editor!.fetch(
      `${base('A', record)}/${file.id}`,
      remove(),
    );
    expect(refusedRemove.status).toBe(400);
    expect(await reasonOf(refusedRemove)).toBe('NOT_EDITABLE');
    // Reading stays open.
    expect((await as.editor!.fetch(base('A', record))).status).toBe(200);
  }
  // Returned is editable again.
  await setStatus(connection, typeA, record, 'returned');
  expect(
    (
      await as.editor!.fetch(
        base('A', record),
        upload(new File(['z'], 'again.txt', { type: 'text/plain' })),
      )
    ).status,
  ).toBe(201);

  const catalog = await create(as.editor!, 'X', { name: 'Supplier' });
  expect(
    (
      await as.editor!.fetch(
        base('X', catalog),
        upload(new File([PDF], 'contract.pdf', { type: 'application/pdf' })),
      )
    ).status,
  ).toBe(201);
  await connection.query
    .updateTable('testCatalogX')
    .set({ active: false })
    .where('id', '=', catalog)
    .execute();
  const off = await as.editor!.fetch(
    base('X', catalog),
    upload(new File([PDF], 'late.pdf', { type: 'application/pdf' })),
  );
  expect(off.status).toBe(400);
  expect(await reasonOf(off)).toBe('NOT_EDITABLE');
});

test('executables and active content are refused before anything is stored', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as } = await world(app, testApp, database);
  const record = await create(as.editor!, 'A', { title: 'Unsafe' });
  const refused = [
    new File(['<html></html>'], 'page.html', { type: 'text/html' }),
    new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' }),
    new File(['echo hi'], 'run.sh', { type: 'application/octet-stream' }),
    // A PE header behind an innocent name and type.
    new File([new Uint8Array([0x4d, 0x5a, 0x90, 0x00])], 'invoice.pdf', {
      type: 'application/pdf',
    }),
    // XML is rendered by a browser (and can carry XSLT or SVG): refused by name and by type.
    new File(['<?xml version="1.0"?><HDon/>'], 'einvoice.xml', {
      type: 'text/xml',
    }),
    new File(['plain'], 'note.txt', { type: 'application/xml' }),
    // Markup behind a text name.
    new File(['  <!DOCTYPE html><script>alert(1)</script>'], 'readme.txt', {
      type: 'text/plain',
    }),
    // Macro-enabled Office by name, by type, and hidden in a .docx or a legacy .xls.
    new File([zipWith('word/document.xml')], 'macro.docm', {
      type: 'application/octet-stream',
    }),
    new File([zipWith('xl/workbook.xml')], 'macro.xlsm', {
      type: 'application/vnd.ms-excel.sheet.macroEnabled.12',
    }),
    new File([zipWith('xl/workbook.xml')], 'book.xlsx', {
      type: 'application/vnd.ms-excel.sheet.macroEnabled.12',
    }),
    new File(
      [zipWith('word/document.xml word/vbaProject.bin')],
      'renamed.docx',
      {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      },
    ),
    new File([oleWith(utf16('_VBA_PROJECT_CUR'))], 'legacy.xls', {
      type: 'application/vnd.ms-excel',
    }),
    // Not on the allowlist, or not what its name says.
    new File(['data'], 'dump.dat', { type: 'application/octet-stream' }),
    new File(['not a png'], 'photo.png', { type: 'image/png' }),
  ];
  for (const file of refused) {
    const response = await as.editor!.fetch(base('A', record), upload(file));
    expect({
      name: file.name,
      status: response.status,
      reason: await reasonOf(response),
    }).toEqual({
      name: file.name,
      status: 400,
      reason: 'FILE_TYPE_NOT_ALLOWED',
    });
  }
  const rows = await connection.query
    .selectFrom('recordAttachments')
    .select(['id'])
    .where('recordId', '=', record)
    .execute();
  expect(rows).toEqual([]);

  // What the allowlist keeps: a PDF, an Office file without macros, a picture, a CSV.
  const kept = [
    new File([PDF], 'contract.pdf', { type: 'application/pdf' }),
    new File([zipWith('word/document.xml')], 'letter.docx', {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    }),
    new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a])],
      'photo.png',
      {
        type: 'image/png',
      },
    ),
    new File(['a,b\n1,2\n'], 'rows.csv', { type: '' }),
  ];
  for (const file of kept) {
    const response = await as.editor!.fetch(base('A', record), upload(file));
    expect({ name: file.name, status: response.status }).toEqual({
      name: file.name,
      status: 201,
    });
  }

  // A body without a file, or not multipart at all.
  const empty = await as.editor!.fetch(base('A', record), {
    method: 'POST',
    headers: {
      origin: ORIGIN,
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: new FormData(),
  });
  expect(empty.status).toBe(400);
  const notMultipart = await as.editor!.fetch(base('A', record), json({}));
  expect(notMultipart.status).toBe(415);
});

test('deleting a document deletes its files: rows with the record, stored objects after the commit', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as } = await world(app, testApp, database);
  const drive = app.container.resolve(driveManagerToken);
  const filesOf = (record: string) =>
    connection.query
      .selectFrom('recordAttachments')
      .select(['id', 'disk', 'key'])
      .where('type', '=', 'A')
      .where('recordId', '=', record)
      .execute<{ id: string; disk: string; key: string }>();
  const attach = async (record: string, name: string) => {
    const response = await as.editor!.fetch(
      base('A', record),
      upload(new File([PDF], name, { type: 'application/pdf' })),
    );
    expect(response.status).toBe(201);
  };
  const remove = (record: string) =>
    as.editor!.fetch(`/documents/A/records/${record}`, {
      method: 'DELETE',
      headers: {
        origin: ORIGIN,
        'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
      },
    });

  // A failure later in the deleting transaction keeps the record, its rows and its objects.
  const kept = await create(as.editor!, 'A', { title: 'Delete fails' });
  await attach(kept, 'kept.pdf');
  const [keptFile] = await filesOf(kept);
  const release = app.container
    .resolve(documentServiceToken)
    .onRemoved(async () => {
      throw new Error('a later step failed');
    });
  try {
    expect((await remove(kept)).status).toBeGreaterThanOrEqual(500);
  } finally {
    release();
  }
  expect(await filesOf(kept)).toHaveLength(1);
  expect(await drive.use(keptFile!.disk).exists(keptFile!.key)).toBe(true);

  // A draft deleted for real: its two files go, rows and objects.
  const doomed = await create(as.editor!, 'A', { title: 'Delete me' });
  await attach(doomed, 'one.pdf');
  await attach(doomed, 'two.pdf');
  const stored = await filesOf(doomed);
  expect(stored).toHaveLength(2);
  expect((await remove(doomed)).status).toBe(204);
  expect(await filesOf(doomed)).toEqual([]);
  for (const file of stored)
    await expect.poll(() => drive.use(file.disk).exists(file.key)).toBe(false);
  // The other record's file is untouched.
  expect(await drive.use(keptFile!.disk).exists(keptFile!.key)).toBe(true);
});

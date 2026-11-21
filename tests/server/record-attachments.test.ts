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
import type { DatabaseManager } from '@nocobase/db';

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
const json = (body: unknown) => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    origin: ORIGIN,
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});
const upload = (file: File) => {
  const form = new FormData();
  form.append('file', file);
  return { method: 'POST', headers: { origin: ORIGIN }, body: form };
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
        grant('A', { view: 'erp.all', create: null, update: 'erp.all' }),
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

  // The viewer lists and downloads; the bytes come back unchanged, as an attachment.
  const listed = await as.viewer!.fetch(base('A', record));
  expect(listed.status).toBe(200);
  const items = ((await listed.json()) as { data: { items: Attachment[] } })
    .data.items;
  expect(items.map((item) => item.id)).toEqual([file.id]);
  expect(items[0]).toMatchObject({
    filename: 'báo giá.txt',
    uploadedBy: { id: ids.editor, name: 'editor name' },
  });
  const content = await as.viewer!.fetch(apiPath(file.contentUrl));
  expect(content.status).toBe(200);
  expect(new Uint8Array(await content.arrayBuffer())).toEqual(bytes);
  expect(content.headers.get('content-disposition')).toContain(
    "attachment; filename*=UTF-8''b%C3%A1o%20gi%C3%A1.txt",
  );
  expect(content.headers.get('x-content-type-options')).toBe('nosniff');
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
        upload(new File(['c'], 'contract.pdf', { type: 'application/pdf' })),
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
    upload(new File(['c'], 'late.pdf', { type: 'application/pdf' })),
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
  ];
  for (const file of refused) {
    const response = await as.editor!.fetch(base('A', record), upload(file));
    expect(response.status).toBe(400);
    expect(await reasonOf(response)).toBe('FILE_TYPE_NOT_ALLOWED');
  }
  const rows = await connection.query
    .selectFrom('recordAttachments')
    .select(['id'])
    .where('recordId', '=', record)
    .execute();
  expect(rows).toEqual([]);

  // A body without a file, or not multipart at all.
  const empty = await as.editor!.fetch(base('A', record), {
    method: 'POST',
    headers: { origin: ORIGIN },
    body: new FormData(),
  });
  expect(empty.status).toBe(400);
  const notMultipart = await as.editor!.fetch(base('A', record), json({}));
  expect(notMultipart.status).toBe(415);
});

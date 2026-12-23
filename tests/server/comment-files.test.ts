// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect, vi } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { notificationServiceToken } from '@nocobase/app-plugin-notification/server';
import type { Application } from '@nocobase/app-server/application';
import { driveManagerToken } from '@nocobase/app-server/drive';
import type { DatabaseManager } from '@nocobase/db';

import { noticeOutboxToken } from '../../server/approval/outbox.js';
import { commentFileServiceToken } from '../../server/record-page/comment-files.js';
import { documentServiceToken } from '../../server/documents/service.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  registerFakeTypes,
} from './documents-fixture.js';

/**
 * The files of a record's comments (record-page.md, "Bình luận") on the fake document type A and catalog X: an
 * editor who may update, a viewer who may only view, and an outsider without any role.
 */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    notification: { channels: { inbox: { type: 'in-app' } } },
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

interface Uploaded {
  id: string;
  filename: string;
  kind: string;
  size: number;
  url: string;
}
interface Comment {
  id: string;
  body: string;
  editedAt: string | null;
  files: Uploaded[];
  replyTo: { id: string } | null;
}
const patch = (body: unknown) => ({ ...json(body), method: 'PATCH' });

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

const comments = (record: string) => `/documents/A/records/${record}/comments`;
const base = (type: string, id: string) =>
  `/documents/${type}/records/${id}/commentFiles`;
const reasonOf = async (response: Response) =>
  ((await response.json()) as { error?: { reason?: string } }).error?.reason;
/** `url` carries the base path; a session's fetch is relative to `/api`. */
const apiPath = (url: string) => url.slice(url.indexOf('/api/') + 4);

async function send(
  session: Session,
  record: string,
  file: File,
): Promise<Uploaded> {
  const response = await session.fetch(base('A', record), upload(file));
  expect(response.status).toBe(201);
  return ((await response.json()) as { data: Uploaded }).data;
}
async function comment(
  session: Session,
  record: string,
  input: Record<string, unknown>,
): Promise<Comment> {
  const response = await session.fetch(comments(record), json(input));
  expect(response.status).toBe(201);
  return ((await response.json()) as { data: Comment }).data;
}
const pdf = (name = 'bien-ban.pdf') =>
  new File([PDF], name, { type: 'application/pdf' });

test('a session is required, and everything is 404 outside the view scope', async ({
  app,
  testApp,
  database,
}) => {
  const { as } = await world(app, testApp, database);
  const record = await create(as.editor!, 'A', { title: 'Scoped' });
  const id = randomUUID();
  for (const path of [
    `${base('A', record)}?kind=file`,
    `${base('A', record)}/${id}/content`,
  ])
    expect((await testApp.request(path)).status).toBe(401);
  expect((await testApp.request(base('A', record), upload(pdf()))).status).toBe(
    401,
  );
  const sent = await send(as.editor!, record, pdf());
  await comment(as.editor!, record, { body: '', fileIds: [sent.id] });
  expect((await as.viewer!.fetch(apiPath(sent.url))).status).toBe(200);
  // No role at all: nothing is told, not even that the record is there.
  expect((await as.outsider!.fetch(apiPath(sent.url))).status).toBe(404);
  expect(
    (await as.outsider!.fetch(`${base('A', record)}?kind=file`)).status,
  ).toBe(404);
  expect(
    (await as.outsider!.fetch(base('A', record), upload(pdf()))).status,
  ).toBe(404);
  // Another record's path does not reach this file.
  const other = await create(as.editor!, 'A', { title: 'Other' });
  expect(
    (await as.editor!.fetch(`${base('A', other)}/${sent.id}/content`)).status,
  ).toBe(404);
});

test('a comment takes waiting files; a waiting file is its sender’s alone; the lists split media and files', async ({
  app,
  testApp,
  database,
}) => {
  const { as } = await world(app, testApp, database);
  const record = await create(as.editor!, 'A', { title: 'Files' });
  const doc = await send(as.editor!, record, pdf());
  const picture = await send(
    as.editor!,
    record,
    new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a])], 'a.png', {
      type: 'image/png',
    }),
  );
  // Not yet part of a comment: the sender reads it, no one else, and no one else may send it.
  expect((await as.editor!.fetch(apiPath(doc.url))).status).toBe(200);
  expect((await as.viewer!.fetch(apiPath(doc.url))).status).toBe(404);
  const stolen = await as.viewer!.fetch(
    comments(record),
    json({ body: 'của tôi', fileIds: [doc.id] }),
  );
  expect(stolen.status).toBe(400);
  expect(await reasonOf(stolen)).toBe('FILE_NOT_PENDING');
  const written = await comment(as.editor!, record, {
    body: 'Hai tệp',
    fileIds: [doc.id, picture.id],
  });
  expect(written.files.map((file) => file.id).sort()).toEqual(
    [doc.id, picture.id].sort(),
  );
  for (const [kind, id] of [
    ['file', doc.id],
    ['media', picture.id],
  ] as const) {
    const listed = await as.viewer!.fetch(`${base('A', record)}?kind=${kind}`);
    expect(
      (
        (await listed.json()) as { data: { items: Uploaded[] } }
      ).data.items.map((file) => file.id),
    ).toEqual([id]);
  }
  // A comment with neither words nor files is refused.
  const empty = await as.editor!.fetch(comments(record), json({ body: ' ' }));
  expect(empty.status).toBe(400);
});

test('the same upload retried under its key stores one file', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as } = await world(app, testApp, database);
  const record = await create(as.editor!, 'A', { title: 'Retry' });
  const once = upload(pdf());
  const first = await as.editor!.fetch(base('A', record), once);
  const form = new FormData();
  form.append('file', pdf());
  const again = await as.editor!.fetch(base('A', record), {
    ...once,
    body: form,
  });
  expect([first.status, again.status]).toEqual([201, 201]);
  expect(await again.json()).toEqual(await first.json());
  expect(
    await connection.query
      .selectFrom('recordAttachments')
      .select(['id'])
      .where('recordId', '=', record)
      .execute(),
  ).toHaveLength(1);
});

test('a video is taken by its first bytes', async ({
  app,
  testApp,
  database,
}) => {
  const { as } = await world(app, testApp, database);
  const record = await create(as.editor!, 'A', { title: 'Video' });
  const boxed = new Uint8Array(32);
  boxed.set(ascii('ftypisom'), 4);
  for (const name of ['phim.mp4', 'phim.mov']) {
    const sent = await send(as.editor!, record, new File([boxed], name));
    expect(sent.kind).toBe('video');
  }
  for (const [name, bytes] of [
    ['gia.mp4', ascii('<html></html>')],
    ['gia.webm', boxed],
  ] as const) {
    const response = await as.editor!.fetch(
      base('A', record),
      upload(new File([bytes], name)),
    );
    expect(response.status).toBe(400);
    expect(await reasonOf(response)).toBe('FILE_TYPE_NOT_ALLOWED');
  }
});

test('only the author edits or deletes a comment; an edit may take files off, a delete takes them all', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as } = await world(app, testApp, database);
  const drive = app.container.resolve(driveManagerToken);
  const record = await create(as.editor!, 'A', { title: 'Author' });
  const one = await send(as.editor!, record, pdf('one.pdf'));
  const two = await send(as.editor!, record, pdf('two.pdf'));
  const written = await comment(as.editor!, record, {
    body: 'bản đầu',
    fileIds: [one.id, two.id],
  });
  const path = `${comments(record)}/${written.id}`;
  expect((await as.viewer!.fetch(path, patch({ body: 'sửa hộ' }))).status).toBe(
    403,
  );
  expect((await as.viewer!.fetch(path, remove())).status).toBe(403);
  const objects = await connection.query
    .selectFrom('recordAttachments')
    .select(['id', 'disk', 'key'])
    .where('recordId', '=', record)
    .execute<{ id: string; disk: string; key: string }>();
  const edited = await as.editor!.fetch(
    path,
    patch({ body: 'bản sửa', keepFileIds: [one.id] }),
  );
  expect(edited.status).toBe(200);
  const after = ((await edited.json()) as { data: Comment }).data;
  expect(after.editedAt).toEqual(expect.any(String));
  expect(after.files.map((file) => file.id)).toEqual([one.id]);
  const gone = objects.find((file) => file.id === two.id)!;
  await expect.poll(() => drive.use(gone.disk).exists(gone.key)).toBe(false);
  expect((await as.editor!.fetch(path, remove())).status).toBe(204);
  const kept = objects.find((file) => file.id === one.id)!;
  await expect.poll(() => drive.use(kept.disk).exists(kept.key)).toBe(false);
  expect((await as.editor!.fetch(apiPath(one.url))).status).toBe(404);
});

test('a reply tells the author of the comment it answers, once', async ({
  app,
  testApp,
  database,
}) => {
  const { as, ids } = await world(app, testApp, database);
  const record = await create(as.editor!, 'A', { title: 'Reply' });
  const asked = await comment(as.editor!, record, { body: 'Giao chưa?' });
  const sent = vi.spyOn(
    app.container.resolve(notificationServiceToken),
    'send',
  );
  try {
    const answer = await comment(as.viewer!, record, {
      body: 'Giao rồi',
      replyToId: asked.id,
      mentions: [ids.editor],
    });
    expect(answer.replyTo).toMatchObject({ id: asked.id });
    await app.container.resolve(noticeOutboxToken).idle();
    expect(
      sent.mock.calls.filter(
        ([input]) =>
          input.idempotencyKey === `comment:${answer.id}:mention:${ids.editor}`,
      ),
    ).toHaveLength(1);
  } finally {
    sent.mockRestore();
  }
});

test('files uploaded and never sent go after a day, and only those', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as } = await world(app, testApp, database);
  const record = await create(as.editor!, 'A', { title: 'Abandoned' });
  const taken = await send(as.editor!, record, pdf('taken.pdf'));
  await comment(as.editor!, record, { body: '', fileIds: [taken.id] });
  const left = await send(as.editor!, record, pdf('left.pdf'));
  const service = app.container.resolve(commentFileServiceToken);
  const rows = () =>
    connection.query
      .selectFrom('recordAttachments')
      .select(['id'])
      .where('recordId', '=', record)
      .execute<{ id: string }>();
  await service.clearPending();
  expect(await rows()).toHaveLength(2);
  await service.clearPending(new Date(Date.now() + 25 * 3_600_000));
  expect((await rows()).map((row) => row.id)).toEqual([taken.id]);
  expect(left.id).not.toBe(taken.id);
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
    const sent = await send(as.editor!, record, pdf(name));
    await comment(as.editor!, record, { body: '', fileIds: [sent.id] });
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

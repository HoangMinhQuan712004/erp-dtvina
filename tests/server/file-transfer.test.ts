// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import type { DatabaseManager } from '@nocobase/db';

import { parseRange } from '../../server/shared/file-transfer.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { registerFakeTypes } from './documents-fixture.js';

/**
 * Upload and download behaviour shared by comment files and Excel files (`server/shared/file-transfer.ts`):
 * conditional requests, byte ranges, the proxy hand-off, the streamed multipart reader, and that every one of them
 * runs after the route's own authorization.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const ORIGIN = 'http://localhost';
const PASSWORD = 'Member-test-123!';
type Session = Awaited<ReturnType<typeof signIn>>;

const json = (body: unknown) => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    origin: ORIGIN,
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});
const upload = (...files: File[]) => {
  const form = new FormData();
  for (const file of files) form.append('file', file);
  return {
    method: 'POST',
    headers: {
      origin: ORIGIN,
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: form,
  };
};
const reasonOf = async (response: Response) =>
  ((await response.json()) as { error?: { reason?: string } }).error?.reason;
const apiPath = (contentUrl: string) =>
  contentUrl.slice(contentUrl.indexOf('/api/') + 4);

interface World {
  as: Record<'admin' | 'viewer' | 'outsider', Session>;
  recordId: string;
  content: string;
  bytes: Uint8Array;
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
    const users: Record<string, { id: string; username: string }> = {};
    for (const name of ['viewer', 'outsider']) {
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
      users[name] = {
        id: ((await response.json()) as { data: { id: string } }).data.id,
        username,
      };
    }
    const authz = app.container.resolve(authorizationToken);
    await authz.permissionSets.create({
      key: 'ftViewer',
      grants: [
        {
          resource: { type: 'composite', id: 'doc.A' },
          actions: [
            {
              action: 'view',
              policy: { type: 'composite', scopes: { records: 'erp.all' } },
            },
          ],
        },
      ] as never,
    });
    await authz.permissionSets.assign({
      permissionSet: 'ftViewer',
      subject: { type: 'user', id: users.viewer!.id },
    });
    const created = await admin.fetch(
      '/documents/A/records',
      json({ values: { title: 'Transfer' } }),
    );
    expect(created.status).toBe(201);
    const recordId = ((await created.json()) as { data: { id: string } }).data
      .id;
    // 300 000 bytes of text: large enough for ranges in several chunks.
    const bytes = new TextEncoder().encode(
      Array.from({ length: 30_000 }, (_, n) =>
        String(n % 1_000_000_000).padStart(9, '0'),
      ).join('\n'),
    );
    const response = await admin.fetch(
      `/documents/A/records/${recordId}/commentFiles`,
      upload(new File([bytes], 'Biên bản số 1.txt', { type: 'text/plain' })),
    );
    expect(response.status).toBe(201);
    const file = ((await response.json()) as { data: { id: string; url: string } })
      .data;
    // Others download a file once it is part of a comment.
    const sent = await admin.fetch(
      `/documents/A/records/${recordId}/comments`,
      json({ body: '', fileIds: [file.id] }),
    );
    expect(sent.status).toBe(201);
    return {
      as: {
        admin,
        viewer: await signIn(testApp, {
          username: users.viewer!.username,
          password: PASSWORD,
        }),
        outsider: await signIn(testApp, {
          username: users.outsider!.username,
          password: PASSWORD,
        }),
      },
      recordId,
      content: apiPath(file.url),
      bytes,
    };
  })();
  return built;
}

test('a download carries its validators, its length and a UTF-8 name', async ({
  app,
  testApp,
  database,
}) => {
  const { as, content, bytes } = await world(app, testApp, database);
  const response = await as.viewer.fetch(content);
  expect(response.status).toBe(200);
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
  expect(response.headers.get('content-length')).toBe(String(bytes.length));
  expect(response.headers.get('etag')).toMatch(/^"[0-9a-f-]{36}"$/u);
  expect(response.headers.get('last-modified')).toMatch(/GMT$/u);
  expect(response.headers.get('cache-control')).toBe('private, no-cache');
  expect(response.headers.get('accept-ranges')).toBe('bytes');
  expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  expect(response.headers.get('content-security-policy')).toContain('sandbox');
  expect(response.headers.get('content-disposition')).toBe(
    'attachment; filename="Bien ban so 1.txt"; filename*=UTF-8\'\'Bi%C3%AAn%20b%E1%BA%A3n%20s%E1%BB%91%201.txt',
  );
});

test('a current copy is 304, only after the record check', async ({
  app,
  testApp,
  database,
}) => {
  const { as, content } = await world(app, testApp, database);
  const first = await as.viewer.fetch(content);
  const etag = first.headers.get('etag')!;
  const modified = first.headers.get('last-modified')!;
  await first.arrayBuffer();

  const again = await as.viewer.fetch(content, {
    headers: { 'if-none-match': etag },
  });
  expect(again.status).toBe(304);
  expect(again.headers.get('etag')).toBe(etag);
  expect(await again.text()).toBe('');
  expect(
    (
      await as.viewer.fetch(content, {
        headers: { 'if-none-match': `W/${etag}, "other"` },
      })
    ).status,
  ).toBe(304);
  expect(
    (
      await as.viewer.fetch(content, {
        headers: { 'if-modified-since': modified },
      })
    ).status,
  ).toBe(304);
  const changed = await as.viewer.fetch(content, {
    headers: { 'if-none-match': '"something-else"' },
  });
  expect(changed.status).toBe(200);
  await changed.arrayBuffer();

  // The validator opens nothing: no session is 401, a session outside the record is 404.
  expect(
    (await testApp.request(content, { headers: { 'if-none-match': etag } }))
      .status,
  ).toBe(401);
  expect(
    (await as.outsider.fetch(content, { headers: { 'if-none-match': etag } }))
      .status,
  ).toBe(404);
  expect(
    (await as.outsider.fetch(content, { headers: { range: 'bytes=0-9' } }))
      .status,
  ).toBe(404);
});

test('one byte range is 206, past the end 416, a stale If-Range the whole file', async ({
  app,
  testApp,
  database,
}) => {
  const { as, content, bytes } = await world(app, testApp, database);
  const size = bytes.length;

  const middle = await as.viewer.fetch(content, {
    headers: { range: 'bytes=100000-199999' },
  });
  expect(middle.status).toBe(206);
  expect(middle.headers.get('content-range')).toBe(
    `bytes 100000-199999/${size}`,
  );
  expect(middle.headers.get('content-length')).toBe('100000');
  expect(new Uint8Array(await middle.arrayBuffer())).toEqual(
    bytes.slice(100000, 200000),
  );

  const tail = await as.viewer.fetch(content, {
    headers: { range: 'bytes=-10' },
  });
  expect(tail.status).toBe(206);
  expect(new Uint8Array(await tail.arrayBuffer())).toEqual(
    bytes.slice(size - 10),
  );

  const open = await as.viewer.fetch(content, {
    headers: { range: `bytes=${size - 5}-` },
  });
  expect(open.status).toBe(206);
  expect(new Uint8Array(await open.arrayBuffer())).toEqual(
    bytes.slice(size - 5),
  );

  const past = await as.viewer.fetch(content, {
    headers: { range: `bytes=${size}-` },
  });
  expect(past.status).toBe(416);
  expect(past.headers.get('content-range')).toBe(`bytes */${size}`);

  const etag = middle.headers.get('etag')!;
  const resumed = await as.viewer.fetch(content, {
    headers: { range: 'bytes=0-9', 'if-range': etag },
  });
  expect(resumed.status).toBe(206);
  await resumed.arrayBuffer();
  const stale = await as.viewer.fetch(content, {
    headers: { range: 'bytes=0-9', 'if-range': '"older"' },
  });
  expect(stale.status).toBe(200);
  expect((await stale.arrayBuffer()).byteLength).toBe(size);

  // Several ranges are answered with the whole file, which RFC 9110 allows.
  const several = await as.viewer.fetch(content, {
    headers: { range: 'bytes=0-9,20-29' },
  });
  expect(several.status).toBe(200);
  expect((await several.arrayBuffer()).byteLength).toBe(size);

  expect(parseRange('bytes=5-2', 10)).toBeUndefined();
  expect(parseRange('bytes=-0', 10)).toBe('unsatisfiable');
  expect(parseRange('bytes=0-99', 10)).toEqual({ start: 0, end: 9 });
  expect(parseRange('items=0-1', 10)).toBeUndefined();
});

test('the proxy sends the file itself only when both the proxy and the application ask for it', async ({
  app,
  testApp,
  database,
}) => {
  const { as, content, bytes } = await world(app, testApp, database);
  const offer = { headers: { 'x-sendfile-type': 'X-Accel-Redirect' } };
  const previous = process.env.FILE_ACCEL_REDIRECT;
  try {
    delete process.env.FILE_ACCEL_REDIRECT;
    const notEnabled = await as.viewer.fetch(content, offer);
    expect(notEnabled.headers.get('x-accel-redirect')).toBeNull();
    expect((await notEnabled.arrayBuffer()).byteLength).toBe(bytes.length);

    process.env.FILE_ACCEL_REDIRECT = '1';
    const noOffer = await as.viewer.fetch(content);
    expect(noOffer.headers.get('x-accel-redirect')).toBeNull();
    expect((await noOffer.arrayBuffer()).byteLength).toBe(bytes.length);

    const handed = await as.viewer.fetch(content, offer);
    expect(handed.status).toBe(200);
    expect(handed.headers.get('x-accel-redirect')).toMatch(
      /^\/local\/record-attachments\/[0-9a-f-]{36}\.txt$/u,
    );
    expect(handed.headers.get('content-length')).toBeNull();
    expect(handed.headers.get('content-disposition')).toContain('attachment;');
    expect(handed.headers.get('content-security-policy')).toContain('sandbox');
    expect(await handed.text()).toBe('');

    // The hand-off happens after the record check, like the bytes.
    expect((await as.outsider.fetch(content, offer)).status).toBe(404);
  } finally {
    if (previous === undefined) delete process.env.FILE_ACCEL_REDIRECT;
    else process.env.FILE_ACCEL_REDIRECT = previous;
  }
});

test('uploads are authorized before the body is read and stream through a temporary file', async ({
  app,
  testApp,
  database,
}) => {
  const { as, recordId } = await world(app, testApp, database);
  const target = `/documents/A/records/${recordId}/commentFiles`;
  const huge = {
    method: 'POST',
    headers: {
      origin: ORIGIN,
      'content-type': 'multipart/form-data; boundary=x',
      'content-length': String(10 * 1024 * 1024 * 1024),
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: '--x--\r\n',
  };
  // Without a session, or outside the view scope, a 10 GiB declaration is refused for who sends it, not for its size.
  expect((await testApp.request(target, huge)).status).toBe(401);
  expect((await as.outsider.fetch(target, huge)).status).toBe(404);
  // Whoever views the record may send; then the declared length alone is enough to refuse it.
  const viewer = await as.viewer.fetch(target, huge);
  expect(viewer.status).toBe(413);
  const admin = await as.admin.fetch(target, huge);
  expect(admin.status).toBe(413);
  expect(await reasonOf(admin)).toBe('BODY_TOO_LARGE');

  const scratch = mkdtempSync(path.join(tmpdir(), 'erp2-ft-test-'));
  const previous = process.env.TMPDIR;
  process.env.TMPDIR = scratch;
  try {
    const notMultipart = await as.admin.fetch(target, {
      method: 'POST',
      headers: {
        origin: ORIGIN,
        'content-type': 'application/pdf',
        'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
      },
      body: '%PDF-1.4',
    });
    expect(notMultipart.status).toBe(415);

    const empty = new FormData();
    empty.append('note', 'no file');
    const noFile = await as.admin.fetch(target, {
      method: 'POST',
      headers: {
        origin: ORIGIN,
        'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
      },
      body: empty,
    });
    expect(noFile.status).toBe(400);
    expect(await reasonOf(noFile)).toBe('INVALID_FILE');

    const pdf = (name: string) =>
      new File(['%PDF-1.4\n'], name, { type: 'application/pdf' });
    const two = await as.admin.fetch(
      target,
      upload(pdf('a.pdf'), pdf('b.pdf')),
    );
    expect(two.status).toBe(400);
    expect(await reasonOf(two)).toBe('INVALID_FILE');

    const broken = await as.admin.fetch(target, {
      method: 'POST',
      headers: {
        origin: ORIGIN,
        'content-type': 'multipart/form-data; boundary=x',
        'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
      },
      body: '--x\r\nContent-Disposition: form-data; name="file"; filename="a.pdf"\r\n\r\n%PDF',
    });
    expect(broken.status).toBe(400);
    expect(await reasonOf(broken)).toBe('INVALID_MULTIPART');

    // A macro marker that straddles the reader's chunks is still found (`.docx` is a zip with `vbaProject.bin`).
    const marker = new TextEncoder().encode('word/vbaProject.bin');
    const docm = new Uint8Array(200_000);
    docm.set([0x50, 0x4b, 0x03, 0x04]);
    docm.set(marker, 65536 - 9);
    const macro = await as.admin.fetch(
      target,
      upload(new File([docm], 'renamed.docx')),
    );
    expect(macro.status).toBe(400);
    expect(await reasonOf(macro)).toBe('FILE_TYPE_NOT_ALLOWED');

    const ok = await as.admin.fetch(target, upload(pdf('Hợp đồng.pdf')));
    expect(ok.status).toBe(201);
    expect(
      ((await ok.json()) as { data: { filename: string } }).data.filename,
    ).toBe('Hợp đồng.pdf');

    // Every temporary file is gone, accepted or refused.
    expect(readdirSync(scratch)).toEqual([]);
  } finally {
    if (previous === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = previous;
    rmSync(scratch, { recursive: true, force: true });
  }
});

test('Excel: import upload is authorized first; task files stream with validators and ranges', async ({
  app,
  testApp,
  database,
}) => {
  const { as } = await world(app, testApp, database);
  const huge = {
    method: 'POST',
    headers: {
      origin: ORIGIN,
      'content-type': 'multipart/form-data; boundary=x',
      'content-length': String(10 * 1024 * 1024 * 1024),
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: '--x--\r\n',
  };
  expect((await testApp.request('/excel/types/X/imports', huge)).status).toBe(
    401,
  );
  const denied = await as.viewer.fetch('/excel/types/X/imports', huge);
  expect(denied.status).toBe(403);
  expect(await reasonOf(denied)).toBe('ACTION_DENIED');
  const tooLarge = await as.admin.fetch('/excel/types/X/imports', huge);
  expect(tooLarge.status).toBe(413);
  expect(await reasonOf(tooLarge)).toBe('FILE_TOO_LARGE');

  // A small export, then its file.
  const started = await as.admin.fetch(
    '/excel/types/X/exports',
    json({
      mode: 'all',
      columns: [
        { field: 'code', title: 'Mã' },
        { field: 'name', title: 'Tên' },
      ],
    }),
  );
  expect(started.status).toBe(202);
  const id = ((await started.json()) as { data: { id: string } }).data.id;
  for (let attempt = 0; ; attempt += 1) {
    const task = (
      (await (await as.admin.fetch(`/excel/tasks/${id}`)).json()) as {
        data: { status: string };
      }
    ).data;
    if (task.status === 'completed') break;
    expect(['queued', 'running']).toContain(task.status);
    expect(attempt).toBeLessThan(200);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const file = await as.admin.fetch(`/excel/tasks/${id}/file`);
  expect(file.status).toBe(200);
  const body = new Uint8Array(await file.arrayBuffer());
  expect(body.subarray(0, 2)).toEqual(new Uint8Array([0x50, 0x4b]));
  expect(file.headers.get('content-length')).toBe(String(body.length));
  expect(file.headers.get('content-type')).toBe(
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  const etag = file.headers.get('etag')!;
  expect(etag).toMatch(/^"[\w-]+"$/u);
  expect(
    (
      await as.admin.fetch(`/excel/tasks/${id}/file`, {
        headers: { 'if-none-match': etag },
      })
    ).status,
  ).toBe(304);
  const part = await as.admin.fetch(`/excel/tasks/${id}/file`, {
    headers: { range: 'bytes=0-3' },
  });
  expect(part.status).toBe(206);
  expect(new Uint8Array(await part.arrayBuffer())).toEqual(body.subarray(0, 4));
  // Another person's task stays hidden, validator or not.
  expect(
    (
      await as.viewer.fetch(`/excel/tasks/${id}/file`, {
        headers: { 'if-none-match': etag },
      })
    ).status,
  ).toBe(404);

  const template = await as.admin.fetch('/excel/types/X/template', json({}));
  expect(template.status).toBe(200);
  const workbook = await template.arrayBuffer();
  expect(template.headers.get('content-length')).toBe(
    String(workbook.byteLength),
  );
});

// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';

import { createStandaloneServer } from '../../server/standalone.js';
import { registerFakeTypes } from './documents-fixture.js';

// The size limit of record attachments is the `local` disk's `maxFileSizeMb` (record-page.md, block 7), here 1 MiB.
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    drive: { disks: { local: { maxFileSizeMb: 1 } } },
  },
});
// The tests of this file share one application: register the fake types once.
let registered: Promise<void> | undefined;
const register = (...args: Parameters<typeof registerFakeTypes>) =>
  (registered ??= registerFakeTypes(...args).then(() => undefined));

test('a file over the disk limit is 413 FILE_TOO_LARGE and nothing is stored', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  await register(app, database);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const created = await admin.fetch('/documents/A/records', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost',
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: JSON.stringify({ values: { title: 'Big file' } }),
  });
  expect(created.status).toBe(201);
  const id = ((await created.json()) as { data: { id: string } }).data.id;
  const form = new FormData();
  form.append(
    'file',
    new File([new Uint8Array(1024 * 1024 + 1)], 'scan.pdf', {
      type: 'application/pdf',
    }),
  );
  const response = await admin.fetch(`/documents/A/records/${id}/attachments`, {
    method: 'POST',
    headers: {
      origin: 'http://localhost',
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: form,
  });
  expect(response.status).toBe(413);
  expect(
    ((await response.json()) as { error: { reason: string } }).error.reason,
  ).toBe('FILE_TOO_LARGE');
  const rows = await connection.query
    .selectFrom('recordAttachments')
    .select(['id'])
    .where('recordId', '=', id)
    .execute();
  expect(rows).toEqual([]);
});

test('a file of exactly the limit is accepted', async ({
  app,
  testApp,
  database,
}) => {
  await register(app, database);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const created = await admin.fetch('/documents/A/records', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost',
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: JSON.stringify({ values: { title: 'Exact' } }),
  });
  const id = ((await created.json()) as { data: { id: string } }).data.id;
  const bytes = new Uint8Array(1024 * 1024);
  bytes.set(new TextEncoder().encode('%PDF-1.4\n'));
  const form = new FormData();
  form.append(
    'file',
    new File([bytes], 'exact.pdf', { type: 'application/pdf' }),
  );
  const response = await admin.fetch(`/documents/A/records/${id}/attachments`, {
    method: 'POST',
    headers: {
      origin: 'http://localhost',
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: form,
  });
  expect(response.status).toBe(201);
  expect(
    ((await response.json()) as { data: { size: number } }).data.size,
  ).toBe(1024 * 1024);
});

test('a body without a declared length is cut off at the limit; an Excel import too', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  await register(app, database);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const created = await admin.fetch('/documents/A/records', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost',
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: JSON.stringify({ values: { title: 'Streamed' } }),
  });
  const id = ((await created.json()) as { data: { id: string } }).data.id;
  /** A multipart body sent as a stream, so it carries no Content-Length: 4 MiB of file after a PDF signature. */
  const streamed = (filename: string): RequestInit => {
    let sent = 0;
    const encoder = new TextEncoder();
    return {
      method: 'POST',
      headers: {
        origin: 'http://localhost',
        'content-type': 'multipart/form-data; boundary=streamed',
        'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
      },
      duplex: 'half',
      body: new ReadableStream<Uint8Array>({
        pull(controller) {
          if (sent === 0)
            controller.enqueue(
              encoder.encode(
                `--streamed\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/pdf\r\n\r\n%PDF-1.4\n`,
              ),
            );
          if (sent > 64) {
            controller.enqueue(encoder.encode('\r\n--streamed--\r\n'));
            controller.close();
          } else controller.enqueue(new Uint8Array(64 * 1024));
          sent += 1;
        },
      }),
    } as RequestInit;
  };
  const response = await admin.fetch(
    `/documents/A/records/${id}/attachments`,
    streamed('streamed.pdf'),
  );
  expect(response.status).toBe(413);
  expect(
    ((await response.json()) as { error: { reason: string } }).error.reason,
  ).toBe('FILE_TOO_LARGE');
  const rows = await connection.query
    .selectFrom('recordAttachments')
    .select(['id'])
    .where('recordId', '=', id)
    .execute();
  expect(rows).toEqual([]);

  const excel = await admin.fetch(
    '/excel/types/X/imports',
    streamed('import.xlsx'),
  );
  expect(excel.status).toBe(413);
  const error = (
    (await excel.json()) as {
      error: { reason: string; domain: string; metadata: { maxMb: string } };
    }
  ).error;
  expect(error).toMatchObject({
    reason: 'FILE_TOO_LARGE',
    domain: 'excel',
    metadata: { maxMb: '1' },
  });
});

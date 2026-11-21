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

test('a file over the disk limit is 413 FILE_TOO_LARGE and nothing is stored', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  await registerFakeTypes(app, database);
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
    headers: { origin: 'http://localhost' },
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

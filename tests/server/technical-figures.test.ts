// @vitest-environment node
import { randomUUID } from 'node:crypto';

import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';

// `GET /api/technicalFigures/*` (storage/ui-workflow/vong-3/tinh-trang-ai/v3/ghi-chu.md): numbers the System status
// tabs show and the plugins do not answer, each read with the permission of its own page.
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const PASSWORD = 'Member-test-123!';
const write = (method: string, body: unknown) => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});

test('files figures answer 401 signed out, 403 without the file storage permission, and the week of every file feature to the administrator', async ({
  testApp,
}) => {
  const signedOut = await testApp.fetch(
    new Request(
      `http://localhost${testApp.publicBasePath}/api/technicalFigures/files`,
    ),
  );
  expect(signedOut.status).toBe(401);

  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const username = `fil${randomUUID().replaceAll('-', '').slice(0, 6)}`;
  expect(
    (
      await admin.fetch(
        '/users',
        write('POST', {
          name: 'plain',
          username,
          email: `${username}@example.test`,
          password: PASSWORD,
        }),
      )
    ).status,
  ).toBe(201);
  const plain = await signIn(testApp, { username, password: PASSWORD });
  expect((await plain.fetch('/technicalFigures/files')).status).toBe(403);

  const response = await admin.fetch('/technicalFigures/files');
  expect(response.status).toBe(200);
  const body = (await response.json()) as {
    data: {
      days: number;
      since: string;
      usages: Record<string, { files: number; bytes: number } | null>;
    };
  };
  expect(body.data.days).toBe(7);
  expect(Number.isNaN(Date.parse(body.data.since))).toBe(false);
  // The same features the plugin lists, each with two whole numbers (or null when its table could not be counted).
  const storage = (await (await admin.fetch('/file/storage')).json()) as {
    data: { usages: { id: string }[] };
  };
  expect(Object.keys(body.data.usages).sort()).toEqual(
    storage.data.usages.map((usage) => usage.id).sort(),
  );
  for (const value of Object.values(body.data.usages))
    if (value) {
      expect(Number.isInteger(value.files)).toBe(true);
      expect(value.bytes).toBeGreaterThanOrEqual(0);
    }
});

test('api key figures answer 401 signed out, 403 without the API key permission, and the week of the system keys only', async ({
  testApp,
}) => {
  const signedOut = await testApp.fetch(
    new Request(
      `http://localhost${testApp.publicBasePath}/api/technicalFigures/apiKeys?ids=x`,
    ),
  );
  expect(signedOut.status).toBe(401);

  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const username = `key${randomUUID().replaceAll('-', '').slice(0, 6)}`;
  expect(
    (
      await admin.fetch(
        '/users',
        write('POST', {
          name: 'plain',
          username,
          email: `${username}@example.test`,
          password: PASSWORD,
        }),
      )
    ).status,
  ).toBe(201);
  const plain = await signIn(testApp, { username, password: PASSWORD });
  expect((await plain.fetch('/technicalFigures/apiKeys?ids=x')).status).toBe(
    403,
  );

  // The query is validated: no ids is a 400, not an empty answer.
  expect((await admin.fetch('/technicalFigures/apiKeys')).status).toBe(400);

  // A personal key is not a system key, so its id is left out like an id that does not exist.
  const personal = (await (
    await admin.fetch('/auth/api-key/create', write('POST', { name: 'mine' }))
  ).json()) as { id: string };
  const created = await admin.fetch(
    '/systemApiKeys',
    write('POST', {
      name: 'Đồng bộ MISA',
      expiresInDays: 30,
      permissions: { grants: [] },
    }),
  );
  expect(created.status).toBe(201);
  const system = (await created.json()) as {
    data: { key: { id: string } };
  };
  const systemId = system.data.key.id;
  const response = await admin.fetch(
    `/technicalFigures/apiKeys?ids=${systemId},${personal.id},missing`,
  );
  expect(response.status).toBe(200);
  const body = (await response.json()) as {
    data: {
      days: number;
      keys: Record<string, { days: number[]; total: number }>;
    };
  };
  expect(body.data.days).toBe(7);
  expect(Object.keys(body.data.keys)).toEqual([systemId]);
  expect(body.data.keys[systemId].days).toHaveLength(7);
  expect(body.data.keys[systemId].total).toBe(0);
});

test('database figures answer 401 signed out, 403 without the Database Explorer permission, and sizes without rows to the administrator', async ({
  testApp,
}) => {
  const signedOut = await testApp.fetch(
    new Request(
      `http://localhost${testApp.publicBasePath}/api/technicalFigures/database`,
    ),
  );
  expect(signedOut.status).toBe(401);

  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const username = `dbf${randomUUID().replaceAll('-', '').slice(0, 6)}`;
  expect(
    (
      await admin.fetch(
        '/users',
        write('POST', {
          name: 'plain',
          username,
          email: `${username}@example.test`,
          password: PASSWORD,
        }),
      )
    ).status,
  ).toBe(201);
  const plain = await signIn(testApp, { username, password: PASSWORD });
  expect((await plain.fetch('/technicalFigures/database')).status).toBe(403);

  const response = await admin.fetch('/technicalFigures/database');
  expect(response.status).toBe(200);
  const body = (await response.json()) as {
    data: {
      dialect: string;
      sizeBytes: number | null;
      tableCount: number;
      tables: { name: string; rows: number | null; bytes: number | null }[];
    };
  };
  expect(typeof body.data.dialect).toBe('string');
  expect(body.data.tableCount).toBeGreaterThan(0);
  expect(body.data.tables.length).toBeGreaterThan(0);
  expect(body.data.tables.length).toBeLessThanOrEqual(12);
  // Biggest first, and a table row carries its physical name and two numbers (or null where the dialect cannot say).
  const sizes = body.data.tables.map((table) => table.bytes ?? -1);
  expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
  for (const table of body.data.tables) {
    expect(table.name).not.toBe('');
    expect(table.rows === null || table.rows >= 0).toBe(true);
  }
  // No row of any table comes back: only names and counts.
  expect(JSON.stringify(body)).not.toContain('passwordHash');
});

test('api key figures answer 200 for the four kinds of system key the screen lists: expiring, without permissions, disabled, and healthy', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const make = async (name: string, expiresInDays?: number) => {
    const created = await admin.fetch(
      '/systemApiKeys',
      write('POST', {
        name,
        ...(expiresInDays ? { expiresInDays } : {}),
        permissions: { grants: [] },
      }),
    );
    expect([name, created.status]).toEqual([name, 201]);
    return (
      (await created.json()) as {
        data: { key: { id: string; identityId: string } };
      }
    ).data.key;
  };
  const soon = await make('Sắp hết hạn', 5);
  const noGrants = await make('Chưa có quyền', 365);
  const off = await make('Đã tắt', 30);
  const good = await make('Còn tốt', 90);
  const disabled = await admin.fetch(
    `/systemApiKeys/${off.identityId}/disable`,
    write('POST', {}),
  );
  expect(disabled.status).toBe(200);

  // The ids the screen sends are the ids of the list it just read.
  const listed = (await (await admin.fetch('/systemApiKeys')).json()) as {
    data: { id: string }[];
  };
  const ids = listed.data.map((key) => key.id);
  for (const key of [soon, noGrants, off, good]) expect(ids).toContain(key.id);
  const response = await admin.fetch(
    `/technicalFigures/apiKeys?ids=${ids.join(',')}`,
  );
  expect([
    response.status,
    response.status === 200 ? '' : await response.text(),
  ]).toEqual([200, '']);
  const body = (await response.json()) as {
    data: { keys: Record<string, { days: number[] }> };
  };
  for (const key of [soon, noGrants, off, good])
    expect(body.data.keys[key.id].days).toHaveLength(7);
});

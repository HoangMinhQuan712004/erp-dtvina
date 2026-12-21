// @vitest-environment node
import { createHash } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { databaseManagerToken } from '@nocobase/db';
import { describe, expect, it, vi } from 'vitest';

import { etagMatches } from '../../server/brand/public-brand.js';
import { createStandaloneServer } from '../../server/standalone.js';

/** Thương hiệu công khai: tên, có logo, màu, phiên bản; ảnh logo có ETag. */
vi.setConfig({ testTimeout: 120_000 });

// 1x1 PNG.
const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('etagMatches', () => {
  it('reads lists, weak forms and *', () => {
    expect(etagMatches('"a"', '"a"')).toBe(true);
    expect(etagMatches('"b", W/"a"', '"a"')).toBe(true);
    expect(etagMatches('*', '"a"')).toBe(true);
    expect(etagMatches('"b"', '"a"')).toBe(false);
    expect(etagMatches(undefined, '"a"')).toBe(false);
  });
});

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    notification: { channels: { inbox: { type: 'in-app' } } },
  },
});

test('public brand: four fields only, logo with ETag and 304, 404 without a logo', async ({
  app,
  testApp,
}) => {
  const connection = app.container.resolve(databaseManagerToken).connection();
  const set = (values: Record<string, unknown>) =>
    connection.query
      .updateTable('companies')
      .set(values)
      .where('id', '=', 'main')
      .execute();

  await set({ companyLogo: null });
  const none = await testApp.request('/public/brandLogo');
  expect(none.status).toBe(404);
  const plain = await testApp.request('/public/brand');
  expect(plain.status).toBe(200);
  const plainBody = (await plain.json()) as { data: Record<string, unknown> };
  expect(plainBody.data.hasLogo).toBe(false);
  expect(plainBody.data).not.toHaveProperty('brandColor');

  await set({
    companyLogo: `data:image/png;base64,${PNG}`,
    // Left in the column by an older version: it is never answered.
    brandColor: '#6d28d9',
    taxId: '0101010101',
    address: 'secret street',
  });
  const response = await testApp.request('/public/brand');
  expect(response.status).toBe(200);
  const { data } = (await response.json()) as {
    data: Record<string, unknown>;
  };
  expect(Object.keys(data).sort()).toEqual([
    'books',
    'companyName',
    'hasLogo',
    'version',
  ]);
  // Kế toán is in this test's installation.
  expect(data.books).toBe(true);
  expect(data.hasLogo).toBe(true);
  expect(JSON.stringify(data)).not.toContain('#6d28d9');
  expect(JSON.stringify(data)).not.toContain('secret street');
  expect(JSON.stringify(data)).not.toContain('base64');

  const logo = await testApp.request('/public/brandLogo');
  expect(logo.status).toBe(200);
  expect(logo.headers.get('content-type')).toBe('image/png');
  const bytes = Buffer.from(await logo.arrayBuffer());
  expect(bytes.equals(Buffer.from(PNG, 'base64'))).toBe(true);
  const etag = logo.headers.get('etag');
  expect(etag).toBe(
    `"${createHash('sha256').update(bytes).digest('hex').slice(0, 32)}"`,
  );
  expect(logo.headers.get('cache-control')).toContain('public');

  const again = await testApp.request('/public/brandLogo', {
    headers: { 'If-None-Match': etag! },
  });
  expect(again.status).toBe(304);
  expect((await again.arrayBuffer()).byteLength).toBe(0);
  const stale = await testApp.request('/public/brandLogo', {
    headers: { 'If-None-Match': '"other"' },
  });
  expect(stale.status).toBe(200);

  // The version moves with the name.
  await set({ companyName: 'Công ty khác' });
  const next = (await (await testApp.request('/public/brand')).json()) as {
    data: { version: string };
  };
  expect(next.data.version).not.toBe(data.version);
  await set({ companyLogo: null, brandColor: null });
});

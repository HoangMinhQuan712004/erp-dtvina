// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';

import { createStandaloneServer } from '../../server/standalone.js';

/**
 * The Nhật ký tab names the catalog records a change points to (owner 2026-12-21: "đổi Mẫu thuế và phí từ (trống) sang
 * 1a8b485b-…"): each `record.update` row carries `names`, the old value's and the new one's, by id.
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
type Session = Awaited<ReturnType<typeof signIn>>;
interface Reply {
  status: number;
  body: { data?: Record<string, unknown> & { id?: string } };
}
async function call(
  session: Session,
  path: string,
  init?: ReturnType<typeof send>,
): Promise<Reply> {
  const response = await session.fetch(path, init);
  const text = await response.text();
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as Reply['body']) : {},
  };
}
async function create(
  session: Session,
  type: string,
  values: Record<string, unknown>,
): Promise<string> {
  const reply = await call(session, `/documents/${type}/records`, send({ values }));
  expect(reply.status).toBe(201);
  return reply.body.data!.id!;
}

interface ActivityRow {
  action: string;
  changes: { fields?: Record<string, { from: unknown; to: unknown }> } | null;
  names?: Record<string, string>;
}

test('a change of a catalog field names its old and new record', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const mark = randomUUID().slice(0, 6);
  const north = await create(admin, 'customerGroup', { name: `Miền Bắc ${mark}` });
  const south = await create(admin, 'customerGroup', { name: `Miền Nam ${mark}` });
  const customer = await create(admin, 'customer', {
    name: `Khách ${mark}`,
    customerGroup: north,
  });
  const changed = await call(
    admin,
    `/documents/customer/records/${customer}`,
    send({ values: { customerGroup: south } }, 'PATCH'),
  );
  expect(changed.status).toBe(200);

  const page = await call(
    admin,
    `/documents/customer/records/${customer}/activity`,
  );
  expect(page.status).toBe(200);
  const items = (page.body.data as { items: ActivityRow[] }).items;
  const update = items.find(
    (item) =>
      item.action === 'record.update' && item.changes?.fields?.customerGroup,
  );
  expect(update?.changes?.fields?.customerGroup).toEqual({
    from: north,
    to: south,
  });
  expect(update?.names).toEqual({
    [north]: `Miền Bắc ${mark}`,
    [south]: `Miền Nam ${mark}`,
  });

  // Without a session the activity is refused.
  expect(
    (await testApp.request(`/documents/customer/records/${customer}/activity`))
      .status,
  ).toBe(401);
});

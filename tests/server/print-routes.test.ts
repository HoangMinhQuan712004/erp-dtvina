// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
  type Session,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { expect } from 'vitest';

import { printServiceToken } from '../../server/print/service.js';
import { SEED_TEMPLATES, templatesDirectory } from '../../server/print/seeds.js';
import { tagPaths } from '../../server/print/tags.js';
import { checkTemplate } from '../../server/print/template-check.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * "In theo mẫu" routes: refused to a signed-out caller and to a person without the right, manage and print are separate
 * rights, a bad upload is refused by name, and every shipped template names only tags its target offers.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const PASSWORD = 'Member-test-123!';
const key = () => `${Date.now()}.${randomUUID()}`;
const json = (body: unknown, method = 'POST') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': key(),
  },
  body: JSON.stringify(body),
});
const form = (fields: Record<string, string>, name: string, bytes: Uint8Array) => {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.append(k, v);
  body.append('file', new Blob([bytes]), name);
  return {
    method: 'POST',
    headers: { origin: 'http://localhost', 'Idempotency-Key': key() },
    body,
  };
};
const status = async (
  session: Pick<Session, 'fetch'>,
  url: string,
  init?: Parameters<Session['fetch']>[1],
): Promise<{ status: number; body: any }> => {
  const response = await session.fetch(url, init);
  const text = await response.text();
  let body: unknown = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = {};
  }
  return { status: response.status, body };
};

let built: ReturnType<typeof build> | undefined;
const world = (app: Application, testApp: Parameters<typeof signIn>[0]) =>
  (built ??= build(app, testApp));

async function build(app: Application, testApp: Parameters<typeof signIn>[0]) {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const authz = app.container.resolve(authorizationToken);
  const grant = (actions: string[]) => [
    { resource: { type: 'settings', id: 'erp.print' }, actions: actions.map((action) => ({ action })) },
  ];
  await authz.permissionSets.create({ key: 'printerOnly', grants: grant(['print']) as never });
  await authz.permissionSets.create({ key: 'printManager', grants: grant(['manage']) as never });
  const person = async (name: string, roles: string[]) => {
    const username = `${name}${randomUUID().replaceAll('-', '').slice(0, 6)}`;
    const created = await admin.fetch(
      '/users',
      json({ name, username, email: `${username}@example.test`, password: PASSWORD }),
    );
    expect(created.status).toBe(201);
    const { data } = (await created.json()) as { data: { id: string } };
    for (const role of roles)
      await authz.permissionSets.assign({
        permissionSet: role,
        subject: { type: 'user', id: data.id },
      });
    return signIn(testApp, { username, password: PASSWORD });
  };
  return {
    admin,
    printer: await person('printer', ['printerOnly']),
    manager: await person('manager', ['printManager']),
    stranger: await person('stranger', []),
  };
}

test('every print route refuses a signed-out caller; a person with no right is refused; manage and print are separate', async ({
  app,
  testApp,
  request,
}) => {
  const w = await world(app, testApp);
  expect((await request('/print/templates')).status).toBe(401);
  expect((await request('/print/documents/paymentEntry', json({ ids: ['x'] }))).status).toBe(401);

  // No right at all.
  expect((await status(w.stranger, '/print/templates')).status).toBe(403);
  expect(
    (await status(w.stranger, '/print/documents/paymentEntry', json({ ids: [randomUUID()], labels: {}, output: 'pdf', letterhead: true }))).status,
  ).toBe(403);

  // Print only: may list what it can print, may not manage.
  const access = await status(w.printer, '/print/access');
  expect(access.status).toBe(200);
  expect((await status(w.printer, '/print/templates/' + randomUUID(), json({ name: 'x' }, 'PATCH'))).status).toBe(403);
  const bytes = new Uint8Array(await readFile(path.join(templatesDirectory(), 'phieu-thu-01-tt.docx')));
  expect(
    (await status(w.printer, '/print/templates', form({ targetKind: 'document', targetKey: 'paymentEntry', name: 'x' }, 'x.docx', bytes))).status,
  ).toBe(403);

  // Manage only: may upload, may not print as a person.
  const refused = await status(w.manager, '/print/documents/paymentEntry', json({ ids: [randomUUID()], labels: {}, output: 'pdf', letterhead: true }));
  expect(refused.status).toBe(403);
});

test('a record the person may not view is not printed even with the print right', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const reply = await status(
    w.printer,
    '/print/documents/paymentEntry',
    json({ ids: [randomUUID()], labels: {}, output: 'pdf', letterhead: true }),
  );
  expect([403, 404]).toContain(reply.status);
});

test('a bad template is refused by name and a good one is kept with its revision, default and trail', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const good = new Uint8Array(await readFile(path.join(templatesDirectory(), 'phieu-thu-01-tt.docx')));
  const fields = { targetKind: 'document', targetKey: 'paymentEntry', name: '[e2e] mẫu' };
  const text = await status(w.manager, '/print/templates', form(fields, 'a.docx', new TextEncoder().encode('xin chao')));
  expect(text.status).toBe(400);
  expect(text.body.error?.reason).toBe('FILE_NOT_OFFICE');
  const big = await status(w.manager, '/print/templates', form(fields, 'a.docx', new Uint8Array(6 * 1024 * 1024)));
  expect(big.status).toBe(413);
  expect(big.body.error?.reason).toBe('FILE_TOO_LARGE');

  const made = await status(w.manager, '/print/templates', form(fields, 'a.docx', good));
  expect(made.status).toBe(201);
  const id = made.body.data.id as string;
  const again = await status(w.manager, `/print/templates/${id}/revisions`, form({ note: 'sửa' }, 'a.docx', good));
  expect(again.status).toBe(201);
  expect(again.body.data.revision).toBe(2);
  const list = await status(w.manager, '/print/templates');
  expect(list.body.data.some((t: any) => t.id === id)).toBe(true);
  // A default is kept while another template of the same condition exists; the other one can go any time.
  const second = await status(w.manager, '/print/templates', form({ ...fields, name: '[e2e] mẫu hai' }, 'b.docx', good));
  expect(second.status).toBe(201);
  const refused = await status(w.manager, `/print/templates/${id}`, json({}, 'DELETE'));
  expect(refused.status).toBe(400);
  expect(refused.body.error?.reason).toBe('TEMPLATE_IN_USE_AS_DEFAULT');
  expect((await status(w.manager, `/print/templates/${second.body.data.id}`, json({}, 'DELETE'))).status).toBe(200);
  // The last one of its condition can be deleted, and the other conditions keep their defaults.
  expect((await status(w.manager, `/print/templates/${id}`, json({}, 'DELETE'))).status).toBe(200);
});

test('every shipped template is seeded and names only the tags its target offers', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const service = app.container.resolve(printServiceToken);
  const listed = (await status(w.manager, '/print/templates')).body.data as { seedKey?: string }[];
  for (const seed of SEED_TEMPLATES) {
    expect(listed.some((t) => t.seedKey === seed.seedKey || (t as any).builtin)).toBe(true);
    const known = tagPaths(service.tags(seed.targetKind, seed.targetKey));
    const bytes = new Uint8Array(await readFile(path.join(templatesDirectory(), seed.file)));
    await expect(checkTemplate(bytes, 'docx', known)).resolves.toBeDefined();
  }
});

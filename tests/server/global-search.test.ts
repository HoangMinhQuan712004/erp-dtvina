// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect, onTestFinished } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';

import { createStandaloneServer } from '../../server/standalone.js';
import { globalSearchToken } from '../../server/documents/global-search.js';
import { searchTextOf } from '../../server/documents/search.js';
import { documentRegistryToken } from '../../server/documents/registry.js';
import { registerFakeTypes } from './documents-fixture.js';

/**
 * `GET /api/search` (sidebar.md, "Tìm kiếm chung"; build-plan.md, phase 6l): every type the caller may view, through
 * its own list read, so scopes apply; types without view are absent; the exact number is offered to open; a slow type
 * is reported as not loaded while the others answer.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const send = (body: unknown) => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});
const PASSWORD = 'Member-test-123!';
interface Group {
  type: string;
  tone: string;
  state: string;
  items: { id: string; number: string | null; label: string | null }[];
  total: number;
}
interface Result {
  exact: { type: string; id: string; number: string | null }[];
  groups: Group[];
}

test('searches every viewable type with its scope, offers the exact number, and survives a slow type', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const types = await registerFakeTypes(app, database);
  const typeA = types.find((type) => type.key === 'A')!;
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const ids: Record<string, string> = {};
  const usernames: Record<string, string> = {};
  for (const name of ['lan', 'binh', 'tuan']) {
    const username = `${name}${randomUUID().replaceAll('-', '').slice(0, 6)}`;
    const response = await admin.fetch(
      '/users',
      send({
        name,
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
  // Lan: every A and X. Bình: only his own A. Tuấn: nothing.
  await authz.permissionSets.create({
    key: 'gsAll',
    grants: [
      grant('A', {
        view: 'erp.all',
        create: null,
        'group.N1.edit': 'erp.all',
      }),
      grant('X', { view: 'erp.all', create: null }),
    ] as never,
  });
  await authz.permissionSets.create({
    key: 'gsPersonal',
    grants: [grant('A', { view: 'erp.personal', create: null })] as never,
  });
  await authz.permissionSets.assign({
    permissionSet: 'gsAll',
    subject: { type: 'user', id: ids.lan! },
  });
  await authz.permissionSets.assign({
    permissionSet: 'gsPersonal',
    subject: { type: 'user', id: ids.binh! },
  });
  const as = Object.fromEntries(
    await Promise.all(
      Object.keys(ids).map(async (name) => [
        name,
        await signIn(testApp, {
          username: usernames[name]!,
          password: PASSWORD,
        }),
      ]),
    ),
  ) as Record<string, Awaited<ReturnType<typeof signIn>>>;

  const docs: Record<string, string> = {};
  for (const [name, number, title] of [
    ['first', 'GS-001', 'Giao hàng Đông Anh'],
    ['second', 'GS-002', 'Giao hàng Sóc Sơn'],
  ] as const) {
    const response = await as.lan!.fetch(
      '/documents/A/records',
      send({ values: { title, amount: 1 } }),
    );
    expect(response.status).toBe(201);
    const id = ((await response.json()) as { data: { id: string } }).data.id;
    docs[name] = id;
    const row = await connection.query
      .selectFrom(typeA.collection)
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirstOrThrow<Record<string, unknown>>();
    await connection.query
      .updateTable(typeA.collection)
      .set({ number, searchText: searchTextOf(typeA, { ...row, number }) })
      .where('id', '=', id)
      .execute();
    await connection.query
      .updateTable('docRegistry')
      .set({ number })
      .where('key', '=', `A:${id}`)
      .execute();
  }
  expect(
    (
      await as.lan!.fetch(
        '/documents/X/records',
        send({ code: 'GS-KH', values: { name: 'Khách giao hàng' } }),
      )
    ).status,
  ).toBe(201);

  const search = async (
    session: (typeof as)[string],
    q: string,
    status = 200,
  ) => {
    const response = await session.fetch(`/search?q=${encodeURIComponent(q)}`);
    expect(response.status).toBe(status);
    return status === 200
      ? ((await response.json()) as { data: Result }).data
      : undefined;
  };

  // Each type carries its identity tone: A its subsystem's, X its own (the fixture declares it), so two types of one
  // subsystem differ.
  const undoTone = app.container
    .resolve(documentRegistryToken)
    .declareSubsystemTone('test', 'orange');
  onTestFinished(undoTone);

  // Lan: A and X answer; B, C and D, where nothing of hers matches, are left out.
  const lan = (await search(as.lan!, 'giao hang'))!;
  expect(lan.groups.map((group) => [group.type, group.state])).toEqual([
    ['A', 'ok'],
    ['X', 'ok'],
  ]);
  expect(lan.groups.map((group) => [group.type, group.tone])).toEqual([
    ['A', 'orange'],
    ['X', 'violet'],
  ]);
  const described = async (type: string) =>
    (
      (await (await as.lan!.fetch(`/documents/${type}`)).json()) as {
        data: { tone: string };
      }
    ).data.tone;
  expect([await described('A'), await described('X')]).toEqual([
    'orange',
    'violet',
  ]);
  const a = lan.groups.find((group) => group.type === 'A')!;
  expect(a.total).toBe(2);
  expect(a.items.map((item) => item.label).sort()).toEqual([
    'Giao hàng Sóc Sơn',
    'Giao hàng Đông Anh',
  ]);
  expect(lan.groups.find((group) => group.type === 'X')!.items).toEqual([
    expect.objectContaining({ number: 'GS-KH', label: 'Khách giao hàng' }),
  ]);
  expect(lan.exact).toEqual([]);

  // The exact number: offered to Lan, not to Bình, whose scope holds only his own.
  expect((await search(as.lan!, 'gs-001'))!.exact).toEqual([
    expect.objectContaining({
      type: 'A',
      tone: 'orange',
      id: docs.first,
      number: 'GS-001',
    }),
  ]);
  const binh = (await search(as.binh!, 'gs-001'))!;
  expect(binh.exact).toEqual([]);
  // Lan's documents are outside his scope: no group at all.
  expect(binh.groups).toEqual([]);
  // Tuấn may view nothing: an empty answer, not a refusal.
  expect(await search(as.tuan!, 'giao hang')).toEqual({
    exact: [],
    groups: [],
  });

  const service = app.container.resolve(globalSearchToken);
  // Only the types that hold the words are read at all (one statement finds them), not every type there is.
  const reads: string[] = [];
  service.slow = async (type) => {
    reads.push(type);
  };
  try {
    await search(as.lan!, 'giao hang');
    // A, X and whichever of the application's seeded catalogs hold the words: a handful, not all of them.
    expect(reads).toEqual(expect.arrayContaining(['A', 'X']));
    expect(reads.length).toBeLessThan(6);
    reads.length = 0;
    expect((await search(as.lan!, 'khong co gi ca'))!.groups).toEqual([]);
    // A wildcard is text to find, not a pattern.
    expect((await search(as.lan!, '%%'))!.groups).toEqual([]);
    expect(reads).toEqual([]);
  } finally {
    service.slow = undefined;
  }

  // A slow type: reported, the others still answer.
  service.slow = async (type) => {
    if (type === 'X') await new Promise((resolve) => setTimeout(resolve, 900));
  };
  try {
    const started = performance.now();
    const slow = (await search(as.lan!, 'giao hang'))!;
    // build-plan.md 6l: under a second even with one type held back (it is cut at 500 ms).
    const elapsed = performance.now() - started;
    expect(elapsed).toBeLessThan(1000);
    expect(slow.groups.map((group) => [group.type, group.state])).toEqual([
      ['A', 'ok'],
      ['X', 'timeout'],
    ]);
  } finally {
    service.slow = undefined;
  }

  // Too short, signed out.
  await search(as.lan!, 'g', 400);
  expect((await testApp.request('/search?q=giao')).status).toBe(401);
});

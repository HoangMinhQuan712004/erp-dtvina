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
import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  normalizeSearch,
  searchTextOf,
  searchWords,
} from '../../server/documents/search.js';
import type { DocumentType } from '../../server/documents/registry.js';
import { registerFakeTypes } from './documents-fixture.js';

/**
 * Searching a list, `q` on `GET /api/documents/:type/records` (table.md, "Tìm trong danh sách"; build-plan.md, phase
 * 6h): without accents or case, every word somewhere in the searched fields, the exact number first, the filter and the
 * scope still applying, the column rewritten with the record.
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
  body: body === undefined ? undefined : JSON.stringify(body),
});
type Session = Awaited<ReturnType<typeof signIn>>;
const PASSWORD = 'Member-test-123!';

interface World {
  as: Record<string, Session>;
  docs: Record<string, string>;
  types: DocumentType[];
}
let built: Promise<World> | undefined;

/** Lan sees every A and X; Bình only his own A. Documents get their numbers directly, as the numbering phase will. */
function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
  database: DatabaseManager,
  connection: DatabaseConnection,
) {
  built ??= (async () => {
    const types = await registerFakeTypes(app, database);
    const typeA = types.find((type) => type.key === 'A')!;
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const ids: Record<string, string> = {};
    const usernames: Record<string, string> = {};
    for (const name of ['lan', 'binh']) {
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
    await authz.permissionSets.create({
      key: 'searchAll',
      grants: [
        grant('A', {
          view: 'erp.all',
          create: null,
          update: 'erp.all',
          'group.N1.edit': 'erp.all',
        }),
        grant('X', { view: 'erp.all', create: null }),
      ] as never,
    });
    await authz.permissionSets.create({
      key: 'searchPersonal',
      grants: [grant('A', { view: 'erp.personal', create: null })] as never,
    });
    await authz.permissionSets.assign({
      permissionSet: 'searchAll',
      subject: { type: 'user', id: ids.lan! },
    });
    await authz.permissionSets.assign({
      permissionSet: 'searchPersonal',
      subject: { type: 'user', id: ids.binh! },
    });
    const as: Record<string, Session> = {};
    for (const name of Object.keys(ids))
      as[name] = await signIn(testApp, {
        username: usernames[name]!,
        password: PASSWORD,
      });

    // Created oldest first, so the default order (newest first) is the reverse of this list.
    const plan = [
      { name: 'exact', number: 'PO-001', title: 'Đơn mua giấy', note: null },
      { name: 'prefix', number: 'PO-0012', title: 'Đơn mua mực', note: null },
      {
        name: 'company',
        number: 'PO-200',
        title: 'Công ty An Phát',
        note: 'giao kho Đông Anh',
      },
      {
        name: 'inside',
        number: 'PO-201',
        title: 'Hoàn trả po-001 cũ',
        note: null,
      },
      { name: 'percent', number: 'PO-202', title: 'Giảm 50% phí', note: null },
      { name: 'plain', number: 'PO-203', title: 'Giảm 500 phí', note: null },
    ];
    const docs: Record<string, string> = {};
    for (const [index, item] of plan.entries()) {
      const response = await as.lan!.fetch(
        '/documents/A/records',
        send({
          values: {
            title: item.title,
            ...(item.note ? { note: item.note } : {}),
            amount: 10,
          },
        }),
      );
      expect(response.status).toBe(201);
      const id = ((await response.json()) as { data: { id: string } }).data.id;
      docs[item.name] = id;
      const row = await connection.query
        .selectFrom(typeA.collection)
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirstOrThrow<Record<string, unknown>>();
      // Distinct times so the default order is certain.
      const createdAt = new Date(Date.UTC(2026, 0, 1, 0, index));
      await connection.query
        .updateTable(typeA.collection)
        .set({
          number: item.number,
          createdAt,
          searchText: searchTextOf(typeA, { ...row, number: item.number }),
        })
        .where('id', '=', id)
        .execute();
    }
    for (const [code, name] of [
      ['KH-01', 'Khách lẻ Hà Nội'],
      ['KH-010', 'Khách KH-01 cũ'],
    ] as const) {
      const response = await as.lan!.fetch(
        '/documents/X/records',
        send({ code, values: { name } }),
      );
      expect(response.status).toBe(201);
    }
    return { as, docs, types };
  })();
  return built;
}

async function search(
  session: Session,
  query: string,
  type = 'A',
): Promise<{
  status: number;
  titles: string[];
  total?: number;
  items: Record<string, unknown>[];
  reason?: string;
}> {
  const response = await session.fetch(`/documents/${type}/records?${query}`);
  const body = (await response.json()) as {
    data?: { items: Record<string, unknown>[]; total: number };
    error?: { reason: string };
  };
  const items = body.data?.items ?? [];
  return {
    status: response.status,
    titles: items.map((item) => String(item.title ?? item.name)),
    total: body.data?.total,
    items,
    reason: body.error?.reason,
  };
}
const q = (text: string) => `q=${encodeURIComponent(text)}`;

test('normalizes without accents and case, and splits words', () => {
  expect(normalizeSearch('  Công TY  Đông|Anh ')).toBe('cong ty dong anh');
  expect(searchWords('Công  ty công')).toEqual(['cong', 'ty']);
  expect(searchWords('   ')).toEqual([]);
  expect(searchWords('a b c d e f g h i j')).toHaveLength(8);
});

test('finds without accents or case, every word in any searched field', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as } = await world(app, testApp, database, connection);
  expect((await search(as.lan!, q('cong ty'))).titles).toEqual([
    'Công ty An Phát',
  ]);
  expect((await search(as.lan!, q('CÔNG TY'))).titles).toEqual([
    'Công ty An Phát',
  ]);
  // "đ" as "d"; words in any order and across the title and the note.
  expect((await search(as.lan!, q('dong phat'))).titles).toEqual([
    'Công ty An Phát',
  ]);
  // A word missing anywhere: nothing.
  expect((await search(as.lan!, q('cong ty xyz'))).total).toBe(0);
  // `%` means itself, not "anything".
  expect((await search(as.lan!, q('50%'))).titles).toEqual(['Giảm 50% phí']);
  // The column never leaves the server and cannot be filtered on.
  const found = await search(as.lan!, q('cong'));
  expect(found.items[0]).not.toHaveProperty('searchText');
  const filter = encodeURIComponent(
    JSON.stringify([{ field: 'searchText', op: 'contains', value: 'cong' }]),
  );
  expect((await search(as.lan!, `filter=${filter}`)).reason).toBe(
    'FIELD_NOT_ALLOWED',
  );
  // An empty query lists everything.
  expect((await search(as.lan!, q('  '))).total).toBe(6);
});

test('the exact number first, then a field starting with it, then the rest; pages across them', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as } = await world(app, testApp, database, connection);
  // By default, newest first: "inside" (created after the two others) would lead.
  const ranked = await search(as.lan!, q('po-001'));
  expect(ranked.titles).toEqual([
    'Đơn mua giấy',
    'Đơn mua mực',
    'Hoàn trả po-001 cũ',
  ]);
  expect(ranked.total).toBe(3);
  for (const [offset, title] of ranked.titles.entries())
    expect(
      (await search(as.lan!, `${q('PO-001')}&limit=1&offset=${offset}`)).titles,
    ).toEqual([title]);
  expect(
    (await search(as.lan!, `${q('po-001')}&limit=2&offset=1`)).titles,
  ).toEqual(['Đơn mua mực', 'Hoàn trả po-001 cũ']);
  // A field starting with the query also ranks: "giam" starts both titles; newest first between them.
  expect((await search(as.lan!, q('giam'))).titles).toEqual([
    'Giảm 500 phí',
    'Giảm 50% phí',
  ]);
  // A chosen sort wins over the ranking.
  expect((await search(as.lan!, `${q('po-001')}&sort=-number`)).titles).toEqual(
    ['Hoàn trả po-001 cũ', 'Đơn mua mực', 'Đơn mua giấy'],
  );
  // Catalogs: the exact code first.
  expect((await search(as.lan!, q('kh-01'), 'X')).titles).toEqual([
    'Khách lẻ Hà Nội',
    'Khách KH-01 cũ',
  ]);
});

test('search and filter join with AND; the scope still applies', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as } = await world(app, testApp, database, connection);
  const filter = encodeURIComponent(
    JSON.stringify([{ field: 'number', op: 'eq', value: 'PO-0012' }]),
  );
  const both = await search(as.lan!, `${q('don mua')}&filter=${filter}`);
  expect(both.titles).toEqual(['Đơn mua mực']);
  expect(both.total).toBe(1);
  // Bình sees only his own: none.
  expect((await search(as.binh!, q('don'))).total).toBe(0);
});

test('editing a searched field rewrites the column', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as, docs } = await world(app, testApp, database, connection);
  const response = await as.lan!.fetch(
    `/documents/A/records/${docs.plain}`,
    send({ values: { title: 'Phiếu trả lại mực' } }, 'PATCH'),
  );
  expect(response.status).toBe(200);
  expect((await search(as.lan!, q('phieu tra'))).titles).toEqual([
    'Phiếu trả lại mực',
  ]);
  expect((await search(as.lan!, q('500'))).total).toBe(0);
  // A refused edit leaves the column as it was: the column is written in the same statement as the values.
  await connection.query
    .updateTable('testDocA')
    .set({ status: 'review' })
    .where('id', '=', docs.exact!)
    .execute();
  const refused = await as.lan!.fetch(
    `/documents/A/records/${docs.exact}`,
    send({ values: { title: 'Tên mới bị từ chối' } }, 'PATCH'),
  );
  expect(refused.status).toBeGreaterThanOrEqual(400);
  expect((await search(as.lan!, q('bi tu choi'))).total).toBe(0);
  expect((await search(as.lan!, q('don mua giay'))).total).toBe(1);
  // The number stays searchable after the edit.
  expect((await search(as.lan!, q('po-203'))).titles).toEqual([
    'Phiếu trả lại mực',
  ]);
});

test('describing a type lists what the caller may read, filter and search', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as } = await world(app, testApp, database, connection);
  const read = async (session: Session, type = 'A') => {
    const response = await session.fetch(`/documents/${type}`);
    return {
      status: response.status,
      body: (await response.json()) as {
        data: {
          kind: string;
          statuses: string[];
          fields: {
            name: string;
            common: boolean;
            filterable: boolean;
            searchable: boolean;
            ref?: string;
            group?: string;
          }[];
          lines: {
            key: string;
            fields: { name: string; filterable: boolean }[];
          }[];
        };
      },
    };
  };
  const lan = await read(as.lan!);
  expect(lan.status).toBe(200);
  const byName = new Map(
    lan.body.data.fields.map((field) => [field.name, field]),
  );
  expect(byName.get('ownerId')).toMatchObject({
    common: true,
    filterable: true,
    ref: 'user',
  });
  expect(byName.get('unitId')).toMatchObject({ filterable: true, ref: 'unit' });
  expect(byName.get('number')).toMatchObject({
    filterable: true,
    searchable: true,
  });
  expect(byName.get('title')).toMatchObject({
    common: false,
    filterable: true,
    searchable: true,
  });
  expect(byName.get('amount')).toMatchObject({ group: 'N1', filterable: true });
  expect(byName.get('reviewerId')).toMatchObject({ ref: 'user' });
  expect(byName.has('id')).toBe(false);
  expect(byName.has('scopeUsers')).toBe(false);
  expect(byName.has('searchText')).toBe(false);
  expect(lan.body.data.statuses).toContain('draft');
  expect(lan.body.data.lines).toEqual([
    {
      key: 'items',
      title: 'tests.lines.items',
      fields: expect.arrayContaining([
        expect.objectContaining({ name: 'product', filterable: true }),
        expect.objectContaining({ name: 'remark', filterable: false }),
      ]) as unknown,
    },
  ]);
  // Bình sees A, but not group N1: its fields are left out, names included.
  const binh = await read(as.binh!);
  expect(binh.status).toBe(200);
  const names = binh.body.data.fields.map((field) => field.name);
  expect(names).toContain('title');
  expect(names).not.toContain('amount');
  expect(names).not.toContain('price');
  // Catalogs: code and active, no statuses.
  const x = await read(as.lan!, 'X');
  expect(x.body.data.kind).toBe('catalog');
  expect(x.body.data.statuses).toEqual([]);
  expect(x.body.data.fields.map((field) => field.name)).toEqual(
    expect.arrayContaining(['code', 'active', 'name']),
  );
  // No view on X: 403; unknown type: 404; signed out: 401.
  expect((await read(as.binh!, 'X')).status).toBe(403);
  expect((await read(as.lan!, 'NOPE')).status).toBe(404);
  expect((await testApp.request('/documents/A')).status).toBe(401);
});

// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  AUDIT_SORTS,
  AUDIT_TABLE,
  auditServiceToken,
  type AuditSort,
} from '../../server/audit/service.js';

/**
 * The audit trail, version 2 (build-plan.md, phase 6j; audit.md): the module, the account and the units at the time,
 * the API key, the new filters, every column sorted by keyset in both directions, and still one INSERT per row.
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
type Row = Record<string, unknown> & { id: string };
interface Page {
  data: Row[];
  meta: {
    nextCursor: string | null;
    prevCursor: string | null;
    total: number;
    totalCapped: boolean;
  };
}
const tag = randomUUID().replaceAll('-', '').slice(0, 6);

test('rows keep the module, the account and the units of the moment', async ({
  app,
  testApp,
  connection,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const adminId = admin.user.id;
  // The administrator works in Phòng 1 (primary) and Phòng 2.
  for (const unit of [
    { id: `p1${tag}`, title: `Phòng Một ${tag}` },
    { id: `p2${tag}`, title: `Phòng Hai ${tag}` },
    { id: `p3${tag}`, title: `Phòng Ba ${tag}`, parentId: `p2${tag}` },
  ])
    expect((await admin.fetch('/org/units', send(unit))).status).toBe(201);
  for (const unit of [`p1${tag}`, `p2${tag}`])
    expect(
      (
        await admin.fetch(
          `/org/units/${unit}/members`,
          send({ userIds: [adminId] }),
        )
      ).status,
    ).toBe(200);
  expect(
    (
      await admin.fetch(
        `/org/units/p1${tag}/members/${adminId}/primary`,
        send(undefined, 'PUT'),
      )
    ).status,
  ).toBe(200);
  expect(
    (await admin.fetch('/org/units', send({ id: `x1${tag}`, title: 'X1' })))
      .status,
  ).toBe(201);
  const rowOf = async (objectId: string, action: string) =>
    (await connection.query
      .selectFrom(AUDIT_TABLE)
      .selectAll()
      .where('objectId', '=', objectId)
      .where('action', '=', action)
      .orderBy('occurredAt', 'desc')
      .executeTakeFirstOrThrow()) as Row;
  const first = await rowOf(`x1${tag}`, 'org.unitCreate');
  expect(first).toMatchObject({
    subsystem: 'settings',
    module: 'organization',
    actorId: adminId,
    actorUnitId: `p1${tag}`,
    actorUnitName: `Phòng Một ${tag}`,
  });
  expect(first.actorAccount).toBeTruthy();
  const units = (
    typeof first.actorUnits === 'string'
      ? JSON.parse(first.actorUnits)
      : first.actorUnits
  ) as { id: string; primary: boolean }[];
  // Every unit of the moment, the primary first.
  expect(units.map((unit) => [unit.id, unit.primary])).toEqual([
    [`p1${tag}`, true],
    [`p2${tag}`, false],
  ]);

  // The administrator moves to Phòng 2: new rows say so, the old one keeps Phòng 1.
  expect(
    (
      await admin.fetch(
        `/org/units/p2${tag}/members/${adminId}/primary`,
        send(undefined, 'PUT'),
      )
    ).status,
  ).toBe(200);
  expect(
    (await admin.fetch('/org/units', send({ id: `x2${tag}`, title: 'X2' })))
      .status,
  ).toBe(201);
  expect((await rowOf(`x2${tag}`, 'org.unitCreate')).actorUnitId).toBe(
    `p2${tag}`,
  );
  expect((await rowOf(`x1${tag}`, 'org.unitCreate')).actorUnitId).toBe(
    `p1${tag}`,
  );

  // A step of the system: no account, no unit.
  const audit = app.container.resolve(auditServiceToken);
  const systemId = await audit.recordStandalone({
    category: 'admin',
    action: 'audit.purge',
    actor: { type: 'system' },
    source: 'system',
    objectType: 'audit.retention',
  });
  const system = (await connection.query
    .selectFrom(AUDIT_TABLE)
    .selectAll()
    .where('id', '=', systemId)
    .executeTakeFirstOrThrow()) as Row;
  expect(system).toMatchObject({
    actorType: 'system',
    actorAccount: null,
    actorUnitId: null,
    module: 'audit',
  });

  // Through an API key: the key's name, its owner and the owner's unit.
  const created = await admin.fetch(
    '/auth/api-key/create',
    send({ name: `Tích hợp ${tag}` }),
  );
  expect(created.status).toBe(200);
  const key = ((await created.json()) as { key: string }).key;
  const viaKey = await testApp.request('/org/units', {
    method: 'POST',
    headers: {
      'x-api-key': key,
      'content-type': 'application/json',
      origin: 'http://localhost',
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: JSON.stringify({ id: `x3${tag}`, title: 'X3' }),
  });
  expect(viaKey.status).toBe(201);
  expect(await rowOf(`x3${tag}`, 'org.unitCreate')).toMatchObject({
    source: 'apiKey',
    apiKeyName: `Tích hợp ${tag}`,
    actorId: adminId,
    actorUnitId: `p2${tag}`,
  });

  // Writing a row is still one INSERT (with the snapshot in memory).
  const knex = await connection.client<{
    on(event: 'query', listener: () => void): void;
    off(event: 'query', listener: () => void): void;
  }>();
  let queries = 0;
  const count = () => {
    queries += 1;
  };
  knex.on('query', count);
  await audit.record(connection, {
    category: 'data',
    action: 'record.update',
    actor: { type: 'user', id: adminId },
  });
  knex.off('query', count);
  expect(queries).toBe(1);
});

test('filters by module, subsystem, people, units with sub-units, actions, groups and words', async ({
  testApp,
  connection,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const marker = `f${tag}`;
  const at = (minute: number) => new Date(Date.UTC(2026, 5, 1, 0, minute));
  const rows = [
    [
      '1',
      'settings',
      'users',
      'Nguyễn Văn Đức',
      'u1',
      'q1',
      'user.update',
      'admin',
      'Lan',
    ],
    [
      '2',
      'settings',
      'permissions',
      'Trần Thị Bình',
      'u2',
      'q2',
      'permission.roleUpdate',
      'admin',
      'Bán hàng',
    ],
    [
      '3',
      'sales',
      'doc.SO',
      'Nguyễn Văn Đức',
      'u1',
      'q3',
      'record.create',
      'data',
      'SO-001',
    ],
    [
      '4',
      'settings',
      'accounts',
      'Lê Chí',
      'u3',
      null,
      'auth.signIn',
      'security',
      'chi',
    ],
    // Written before version 2: the module of a document type, no subsystem.
    [
      '5',
      null,
      'doc.SO',
      'Trần Thị Bình',
      'u2',
      'q1',
      'record.update',
      'data',
      'SO-002',
    ],
  ] as const;
  await connection.query
    .insertInto(AUDIT_TABLE)
    .values(
      rows.map(
        ([
          n,
          subsystem,
          module,
          name,
          actor,
          unit,
          action,
          category,
          label,
        ]) => ({
          id: `${marker}${n}`,
          occurredAt: at(Number(n)),
          category,
          actorType: 'user',
          actorId: `${actor}${tag}`,
          actorName: name,
          action,
          objectLabel: label,
          result: n === '4' ? 'denied' : n === '5' ? 'error' : 'success',
          source: n === '3' ? 'apiKey' : n === '5' ? 'import' : 'ui',
          sessionId: marker,
          subsystem,
          module,
          actorUnitId: unit ? `${unit}${tag}` : null,
          searchText: `|${name
            .normalize('NFD')
            .replace(/\p{Mn}/gu, '')
            .replace(/đ/giu, 'd')
            .toLowerCase()}|${label.toLowerCase()}|`,
        }),
      ),
    )
    .execute();
  // q2 sits under q1 in the tree.
  for (const unit of [
    { id: `q1${tag}`, title: 'Q1' },
    { id: `q2${tag}`, title: 'Q2', parentId: `q1${tag}` },
    { id: `q3${tag}`, title: 'Q3' },
  ])
    expect((await admin.fetch('/org/units', send(unit))).status).toBe(201);
  const ids = async (query: string) => {
    const response = await admin.fetch(
      `/audit/events?sessionId=${marker}&${query}`,
    );
    expect(response.status).toBe(200);
    const page = (await response.json()) as Page;
    return page.data.map((row) => row.id.replace(marker, '')).sort();
  };
  expect(await ids('module=doc.SO')).toEqual(['3', '5']);
  expect(await ids('subsystem=settings')).toEqual(['1', '2', '4']);
  // Without the registry knowing SO, a subsystem filter finds what carries it.
  expect(await ids('subsystem=sales')).toEqual(['3']);
  expect(await ids(`actorIds=u1${tag},u3${tag}`)).toEqual(['1', '3', '4']);
  expect(await ids(`unitIds=q1${tag}`)).toEqual(['1', '2', '5']);
  expect(await ids(`unitIds=q1${tag}&unitDescendants=false`)).toEqual([
    '1',
    '5',
  ]);
  expect(await ids('actions=record.create,record.update')).toEqual(['3', '5']);
  expect(await ids('categories=security,admin')).toEqual(['1', '2', '4']);
  // Several results or sources at once (6k).
  expect(await ids('results=denied,error')).toEqual(['4', '5']);
  expect(await ids('sources=apiKey,import')).toEqual(['3', '5']);
  // `@me` is whoever is signed in: here nobody among the rows.
  expect(await ids(`actorIds=@me,u3${tag}`)).toEqual(['4']);
  const mine = (await (
    await admin.fetch('/audit/events?actorIds=@me&pageSize=20')
  ).json()) as { data: { actorId: string }[] };
  expect(mine.data.length).toBeGreaterThan(0);
  expect(new Set(mine.data.map((row) => row.actorId))).toEqual(
    new Set([admin.user.id]),
  );
  // Without accents, every word.
  expect(await ids(`q=${encodeURIComponent('nguyen duc')}`)).toEqual([
    '1',
    '3',
  ]);
  expect(await ids(`q=${encodeURIComponent('DỨC so-001')}`)).toEqual(['3']);
  expect(await ids('q=%25')).toEqual(['1', '2', '3', '4', '5']);
  // Lists are capped.
  const many = Array.from({ length: 101 }, (_, index) => `a${index}`).join(',');
  expect((await admin.fetch(`/audit/events?actions=${many}`)).status).toBe(400);

  // The module picker lists modules that have rows.
  const modules = await admin.fetch('/audit/modules');
  expect(modules.status).toBe(200);
  const listed = (
    (await modules.json()) as { data: { module: string }[] }
  ).data.map((entry) => entry.module);
  expect(listed).toEqual(
    expect.arrayContaining(['users', 'permissions', 'accounts']),
  );
  // Signed out, and without the right to read the trail.
  expect((await testApp.request('/audit/modules')).status).toBe(401);
});

test('every column sorts both ways; next then previous returns the same pages; the last page is the end', async ({
  testApp,
  connection,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const marker = `s${tag}`;
  // Lower-case ASCII values, so the databases' collations agree with the order computed here; nulls and ties included.
  const names = ['an', 'binh', null, 'chi', 'an', 'dung', null, 'binh'];
  const ips = ['10.0.0.2', null, '10.0.0.1', '10.0.0.3'];
  const devices = ['desktop', 'mobile', null];
  const rows = Array.from({ length: 23 }, (_, index) => ({
    id: `${marker}${String(index).padStart(3, '0')}`,
    // Every third row shares its time with the one before, so the id breaks the tie.
    occurredAt: new Date(
      Date.UTC(2026, 6, 1, 0, index - (index % 3 === 2 ? 1 : 0)),
    ),
    category: 'data',
    actorType: 'user',
    actorName: names[index % names.length],
    action: ['record.update', 'record.create', 'auth.signin'][index % 3],
    objectLabel: index % 5 === 0 ? null : `obj-${(index * 7) % 6}`,
    result: ['success', 'denied', 'error'][index % 3],
    source: ['ui', 'apikey'][index % 2],
    ip: ips[index % ips.length],
    deviceType: devices[index % devices.length],
    module: index % 4 === 0 ? null : ['users', 'audit', 'doc.so'][index % 3],
    actorUnitName: index % 6 === 0 ? null : `unit-${index % 4}`,
    sessionId: marker,
  }));
  await connection.query.insertInto(AUDIT_TABLE).values(rows).execute();

  const cmp = (a: unknown, b: unknown) =>
    a instanceof Date && b instanceof Date
      ? a.getTime() - b.getTime()
      : String(a) < String(b)
        ? -1
        : String(a) > String(b)
          ? 1
          : 0;
  const expected = (sort: AuditSort, order: 'asc' | 'desc') => {
    const column = AUDIT_SORTS[sort] as keyof (typeof rows)[number];
    const sign = order === 'asc' ? 1 : -1;
    const byKeys =
      (keys: (keyof (typeof rows)[number])[], s: number) =>
      (a: (typeof rows)[number], b: (typeof rows)[number]) => {
        for (const key of keys) {
          const difference = cmp(a[key], b[key]);
          if (difference) return s * difference;
        }
        return 0;
      };
    if (sort === 'time')
      return [...rows]
        .sort(byKeys(['occurredAt', 'id'], sign))
        .map((r) => r.id);
    const valued = rows.filter((row) => row[column] !== null);
    const empty = rows.filter((row) => row[column] === null);
    return [
      ...valued.sort(byKeys([column, 'occurredAt', 'id'], sign)),
      ...empty.sort(byKeys(['occurredAt', 'id'], -1)),
    ].map((row) => row.id);
  };
  const page = async (query: string) => {
    const response = await admin.fetch(
      `/audit/events?sessionId=${marker}&pageSize=7&${query}`,
    );
    expect(response.status).toBe(200);
    return (await response.json()) as Page;
  };

  for (const sort of Object.keys(AUDIT_SORTS) as AuditSort[])
    for (const order of ['asc', 'desc'] as const) {
      const base = `sort=${sort}&order=${order}`;
      const want = expected(sort, order);
      const pages: string[][] = [];
      const cursors: (string | null)[] = [];
      let current = await page(base);
      expect(current.meta.prevCursor).toBeNull();
      expect(current.meta.total).toBe(23);
      for (;;) {
        pages.push(current.data.map((row) => row.id));
        cursors.push(current.meta.prevCursor);
        if (!current.meta.nextCursor) break;
        current = await page(
          `${base}&cursor=${current.meta.nextCursor}&direction=next`,
        );
      }
      expect({ sort, order, ids: pages.flat() }).toEqual({
        sort,
        order,
        ids: want,
      });
      // Back from the last page, page by page, to the first.
      for (let index = pages.length - 1; index > 0; index -= 1) {
        const back = await page(
          `${base}&cursor=${cursors[index]}&direction=prev`,
        );
        expect(back.data.map((row) => row.id)).toEqual(pages[index - 1]);
      }
      // The last page: the last seven, with no page after it.
      const last = await page(`${base}&direction=last`);
      expect(last.data.map((row) => row.id)).toEqual(want.slice(-7));
      expect(last.meta.nextCursor).toBeNull();
      expect(last.meta.prevCursor).not.toBeNull();
    }

  // A cursor of another sort or another filter is refused.
  const byActor = await page('sort=actor&order=asc');
  for (const query of [
    `sort=ip&order=asc&cursor=${byActor.meta.nextCursor}`,
    `sort=actor&order=desc&cursor=${byActor.meta.nextCursor}`,
    `sort=actor&order=asc&result=denied&cursor=${byActor.meta.nextCursor}`,
  ]) {
    const response = await admin.fetch(
      `/audit/events?sessionId=${marker}&${query}`,
    );
    expect(response.status).toBe(400);
    expect(
      ((await response.json()) as { error: { reason: string } }).error.reason,
    ).toBe('AUDIT_CURSOR_MISMATCH');
  }
});

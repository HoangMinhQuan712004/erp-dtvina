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
import { auditServiceToken } from '../../server/audit/service.js';
import {
  defineDocumentType,
  documentRegistryToken,
  type DocumentTypeDefinition,
} from '../../server/documents/registry.js';
import { dateParts } from '../../server/numbering/pattern.js';
import {
  NUMBERING_TIME_ZONE,
  numberingServiceToken,
} from '../../server/numbering/service.js';
import { createDocumentTable } from './documents-fixture.js';

/**
 * Document numbering (numbering.md; build-plan.md, phase 7, "Tình huống"), each scenario on a test-only type of its
 * own so the counters stay readable: P parallel saves, Y the new year, U {DV}, K a pattern by condition, M typed
 * numbers, R a failed save, Q the query count, S the administration, X a catalog.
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
const YEAR = dateParts(new Date(), NUMBERING_TIME_ZONE).year;
const MONTH = dateParts(new Date(), NUMBERING_TIME_ZONE).month;

const doc = (
  key: string,
  numbering?: DocumentTypeDefinition['numbering'],
  extra: DocumentTypeDefinition['fields'] = {},
): DocumentTypeDefinition => ({
  key,
  collection: `testNum${key}`,
  kind: 'document',
  title: `tests.docs.${key}`,
  subsystem: 'test',
  fields: {
    title: { type: 'string', title: 'tests.fields.title' },
    ...extra,
  },
  ...(numbering ? { numbering } : {}),
});
const TYPES: readonly DocumentTypeDefinition[] = [
  doc('P', { pattern: 'P-{YYYY}-{####}', reset: 'year' }),
  doc(
    'Y',
    { pattern: 'Y-{YYYY}-{####}', reset: 'year', dateField: 'docDate' },
    { docDate: { type: 'date', title: 'tests.fields.date' } },
  ),
  doc('U', { pattern: 'U{DV}-{####}', reset: 'never' }),
  doc(
    'K',
    { pattern: 'K-{####}', reset: 'never' },
    { k: { type: 'string', title: 'tests.fields.k', maxLength: 16 } },
  ),
  doc('M', { pattern: 'M-{YYYY}-{####}', reset: 'year' }),
  doc('R', { pattern: 'R-{####}', reset: 'never' }),
  doc('Q', { pattern: 'Q-{####}', reset: 'never' }),
  doc('T', { pattern: 'T-{####}', reset: 'never' }),
  doc('V', { pattern: 'V-{###}', reset: 'never' }),
  // The registry's default pattern: `S-{YYYY}-{#####}`, yearly.
  doc('S'),
  {
    key: 'X',
    collection: 'testNumCatalogX',
    kind: 'catalog',
    title: 'tests.docs.X',
    subsystem: 'test',
    fields: { name: { type: 'string', title: 'tests.fields.name' } },
  },
];

interface World {
  admin: Session;
  reader: Session;
  stranger: Session;
}
let built: Promise<World> | undefined;

function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
  database: DatabaseManager,
) {
  built ??= (async () => {
    const registry = app.container.resolve(documentRegistryToken);
    for (const definition of TYPES) {
      await createDocumentTable(database, definition);
      registry.add(defineDocumentType(definition));
    }
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const adminId = admin.user.id;
    for (const unit of ['u1', 'u2'])
      expect(
        (await admin.fetch('/org/units', send({ id: unit, title: unit })))
          .status,
      ).toBe(201);
    for (const unit of ['u1', 'u2'])
      expect(
        (
          await admin.fetch(
            `/org/units/${unit}/members`,
            send({ userIds: [adminId] }),
          )
        ).status,
      ).toBe(200);
    const sessions: Record<string, Session> = {};
    const authz = app.container.resolve(authorizationToken);
    await authz.permissionSets.create({
      key: 'numberingReader',
      grants: [
        {
          resource: { type: 'settings', id: 'numbering.series' },
          actions: [{ action: 'read' }],
        },
      ] as never,
    });
    for (const name of ['reader', 'stranger']) {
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
      const id = ((await response.json()) as { data: { id: string } }).data.id;
      if (name === 'reader')
        await authz.permissionSets.assign({
          permissionSet: 'numberingReader',
          subject: { type: 'user', id },
        });
      sessions[name] = await signIn(testApp, { username, password: PASSWORD });
    }
    return { admin, reader: sessions.reader!, stranger: sessions.stranger! };
  })();
  return built;
}

interface Created {
  status: number;
  body: {
    data?: Record<string, unknown> & {
      id: string;
      number?: string | null;
      code?: string | null;
    };
    error?: { reason: string };
  };
}
async function create(
  session: Session,
  type: string,
  input: Record<string, unknown> = {},
): Promise<Created> {
  const response = await session.fetch(
    `/documents/${type}/records`,
    send({ values: { title: 't' }, ...input }),
  );
  return {
    status: response.status,
    body: (await response.json()) as Created['body'],
  };
}
async function numberOf(
  session: Session,
  type: string,
  input?: Record<string, unknown>,
): Promise<string> {
  const created = await create(session, type, input);
  expect(created).toMatchObject({ status: 201 });
  const data = created.body.data!;
  return String(data.number ?? data.code);
}
async function api(
  session: Session,
  path: string,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST',
) {
  const response = await session.fetch(
    path,
    method === 'GET' ? undefined : send(body, method),
  );
  const text = await response.text();
  return {
    status: response.status,
    body: (text ? JSON.parse(text) : {}) as {
      data?: Record<string, unknown>;
      error?: { reason: string };
    },
  };
}
const counterOf = async (
  connection: DatabaseConnection,
  seriesId: string,
  periodKey: string,
  unitKey = '',
) =>
  Number(
    (
      await connection.query
        .selectFrom('numberingCounters')
        .select(['lastValue'])
        .where('seriesId', '=', seriesId)
        .where('periodKey', '=', periodKey)
        .where('unitKey', '=', unitKey)
        .executeTakeFirst<{ lastValue: unknown }>()
    )?.lastValue ?? 0,
  );

test('50 saves at once on one pattern get 50 numbers, no repeat and no gap', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin } = await world(app, testApp, database);
  // The dialect the environment asked for (this scenario matters most on PostgreSQL, where saves really overlap).
  expect(connection.dialect).toBe(
    process.env.NOCOBASE_TEST_DB_DIALECT ?? 'sqlite',
  );
  const results = await Promise.all(
    Array.from({ length: 50 }, () => create(admin, 'P')),
  );
  expect(results.map((result) => result.status)).toEqual(
    Array.from({ length: 50 }, () => 201),
  );
  const numbers = results.map((result) => result.body.data!.number!);
  expect(new Set(numbers).size).toBe(50);
  expect([...numbers].sort()).toEqual(
    Array.from(
      { length: 50 },
      (_, index) => `P-${YEAR}-${String(index + 1).padStart(4, '0')}`,
    ),
  );
  expect(await counterOf(connection, 'P:default', YEAR)).toBe(50);
  // The pattern that issued them is marked used and recorded on each document.
  expect(results[0]!.body.data!.numberingSeriesId).toBe('P:default');
  const series = await connection.query
    .selectFrom('numberingSeries')
    .select(['used'])
    .where('id', '=', 'P:default')
    .executeTakeFirst<{ used: unknown }>();
  expect([true, 1]).toContain(series?.used);
  // The registry holds every number once.
  const registered = await connection.query
    .selectFrom('docRegistry')
    .select(['number'])
    .where('type', '=', 'P')
    .execute<{ number: string }>();
  expect(new Set(registered.map((row) => row.number)).size).toBe(50);
});

test('a new year starts again at 1, by the date of the document', async ({
  app,
  testApp,
  database,
}) => {
  const { admin } = await world(app, testApp, database);
  const on = (docDate: string) =>
    numberOf(admin, 'Y', { values: { title: 't', docDate } });
  expect(await on('2026-12-31')).toBe('Y-2026-0001');
  expect(await on('2026-12-31')).toBe('Y-2026-0002');
  expect(await on('2027-01-01')).toBe('Y-2027-0001');
  expect(await on('2026-06-15')).toBe('Y-2026-0003');
});

test('a pattern with {DV} keeps one sequence per unit', async ({
  app,
  testApp,
  database,
}) => {
  const { admin } = await world(app, testApp, database);
  expect(await numberOf(admin, 'U', { unitId: 'u1' })).toBe('Uu1-0001');
  expect(await numberOf(admin, 'U', { unitId: 'u1' })).toBe('Uu1-0002');
  expect(await numberOf(admin, 'U', { unitId: 'u2' })).toBe('Uu2-0001');
  expect(await numberOf(admin, 'U', { unitId: 'u1' })).toBe('Uu1-0003');
  // The next number is shown per unit.
  const state = await api(admin, '/numbering/types/U?unitId=u2');
  expect(state.body.data!.series).toMatchObject([
    { id: 'U:default', next: 'Uu2-0002', nextValue: 2 },
  ]);
});

test('a pattern chosen by condition: field K = X', async ({
  app,
  testApp,
  database,
}) => {
  const { admin } = await world(app, testApp, database);
  const added = await api(admin, '/numbering/types/K/series', {
    pattern: 'KX-{YY}{MM}-{###}',
    reset: 'month',
    conditions: [{ field: 'k', op: 'eq', value: 'X' }],
  });
  expect(added.status).toBe(201);
  const id = String(added.body.data!.id);
  const yymm = `${YEAR.slice(-2)}${MONTH}`;
  const withK = (k: string) =>
    create(admin, 'K', { values: { title: 't', k } });
  const x = await withK('X');
  expect(x.body.data).toMatchObject({
    number: `KX-${yymm}-001`,
    numberingSeriesId: id,
  });
  expect((await withK('Y')).body.data).toMatchObject({
    number: 'K-0001',
    numberingSeriesId: 'K:default',
  });
  expect((await withK('X')).body.data!.number).toBe(`KX-${yymm}-002`);
  // Tried from the top, the default last.
  const state = await api(admin, '/numbering/types/K');
  expect(
    (state.body.data!.series as { id: string }[]).map((item) => item.id),
  ).toEqual([id, 'K:default']);
  // A condition on a field the type does not have is refused.
  expect(
    await api(admin, '/numbering/types/K/series', {
      pattern: 'KZ-{####}',
      reset: 'never',
      conditions: [{ field: 'nope', op: 'eq', value: 'X' }],
    }),
  ).toMatchObject({
    status: 400,
    body: { error: { reason: 'NUMBERING_CONDITION_INVALID' } },
  });
  // Stopping the conditional pattern sends K = X to the default.
  expect(
    (await api(admin, `/numbering/series/${id}`, { active: false }, 'PATCH'))
      .status,
  ).toBe(200);
  expect((await withK('X')).body.data!.number).toBe('K-0002');
});

test('typed numbers: duplicates refused, generated ones skip them, off by default on documents', async ({
  app,
  testApp,
  database,
}) => {
  const { admin } = await world(app, testApp, database);
  const typed = (number: string) => create(admin, 'M', { number });
  // Off by default for a document type.
  expect(await typed(`M-${YEAR}-9999`)).toMatchObject({
    status: 400,
    body: { error: { reason: 'MANUAL_NUMBER_DISABLED' } },
  });
  expect(
    (
      await api(
        admin,
        '/numbering/types/M/settings',
        { manualNumber: true },
        'PUT',
      )
    ).status,
  ).toBe(204);
  // Carried over from another system: the counter goes on from 42.
  expect(
    (await api(admin, '/numbering/series/M:default/next', { next: 42 }, 'PUT'))
      .status,
  ).toBe(200);
  expect(await typed(`M-${YEAR}-0043`)).toMatchObject({ status: 201 });
  expect(await typed(`M-${YEAR}-0043`)).toMatchObject({
    status: 409,
    body: { error: { reason: 'NUMBER_TAKEN' } },
  });
  expect(await numberOf(admin, 'M')).toBe(`M-${YEAR}-0042`);
  // A number already issued cannot be typed either.
  expect(await typed(`M-${YEAR}-0042`)).toMatchObject({ status: 409 });
  // 0043 was typed: skipped.
  expect(await numberOf(admin, 'M')).toBe(`M-${YEAR}-0044`);
  // A typed number does not move the counter.
  expect(await typed('OLD-1')).toMatchObject({ status: 201 });
  expect(await numberOf(admin, 'M')).toBe(`M-${YEAR}-0045`);
});

test('a number typed in another process meanwhile is refused by the unique guard, never issued twice', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin } = await world(app, testApp, database);
  // The first number marks the pattern used and forgets the cache; the second reads it again, so this process now
  // trusts "no typed numbers on T" for the cache time.
  expect(await numberOf(admin, 'T')).toBe('T-0001');
  expect(await numberOf(admin, 'T')).toBe('T-0002');
  // Another process saves a typed T-0003 and records that numbers were typed.
  await connection.query
    .insertInto('docRegistry')
    .values({
      key: `T:${randomUUID()}`,
      type: 'T',
      recordId: randomUUID(),
      number: 'T-0003',
      scopeUserIds: [],
      scopeUnitIds: [],
      createdAt: new Date(),
    })
    .execute();
  await connection.query
    .insertInto('numberingSettings')
    .values({
      type: 'T',
      manualNumber: true,
      manualUsed: true,
      updatedAt: new Date(),
    })
    .execute();
  // The stale cache issues T-0003: the registry refuses it and the counter rolls back with the save.
  expect(await create(admin, 'T')).toMatchObject({
    status: 409,
    body: { error: { reason: 'NUMBER_TAKEN' } },
  });
  expect(await counterOf(connection, 'T:default', '')).toBe(2);
  // The refusal made this process read the settings again: the typed number is skipped.
  expect(await numberOf(admin, 'T')).toBe('T-0004');
});

test('a catalog left without a code gets one; a typed code must be free', async ({
  app,
  testApp,
  database,
}) => {
  const { admin } = await world(app, testApp, database);
  const values = { name: 'Khách' };
  expect(await numberOf(admin, 'X', { values })).toBe('X00001');
  expect(await numberOf(admin, 'X', { values, code: '' })).toBe('X00002');
  // Catalogs take a typed code by default.
  expect(await numberOf(admin, 'X', { values, code: 'X00003' })).toBe('X00003');
  expect(await create(admin, 'X', { values, code: 'X00003' })).toMatchObject({
    status: 409,
    body: { error: { reason: 'NUMBER_TAKEN' } },
  });
  expect(await numberOf(admin, 'X', { values })).toBe('X00004');
});

test('administration: overlapping fixed text, used patterns, the next number and the preview', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin } = await world(app, testApp, database);
  // Before any number the default pattern is listed, with its next number.
  const before = await api(admin, '/numbering/types/S');
  expect(before.status).toBe(200);
  expect(before.body.data).toMatchObject({
    type: 'S',
    kind: 'document',
    manualNumber: false,
    manualSetting: null,
    series: [
      {
        id: 'S:default',
        pattern: 'S-{YYYY}-{#####}',
        reset: 'year',
        isDefault: true,
        used: false,
        next: `S-${YEAR}-00001`,
      },
    ],
  });
  const add = (pattern: string, reset = 'never', title = 'x') =>
    api(admin, '/numbering/types/S/series', {
      pattern,
      reset,
      conditions: [{ field: 'title', op: 'eq', value: title }],
    });
  // Two patterns whose fixed text starts the same way could issue the same number.
  for (const pattern of ['S-{YY}-{###}', 'S{####}', 'S-X{###}'])
    expect(await add(pattern)).toMatchObject({
      status: 400,
      body: { error: { reason: 'NUMBERING_PREFIX_TAKEN' } },
    });
  // The pattern must show the period it is reset by, start with fixed text and have one counter.
  expect(await add('SM-{YYYY}-{###}', 'month')).toMatchObject({
    body: { error: { reason: 'PATTERN_RESET' } },
  });
  expect(await add('{YYYY}S-{###}')).toMatchObject({
    body: { error: { reason: 'PATTERN_PREFIX' } },
  });
  expect(await add('SN-{##}-{##}')).toMatchObject({
    body: { error: { reason: 'PATTERN_COUNTER' } },
  });
  // Only the default pattern goes without a condition.
  expect(
    await api(admin, '/numbering/types/S/series', {
      pattern: 'SQ-{###}',
      reset: 'never',
    }),
  ).toMatchObject({
    status: 400,
    body: { error: { reason: 'NUMBERING_CONDITION_INVALID' } },
  });
  const one = await add('SA-{###}');
  const two = await add('SB-{###}', 'never', 'z');
  expect([one.status, two.status]).toEqual([201, 201]);
  const oneId = String(one.body.data!.id);
  const twoId = String(two.body.data!.id);
  // Renaming onto another's fixed text is refused as well.
  expect(
    await api(
      admin,
      `/numbering/series/${twoId}`,
      { pattern: 'SA{###}' },
      'PATCH',
    ),
  ).toMatchObject({ body: { error: { reason: 'NUMBERING_PREFIX_TAKEN' } } });

  // The preview raises nothing.
  const preview = await api(admin, '/numbering/types/S/preview', {
    pattern: 'SC-{YYYY}{MM}-{####}',
    reset: 'month',
    date: '2026-03-09',
  });
  expect(preview.body.data).toEqual({ number: 'SC-202603-0001' });
  expect(await counterOf(connection, 'S:default', YEAR)).toBe(0);
  const after = await api(admin, '/numbering/types/S');
  const nextOf = (state: typeof after, id: string) =>
    (state.body.data!.series as { id: string; next: string }[]).find(
      (item) => item.id === id,
    )!.next;
  expect(nextOf(after, 'S:default')).toBe(`S-${YEAR}-00001`);
  expect(await counterOf(connection, 'S:default', YEAR)).toBe(0);

  // Order: the default stays last; it is not listed and cannot be moved.
  expect(
    (
      await api(
        admin,
        '/numbering/types/S/order',
        { ids: [twoId, oneId] },
        'PUT',
      )
    ).status,
  ).toBe(204);
  expect(
    (
      (await api(admin, '/numbering/types/S')).body.data!.series as {
        id: string;
      }[]
    ).map((item) => item.id),
  ).toEqual([twoId, oneId, 'S:default']);
  expect(
    await api(
      admin,
      '/numbering/types/S/order',
      { ids: [oneId, 'S:default', twoId] },
      'PUT',
    ),
  ).toMatchObject({
    status: 400,
    body: { error: { reason: 'NUMBERING_ORDER_INVALID' } },
  });

  // The default pattern stays in use and without conditions.
  expect(
    await api(admin, '/numbering/series/S:default', { active: false }, 'PATCH'),
  ).toMatchObject({ body: { error: { reason: 'NUMBERING_DEFAULT_LOCKED' } } });
  expect(
    await api(admin, '/numbering/series/S:default', undefined, 'DELETE'),
  ).toMatchObject({ body: { error: { reason: 'NUMBERING_DEFAULT_LOCKED' } } });

  // Two numbers from SA (title = x), then SA is used: no delete, no new text or reset; conditions still editable.
  const x = { values: { title: 'x' } };
  expect(await numberOf(admin, 'S', x)).toBe('SA-001');
  expect(await numberOf(admin, 'S', x)).toBe('SA-002');
  expect(await numberOf(admin, 'S')).toBe(`S-${YEAR}-00001`);
  expect(
    await api(admin, `/numbering/series/${oneId}`, undefined, 'DELETE'),
  ).toMatchObject({
    status: 400,
    body: { error: { reason: 'NUMBERING_SERIES_USED' } },
  });
  expect(
    await api(
      admin,
      `/numbering/series/${oneId}`,
      { pattern: 'SA-{####}' },
      'PATCH',
    ),
  ).toMatchObject({ body: { error: { reason: 'NUMBERING_SERIES_USED' } } });
  expect(
    await api(
      admin,
      `/numbering/series/${oneId}`,
      { conditions: [{ field: 'title', op: 'in', value: ['x', 'y'] }] },
      'PATCH',
    ),
  ).toMatchObject({ status: 200 });
  // SB (ordered first, never used) can go.
  expect(
    (await api(admin, `/numbering/series/${twoId}`, undefined, 'DELETE'))
      .status,
  ).toBe(204);

  // The next number: not at or below the largest issued in the period.
  for (const next of [1, 2])
    expect(
      await api(admin, `/numbering/series/${oneId}/next`, { next }, 'PUT'),
    ).toMatchObject({
      status: 400,
      body: { error: { reason: 'NUMBERING_NEXT_TOO_LOW' } },
    });
  expect(
    await api(admin, `/numbering/series/${oneId}/next`, { next: 500 }, 'PUT'),
  ).toMatchObject({
    status: 200,
    body: { data: { periodKey: '', unitKey: '', next: 500 } },
  });
  expect(await numberOf(admin, 'S', x)).toBe('SA-500');
  expect(
    await api(admin, `/numbering/series/${oneId}/next`, { next: 400 }, 'PUT'),
  ).toMatchObject({ body: { error: { reason: 'NUMBERING_NEXT_TOO_LOW' } } });
  // A pattern with {DV} names its unit.
  expect(
    await api(admin, '/numbering/series/U:default/next', { next: 9 }, 'PUT'),
  ).toMatchObject({ body: { error: { reason: 'NUMBERING_UNIT_REQUIRED' } } });
  expect((await api(admin, '/numbering/types/nope')).body.error?.reason).toBe(
    'NUMBERING_TYPE_NOT_FOUND',
  );

  // Every change above is in the audit trail, in the numbering module of System settings.
  const rows = await connection.query
    .selectFrom('auditEvents')
    .select(['action', 'objectId', 'subsystem', 'module'])
    .where('objectType', '=', 'numbering.series')
    .execute<{
      action: string;
      objectId: string;
      subsystem: string;
      module: string;
    }>();
  const actions = rows.map((row) => row.action);
  for (const action of [
    'numbering.seriesCreate',
    'numbering.seriesUpdate',
    'numbering.seriesDelete',
    'numbering.seriesOrder',
    'numbering.counterSet',
    'numbering.settingsUpdate',
  ])
    expect(actions).toContain(action);
  for (const row of rows)
    expect(row).toMatchObject({ subsystem: 'settings', module: 'numbering' });
  expect(
    rows.filter(
      (row) => row.action === 'numbering.counterSet' && row.objectId === oneId,
    ),
  ).toHaveLength(1);
});

test('a save that fails gives its number back, and the counter is raised inside the transaction', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin } = await world(app, testApp, database);
  expect(await numberOf(admin, 'R')).toBe('R-0001');
  // The save fails after its number was issued: the counter rolls back with it.
  const audit = app.container.resolve(auditServiceToken);
  const record = audit.record.bind(audit);
  audit.record = async (tx, input) => {
    if (input.action === 'record.create' && input.objectType === 'R')
      throw new Error('the save fails after numbering');
    return record(tx, input);
  };
  try {
    expect((await create(admin, 'R')).status).toBe(500);
  } finally {
    audit.record = record;
  }
  expect(await counterOf(connection, 'R:default', '')).toBe(1);
  expect(await numberOf(admin, 'R')).toBe('R-0002');

  // Directly: a counter raised in a transaction that rolls back is not raised (on SQLite, raising it outside the
  // transaction would wait forever for the connection the transaction holds).
  const numbering = app.container.resolve(numberingServiceToken);
  const plan = await numbering.plan('R', {});
  await expect(
    database.connection().transaction(async (tx) => {
      expect((await numbering.issue(tx, plan)).number).toBe('R-0003');
      throw new Error('rolled back');
    }),
  ).rejects.toThrow('rolled back');
  expect(await counterOf(connection, 'R:default', '')).toBe(2);
  expect(await numberOf(admin, 'R')).toBe('R-0003');
});

test('issuing adds at most 2 queries to the save transaction', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin } = await world(app, testApp, database);
  const knex = await connection.client<{
    on(event: 'query', listener: () => void): void;
    off(event: 'query', listener: () => void): void;
  }>();
  const numbering = app.container.resolve(numberingServiceToken);
  const issue = numbering.issue.bind(numbering);
  let inside = false;
  let count = 0;
  const listener = () => {
    if (inside) count += 1;
  };
  numbering.issue = async (tx, plan) => {
    inside = true;
    try {
      return await issue(tx, plan);
    } finally {
      inside = false;
    }
  };
  knex.on('query', listener);
  const measure = async (input?: Record<string, unknown>) => {
    const counts: number[] = [];
    for (let run = 0; run < 3; run += 1) {
      count = 0;
      await numberOf(admin, 'Q', input);
      counts.push(count);
    }
    return Math.min(...counts);
  };
  try {
    // The first number also marks the pattern used.
    count = 0;
    expect(await numberOf(admin, 'Q')).toBe('Q-0001');
    expect(count).toBeLessThanOrEqual(2);
    expect(await measure()).toBeLessThanOrEqual(2);
    // Once numbers were typed, each generated one is checked to be free: still at most 2.
    expect(
      (
        await api(
          admin,
          '/numbering/types/Q/settings',
          { manualNumber: true },
          'PUT',
        )
      ).status,
    ).toBe(204);
    expect((await create(admin, 'Q', { number: 'Q-9000' })).status).toBe(201);
    expect(await measure()).toBeLessThanOrEqual(2);
  } finally {
    knex.off('query', listener);
    numbering.issue = issue;
  }
});

test('the numbering routes need a session and the numbering settings grant', async ({
  app,
  testApp,
  database,
}) => {
  const { reader, stranger } = await world(app, testApp, database);
  expect((await testApp.request('/numbering/types')).status).toBe(401);
  expect((await testApp.request('/numbering/types/S')).status).toBe(401);
  expect((await testApp.request('/numbering/overview')).status).toBe(401);
  // Signed in without the grant.
  expect((await api(stranger, '/numbering/types')).status).toBe(403);
  expect((await api(stranger, '/numbering/overview')).status).toBe(403);
  expect((await api(stranger, '/numbering/types/S')).status).toBe(403);
  // Reading only.
  const types = await api(reader, '/numbering/types');
  expect(types.status).toBe(200);
  expect(types.body.data).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ type: 'S', kind: 'document' }),
      expect.objectContaining({ type: 'X', kind: 'catalog' }),
    ]),
  );
  // One call answers every type, each with its patterns and next number.
  const overview = await api(reader, '/numbering/overview');
  expect(overview.status).toBe(200);
  expect(overview.body.data).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        type: 'S',
        series: expect.arrayContaining([
          expect.objectContaining({ id: 'S:default' }),
        ]),
      }),
    ]),
  );
  expect((await api(reader, '/numbering/types/S')).status).toBe(200);
  expect(
    (
      await api(reader, '/numbering/types/S/preview', {
        pattern: 'SR-{###}',
        reset: 'never',
      })
    ).status,
  ).toBe(200);
  for (const [path, body, method] of [
    [
      '/numbering/types/S/series',
      {
        pattern: 'SR-{###}',
        reset: 'never',
        conditions: [{ field: 'title', op: 'eq', value: 'r' }],
      },
      'POST',
    ],
    ['/numbering/types/S/order', { ids: [] }, 'PUT'],
    ['/numbering/types/S/settings', { manualNumber: true }, 'PUT'],
    ['/numbering/series/S:default', { active: true }, 'PATCH'],
    ['/numbering/series/S:default', undefined, 'DELETE'],
    ['/numbering/series/S:default/next', { next: 99 }, 'PUT'],
  ] as const)
    expect(await api(reader, path, body, method)).toMatchObject({
      status: 403,
    });
});

test('the overview shows how much of a pattern is used, and the next numbers are read without raising the counter', async ({
  app,
  testApp,
  database,
}) => {
  const { admin, reader, stranger } = await world(app, testApp, database);
  const series = async () =>
    (
      (await api(admin, '/numbering/types/V')).body.data!.series as {
        usedInPeriod: number;
        capacity: number | null;
        nearlyFull: boolean;
        lastIssued: { number: string; at: string } | null;
        nextValue: number;
      }[]
    )[0]!;
  // Nothing issued yet: nothing used, nothing last issued, 3 digits hold 999.
  expect(await series()).toMatchObject({
    usedInPeriod: 0,
    capacity: 999,
    nearlyFull: false,
    lastIssued: null,
    nextValue: 1,
  });
  expect(await numberOf(admin, 'V')).toBe('V-001');
  expect(await series()).toMatchObject({
    usedInPeriod: 1,
    lastIssued: { number: 'V-001' },
    nextValue: 2,
  });
  // The next numbers: read only, so asking twice or ten times changes nothing.
  for (let i = 0; i < 3; i++)
    expect(
      await api(admin, '/numbering/series/V:default/nextNumbers'),
    ).toMatchObject({
      status: 200,
      body: { data: { numbers: ['V-002', 'V-003', 'V-004'] } },
    });
  expect((await series()).nextValue).toBe(2);
  expect(
    (await api(admin, '/numbering/series/V:default/nextNumbers?count=1')).body
      .data,
  ).toEqual({ numbers: ['V-002'] });
  expect(await numberOf(admin, 'V')).toBe('V-002');
  // Past 90% of the capacity the page warns before the counter runs out.
  expect(
    (await api(admin, '/numbering/series/V:default/next', { next: 900 }, 'PUT'))
      .status,
  ).toBe(200);
  expect(await numberOf(admin, 'V')).toBe('V-900');
  expect(await series()).toMatchObject({ nearlyFull: true, usedInPeriod: 900 });
  // The overview carries the same fields in one call.
  const overview = await api(admin, '/numbering/overview');
  const v = (
    overview.body.data as unknown as {
      type: string;
      series: { usedInPeriod: number; nearlyFull: boolean }[];
    }[]
  ).find((item) => item.type === 'V')!;
  expect(v.series[0]).toMatchObject({ usedInPeriod: 900, nearlyFull: true });
  // The reader may look; no session is 401; no grant is 403; an unknown series is 404.
  expect(
    (await api(reader, '/numbering/series/V:default/nextNumbers')).status,
  ).toBe(200);
  expect(
    (await testApp.request('/numbering/series/V:default/nextNumbers')).status,
  ).toBe(401);
  expect(
    (await api(stranger, '/numbering/series/V:default/nextNumbers')).status,
  ).toBe(403);
  expect((await api(admin, '/numbering/series/nope/nextNumbers')).status).toBe(
    404,
  );
});

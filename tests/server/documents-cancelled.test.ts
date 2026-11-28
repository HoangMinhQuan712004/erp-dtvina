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
import type { DocumentType } from '../../server/documents/registry.js';
import { registerFakeTypes, setStatus } from './documents-fixture.js';

/**
 * `includeCancelled` of `GET /api/documents/:type/records` (docs/design/accounting-ui.md, "Làm lại 3", "Chứng từ đã huỷ"):
 * cancelled documents are left out unless asked, the view scope applies the same either way, and a catalog (which has
 * no cancelled status) is not touched.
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
type Session = Awaited<ReturnType<typeof signIn>>;
const PASSWORD = 'Member-test-123!';

interface World {
  as: Record<'lan' | 'binh' | 'khoa', Session>;
  docs: Record<string, string>;
  types: DocumentType[];
}
let built: Promise<World> | undefined;

/**
 * Lan sees every A and X; Bình only his own A; Khoa nothing on X. Lan made a draft, an approved and a cancelled A; Bình made
 * one cancelled of his own.
 */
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
    for (const name of ['lan', 'binh', 'khoa']) {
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
      key: 'cancelledAll',
      grants: [
        grant('A', { view: 'erp.all', create: null }),
        grant('X', { view: 'erp.all', create: null }),
      ] as never,
    });
    await authz.permissionSets.create({
      key: 'cancelledPersonal',
      grants: [grant('A', { view: 'erp.personal', create: null })] as never,
    });
    await authz.permissionSets.assign({
      permissionSet: 'cancelledAll',
      subject: { type: 'user', id: ids.lan! },
    });
    await authz.permissionSets.assign({
      permissionSet: 'cancelledPersonal',
      subject: { type: 'user', id: ids.binh! },
    });
    const as = {} as World['as'];
    for (const name of ['lan', 'binh', 'khoa'] as const)
      as[name] = await signIn(testApp, {
        username: usernames[name]!,
        password: PASSWORD,
      });
    const make = async (session: Session, title: string) => {
      const response = await session.fetch(
        '/documents/A/records',
        send({ values: { title } }),
      );
      expect(response.status).toBe(201);
      return ((await response.json()) as { data: { id: string } }).data.id;
    };
    const docs: Record<string, string> = {
      draft: await make(as.lan, 'Nháp của Lan'),
      approved: await make(as.lan, 'Đã duyệt của Lan'),
      cancelled: await make(as.lan, 'Đã huỷ của Lan'),
      binhCancelled: await make(as.binh, 'Đã huỷ của Bình'),
    };
    await setStatus(connection, typeA, docs.approved!, 'approved');
    await setStatus(connection, typeA, docs.cancelled!, 'cancelled');
    await setStatus(connection, typeA, docs.binhCancelled!, 'cancelled');
    for (const code of ['KH-01', 'KH-02']) {
      const response = await as.lan.fetch(
        '/documents/X/records',
        send({ code, values: { name: `Khách ${code}` } }),
      );
      expect(response.status).toBe(201);
    }
    return { as, docs, types };
  })();
  return built;
}

async function list(session: Session, query = '', type = 'A') {
  const response = await session.fetch(`/documents/${type}/records${query}`);
  const body = (await response.json()) as {
    data?: { items: { id: string }[]; total?: number };
    error?: { reason: string };
  };
  return {
    status: response.status,
    ids: (body.data?.items ?? []).map((item) => item.id),
    total: body.data?.total,
    reason: body.error?.reason,
  };
}

test('cancelled documents are left out unless asked', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as, docs } = await world(app, testApp, database, connection);
  const everything = (await list(as.lan, '?includeCancelled=true')).ids;
  expect(everything).toEqual(
    expect.arrayContaining([
      docs.draft,
      docs.approved,
      docs.cancelled,
      docs.binhCancelled,
    ]),
  );
  for (const query of ['', '?includeCancelled=false']) {
    const hidden = await list(as.lan, query);
    expect(hidden.status).toBe(200);
    expect(hidden.ids).toEqual(
      expect.arrayContaining([docs.draft, docs.approved]),
    );
    expect(hidden.ids).not.toContain(docs.cancelled);
    expect(hidden.ids).not.toContain(docs.binhCancelled);
  }
});

test('the total, a filter and a search follow the same rule', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as, docs } = await world(app, testApp, database, connection);
  const all = await list(as.lan, '?includeCancelled=true&count=true');
  const hidden = await list(as.lan, '?count=true');
  expect(all.total).toBe((hidden.total ?? 0) + 2);
  // Asking for the cancelled ones with the chip off finds none: the rule is a list setting, not a condition.
  const onlyCancelled = encodeURIComponent(
    JSON.stringify([{ field: 'status', op: 'eq', value: 'cancelled' }]),
  );
  expect((await list(as.lan, `?filter=${onlyCancelled}`)).ids).toEqual([]);
  expect(
    (await list(as.lan, `?filter=${onlyCancelled}&includeCancelled=true`)).ids,
  ).toEqual(expect.arrayContaining([docs.cancelled, docs.binhCancelled]));
  const search = `q=${encodeURIComponent('đã huỷ')}`;
  expect((await list(as.lan, `?${search}`)).ids).toEqual([]);
  expect(
    (await list(as.lan, `?${search}&includeCancelled=true`)).ids,
  ).toContain(docs.cancelled);
});

test('the view scope applies the same with cancelled documents shown', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as, docs } = await world(app, testApp, database, connection);
  const own = await list(as.binh, '?includeCancelled=true');
  expect(own.ids).toContain(docs.binhCancelled);
  expect(own.ids).not.toContain(docs.cancelled);
  expect(own.ids).not.toContain(docs.draft);
  expect((await list(as.binh)).ids).not.toContain(docs.binhCancelled);
});

test('signed out is 401 and no view on the type is 403', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as } = await world(app, testApp, database, connection);
  for (const query of ['', '?includeCancelled=true', '?includeCancelled=false'])
    expect((await testApp.request(`/documents/A/records${query}`)).status).toBe(
      401,
    );
  // Khoa is granted nothing on X (a catalog nobody but Lan may view).
  for (const query of ['', '?includeCancelled=true', '?includeCancelled=false'])
    expect((await list(as.khoa, query, 'X')).status).toBe(403);
});

test('a value that is not true or false is a 400, and a catalog is not touched', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as } = await world(app, testApp, database, connection);
  const invalid = await list(as.lan, '?includeCancelled=maybe');
  expect(invalid.status).toBe(400);
  const catalog = await list(as.lan, '?includeCancelled=false', 'X');
  expect(catalog.status).toBe(200);
  expect(catalog.ids.length).toBeGreaterThanOrEqual(2);
});

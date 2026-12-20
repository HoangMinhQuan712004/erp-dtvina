// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  send,
  type Row,
  type Session,
} from './accounting-fx-world.js';

/** `GET` and `PUT /api/erp/company-type` (docs/design/loai-cong-ty-plan.md, đợt 2): who may, the version, the checks and the trail. */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const PATH = '/erp/company-type';

/** A trade company over 10 people: the shortest answer that is complete. */
const tradeCompany = (version: number, extra: Row = {}): Row => ({
  version,
  industries: ['trade'],
  primaryIndustry: null,
  scale: 'company',
  regime: 'tt133',
  employeesBand: 'over10',
  revenueBand: null,
  capitalOver3: null,
  selfBooked: null,
  incomeTaxBasis: null,
  incomeTaxBasisFrom: null,
  ...extra,
});

type TestApp = Parameters<typeof signIn>[0];

async function person(
  app: { container: { resolve: (token: never) => unknown } },
  testApp: TestApp,
  admin: Session,
  actions: string[],
): Promise<Session> {
  const tag = randomUUID().replaceAll('-', '').slice(0, 8);
  const username = `u${tag}`;
  const password = 'Member-test-123!';
  const made = await call(
    admin,
    '/users',
    send({
      name: username,
      username,
      email: `${username}@example.test`,
      password,
    }),
  );
  expect(made.status).toBe(201);
  if (actions.length) {
    const authz = (
      app.container.resolve as (token: unknown) => {
        permissionSets: {
          create: (set: unknown) => Promise<unknown>;
          assign: (input: unknown) => Promise<unknown>;
        };
      }
    )(authorizationToken);
    await authz.permissionSets.create({
      key: `c${tag}`,
      grants: [
        {
          resource: { type: 'settings', id: 'erp.companyType' },
          actions: actions.map((action) => ({ action })),
        },
      ],
    });
    await authz.permissionSets.assign({
      permissionSet: `c${tag}`,
      subject: { type: 'user', id: made.body.data!.id },
    });
  }
  return signIn(testApp, { username, password });
}

const read = async (session: Session) =>
  (await call(session, PATH)).body.data as unknown as {
    version: number;
    type: Row | null;
  };
const put = (session: Session, body: Row) =>
  call(session, PATH, send(body, 'PUT'));
const reasonOf = (reply: { body: Record<string, unknown> }) =>
  (reply.body.error as { reason?: string } | undefined)?.reason;

test('signed out is 401, with no right 403, and only read cannot write', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const signedOut = {
    fetch: (url: string, init?: RequestInit) =>
      testApp.fetch(
        new Request(
          `http://localhost${testApp.publicBasePath.replace(/\/$/u, '')}/api${url}`,
          init,
        ),
      ),
  } as unknown as Session;
  expect((await call(signedOut, PATH)).status).toBe(401);
  expect((await put(signedOut, tradeCompany(0))).status).toBe(401);

  const nobody = await person(app, testApp, admin, []);
  expect((await call(nobody, PATH)).status).toBe(403);
  expect((await put(nobody, tradeCompany(0))).status).toBe(403);

  const viewer = await person(app, testApp, admin, ['read']);
  expect((await call(viewer, PATH)).status).toBe(200);
  const refused = await put(viewer, tradeCompany(0));
  expect(refused.status).toBe(403);
  expect(reasonOf(refused)).toBe('COMPANY_TYPE_FORBIDDEN');
  // Nothing was written.
  expect((await read(admin)).version).toBe(0);
});

test('a first save, a stale version, invalid answers and the trail', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const editor = await person(app, testApp, admin, ['read', 'update']);

  // A new installation has no type, and the version is 0.
  const empty = await call(editor, PATH);
  expect(empty.status).toBe(200);
  expect(empty.body.data).toEqual({ version: 0, type: null });

  const saved = await put(editor, tradeCompany(0));
  expect(saved.status).toBe(200);
  const first = saved.body.data as unknown as { version: number; type: Row };
  expect(first.version).toBe(1);
  expect(first.type).toMatchObject({
    industries: ['trade'],
    scale: 'company',
    regime: 'tt133',
    employeesBand: 'over10',
    source: 'chosen',
    applied: [],
    appliedAt: null,
  });
  expect(first.type.updatedById).toEqual(expect.any(String));
  expect(await read(admin)).toEqual(first);

  // The editor read version 1; a second one saved meanwhile: the late save is 409 and changes nothing.
  const second = await put(admin, tradeCompany(1, { regime: 'tt99' }));
  expect(second.status).toBe(200);
  expect((second.body.data as unknown as { version: number }).version).toBe(2);
  const late = await put(editor, tradeCompany(1, { regime: 'tt133' }));
  expect(late.status).toBe(409);
  expect(reasonOf(late)).toBe('COMPANY_TYPE_STALE');
  expect((await read(admin)).type).toMatchObject({ regime: 'tt99' });
  // A first save sent again once a row exists is just as stale.
  expect((await put(editor, tradeCompany(0))).status).toBe(409);

  // Answers that contradict each other or that the app cannot serve are 400 and name the field.
  const invalid = async (extra: Row, field: string, code: string) => {
    const version = (await read(admin)).version;
    const reply = await put(editor, tradeCompany(version, extra));
    expect(reply.status).toBe(400);
    expect(reasonOf(reply)).toBe('COMPANY_TYPE_INVALID');
    const issues = (
      reply.body.error as {
        metadata?: { issues?: { field: string; code: string }[] };
      }
    ).metadata?.issues;
    expect(issues).toContainEqual({ field, code });
    expect((await read(admin)).version, 'nothing is written').toBe(version);
  };
  // Service needs Dự án, which is not built.
  await invalid(
    { industries: ['service'] },
    'industries',
    'INDUSTRY_NOT_BUILT',
  );
  // A household that keeps books under TT133.
  await invalid(
    {
      scale: 'household',
      regime: 'tt133',
      employeesBand: null,
      revenueBand: 'under1',
      selfBooked: true,
    },
    'regime',
    'REGIME_NOT_FOR_SCALE',
  );
  // A company with its own books.
  await invalid({ selfBooked: true }, 'selfBooked', 'SELF_BOOKED_ONLY_MICRO');
  // A scale the answers do not lead to: 12 people is not micro.
  await invalid(
    {
      scale: 'micro',
      regime: 'tt133',
      selfBooked: false,
      revenueBand: 'under1',
    },
    'scale',
    'SCALE_NOT_FROM_ANSWERS',
  );
  // A household band on a company.
  await invalid(
    { employeesBand: 'upTo10', revenueBand: '3to50' },
    'answers',
    'BAND_NOT_FOR_ENTITY',
  );
  // A micro company over the revenue ceiling with the capital unanswered.
  await invalid(
    {
      scale: 'micro',
      regime: 'tt133',
      selfBooked: false,
      employeesBand: 'upTo10',
      revenueBand: 'over10',
    },
    'answers',
    'ANSWERS_INCOMPLETE',
  );
  // Fields the route does not know are refused.
  const version = (await read(admin)).version;
  expect(
    (await put(editor, { ...tradeCompany(version), source: 'preset' })).status,
  ).toBe(400);
  expect(
    (await put(editor, { ...tradeCompany(version), industries: [] })).status,
  ).toBe(400);

  // A micro company on its own books, a household and a company on the app are all complete answers.
  const micro = await put(
    editor,
    tradeCompany(version, {
      scale: 'micro',
      regime: 'tt58',
      selfBooked: true,
      employeesBand: 'upTo10',
      revenueBand: '3to10',
      incomeTaxBasis: 'profit',
    }),
  );
  expect(micro.status).toBe(200);
  const household = await put(
    editor,
    tradeCompany(version + 1, {
      scale: 'household',
      regime: 'tt152',
      selfBooked: true,
      employeesBand: null,
      revenueBand: '1to3',
      incomeTaxBasis: 'revenue',
    }),
  );
  expect(household.status).toBe(200);
  expect((household.body.data as unknown as { type: Row }).type).toMatchObject({
    scale: 'household',
    regime: 'tt152',
    incomeTaxBasis: 'revenue',
  });

  // Every save left a row in the trail, with the fields that changed.
  const trail = await admin.fetch(
    '/audit/events?objectType=companyType&objectId=main&action=features.companyTypeUpdate&pageSize=50',
  );
  expect(trail.status).toBe(200);
  const text = JSON.stringify(await trail.json());
  expect(
    text.match(/features\.companyTypeUpdate/gu)?.length,
  ).toBeGreaterThanOrEqual(4);
  expect(text).toContain('regime');
});

test('once an entry is posted the books and the legal person cannot change, the rest can', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  // The database is shared with the tests above: start from the version stored now.
  const start = (await read(admin)).version;
  expect((await put(admin, tradeCompany(start))).status).toBe(200);
  // Before any entry the regime may change freely.
  expect(
    (await put(admin, tradeCompany(start + 1, { regime: 'tt99' }))).status,
  ).toBe(200);

  const now = new Date();
  await connectionOf(app)
    .query.insertInto('glEntries')
    .values({
      id: randomUUID(),
      postingDate: '2026-01-15',
      account: 'lock-test-account',
      voucherType: 'Journal Entry',
      voucherNo: 'LOCK-0001',
      createdAt: now,
    })
    .execute();

  // TT99 to TT133 changes the chart: refused, and nothing is written.
  const regime = await put(admin, tradeCompany(start + 2, { regime: 'tt133' }));
  expect(regime.status).toBe(409);
  expect(reasonOf(regime)).toBe('COMPANY_TYPE_REGIME_LOCKED');
  expect((await read(admin)).version).toBe(start + 2);

  // A company does not become a household: refused with the other code.
  const household = await put(
    admin,
    tradeCompany(start + 2, {
      scale: 'household',
      regime: 'tt152',
      selfBooked: true,
      employeesBand: null,
      revenueBand: '1to3',
      incomeTaxBasis: 'revenue',
    }),
  );
  expect(household.status).toBe(409);
  expect(reasonOf(household)).toBe('COMPANY_TYPE_SCALE_LOCKED');
  expect((await read(admin)).version).toBe(start + 2);

  // Saving again with the same chart and the same legal person is allowed.
  expect(
    (await put(admin, tradeCompany(start + 2, { regime: 'tt99' }))).status,
  ).toBe(200);
});

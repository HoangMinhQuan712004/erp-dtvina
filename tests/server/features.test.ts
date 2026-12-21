// @vitest-environment node
import { randomUUID } from 'node:crypto';
import path from 'node:path';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { MigrationContext } from '@nocobase/db';
import { expect } from 'vitest';

import migration from '../../database/main/migrations/202612162100_feature_toggles.js';
import enabledMigration from '../../database/main/migrations/202612220140_feature_toggles_enabled.js';
import grantsMigration from '../../database/main/migrations/202612162400_own_settings_grants.js';
import { documentRegistryToken } from '../../server/documents/registry.js';
import {
  closedBy,
  isPathClosed,
  storedOff,
  withRequirements,
} from '../../server/features/closed.js';
import {
  CORE_TYPES,
  FEATURES,
  SHARED_TYPES,
  STARTS_OFF,
} from '../../server/features/manifest.js';
import { featuresServiceToken } from '../../server/features/service.js';
import {
  isSettingGroup,
  settingFields,
} from '../../server/settings/erp-settings.js';
import { foreignCurrencyOn } from './foreign-currency-on.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  glOf,
  send,
  step,
  type Row,
  type Session,
  enableLegacyMethods,
} from './accounting-fx-world.js';

/** Switching parts off (docs/design/tat-phan-he.md): the ceiling, the toggles and every way in. */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
test.beforeEach(({ app }) => {
  enableLegacyMethods(app);
});

const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
}).format(new Date());
const mark = randomUUID().slice(0, 6);

interface World {
  admin: Session;
  member: Session;
  uom: string;
  itemGroup: string;
  warehouse: string;
  journal: string;
}
let built: Promise<World> | undefined;

async function person(
  app: { container: { resolve: (token: never) => unknown } },
  testApp: Parameters<typeof signIn>[0],
  admin: Session,
  grants: { type: string; id: string; actions: string[] }[],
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
  if (grants.length) {
    const authz = (
      app.container.resolve as (token: unknown) => {
        permissionSets: {
          create: (set: unknown) => Promise<unknown>;
          assign: (input: unknown) => Promise<unknown>;
        };
      }
    )(authorizationToken);
    await authz.permissionSets.create({
      key: `f${tag}`,
      grants: grants.map((grant) => ({
        resource: { type: grant.type, id: grant.id },
        actions: grant.actions.map((action) => ({ action })),
      })),
    });
    await authz.permissionSets.assign({
      permissionSet: `f${tag}`,
      subject: { type: 'user', id: made.body.data!.id },
    });
  }
  return signIn(testApp, { username, password });
}

function world(
  app: Parameters<typeof person>[0],
  testApp: Parameters<typeof signIn>[0],
): Promise<World> {
  built ??= (async () => {
    // Every key that starts off is on in the world: a part added later that starts off needs no edit here.
    await foreignCurrencyOn(
      app,
      STARTS_OFF.filter((key) => key !== 'foreignCurrency'),
    );
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    expect(
      (
        await call(
          admin,
          '/accounting/charts/load',
          send({ template: 'vn_tt99_2025' }),
        )
      ).status,
    ).toBe(200);
    const year = Number(today.slice(0, 4));
    await create(admin, 'fiscalYear', {
      name: String(year),
      yearStartDate: `${year}-01-01`,
      yearEndDate: `${year}-12-31`,
    });
    const uom = await create(admin, 'uom', { name: `Cái ${mark}` });
    const itemGroup = await create(admin, 'itemGroup', {
      name: `Nhóm ${mark}`,
    });
    const warehouse = await create(admin, 'warehouse', { name: `Kho ${mark}` });
    const member = await person(app, testApp, admin, []);
    const journal = await create(admin, 'modeOfPayment', {
      name: `Tiền ${mark}`,
    });
    return { admin, member, uom, itemGroup, warehouse, journal };
  })();
  return built;
}

const state = async (session: Session) =>
  (await call(session, '/features/settings')).body.data as unknown as {
    version: number;
    items: (Row & { key: string; blockers: { code: string }[] })[];
  };
const save = async (session: Session, body: Row) =>
  call(
    session,
    '/features/settings',
    send({ version: (await state(session)).version, ...body }, 'PUT'),
  );
const disabled = async (session: Session) =>
  (
    (await call(session, '/features')).body.data as unknown as {
      disabled: string[];
    }
  ).disabled;
const allOn = async (admin: Session) =>
  expect((await save(admin, { disabled: [] })).status).toBe(200);

test('every registered type is declared, and nothing declared is missing', async ({
  app,
}) => {
  const registered = app.container
    .resolve(documentRegistryToken)
    .list()
    .map((type) => type.key)
    .sort();
  const declared = [
    ...FEATURES.flatMap((feature) => [
      ...feature.types,
      // Tài sản's value and depreciation types are declared only in `typesNeeding` (they close with Kế toán).
      ...Object.keys(feature.typesNeeding ?? {}).filter(
        (key) =>
          !FEATURES.some((other) => other.types.includes(key)) &&
          !(key in SHARED_TYPES) &&
          !CORE_TYPES.includes(key),
      ),
    ]),
    ...Object.keys(SHARED_TYPES),
    ...CORE_TYPES,
  ];
  expect(new Set(declared).size).toBe(declared.length);
  expect(declared.filter((key) => !registered.includes(key))).toEqual([]);
  expect(registered.filter((key) => !declared.includes(key))).toEqual([]);
});

test('every hidden field and child table exists in the registry or the settings', ({
  app,
}) => {
  const registry = app.container.resolve(documentRegistryToken);
  const missing: string[] = [];
  for (const feature of FEATURES) {
    for (const [key, hidden] of Object.entries(feature.hiddenFields ?? {})) {
      const type = registry.get(key);
      if (!type) {
        missing.push(key);
        continue;
      }
      for (const field of hidden.fields ?? [])
        if (!type.fields[field]) missing.push(`${key}.${field}`);
      for (const [name, fields] of Object.entries(hidden.lines ?? {})) {
        const line = type.lines.find((item) => item.key === name);
        if (!line) missing.push(`${key}.${name}`);
        else if (fields !== '*')
          for (const field of fields)
            if (!line.fields[field]) missing.push(`${key}.${name}.${field}`);
      }
    }
    for (const [group, fields] of Object.entries(
      feature.hiddenSettings ?? {},
    )) {
      for (const field of fields)
        if (!isSettingGroup(group) || !settingFields(group).includes(field))
          missing.push(`settings.${group}.${field}`);
    }
  }
  expect(missing).toEqual([]);
  expect(closedBy(['accounting']).hiddenFields.item?.lines.taxes).toBe('*');
  expect(closedBy(['accounting']).hiddenFields.account).toBeUndefined();
});

test('with accounting off every documented accounting path is closed but the listed ones', async ({
  testApp,
  app,
}) => {
  const w = await world(app, testApp);
  const document = (await call(w.admin, '/swagger')).body as unknown as {
    paths: Record<string, unknown>;
  };
  const closed = closedBy(['accounting']);
  const open = Object.keys(document.paths)
    .map((route) =>
      route
        .replace(/^.*?\/api\//u, '')
        .replace(/^\//u, '')
        .replace(/\{[^}]+\}/gu, 'x'),
    )
    .filter((route) => /^accounting(\/|$)/u.test(route))
    .filter((route) => !isPathClosed(closed, route))
    .sort();
  expect(open).toEqual([
    'accounting/company',
    'accounting/company/countries',
    'accounting/controls',
    'accounting/homeSummary',
    'accounting/homeWelcome',
    'accounting/inherited',
  ]);
});

test('nothing switched off: the list is empty and the paths answer as before', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  expect((await call(w.member, '/features')).body.data).toEqual({
    disabled: [],
    hiddenFields: {},
    hiddenSettings: {},
  });
  expect((await call(w.admin, '/accounting/settings')).status).toBe(200);
  expect(
    (await call(w.admin, `/documents/modeOfPayment/records/${w.journal}`))
      .status,
  ).toBe(200);
  expect((await call(w.admin, '/settings/stock')).status).toBe(200);
});

test('the toggle API: signed out, without the permission, with it, and a stale version', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const signedOut = {
    fetch: (url: string, init?: RequestInit) =>
      testApp.fetch(
        new Request(
          `http://localhost${testApp.publicBasePath.replace(/\/$/u, '')}/api${url}`,
          init,
        ),
      ),
  } as unknown as Session;
  expect((await call(signedOut, '/features')).status).toBe(401);
  expect((await call(signedOut, '/features/settings')).status).toBe(401);
  expect((await call(signedOut, '/erp/permissions/roleNames')).status).toBe(
    401,
  );
  expect(
    (
      await call(
        signedOut,
        '/features/settings',
        send({ version: 0, disabled: [] }, 'PUT'),
      )
    ).status,
  ).toBe(401);
  expect((await call(w.member, '/features')).status).toBe(200);
  expect((await call(w.member, '/features/settings')).status).toBe(403);
  expect((await call(w.member, '/features/settings/itemGroup')).status).toBe(
    403,
  );
  expect(
    (
      await call(
        w.member,
        '/features/settings',
        send({ version: 0, disabled: [] }, 'PUT'),
      )
    ).status,
  ).toBe(403);

  const keeper = await person(app, testApp, w.admin, [
    { type: 'settings', id: 'erp.features', actions: ['read', 'update'] },
  ]);
  const before = await state(keeper);
  const saved = await call(
    keeper,
    '/features/settings',
    send({ version: before.version, disabled: ['sales'] }, 'PUT'),
  );
  expect(saved.status).toBe(200);
  expect(await disabled(w.member)).toEqual(['sales', 'salesQuotes', 'salesOrdering', 'salesPos', 'salesTaxLocations']);
  const stale = await call(
    keeper,
    '/features/settings',
    send({ version: before.version, disabled: [] }, 'PUT'),
  );
  expect(stale.status).toBe(409);
  expect(stale.body.error?.reason).toBe('FEATURES_STALE');
  expect((await save(keeper, { disabled: ['nothing'] })).status).toBe(400);
  const audit = await connectionOf(app)
    .query.selectFrom('auditEvents')
    .select(['action'])
    .where('objectType', '=', 'features')
    .execute();
  expect(audit.length).toBeGreaterThan(0);
  await allOn(w.admin);
});

test('accounting off: nobody reaches it, by path, by id or by picker; stock vouchers still post', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const knex = await connectionOf(app).client<any>();
  const account = async (number: string) =>
    String(
      (
        await knex('accounts')
          .where({ account_number: number, is_group: false })
          .first('id')
      ).id,
    );
  const counter = await account('3388');
  // Made while it is on, asked for by id once it is off.
  const exported = await call(
    w.admin,
    '/excel/types/costCenter/exports',
    send({ mode: 'all' }),
  );
  expect([exported.status < 300, exported.body.error]).toEqual([
    true,
    undefined,
  ]);
  const taskId = exported.body.data!.id;
  const templates = (await call(w.admin, '/print/templates')).body
    .data as unknown as {
    id: string;
    targetKey: string;
  }[];
  const template = templates.find((item) => item.targetKey === 'journalEntry')!;
  const series = (
    (await call(w.admin, '/numbering/types/journalEntry')).body
      .data as unknown as {
      series: { id: string }[];
    }
  ).series[0];
  const byId = [
    `/excel/tasks/${taskId}`,
    `/print/templates/${template.id}`,
    `/numbering/series/${series.id}/nextNumbers`,
  ];
  for (const url of byId)
    expect([url, (await call(w.admin, url)).status]).toEqual([url, 200]);

  const saved = await save(w.admin, { disabled: ['accounting'] });
  expect(saved.status).toBe(200);
  for (const url of byId)
    expect([url, (await call(w.admin, url)).status]).toEqual([url, 404]);
  // Tài sản stays open without Kế toán (TS0): only its value and depreciation types close with it.
  expect(await disabled(w.admin)).toEqual(['accounting']);
  // The money catalogs are Mua hàng's too: they stay open with it.
  for (const url of [
    `/documents/modeOfPayment/records/${w.journal}`,
    '/documents/paymentEntry/records',
    // Bán hàng no longer needs Kế toán.
    '/documents/salesInvoice/records',
  ])
    expect([url, (await call(w.admin, url)).status]).toEqual([url, 200]);

  for (const url of [
    '/accounting/settings',
    '/accounting/charts/status',
    '/accounting/reports/aging',
    `/documents/account/records/${counter}`,
    '/documents/journalEntry/records',
    '/documents/journalEntry/records/x/page',
    '/numbering/types/journalEntry',
    '/stock/reports/comparison',
  ])
    for (const session of [w.admin, w.member])
      expect([url, (await call(session, url)).status]).toEqual([url, 404]);
  // Written percent-encoded, the same route and the same refusal.
  for (const url of [
    '/%61ccounting/settings',
    '/accounting/%72eports/aging',
    '/documents/%61ccount/records',
    `/documents/journal%45ntry/records`,
  ]) {
    const answer = await call(w.admin, url);
    expect([url, answer.status, answer.body.error?.reason]).toEqual([
      url,
      404,
      'FEATURE_OFF',
    ]);
  }
  expect((await call(w.admin, '/accounting/company')).status).toBe(200);
  // The company keeps its country, though the supplier form that had the same picker is closed.
  const countries = await call(
    w.admin,
    '/accounting/company/countries?ids=country-vn',
  );
  expect([countries.status, countries.body.data.length]).toEqual([200, 1]);
  expect((await call(w.admin, '/settings/stock')).status).toBe(200);

  // An open form's account field offers nothing.
  const options = await call(
    w.admin,
    '/documents/paymentEntry/options/paidFrom',
  );
  expect([options.status, options.body.data]).toEqual([400, undefined]);
  // The service refuses without the HTTP layer too (jobs, AI tools).
  const off = await app.container.resolve(featuresServiceToken).closed();
  expect(off.types.has('account')).toBe(true);
  const listed = await call(w.admin, '/documents');
  const keys = (listed.body.data as unknown as { key: string }[]).map(
    (type) => type.key,
  );
  expect(keys).toContain('stockEntry');
  expect(keys).not.toContain('account');
  expect(keys).toContain('salesInvoice');
  expect(keys).not.toContain('journalEntry');
  const search = await call(w.admin, `/search?q=${mark}`);
  expect(JSON.stringify(search.body)).not.toContain('costCenter');
  const excel = await call(w.admin, '/excel/types');
  expect(
    (excel.body.data as unknown as { key: string }[]).map((t) => t.key),
  ).not.toContain('account');
  const targets = await call(w.admin, '/print/targets');
  expect(JSON.stringify(targets.body)).not.toContain('journalEntry');
  expect(JSON.stringify(targets.body)).not.toContain('tt99.b01');
  const access = await call(w.admin, '/me/access');
  expect(access.status).toBe(200);
  expect(JSON.stringify(access.body)).not.toContain('journalEntry');
  // The toggle is in the log under Cài đặt hệ thống; a closed type is not offered as a filter though its rows stay.
  const modules = JSON.stringify((await call(w.admin, '/audit/modules')).body);
  expect(modules).toContain('"module":"features"');
  expect(modules).not.toContain('doc.costCenter');
  // Quy trình duyệt and Thông báo name nothing of the books.
  const processes = await call(w.admin, '/process/types');
  expect(processes.body.data.map((one: Row) => one.type)).toContain(
    'stockEntry',
  );
  expect(processes.body.data.map((one: Row) => one.type)).not.toContain(
    'journalEntry',
  );
  const kinds = await call(w.admin, '/notificationSettings/scenarios');
  expect(kinds.status).toBe(200);
  expect(JSON.stringify(kinds.body)).not.toContain('erp2.accounting.');
  const catalog = await call(w.admin, '/erp/permissions/catalog');
  expect(JSON.stringify(catalog.body)).not.toContain('"journalEntry"');
  const items = await call(w.admin, '/erp/permissions/adminItems');
  expect(JSON.stringify(items.body)).not.toContain('accounting.reports');
  expect(JSON.stringify(items.body)).toContain('stock.settings');

  // Hidden posting does not ask anyone's role.
  const item = await create(w.admin, 'item', {
    name: `Hàng ${mark}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    valuationMethod: 'Moving Average',
  });
  const made = await call(
    w.admin,
    '/documents/stockEntry/records',
    send({
      values: {
        stockEntryType: 'stock-entry-type-receipt',
        postingDate: today,
      },
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              qty: 2,
              tWarehouse: w.warehouse,
              basicRate: 100,
            },
          },
        ],
      },
    }),
  );
  expect([made.status, made.body.error]).toEqual([201, undefined]);
  const id = made.body.data!.id;
  const done = await step(w.admin, 'stockEntry', id, 'submit');
  expect([done.status, done.body.error]).toEqual([200, undefined]);
  expect((await glOf(app, id)).length).toBeGreaterThan(0);
  const after = await state(w.admin);
  expect(
    after.items.find((i) => i.key === 'accounting')!.stockVouchersPosted,
  ).toBe(1);
  expect(
    after.items.find((i) => i.key === 'accounting')!.turnsBackOnWith,
  ).toEqual([]);

  // Back on (Bán hàng and Tài sản were never switched off with Kế toán).
  const back = await save(w.admin, { disabled: [] });
  expect(back.status).toBe(200);
  expect(await disabled(w.admin)).toEqual([]);
  expect(
    (await call(w.admin, `/documents/account/records/${counter}`)).status,
  ).toBe(200);
  await allOn(w.admin);
});

test('sales and purchasing off: accounting documents still pick a party; the catalog pages stay closed', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const customer = await create(w.admin, 'customer', {
    name: `Khách ${mark}`,
  });
  const supplier = await create(w.admin, 'supplier', {
    name: `Nguồn ${mark}`,
  });
  expect(
    (await save(w.admin, { disabled: ['sales', 'purchasing'] })).status,
  ).toBe(200);
  for (const type of ['paymentEntry', 'journalEntry'])
    for (const [target, id] of [
      ['customer', customer],
      ['supplier', supplier],
    ]) {
      const field = type === 'paymentEntry' ? 'party' : 'accounts.party';
      const options = await call(
        w.admin,
        `/documents/${type}/options/${field}/linked?target=${target}`,
      );
      expect([type, target, options.status]).toEqual([type, target, 200]);
      expect(JSON.stringify(options.body.data)).toContain(id);
    }
  for (const url of [
    '/documents/customer/records',
    `/documents/supplier/records/${supplier}`,
  ])
    expect([url, (await call(w.admin, url)).status]).toEqual([url, 404]);
  await allOn(w.admin);
});

test('stock and system settings have their own permission, and the old one still works', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const keeper = await person(app, testApp, w.admin, [
    { type: 'settings', id: 'stock.settings', actions: ['read', 'update'] },
  ]);
  const put = (session: Session, group: string) =>
    call(session, `/settings/${group}`, send({}, 'PUT'));
  expect((await put(keeper, 'stock')).status).toBe(200);
  expect((await put(keeper, 'system')).status).toBe(403);
  expect((await put(keeper, 'selling')).status).toBe(403);
  const old = await person(app, testApp, w.admin, [
    { type: 'settings', id: 'accounting.settings', actions: ['update'] },
  ]);
  for (const group of ['stock', 'system', 'selling', 'buying'])
    expect([group, (await put(old, group)).status]).toEqual([group, 200]);

  // Thiết lập kho also shows and saves the company's stock columns: those, and nothing else of the company.
  const company = await call(keeper, '/accounting/company');
  expect(company.status).toBe(200);
  expect(Object.keys(company.body.data!).sort()).toEqual([
    'companyName',
    'defaultCurrency',
    'defaultInTransitWarehouse',
    'defaultInventoryAccount',
    'defaultWarehouse',
    'enableItemWiseInventoryAccount',
    'framework',
    'inventoryAccountingMethod',
    'valuationPeriodKind',
  ]);
  const change = (body: Row) =>
    call(keeper, '/accounting/company', send(body, 'PUT'));
  const refused = await change({ companyName: 'Khác' });
  expect([refused.status, refused.body.error?.reason]).toEqual([
    400,
    'FIELD_NOT_ALLOWED',
  ]);
  const saved = await change({ defaultWarehouse: w.warehouse });
  expect([saved.status, saved.body.data?.defaultWarehouse]).toEqual([
    200,
    w.warehouse,
  ]);
  expect((await call(keeper, '/accounting/options/account')).status).toBe(200);
  // The fields that name a role: the names for everyone signed in, the roles themselves for who holds "Vai trò".
  const names = await call(keeper, '/erp/permissions/roleNames');
  expect(names.status).toBe(200);
  const listed = (names.body as { data: Record<string, unknown>[] }).data;
  expect(listed.length).toBeGreaterThan(0);
  for (const role of listed)
    expect(Object.keys(role).every((k) => ['key', 'title'].includes(k))).toBe(
      true,
    );
  expect((await call(keeper, '/erp/permissions/roles')).status).toBe(403);
  expect((await call(keeper, '/accounting/options/customer')).status).toBe(403);
  expect((await call(w.member, '/accounting/company')).status).toBe(403);
  // Whether the ledger locks the default method: without it the page would offer a choice the server refuses.
  for (const [who, status] of [
    [keeper, 200],
    [w.member, 403],
  ] as const)
    expect((await call(who, '/stock/valuation/method-lock')).status).toBe(
      status,
    );
  // The same with Kế toán off.
  expect((await save(w.admin, { disabled: ['accounting'] })).status).toBe(200);
  expect((await call(keeper, '/accounting/company')).status).toBe(200);
  expect((await change({ defaultWarehouse: null })).status).toBe(200);
  expect((await change({ taxId: '1' })).status).toBe(400);
  await allOn(w.admin);
});

test('who held the accounting settings gets the two items that now open their own pages', async ({
  app,
}) => {
  const connection = connectionOf(app);
  const sets = app.container.resolve(authorizationToken).permissionSets;
  const grant = (id: string, ...actions: string[]) => ({
    resource: { type: 'settings', id },
    actions: actions.map((action) => ({ action })),
  });
  const key = `g${mark}`;
  await sets.create({
    key,
    grants: [
      grant('accounting.settings', 'read', 'update'),
      grant('stock.settings', 'read'),
    ],
  } as never);
  for (let pass = 0; pass < 2; pass += 1) {
    await grantsMigration.up({
      query: connection.query,
      connection,
    } as unknown as MigrationContext);
    const row = await connection.query
      .selectFrom('authorizationPermissionSets')
      .select(['grants'])
      .where('key', '=', key)
      .executeTakeFirstOrThrow<{ grants: unknown }>();
    const grants = (
      typeof row.grants === 'string' ? JSON.parse(row.grants) : row.grants
    ) as unknown;
    expect(grants).toMatchObject([
      grant('accounting.settings', 'read', 'update'),
      grant('stock.settings', 'read', 'update'),
      grant('erp.systemSettings', 'read', 'update'),
    ]);
  }
});

test('a frozen date blocks switching accounting off', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const company = connectionOf(app).query.updateTable('companies');
  await company
    .set({ accountsFrozenTillDate: '2020-01-31' })
    .where('id', '=', 'main')
    .execute();
  const view = await state(w.admin);
  expect(
    view.items.find((i) => i.key === 'accounting')!.blockers.map((b) => b.code),
  ).toEqual(['FROZEN_DATE']);
  const refused = await save(w.admin, { disabled: ['accounting'] });
  expect([refused.status, refused.body.error?.reason]).toEqual([
    409,
    'FEATURE_BLOCKED',
  ]);
  expect(await disabled(w.admin)).toEqual([]);
  await connectionOf(app)
    .query.updateTable('companies')
    .set({ accountsFrozenTillDate: null })
    .where('id', '=', 'main')
    .execute();
});

test('each of the other four things that block switching accounting off', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const knex = await connectionOf(app).client<any>();
  const now = new Date();
  const stamps = { created_at: now, updated_at: now };
  const id = randomUUID();
  const cases: [string, [string, Row][]][] = [
    [
      'CLOSED_PERIODS',
      [
        [
          'accounting_periods',
          {
            id,
            ...stamps,
            name: `Kỳ ${mark}`,
            start_date: '2020-01-01',
            end_date: '2020-01-31',
            active: true,
          },
        ],
        [
          'accounting_period_closed_documents',
          {
            id: randomUUID(),
            document_id: id,
            document_type: 'journalEntry',
            closed: true,
          },
        ],
      ],
    ],
    [
      'PERIOD_CLOSING_VOUCHERS',
      [['period_closing_vouchers', { id, ...stamps, status: 'approved' }]],
    ],
    [
      'BUDGETS',
      [
        [
          'budgets',
          {
            id,
            ...stamps,
            status: 'approved',
            account: 'a',
            from_fiscal_year: 'y',
            to_fiscal_year: 'y',
          },
        ],
      ],
    ],
    [
      'MANDATORY_DIMENSIONS',
      [
        [
          'accounting_dimensions',
          {
            id,
            ...stamps,
            name: `Chiều ${mark}`,
            document_type: 'project',
            active: true,
          },
        ],
        [
          'accounting_dimension_defaults',
          { id: randomUUID(), document_id: id, mandatory_for_pl: true },
        ],
      ],
    ],
  ];
  for (const [code, rows] of cases) {
    for (const [table, row] of rows) await knex(table).insert(row);
    const view = await state(w.admin);
    expect(
      view.items.find((i) => i.key === 'accounting')!.blockers,
    ).toMatchObject([{ code, count: 1 }]);
    const refused = await save(w.admin, { disabled: ['accounting'] });
    expect([code, refused.status, refused.body.error?.reason]).toEqual([
      code,
      409,
      'FEATURE_BLOCKED',
    ]);
    for (const [table, row] of [...rows].reverse())
      await knex(table).where({ id: row.id }).delete();
  }
  expect(await disabled(w.admin)).toEqual([]);
});

test('notices about a part switched off leave the list, the unread number and the search, and come back unread', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const connection = connectionOf(app);
  const knex = await connection.client<any>();
  const userId = String(
    (
      await knex('user')
        .where({ username: DEFAULT_ADMIN_CREDENTIALS.username })
        .first('id')
    ).id,
  );
  await knex('notification_in_app_items').where({ user_id: userId }).delete();
  const now = Date.now();
  const task = async (type: string) => {
    const id = randomUUID();
    await connection.query
      .insertInto('excelTasks')
      .values({
        id,
        kind: 'export',
        seq: Math.floor(Math.random() * 1e9),
        typeKey: type,
        status: 'done',
        processed: 0,
        userId,
        createdAt: new Date(),
      })
      .execute();
    return id;
  };
  const run = (type: string) =>
    `/inbox?kind=approval&approvalItem=${encodeURIComponent(`run:${type}:r:1`)}`;
  const gone = [
    '/records/journalEntry/x?comment=1',
    '/accounting/journal-entries/x',
    `/excel/tasks/${await task('account')}`,
    `/excel/tasks/${await task('@report')}`,
    '/settings/notifications/types/erp2.accounting.dunning',
    run('journalEntry'),
  ];
  const kept = [
    '/records/stockEntry/x',
    // Mua hàng works without Kế toán: its notices stay.
    '/records/purchaseInvoice/x',
    '/purchasing/invoices/x',
    // Bán hàng works without Kế toán too.
    '/records/salesInvoice/x?comment=1',
    run('salesInvoice'),
    `/excel/tasks/${await task('item')}`,
    '/me/api-keys',
    run('stockEntry'),
  ];
  // Enough closed ones first that one page of the store holds nothing else.
  const paths = [
    ...kept,
    ...Array.from({ length: 130 }, () => gone[0]),
    ...gone,
  ];
  for (const [index, path] of paths.entries())
    await connection.query
      .insertInto('notificationInAppItems')
      .values({
        id: randomUUID(),
        deliveryId: randomUUID(),
        notificationId: randomUUID(),
        userId,
        title: `Tin ${mark}`,
        body: path,
        target: { type: 'route', path },
        readAt: null,
        createdAt: new Date(now - 1_000_000 + index * 1000),
        updatedAt: new Date(now),
      })
      .execute();
  const list = async (size = 20) =>
    (
      (await call(w.admin, `/notificationInApp/messages?pageSize=${size}`)).body
        .data as unknown as { body: string }[]
    ).map((row) => row.body);
  const unread = async () =>
    (
      (await call(w.admin, '/notificationInApp/messages/unreadCount')).body
        .data as unknown as { count: number }
    ).count;
  const search = async () =>
    (
      (await call(w.admin, `/inbox/search?q=${encodeURIComponent(mark)}`)).body
        .data as unknown as { total: number }
    ).total;
  expect([await unread(), await search()]).toEqual([
    paths.length,
    paths.length,
  ]);

  expect((await save(w.admin, { disabled: ['accounting'] })).status).toBe(200);
  expect(await list()).toEqual([...kept].reverse());
  // A page is cut where asked, with the rest on the next.
  const page = await call(w.admin, '/notificationInApp/messages?pageSize=3');
  const token = (page.body as unknown as { meta: { nextPageToken?: string } })
    .meta.nextPageToken;
  expect(token).toBeTruthy();
  const next = await call(
    w.admin,
    `/notificationInApp/messages?pageSize=3&pageToken=${encodeURIComponent(token!)}`,
  );
  expect(next.body.data).toMatchObject(
    [...kept]
      .reverse()
      .slice(3, 6)
      .map((body) => ({ body })),
  );
  // Mua hàng off takes its own notices away as well.
  expect((await save(w.admin, { disabled: ['purchasing'] })).status).toBe(200);
  expect(await list(100)).not.toContain('/purchasing/invoices/x');
  expect((await save(w.admin, { disabled: ['accounting'] })).status).toBe(200);
  expect([await unread(), await search()]).toEqual([kept.length, kept.length]);
  const all = await call(
    w.admin,
    '/notificationInApp/messages/markAllRead',
    send({}),
  );
  expect(all.status).toBe(200);
  expect(await unread()).toBe(0);

  await allOn(w.admin);
  expect(await unread()).toBe(paths.length - kept.length);
  expect(await list(100)).toHaveLength(100);
});

test('item group: needs a default group, which the same save may set', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await connectionOf(app)
    .query.updateTable('stockSettings')
    .set({ itemGroup: null })
    .where('id', '=', 'main')
    .execute();
  const refused = await save(w.admin, { disabled: ['itemGroup'] });
  expect([refused.status, refused.body.error?.reason]).toEqual([
    409,
    'FEATURE_BLOCKED',
  ]);
  expect(
    (await save(w.admin, { disabled: ['itemGroup'], itemGroupDefault: 'none' }))
      .status,
  ).toBe(400);
  const preview = await call(w.admin, '/features/settings/itemGroup');
  expect(preview.status).toBe(200);
  expect(
    (preview.body.data as unknown as { groups: number }).groups,
  ).toBeGreaterThan(0);
  const saved = await save(w.admin, {
    disabled: ['itemGroup'],
    itemGroupDefault: w.itemGroup,
  });
  expect(saved.status).toBe(200);
  const kept = await connectionOf(app)
    .query.selectFrom('stockSettings')
    .select(['itemGroup'])
    .where('id', '=', 'main')
    .executeTakeFirst<{ itemGroup: string }>();
  expect(kept?.itemGroup).toBe(w.itemGroup);
  // Kept underneath, not shown while Nhóm hàng is off.
  const settings = await call(w.admin, '/settings/stock');
  expect(settings.body.data).not.toHaveProperty('itemGroup');
  expect((await call(w.admin, '/documents/itemGroup/records')).status).toBe(
    404,
  );
  await allOn(w.admin);
});

test('a second process sees the toggle, and the project ceiling closes from the configuration', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const base = `http://localhost${testApp.publicBasePath.replace(/\/$/u, '')}/api`;
  const env = (extra: Record<string, string>) => ({
    viteDevUrl: false as const,
    configPath: testApp.config.path,
    env: {
      APP_STORAGE_DIR: path.join(
        testApp.config.directory,
        `storage-${randomUUID().slice(0, 6)}`,
      ),
      SNOWFLAKE_WORKER_ID: '1',
      ...extra,
    },
  });
  const signInOn = async (server: {
    fetch: (r: Request) => Promise<Response> | Response;
  }) => {
    const response = await server.fetch(
      new Request(`${base}/auth/sign-in/username`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'http://localhost',
        },
        body: JSON.stringify(DEFAULT_ADMIN_CREDENTIALS),
      }),
    );
    expect(response.status).toBe(200);
    const cookie = response.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ');
    return async (url: string) =>
      server.fetch(new Request(`${base}${url}`, { headers: { cookie } }));
  };

  const peer = await createStandaloneServer(env({}));
  try {
    const onPeer = await signInOn(peer);
    expect((await onPeer('/documents/customer/records')).status).toBe(200);
    expect((await save(w.admin, { disabled: ['sales'] })).status).toBe(200);
    expect((await onPeer('/documents/customer/records')).status).toBe(404);
    await allOn(w.admin);
    expect((await onPeer('/documents/customer/records')).status).toBe(200);
  } finally {
    await peer.close();
  }

  const capped = await createStandaloneServer(
    env({ FEATURES_DISABLED: 'accounting' }),
  );
  try {
    const onCapped = await signInOn(capped);
    expect((await onCapped('/accounting/settings')).status).toBe(404);
    expect((await onCapped('/documents/journalEntry/records')).status).toBe(
      404,
    );
    const view = (await (await onCapped('/features/settings')).json()) as {
      data: {
        items: { key: string; lockedByCeiling: boolean; offBecause: string }[];
      };
    };
    expect(view.data.items.find((i) => i.key === 'accounting')).toMatchObject({
      lockedByCeiling: true,
      offBecause: 'ceiling',
    });
    // Bán hàng no longer needs Kế toán: it stays on under the ceiling.
    expect(view.data.items.find((i) => i.key === 'sales')).toMatchObject({
      lockedByCeiling: false,
      offBecause: null,
    });
  } finally {
    await capped.close();
  }

  await expect(
    createStandaloneServer(env({ FEATURES_DISABLED: 'accountng' })),
  ).rejects.toThrow(/accountng/u);
});

test('foreign currencies off: currency fields and paths close, and foreign books block it', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const off = () => save(w.admin, { disabled: ['foreignCurrency'] });
  expect((await off()).status).toBe(200);
  const shown = (await call(w.member, '/features')).body.data as unknown as {
    hiddenFields: Record<string, { fields: string[] }>;
  };
  expect(shown.hiddenFields.purchaseOrder?.fields).toContain('currency');
  expect(shown.hiddenFields.customer?.fields).toContain('defaultCurrency');
  expect(
    (await call(w.admin, '/accounting/reports/foreignBooks?kind=party')).status,
  ).toBe(404);
  expect(
    (await call(w.admin, '/documents/currencyExchange/records')).status,
  ).toBe(404);
  // The currency list stays readable (every amount asks for the company's own) and is not written.
  expect((await call(w.admin, '/documents/currency/records')).status).toBe(200);
  expect(
    (
      await call(
        w.admin,
        '/documents/currency/records',
        send({ values: { name: 'XTS', currencyName: 'Test' } }),
      )
    ).body.error?.reason,
  ).toBe('FOREIGN_CURRENCY_OFF');

  await allOn(w.admin);
  const account = await connectionOf(app)
    .query.selectFrom('accounts')
    .select(['id'])
    .where('accountNumber', 'like', '112%')
    .where('isGroup', '=', false)
    .executeTakeFirstOrThrow<Row>();
  await connectionOf(app)
    .query.updateTable('accounts')
    .set({ accountCurrency: 'USD' })
    .where('id', '=', String(account.id))
    .execute();
  const view = await state(w.admin);
  expect(
    view.items
      .find((item) => item.key === 'foreignCurrency')!
      .blockers.map((blocker) => blocker.code),
  ).toEqual(['FOREIGN_ACCOUNTS']);
  expect((await off()).status).not.toBe(200);
  await connectionOf(app)
    .query.updateTable('accounts')
    .set({ accountCurrency: 'VND' })
    .where('id', '=', String(account.id))
    .execute();
});

test('a key that starts off is closed with no row, opens by `enabled`, and goes back', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const rows = async () =>
    (
      await connectionOf(app)
        .query.selectFrom('featureToggles')
        .selectAll()
        .execute<Row>()
    )[0];
  const item = async () =>
    (await state(w.admin)).items.find((one) => one.key === 'foreignCurrency')!;
  // No row at all: nothing is switched off, and what starts off is off.
  await connectionOf(app)
    .query.deleteFrom('featureToggles')
    .where('id', '=', 'main')
    .execute();
  expect(await disabled(w.member)).toEqual([...STARTS_OFF]);
  expect(await item()).toMatchObject({ enabled: false, offBecause: 'toggle' });
  expect(
    (await call(w.admin, '/accounting/reports/foreignBooks?kind=party')).status,
  ).toBe(404);

  // Switched on: it is in `enabled`, and in no list of what is off.
  expect((await save(w.admin, { disabled: [] })).status).toBe(200);
  expect(await disabled(w.member)).toEqual([]);
  expect(JSON.parse(String((await rows())!.enabled))).toEqual([
    ...STARTS_OFF,
  ]);
  expect(JSON.parse(String((await rows())!.disabled))).toEqual([]);

  // Another part switched off leaves it on: it is not one of the keys the screen sends as off.
  expect((await save(w.admin, { disabled: ['sales'] })).status).toBe(200);
  expect(await disabled(w.member)).toEqual(['sales', 'salesQuotes', 'salesOrdering', 'salesPos', 'salesTaxLocations']);
  expect(await item()).toMatchObject({ enabled: true });

  // Back off: out of `enabled`, and never written to `disabled`.
  expect(
    (await save(w.admin, { disabled: ['sales', 'foreignCurrency'] })).status,
  ).toBe(200);
  expect(await disabled(w.member)).toEqual(['sales', 'salesQuotes', 'salesOrdering', 'salesPos', 'salesTaxLocations', 'foreignCurrency']);
  expect(JSON.parse(String((await rows())!.enabled))).toEqual(
    STARTS_OFF.filter((key) => key !== 'foreignCurrency'),
  );
  expect(JSON.parse(String((await rows())!.disabled))).toEqual(['sales']);
  // Saving the same state again is not a change: the version stays.
  const version = (await state(w.admin)).version;
  expect(
    (await save(w.admin, { disabled: ['sales', 'foreignCurrency'] })).status,
  ).toBe(200);
  expect((await state(w.admin)).version).toBe(version);
  await allOn(w.admin);
});

test('starting off, with a made-up key: off without `enabled`, on with it, and what needs it follows', () => {
  const fake = 'madeUp' as never;
  const child = 'madeUpChild' as never;
  expect(storedOff(['stock'], [], [fake])).toEqual(['stock', fake]);
  expect(storedOff(['stock'], [fake], [fake])).toEqual(['stock']);
  // A key that does not start off is not closed by an empty `enabled`.
  expect(storedOff([], [], [])).toEqual([]);
  const features = [
    { key: fake, needs: [] as never[] },
    { key: child, needs: [fake] },
  ];
  expect(withRequirements(storedOff([], [], [fake]), features)).toEqual([
    fake,
    child,
  ]);
  expect(withRequirements(storedOff([], [fake], [fake]), features)).toEqual([]);
  // The real manifest: `blockers` still refuse switching it off again, so it opens only through `enabled`.
  expect(closedBy(storedOff([], [])).has('foreignCurrency')).toBe(true);
  expect(
    closedBy(storedOff([], ['foreignCurrency'])).has('foreignCurrency'),
  ).toBe(false);
});

test('the migration runs down and up', async ({ app, database }) => {
  const context = {
    builder: database.builder(),
    connection: connectionOf(app),
    query: connectionOf(app).query,
  } as unknown as MigrationContext;
  // The column of "mặc định tắt" goes first and comes last: the table is made again between.
  await enabledMigration.down(context);
  await migration.down(context);
  await migration.up(context);
  await enabledMigration.up(context);
  const rows = await connectionOf(app)
    .query.selectFrom('featureToggles')
    .selectAll()
    .execute<Row>();
  // Nothing is off by hand; a running installation keeps the key that starts off switched on, as it was.
  for (const row of rows) expect(JSON.parse(String(row.disabled))).toEqual([]);
});

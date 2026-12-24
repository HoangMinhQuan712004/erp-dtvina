// @vitest-environment node
import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import type { DatabaseManager } from '@nocobase/db';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  defineDocumentType,
  DocumentRegistry,
  documentRegistryToken,
  type DocumentFieldDefinition,
  type DocumentTypeDefinition,
} from '../../server/documents/registry.js';
import { createDocumentTable } from './documents-fixture.js';

/**
 * The Sales and Stock catalogs (docs/design/catalogs.md, "Server") on the real types: catalog and choice fields, `min`,
 * price lines, labels, picker options, filters, turning off and the refusal to delete a record something names.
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

/** A document naming items, so a catalog record in use by a document and by its lines is covered. */
const ORDER: DocumentTypeDefinition = {
  key: 'testOrder',
  collection: 'testOrders',
  kind: 'document',
  title: 'tests.docs.order',
  subsystem: 'test',
  fields: {
    title: { type: 'string', title: 'tests.fields.title' },
    mainItem: { type: 'catalog', catalog: 'item', title: 'tests.fields.item' },
  },
  lines: [
    {
      key: 'goods',
      collection: 'testOrderLines',
      title: 'tests.lines.goods',
      fields: {
        item: { type: 'catalog', catalog: 'item', title: 'tests.fields.item' },
        qty: { type: 'integer', title: 'tests.fields.qty', min: 1 },
      },
    },
  ],
};

interface World {
  admin: Session;
  /** Views, creates and updates items, and nothing else. */
  clerk: Session;
  /** No role at all. */
  nobody: Session;
}
let built: Promise<World> | undefined;
function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
  database: DatabaseManager,
) {
  built ??= (async () => {
    await createDocumentTable(database, ORDER);
    app.container.resolve(documentRegistryToken).add(defineDocumentType(ORDER));
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const authz = app.container.resolve(authorizationToken);
    await authz.permissionSets.create({
      key: 'itemClerk',
      grants: [
        {
          resource: { type: 'composite', id: 'doc.item' },
          actions: [
            ['view', 'erp.all'],
            ['create', null],
            ['update', 'erp.all'],
          ].map(([action, scope]) => ({
            action,
            policy: {
              type: 'composite',
              scopes: scope ? { records: scope } : {},
            },
          })),
        },
      ] as never,
    });
    const person = async (name: string, role?: string) => {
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
      const { data } = (await response.json()) as { data: { id: string } };
      if (role)
        await authz.permissionSets.assign({
          permissionSet: role,
          subject: { type: 'user', id: data.id },
        });
      return signIn(testApp, { username, password: PASSWORD });
    };
    // Writes price lists, which name items and units, with no right on either catalog.
    await authz.permissionSets.create({
      key: 'priceClerk',
      grants: [
        {
          resource: { type: 'composite', id: 'doc.priceList' },
          actions: [
            ['view', 'erp.all'],
            ['create', null],
          ].map(([action, scope]) => ({
            action,
            policy: {
              type: 'composite',
              scopes: scope ? { records: scope } : {},
            },
          })),
        },
      ] as never,
    });
    return {
      admin,
      priceClerk: await person('price', 'priceClerk'),
      clerk: await person('clerk', 'itemClerk'),
      nobody: await person('nobody'),
    };
  })();
  return built;
}

interface Reply {
  status: number;
  body: {
    data?: Record<string, unknown> & { id: string };
    meta?: { refs: Refs };
    error?: {
      reason: string;
      fieldViolations?: { field: string }[];
      metadata?: Record<string, unknown>;
    };
  };
}
interface Refs {
  catalogs: Record<
    string,
    Record<string, { code: string; name: string; active: boolean }>
  >;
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
const post = (
  session: Session,
  type: string,
  values: Record<string, unknown>,
  extra: Record<string, unknown> = {},
) =>
  call(
    session,
    `/documents/${type}/records`,
    // Stock Settings name items by Item Code (the ERPNext default): the code is typed and required.
    send({
      values,
      ...(type === 'item' && !('code' in extra)
        ? { code: `T-${randomUUID().slice(0, 12)}` }
        : {}),
      ...extra,
    }),
  );
async function create(
  session: Session,
  type: string,
  values: Record<string, unknown>,
  extra: Record<string, unknown> = {},
): Promise<string> {
  const reply = await post(session, type, values, extra);
  // The refusal shows in the failure.
  expect([reply.status, reply.body.error]).toEqual([201, undefined]);
  return reply.body.data!.id;
}
const patch = (
  session: Session,
  type: string,
  id: string,
  body: Record<string, unknown>,
) => call(session, `/documents/${type}/records/${id}`, send(body, 'PATCH'));
const read = (session: Session, type: string, id: string) =>
  call(session, `/documents/${type}/records/${id}`);
const remove = (session: Session, type: string, id: string) =>
  call(session, `/documents/${type}/records/${id}`, send(undefined, 'DELETE'));
const turn = (session: Session, type: string, id: string, active: boolean) =>
  call(
    session,
    `/documents/${type}/records/${id}/active`,
    send({ active }, 'PUT'),
  );
const list = async (
  session: Session,
  type: string,
  filter: unknown[],
): Promise<{ status: number; reason?: string; ids: string[]; refs?: Refs }> => {
  const response = await session.fetch(
    `/documents/${type}/records?filter=${encodeURIComponent(JSON.stringify(filter))}`,
  );
  const body = (await response.json()) as {
    data?: { items: { id: string }[]; refs: Refs };
    error?: { reason: string };
  };
  return {
    status: response.status,
    reason: body.error?.reason,
    ids: (body.data?.items ?? []).map((item) => item.id),
    refs: body.data?.refs,
  };
};
const refused = (reply: Reply, reason: string, field?: string) => {
  expect(reply).toMatchObject({ status: 400 });
  expect(reply.body.error?.reason).toBe(reason);
  if (field) expect(reply.body.error?.fieldViolations?.[0]?.field).toBe(field);
};

/** A unit of measure and an item group of their own, so tests do not share records. */
async function base(admin: Session) {
  const mark = randomUUID().slice(0, 6);
  return {
    mark,
    uom: await create(admin, 'uom', { name: `Cái ${mark}` }),
    itemGroup: await create(admin, 'itemGroup', { name: `Nhóm ${mark}` }),
  };
}

test('a declaration is refused when a field or a unique list does not hold together', () => {
  const declare = (
    field: Omit<DocumentFieldDefinition, 'title'>,
    unique?: string[],
  ) =>
    defineDocumentType({
      key: 'bad',
      collection: 'bad',
      kind: 'catalog',
      title: 't',
      subsystem: 'test',
      fields: { value: { title: 't', ...field } },
      ...(unique
        ? {
            lines: [
              {
                key: 'rows',
                collection: 'badRows',
                title: 't',
                fields: { a: { type: 'string', title: 't' } },
                unique,
              },
            ],
          }
        : {}),
    });
  expect(() => declare({ type: 'catalog' })).toThrow(/names its catalog/u);
  expect(() => declare({ type: 'string', catalog: 'uom' })).toThrow();
  expect(() => declare({ type: 'choice' })).toThrow(/options/u);
  expect(() =>
    declare({
      type: 'choice',
      options: [{ value: 'a', title: 't' }],
      default: 'b',
    }),
  ).toThrow(/default/u);
  expect(() => declare({ type: 'string', min: 0 })).toThrow(/min/u);
  expect(() => declare({ type: 'string', max: 1 })).toThrow(/max/u);
  expect(() => declare({ type: 'decimal', min: 5, max: 1 })).toThrow(/max/u);
  expect(() => declare({ type: 'decimal', min: 0, max: 100 })).not.toThrow();
  expect(() => declare({ type: 'boolean', default: 'false' as never })).toThrow(
    /true or false/u,
  );
  expect(() => declare({ type: 'boolean', default: false })).not.toThrow();
  expect(() => declare({ type: 'string', default: false })).toThrow(/default/u);
  expect(() => declare({ type: 'string' }, ['b'])).toThrow(/unique/u);
  // The named catalog is registered first and labels its records with a name.
  const registry = new DocumentRegistry();
  expect(() =>
    registry.add(declare({ type: 'catalog', catalog: 'uom' })),
  ).toThrow(/register it first/u);
  registry.add(
    defineDocumentType({
      key: 'uom',
      collection: 'uoms',
      kind: 'catalog',
      title: 't',
      subsystem: 'test',
      fields: {},
    }),
  );
  expect(() =>
    registry.add(declare({ type: 'catalog', catalog: 'uom' })),
  ).toThrow(/"name"/u);
});

test('the eight catalogs are registered under Stock and Sales, described for a form, granted to nobody', async ({
  app,
  testApp,
  database,
}) => {
  const { admin, nobody } = await world(app, testApp, database);
  const registry = app.container.resolve(documentRegistryToken);
  // This list follows every catalog of Stock and Sales: each session that adds one lists it here, in any order (the registry order
  // changes with the providers), so the check is "all of these are registered with this subsystem and tone", not an exact list.
  expect(
    registry
      .list()
      .filter((type) => ['stock', 'sales'].includes(type.subsystem))
      .map((type) => [type.key, type.subsystem, registry.toneOf(type)]),
  ).toEqual(expect.arrayContaining([
    ['uom', 'stock', 'teal'],
    ['itemGroup', 'stock', 'teal'],
    ['warehouse', 'stock', 'teal'],
    ['territory', 'sales', 'orange'],
    ['item', 'stock', 'teal'],
    ['priceList', 'sales', 'orange'],
    // After the price list: its default price list names it.
    ['customerGroup', 'sales', 'orange'],
    ['customer', 'sales', 'orange'],
    ['batch', 'stock', 'teal'],
    ['stockEntryType', 'stock', 'teal'],
    ['stockEntry', 'stock', 'teal'],
    ['stockReconciliation', 'stock', 'teal'],
    ['stockPeriodClosing', 'stock', 'teal'],
    // Added by later rounds (Bán hàng, Kho, quality inspection).
    ['taxIndustryGroup', 'sales', 'orange'],
    ['businessLocation', 'sales', 'orange'],
    ['quotation', 'sales', 'orange'],
    ['salesOrder', 'sales', 'orange'],
    ['deliveryNote', 'sales', 'orange'],
    ['qualityInspectionParameterGroup', 'stock', 'teal'],
    ['qualityInspectionParameter', 'stock', 'teal'],
    ['qualityInspectionTemplate', 'stock', 'teal'],
    ['qualityInspection', 'stock', 'teal'],
    ['itemAttribute', 'stock', 'teal'],
    ['serialNo', 'stock', 'teal'],
  ]));
  const item = (await call(admin, '/documents/item')).body.data as unknown as {
    fields: Record<string, unknown>[];
  };
  expect(item.fields.find((field) => field.name === 'uom')).toMatchObject({
    type: 'catalog',
    catalog: 'uom',
    required: true,
    filterable: true,
  });
  expect(item.fields.find((field) => field.name === 'itemType')).toMatchObject({
    type: 'choice',
    default: 'goods',
    options: [
      { value: 'goods', title: 'catalogs.options.itemType.goods' },
      { value: 'service', title: 'catalogs.options.itemType.service' },
    ],
  });
  expect((await call(admin, '/documents/priceList')).body.data).toMatchObject({
    lines: [
      {
        key: 'items',
        // MH0a: one price for an item and unit, checked by the price list's rules.
        fields: [
          { name: 'item', type: 'catalog', catalog: 'item', required: true },
          { name: 'uom', type: 'catalog', catalog: 'uom' },
          { name: 'price', type: 'decimal', min: 0, required: true },
        ],
      },
    ],
  });
  for (const type of ['uom', 'item', 'priceList', 'customer'])
    expect((await call(nobody, `/documents/${type}/records`)).status).toBe(403);
});

test('an item checks its choice, its required links and the state of what it names', async ({
  app,
  testApp,
  database,
}) => {
  const { admin } = await world(app, testApp, database);
  const { uom, itemGroup, mark } = await base(admin);
  const values = { name: `Bút ${mark}`, uom, itemGroup };
  const created = await post(admin, 'item', values);
  expect(created).toMatchObject({
    status: 201,
    body: {
      data: { itemType: 'goods', code: expect.stringMatching(/^T-/u) },
    },
  });
  const id = created.body.data!.id;
  refused(
    await post(admin, 'item', { ...values, itemType: 'raw' }),
    'INVALID_VALUE',
    'itemType',
  );
  refused(
    await post(admin, 'item', { name: 'x', uom }),
    'INVALID_VALUE',
    'itemGroup',
  );
  refused(
    await post(admin, 'item', { ...values, uom: randomUUID() }),
    'REF_NOT_FOUND',
    'uom',
  );
  // An id of another catalog is not a unit of measure.
  refused(
    await post(admin, 'item', { ...values, uom: itemGroup }),
    'REF_NOT_FOUND',
    'uom',
  );
  for (const emptied of [{ name: '' }, { uom: null }, { itemType: '' }])
    refused(
      await patch(admin, 'item', id, { values: emptied }),
      'INVALID_VALUE',
      Object.keys(emptied)[0],
    );

  expect((await turn(admin, 'uom', uom, false)).status).toBe(204);
  refused(await post(admin, 'item', values), 'REF_INACTIVE', 'uom');
  // The value already held stays while something else changes, also when sent again.
  expect(
    (await patch(admin, 'item', id, { values: { note: 'mới', uom } })).status,
  ).toBe(200);
  const other = await create(admin, 'uom', { name: `Hộp ${mark}` });
  await turn(admin, 'uom', other, false);
  refused(
    await patch(admin, 'item', id, { values: { uom: other } }),
    'REF_INACTIVE',
    'uom',
  );
});

test('a customer keeps its credit limit at zero or more, in its credit limit row', async ({
  app,
  testApp,
  database,
}) => {
  const { admin } = await world(app, testApp, database);
  const values = { name: 'An Phát', customerType: 'company' };
  const limit = (creditLimit: unknown) => ({
    lines: { creditLimits: [{ values: { creditLimit } }] },
  });
  refused(
    await post(admin, 'customer', values, limit(-1)),
    'INVALID_VALUE',
    'lines.creditLimits.0.creditLimit',
  );
  // The old columns are gone: `creditLimit` and `creditDays` are no fields of a customer any more.
  refused(
    await post(admin, 'customer', { ...values, creditDays: 3 }),
    'FIELD_NOT_ALLOWED',
    'creditDays',
  );
  refused(
    await post(admin, 'customer', { ...values, creditLimit: 3 }),
    'FIELD_NOT_ALLOWED',
    'creditLimit',
  );
  refused(
    await post(admin, 'customer', { name: 'x', customerType: 'other' }),
    'INVALID_VALUE',
    'customerType',
  );
  for (const creditLimit of [1.234, '12345678901234567', 2 ** 54, 1e-7])
    refused(
      await post(admin, 'customer', values, limit(creditLimit)),
      'INVALID_VALUE',
      'lines.creditLimits.0.creditLimit',
    );
  expect(
    await post(admin, 'customer', values, limit('9999999999999999.99')),
  ).toMatchObject({ status: 201 });
  // Left out, the type is a company; a partnership is a type too.
  expect(await post(admin, 'customer', { name: 'y' })).toMatchObject({
    status: 201,
    body: { data: { customerType: 'company' } },
  });
  expect(
    await post(admin, 'customer', {
      name: 'Cửa hàng hợp danh',
      customerType: 'partnership',
    }),
  ).toMatchObject({ status: 201 });
  await create(admin, 'customer', values, limit(0));
});

test('the fields of the second round are stored, bounded and checked like the older ones', async ({
  app,
  testApp,
  database,
}) => {
  const { admin } = await world(app, testApp, database);
  const { uom, itemGroup, mark } = await base(admin);

  // A unit counts whole things only when it says so; left out, it does not.
  const piece = await create(admin, 'uom', { name: `Cái 2 ${mark}` });
  expect((await read(admin, 'uom', piece)).body.data).toMatchObject({
    wholeNumber: false,
  });
  await patch(admin, 'uom', piece, { values: { wholeNumber: true } });
  expect((await read(admin, 'uom', piece)).body.data).toMatchObject({
    wholeNumber: true,
  });
  refused(
    await post(admin, 'uom', { name: 'x', wholeNumber: 'yes' }),
    'INVALID_VALUE',
    'wholeNumber',
  );

  // An item: a standard price, a default warehouse, a description. Its discount ceiling is gone (owner 2026-12-21).
  const warehouse = await create(admin, 'warehouse', { name: `Kho ${mark}` });
  const values = { name: `Bút ${mark}`, uom, itemGroup };
  const created = await post(admin, 'item', {
    ...values,
    standardPrice: '1500000.50',
    defaultWarehouse: warehouse,
    description: 'Bút bi\nmực xanh',
  });
  expect(created).toMatchObject({ status: 201 });
  const id = created.body.data!.id;
  expect((await read(admin, 'item', id)).body.data).toMatchObject({
    defaultWarehouse: warehouse,
    description: 'Bút bi\nmực xanh',
  });
  refused(
    await post(admin, 'item', { ...values, standardPrice: -1 }),
    'INVALID_VALUE',
    'standardPrice',
  );
  refused(
    await post(admin, 'item', { ...values, standardPrice: 1.234 }),
    'INVALID_VALUE',
    'standardPrice',
  );
  // The default warehouse is a warehouse in use, like every link.
  refused(
    await post(admin, 'item', { ...values, defaultWarehouse: itemGroup }),
    'REF_NOT_FOUND',
    'defaultWarehouse',
  );
  await turn(admin, 'warehouse', warehouse, false);
  refused(
    await post(admin, 'item', { ...values, defaultWarehouse: warehouse }),
    'REF_INACTIVE',
    'defaultWarehouse',
  );
  // The one the item already holds may stay while something else changes.
  expect(
    (await patch(admin, 'item', id, { values: { description: 'mới' } })).status,
  ).toBe(200);
  expect((await remove(admin, 'warehouse', warehouse)).status).toBe(409);

  // A customer and a customer group name a price list; a customer may be put on hold with a reason.
  const priceList = await create(admin, 'priceList', { name: `BG ${mark}` });
  const group = await create(admin, 'customerGroup', {
    name: `Đại lý ${mark}`,
    defaultPriceList: priceList,
  });
  expect((await read(admin, 'customerGroup', group)).body.data).toMatchObject({
    defaultPriceList: priceList,
  });
  const customer = await post(admin, 'customer', {
    name: `Khách ${mark}`,
    defaultPriceList: priceList,
    onHold: true,
    holdReason: 'Nợ quá hạn',
  });
  expect(customer).toMatchObject({
    status: 201,
    body: { data: { onHold: true, holdReason: 'Nợ quá hạn' } },
  });
  expect(await post(admin, 'customer', { name: 'Không khoá' })).toMatchObject({
    status: 201,
    body: { data: { onHold: false } },
  });
  refused(
    await post(admin, 'customer', { name: 'x', onHold: 'true' }),
    'INVALID_VALUE',
    'onHold',
  );
  refused(
    await post(admin, 'customer', { name: 'x', holdReason: 'a'.repeat(256) }),
    'INVALID_VALUE',
    'holdReason',
  );
  refused(
    await post(admin, 'customer', { name: 'x', defaultPriceList: uom }),
    'REF_NOT_FOUND',
    'defaultPriceList',
  );
  // A price list something names is not deleted; it says which fields name it.
  const used = await remove(admin, 'priceList', priceList);
  expect(used.status).toBe(409);
  expect(used.body.error?.metadata).toMatchObject({
    usages: expect.arrayContaining([
      expect.objectContaining({
        type: 'customerGroup',
        field: 'defaultPriceList',
      }),
      expect.objectContaining({ type: 'customer', field: 'defaultPriceList' }),
    ]),
  });
  await turn(admin, 'priceList', priceList, false);
  refused(
    await post(admin, 'customer', { name: 'y', defaultPriceList: priceList }),
    'REF_INACTIVE',
    'defaultPriceList',
  );
  refused(
    await post(admin, 'customerGroup', {
      name: 'z',
      defaultPriceList: priceList,
    }),
    'REF_INACTIVE',
    'defaultPriceList',
  );
  // The new fields reach a form through the type's description.
  const described = (await call(admin, '/documents/item')).body
    .data as unknown as { fields: Record<string, unknown>[] };
  expect(
    described.fields.find((field) => field.name === 'standardPrice'),
  ).toMatchObject({ type: 'decimal', min: 0 });
  expect(
    described.fields.find((field) => field.name === 'maxDiscount'),
  ).toBeUndefined();
  const customerType = (await call(admin, '/documents/customer')).body
    .data as unknown as { fields: Record<string, unknown>[] };
  expect(
    customerType.fields.find((field) => field.name === 'onHold'),
  ).toMatchObject({ type: 'boolean', default: 'false' });
});

test('labels and picker options reach a person who may not view the named catalog', async ({
  app,
  testApp,
  database,
}) => {
  const { admin, clerk, priceClerk, nobody } = await world(
    app,
    testApp,
    database,
  );
  const { uom, itemGroup, mark } = await base(admin);
  const off = await create(admin, 'uom', { name: `Thùng ${mark}` });
  await turn(admin, 'uom', off, false);
  const id = await create(clerk, 'item', {
    name: `Giấy ${mark}`,
    uom,
    itemGroup,
  });
  const one = await read(clerk, 'item', id);
  expect(one.body.meta?.refs.catalogs.uom?.[uom]).toEqual({
    // A unit is named by its name (`autoname: field:uom_name`), so its code is the name.
    code: `Cái ${mark}`,
    name: `Cái ${mark}`,
    active: true,
  });
  const page = await list(clerk, 'item', [
    { field: 'uom', op: 'eq', value: uom },
  ]);
  expect(page.ids).toEqual([id]);
  expect(page.refs?.catalogs.itemGroup?.[itemGroup]?.name).toBe(`Nhóm ${mark}`);
  expect(
    (await call(clerk, `/documents/item/records/${id}/page`)).body.data,
  ).toMatchObject({
    refs: { catalogs: { uom: { [uom]: { name: `Cái ${mark}` } } } },
  });
  // Units, warehouses and items (and no other catalog) list their names to whoever writes a document naming them, so
  // the form's pickers work without the right on the catalog (owner, 2026-12-23).
  const warehouse = await create(admin, 'warehouse', {
    name: `Kho ${mark}`,
    phoneNo: '0909123456',
    addressLine1: `Đường ${mark}`,
  });
  await create(admin, 'item', {
    name: `Mực in ${randomUUID().slice(0, 6)}`,
    uom,
    itemGroup,
    standardPrice: '12345',
  });
  const rowsOf = async (session: Session, path: string) => {
    const answer = await call(session, path);
    expect(answer.status, path).toBe(200);
    return (answer.body.data as { items: Record<string, unknown>[] }).items;
  };
  // 1 and 2: id, code, name (an item also its picture): no price, stock, cost, phone or address.
  for (const [session, type, keys] of [
    [clerk, 'uom', ['code', 'id', 'name']],
    [clerk, 'warehouse', ['code', 'id', 'name']],
    [priceClerk, 'item', ['code', 'id', 'imageFileId', 'name']],
  ] as const) {
    const rows = await rowsOf(session, `/documents/${type}/records`);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows)
      expect(Object.keys(row).sort(), type).toEqual(keys);
  }
  // 3: the record itself stays closed.
  for (const [session, type, id] of [
    [clerk, 'uom', uom],
    [clerk, 'warehouse', warehouse],
  ] as const) {
    expect((await read(session, type, id)).status).toBe(404);
    expect(
      (await call(session, `/documents/${type}/records/${id}/page`)).status,
    ).not.toBe(200);
  }
  // 4: who writes no document naming the catalog, and a catalog outside the three.
  for (const type of ['uom', 'warehouse', 'item'])
    expect((await call(nobody, `/documents/${type}/records`)).status).toBe(403);
  for (const type of ['customer', 'supplier'])
    expect((await call(clerk, `/documents/${type}/records`)).status).toBe(403);
  // 5: no other column can be asked about, by filter, sort or search.
  for (const [type, column, value] of [
    ['warehouse', 'phoneNo', '0909123456'],
    ['item', 'standardPrice', '12345'],
  ] as const) {
    const session = type === 'item' ? priceClerk : clerk;
    const filter = encodeURIComponent(
      JSON.stringify([{ field: column, op: 'eq', value }]),
    );
    for (const query of [
      `filter=${filter}`,
      `sort=${column}`,
      `sort=-${column}`,
    ])
      expect(
        (await call(session, `/documents/${type}/records?${query}`)).status,
        query,
      ).toBe(400);
    expect(
      await rowsOf(session, `/documents/${type}/records?q=${value}`),
    ).toEqual([]);
  }

  const options = async (session: Session, query: string) =>
    call(session, `/documents/item/options/uom${query}`);
  const found = await options(clerk, `?search=${mark}`);
  expect(found.body.data).toEqual([
    expect.objectContaining({ id: uom, name: `Cái ${mark}`, active: true }),
  ]);
  // Accents and case do not matter, as on the catalog's own list.
  expect((await options(clerk, `?search=cai+${mark}`)).body.data).toHaveLength(
    1,
  );
  expect((await options(clerk, `?ids=${off}`)).body.data).toEqual([
    expect.objectContaining({ id: off, active: false }),
  ]);
  expect((await options(nobody, '')).status).toBe(403);
  expect((await testApp.request('/documents/item/options/uom')).status).toBe(
    401,
  );
  expect(
    (
      await call(
        admin,
        `/documents/priceList/options/items.item?search=${mark}`,
      )
    ).body.data,
  ).toEqual([expect.objectContaining({ id })]);
  refused(
    await call(clerk, '/documents/item/options/name'),
    'FIELD_NOT_ALLOWED',
  );
});

test('catalog and choice fields filter by choosing, not by text', async ({
  app,
  testApp,
  database,
}) => {
  const { admin } = await world(app, testApp, database);
  const first = await base(admin);
  const second = await base(admin);
  const goods = await create(admin, 'item', {
    name: 'Hàng',
    uom: first.uom,
    itemGroup: first.itemGroup,
  });
  const service = await create(admin, 'item', {
    name: 'Dịch vụ',
    itemType: 'service',
    uom: second.uom,
    itemGroup: first.itemGroup,
  });
  const group = { field: 'itemGroup', op: 'eq', value: first.itemGroup };
  const ids = async (condition: Record<string, unknown>) =>
    (await list(admin, 'item', [group, condition])).ids.sort();
  expect(
    await ids({ field: 'uom', op: 'in', value: [first.uom, second.uom] }),
  ).toEqual([goods, service].sort());
  expect(await ids({ field: 'uom', op: 'notIn', value: [first.uom] })).toEqual([
    service,
  ]);
  expect(await ids({ field: 'itemType', op: 'eq', value: 'service' })).toEqual([
    service,
  ]);
  for (const field of ['uom', 'itemType']) {
    const reply = await list(admin, 'item', [
      { field, op: 'contains', value: 'a' },
    ]);
    expect(reply).toMatchObject({ status: 400, reason: 'INVALID_VALUE' });
  }
});

test('a catalog column sorts by the code of the record it names', async ({
  app,
  testApp,
  database,
}) => {
  const { admin, clerk } = await world(app, testApp, database);
  const { itemGroup, mark } = await base(admin);
  // Names given against the order the records were made in, so neither ids nor creation order give this order; a unit's code is its name.
  const items: string[] = [];
  for (const code of ['C', 'A', 'B']) {
    const uom = await create(admin, 'uom', { name: `${code} ${mark}` });
    items.push(await create(admin, 'item', { name: code, uom, itemGroup }));
  }
  const [c, a, b] = items;
  const sorted = async (sort: string) => {
    const filter = JSON.stringify([
      { field: 'itemGroup', op: 'eq', value: itemGroup },
    ]);
    const reply = await call(
      clerk,
      `/documents/item/records?filter=${encodeURIComponent(filter)}&sort=${sort}&count=true`,
    );
    expect(reply.status).toBe(200);
    return (
      reply.body.data as unknown as { items: { id: string }[] }
    ).items.map((row) => row.id);
  };
  expect(await sorted('uom')).toEqual([a, b, c]);
  expect(await sorted('-uom')).toEqual([c, b, a]);
  // The picker lists by code (the name of a unit), and the record whose code starts with the search comes first.
  const picked = async (search: string) =>
    (
      (await call(clerk, `/documents/item/options/uom?search=${search}`)).body
        .data as unknown as { code: string }[]
    ).map((row) => row.code);
  // The unit `base` made is `Cái …`, after the others.
  expect(await picked(mark)).toEqual([
    `A ${mark}`,
    `B ${mark}`,
    `C ${mark}`,
    `Cái ${mark}`,
  ]);
  await create(admin, 'uom', { name: `0 B ${mark}` });
  expect((await picked(`B ${mark}`))[0]).toBe(`B ${mark}`);

  // A record that names nothing stays on the list.
  const territory = await create(admin, 'territory', { name: `Bắc ${mark}` });
  const customers = [
    await create(admin, 'customer', {
      name: `Có ${mark}`,
      customerType: 'company',
      territory,
    }),
    await create(admin, 'customer', {
      name: `Không ${mark}`,
      customerType: 'company',
    }),
  ];
  const reply = await call(
    admin,
    `/documents/customer/records?q=${mark}&sort=territory&count=true`,
  );
  expect(
    (reply.body.data as unknown as { items: { id: string }[] }).items
      .map((row) => row.id)
      .sort(),
  ).toEqual([...customers].sort());
});

test('a price list keeps its lines: one price per item, none below zero', async ({
  app,
  testApp,
  database,
}) => {
  const { admin } = await world(app, testApp, database);
  const { uom, itemGroup, mark } = await base(admin);
  const item = async (name: string) =>
    create(admin, 'item', { name: `${name} ${mark}`, uom, itemGroup });
  const a = await item('A');
  const b = await item('B');
  const c = await item('C');
  const lines = (...rows: Record<string, unknown>[]) => ({
    lines: { items: rows.map((values) => ({ values })) },
  });
  const make = (extra: Record<string, unknown>) =>
    post(admin, 'priceList', { name: `Giá ${mark}` }, extra);
  refused(
    await make(lines({ item: a, price: 1 }, { item: a, price: 2 })),
    'DUPLICATE_LINE',
    'lines.items.1.item',
  );
  refused(
    await make(lines({ item: a, price: -1 })),
    'INVALID_VALUE',
    'lines.items.0.price',
  );
  refused(
    await make(lines({ item: a })),
    'INVALID_VALUE',
    'lines.items.0.price',
  );
  refused(
    await make(lines({ price: 1 })),
    'INVALID_VALUE',
    'lines.items.0.item',
  );
  refused(
    await make(lines({ item: uom, price: 1 })),
    'REF_NOT_FOUND',
    'lines.items.0.item',
  );
  refused(
    await make({
      lines: {
        items: [
          {
            values: { item: a, price: 1 },
            source: { type: 'item', id: a, lineId: a },
          },
        ],
      },
    }),
    'LINE_NOT_ALLOWED',
  );
  const created = await make(
    lines({ item: a, price: 1000 }, { item: b, price: 0 }),
  );
  expect(created).toMatchObject({ status: 201 });
  const id = created.body.data!.id;
  const one = await read(admin, 'priceList', id);
  const prices = () =>
    read(admin, 'priceList', id).then((reply) =>
      (
        reply.body.data!.lines as {
          items: { item: string; price: number }[];
        }
      ).items.map((row) => [row.item, Number(row.price)]),
    );
  expect(await prices()).toEqual([
    [a, 1000],
    [b, 0],
  ]);
  expect(one.body.meta?.refs.catalogs.item?.[b]?.name).toBe(`B ${mark}`);
  expect(
    (
      await list(admin, 'priceList', [
        { field: 'items.item', op: 'eq', value: b },
      ])
    ).ids,
  ).toEqual([id]);

  await turn(admin, 'item', a, false);
  await turn(admin, 'item', c, false);
  // A line already naming a turned-off item stays; a new one is refused.
  expect(
    (
      await patch(
        admin,
        'priceList',
        id,
        lines({ item: b, price: 5 }, { item: a, price: 900 }),
      )
    ).status,
  ).toBe(200);
  refused(
    await patch(
      admin,
      'priceList',
      id,
      lines({ item: a, price: 900 }, { item: c, price: 1 }),
    ),
    'REF_INACTIVE',
    'lines.items.1.item',
  );
  // A refused edit changed nothing.
  expect(await prices()).toEqual([
    [b, 5],
    [a, 900],
  ]);
  // A copy names its items anew, so a turned-off one stops it.
  refused(
    await call(
      admin,
      `/documents/priceList/records/${id}/duplicate`,
      send(undefined),
    ),
    'REF_INACTIVE',
  );
  await turn(admin, 'item', a, true);
  const copy = await call(
    admin,
    `/documents/priceList/records/${id}/duplicate`,
    send(undefined),
  );
  expect(copy.status).toBe(201);
  expect((copy.body.data!.lines as { items: unknown[] }).items).toHaveLength(2);
});

test('a record something names is not deleted, and says where', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, clerk } = await world(app, testApp, database);
  const { uom, itemGroup } = await base(admin);
  const item = await create(admin, 'item', { name: 'Ghim', uom, itemGroup });
  const priceList = await create(
    admin,
    'priceList',
    { name: 'Bán lẻ' },
    { lines: { items: [{ values: { item, price: 1 } }] } },
  );
  const order = await create(
    admin,
    'testOrder',
    { title: 'Đơn', mainItem: item },
    { lines: { goods: [{ values: { item, qty: 2 } }] } },
  );
  expect(
    (await read(admin, 'testOrder', order)).body.meta?.refs.catalogs.item?.[
      item
    ]?.name,
  ).toBe('Ghim');

  const used = await remove(admin, 'uom', uom);
  expect(used.status).toBe(409);
  expect(used.body.error).toMatchObject({
    reason: 'RECORD_IN_USE',
    metadata: {
      // MH0a: a price line names the unit its price is for.
      count: 2,
      capped: false,
      usages: [
        { type: 'item', field: 'uom', line: null, count: 1 },
        { type: 'priceList', field: 'uom', line: 'items', count: 1 },
      ],
    },
  });
  const named = await remove(admin, 'item', item);
  expect(named.status).toBe(409);
  expect(named.body.error?.metadata).toMatchObject({
    count: 3,
    usages: expect.arrayContaining([
      expect.objectContaining({ type: 'priceList', line: 'items' }),
      expect.objectContaining({ type: 'testOrder', field: 'mainItem' }),
      expect.objectContaining({ type: 'testOrder', line: 'goods' }),
    ]),
  });
  expect((await read(admin, 'item', item)).status).toBe(200);
  // Update is not delete.
  expect((await remove(clerk, 'item', item)).status).toBe(403);

  expect((await remove(admin, 'testOrder', order)).status).toBe(204);
  // Deleting the price list takes its lines, which then name nothing.
  expect((await remove(admin, 'priceList', priceList)).status).toBe(204);
  expect(
    await connection.query
      .selectFrom('priceListLines')
      .select(['id'])
      .where('documentId', '=', priceList)
      .execute(),
  ).toEqual([]);
  expect((await remove(admin, 'item', item)).status).toBe(204);
  expect((await read(admin, 'item', item)).status).toBe(404);
  expect((await remove(admin, 'uom', uom)).status).toBe(204);
});

test('turning a record off and on needs update, and is on the trail', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, clerk, nobody } = await world(app, testApp, database);
  const { uom, itemGroup } = await base(admin);
  const item = await create(admin, 'item', { name: 'Kẹp', uom, itemGroup });
  expect(
    (
      await testApp.request(
        `/documents/item/records/${item}/active`,
        send({ active: false }, 'PUT'),
      )
    ).status,
  ).toBe(401);
  expect((await turn(nobody, 'item', item, false)).status).toBe(404);
  expect((await turn(clerk, 'uom', uom, false)).status).toBe(404);
  expect((await turn(clerk, 'item', item, false)).status).toBe(204);
  expect((await turn(clerk, 'item', item, false)).status).toBe(204);
  expect((await read(admin, 'item', item)).body.data?.active).toBeFalsy();
  refused(
    await patch(admin, 'item', item, { values: { note: 'x' } }),
    'NOT_EDITABLE',
  );
  expect((await turn(clerk, 'item', item, true)).status).toBe(204);
  expect((await read(admin, 'item', item)).body.data?.active).toBeTruthy();
  const trail = await connection.query
    .selectFrom('auditEvents')
    .select(['action'])
    .where('objectId', '=', item)
    .where('action', '=', 'record.update')
    .execute();
  // Off and on; the repeat changed nothing.
  expect(trail).toHaveLength(2);
  const order = await create(admin, 'testOrder', { title: 'x' });
  refused(await turn(admin, 'testOrder', order, false), 'FIELD_NOT_ALLOWED');
});

test('an Excel file names catalog records by code', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin } = await world(app, testApp, database);
  const mark = randomUUID().slice(0, 6);
  // A unit and an item group are named by their name, so Excel names them by it too (the code is the name).
  await create(admin, 'uom', { name: `Mét ${mark}` });
  await create(admin, 'itemGroup', { name: `Vải ${mark}` });
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Data');
  const keys = ['code', 'name', 'itemGroup', 'uom', 'itemType'];
  sheet.addRow(keys);
  sheet.addRow([`I-${mark}`, 'Lụa', `Vải ${mark}`, `Mét ${mark}`, 'service']);
  sheet.addRow([`J-${mark}`, 'Dạ', `Vải ${mark}`, 'không-có']);
  const form = new FormData();
  form.append(
    'file',
    new Blob([new Uint8Array(await workbook.xlsx.writeBuffer())]),
    'items.xlsx',
  );
  form.append('locale', 'en-US');
  const uploaded = await admin.fetch('/excel/types/item/imports', {
    method: 'POST',
    headers: {
      origin: 'http://localhost',
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: form,
  });
  const task = (
    (await uploaded.json()) as {
      data: { id: string; counts: Record<string, number> };
    }
  ).data;
  expect(task.counts).toMatchObject({ created: 1, failed: 1 });
  expect(
    (await admin.fetch(`/excel/imports/${task.id}/confirm`, send({}))).status,
  ).toBe(202);
  await expect
    .poll(
      () =>
        connection.query
          .selectFrom('items')
          .select(['itemType'])
          .where('code', '=', `I-${mark}`)
          .executeTakeFirst(),
      { timeout: 30_000 },
    )
    .toMatchObject({ itemType: 'service' });
});

test('an Excel file sets the hold of a customer and names its default price list by code', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin } = await world(app, testApp, database);
  const mark = randomUUID().slice(0, 6);
  // A price list is named by its name, so Excel names it by it (the code is the name). A customer is not: its code comes from the numbering
  // page (owner, 2026-12-18; server/documents/naming.ts), so the rows are read back by name, never by a code the series may have issued.
  await create(admin, 'priceList', { name: `Sỉ ${mark}` });
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Data');
  sheet.addRow(['code', 'name', 'defaultPriceList', 'onHold', 'holdReason']);
  sheet.addRow([`C-${mark}`, `Minh ${mark}`, `Sỉ ${mark}`, 'yes', 'Nợ']);
  sheet.addRow([`D-${mark}`, `Lan ${mark}`, `Sỉ ${mark}`]);
  const form = new FormData();
  form.append(
    'file',
    new Blob([new Uint8Array(await workbook.xlsx.writeBuffer())]),
    'customers.xlsx',
  );
  form.append('locale', 'en-US');
  const uploaded = await admin.fetch('/excel/types/customer/imports', {
    method: 'POST',
    headers: {
      origin: 'http://localhost',
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: form,
  });
  const task = (
    (await uploaded.json()) as {
      data: { id: string; counts: Record<string, number> };
    }
  ).data;
  expect(task.counts).toMatchObject({ created: 2, failed: 0 });
  expect(
    (await admin.fetch(`/excel/imports/${task.id}/confirm`, send({}))).status,
  ).toBe(202);
  const stored = (name: string) =>
    connection.query
      .selectFrom('customers')
      .select(['onHold', 'holdReason', 'defaultPriceList'])
      .where('name', '=', name)
      .executeTakeFirst<{
        onHold: unknown;
        holdReason: string | null;
        defaultPriceList: string | null;
      }>();
  await expect
    .poll(async () => (await stored(`Minh ${mark}`))?.holdReason, {
      timeout: 30_000,
    })
    .toBe('Nợ');
  const held = await stored(`Minh ${mark}`);
  expect([true, 1]).toContain(held?.onHold);
  expect(held?.defaultPriceList).toEqual(expect.any(String));
  // A row that says nothing about the hold is not on hold.
  await expect
    .poll(async () => (await stored(`Lan ${mark}`))?.defaultPriceList, {
      timeout: 30_000,
    })
    .toEqual(expect.any(String));
  expect([false, 0]).toContain((await stored(`Lan ${mark}`))?.onHold);
});

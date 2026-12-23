// @vitest-environment node
import { randomUUID } from 'node:crypto';

import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { createAppTest } from '@nocobase/app-testing/server';
import { describe, expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import {
  applyLevels,
  deriveLevels,
  type SubsystemLevel,
} from '../../server/permissions/levels.js';
import type { StoredGrant } from '../../server/permissions/matrix.js';
import {
  ITEM_KEYS,
  SUBSYSTEM_ITEM_KEYS,
} from '../../server/permissions/role-items.js';
import { createStandaloneServer } from '../../server/standalone.js';

/** The role page: types set by themselves, the two sides of money, and the settings rows. */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const all = (level: SubsystemLevel['level']): SubsystemLevel => ({
  level,
  scope: level === 'none' ? null : 'erp.all',
});

const held = (grants: readonly StoredGrant[], type: string, id: string) =>
  (
    grants.find(
      (grant) => grant.resource.type === type && grant.resource.id === id,
    )?.actions ?? []
  ).map((item) => item.action);

const send = (body: unknown, method = 'POST') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});

interface Detail {
  revision: string;
  levels: {
    subsystems: Record<string, { level: string }>;
    types: Record<string, { actions: string[]; expected: string[] }>;
    items: Record<string, { level: string; levels: string[] }>;
  };
}

describe('role page', () => {
  test('one action taken from a level leaves the level, with that one type of its own', async ({
    app,
  }) => {
    const types = app.container.resolve(documentRegistryToken).list();
    const work = applyLevels(
      types,
      [],
      { subsystems: { stock: all('work') } },
      'r',
    );
    const grants = applyLevels(
      types,
      work,
      {
        types: {
          stockReconciliation: {
            actions: ['view', 'create', 'update', 'duplicate'],
          },
        },
      },
      'r',
    );
    const read = deriveLevels(types, grants);
    expect(read.subsystems.stock).toMatchObject({
      level: 'custom',
      base: 'work',
      differing: ['stockReconciliation'],
    });
    expect(read.types.stockReconciliation!.actions).not.toContain('submit');
    expect(read.types.stockReconciliation!.expected).toContain('submit');
    // Setting the level again puts the type back.
    const back = applyLevels(
      types,
      grants,
      { subsystems: { stock: all('work') } },
      'r',
    );
    expect(deriveLevels(types, back).subsystems.stock.level).toBe('work');
  });

  test('a role set type by type stays as it was when something else is saved; Mua hàng brings the identity numbers', async ({
    app,
  }) => {
    const types = app.container.resolve(documentRegistryToken).list();
    const odd = applyLevels(
      types,
      applyLevels(types, [], { subsystems: { stock: all('work') } }, 'r'),
      { types: { stockReconciliation: { actions: ['view', 'create'] } } },
      'r',
    );
    const elsewhere = applyLevels(
      types,
      odd,
      { subsystems: { sales: all('work') } },
      'r',
    );
    expect(deriveLevels(types, elsewhere).subsystems.stock.level).toBe(
      'custom',
    );
    expect(held(elsewhere, 'composite', 'doc.stockReconciliation')).toEqual(
      held(odd, 'composite', 'doc.stockReconciliation'),
    );
    const saved = applyLevels(
      types,
      [],
      { subsystems: { purchasing: all('view') } },
      'r',
    );
    expect(deriveLevels(types, saved).subsystems.purchasing.level).toBe('view');
    for (const id of ['doc.supplier', 'doc.purchaseInvoice'])
      expect(held(saved, 'composite', id)).toContain('group.identity.view');
    // A role granted before, without the group, is not rewritten by a save elsewhere.
    const before = saved.map((grant) => ({
      ...grant,
      actions: grant.actions.filter(
        (item) => !item.action.startsWith('group.identity.'),
      ),
    }));
    const after = applyLevels(
      types,
      before,
      { subsystems: { sales: all('work') } },
      'r',
    );
    expect(held(after, 'composite', 'doc.supplier')).not.toContain(
      'group.identity.view',
    );
    expect(deriveLevels(types, after).subsystems.purchasing.level).toBe('view');
  });

  test('a level brings printing, and assets its report', async ({ app }) => {
    const types = app.container.resolve(documentRegistryToken).list();
    const view = applyLevels(
      types,
      [],
      { subsystems: { assets: all('view') } },
      'r',
    );
    expect(held(view, 'settings', 'erp.print')).toEqual(['print']);
    expect(held(view, 'settings', 'assets.reports')).toEqual(['view']);
    const none = applyLevels(
      types,
      view,
      { subsystems: { assets: all('none') } },
      'r',
    );
    expect(held(none, 'settings', 'erp.print')).toEqual([]);
    expect(held(none, 'settings', 'assets.reports')).toEqual([]);
  });

  test('money: the two sides at different levels read back as they were set', async ({
    app,
  }) => {
    const types = app.container.resolve(documentRegistryToken).list();
    const money: SubsystemLevel = {
      level: 'manage',
      scope: 'erp.all',
      sides: ['collect', 'pay'],
      sideLevels: { collect: 'manage', pay: 'view' },
    };
    const grants = applyLevels(types, [], { subsystems: { money } }, 'r');
    const actions = held(grants, 'composite', 'doc.paymentEntry');
    expect(actions).toContain('collect');
    expect(actions).toContain('pay_view');
    expect(actions).not.toContain('pay');
    const read = deriveLevels(types, grants);
    expect(read.subsystems.money).toMatchObject({
      level: 'manage',
      sides: ['collect', 'pay'],
      sideLevels: { collect: 'manage', pay: 'view' },
      differing: [],
    });
    expect(read.types['paymentEntry:pay']!.actions).toEqual(['view']);
    // One side set by itself: the other stays.
    const edited = deriveLevels(
      types,
      applyLevels(
        types,
        grants,
        { types: { 'paymentEntry:pay': { actions: ['view', 'create'] } } },
        'r',
      ),
    );
    expect(edited.types['paymentEntry:pay']!.actions).toEqual([
      'view',
      'create',
    ]);
    expect(edited.types['paymentEntry:collect']!.actions).toEqual(
      read.types['paymentEntry:collect']!.actions,
    );
  });

  test('PUT levels: every settings row and a type are saved and read back; who may not', async ({
    app,
    testApp,
  }) => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const made = await admin.fetch(
      '/erp/permissions/roles',
      send({ key: 'page_role', title: 'Page' }),
    );
    expect(made.status).toBe(201);
    const url = '/erp/permissions/roles/page_role/levels';
    let detail = ((await made.json()) as { data: Detail }).data;
    const save = async (body: object) => {
      const reply = await admin.fetch(
        url,
        send({ expectedRevision: detail.revision, ...body }, 'PUT'),
      );
      const json = (await reply.json()) as { data: Detail; error?: unknown };
      expect({ status: reply.status, error: json.error }).toEqual({
        status: 200,
        error: undefined,
      });
      detail = json.data;
    };

    for (const level of ['view', 'edit', 'none'] as const) {
      await save({ subsystems: { sales: all('work') } });
      const open = Object.entries(detail.levels.items).filter(
        ([key]) => !(SUBSYSTEM_ITEM_KEYS as readonly string[]).includes(key),
      );
      expect(open.length).toBeGreaterThan(8);
      expect(ITEM_KEYS).toEqual(expect.arrayContaining(open.map(([k]) => k)));
      const items = Object.fromEntries(
        open.map(([key, item]) => [
          key,
          item.levels.includes(level) ? level : item.levels.at(-1),
        ]),
      );
      await save({ items });
      expect(
        Object.fromEntries(
          Object.keys(items).map((k) => [k, detail.levels.items[k]!.level]),
        ),
      ).toEqual(items);
      // The rows leave the levels as they were. "Danh mục chung" at "Sửa" writes the sales tax templates too, so Bán
      // hàng then says it has one type of its own.
      expect(detail.levels.subsystems.sales).toMatchObject(
        level === 'edit'
          ? {
              level: 'custom',
              base: 'work',
              differing: ['salesTaxesAndChargesTemplate'],
            }
          : { level: 'work' },
      );
    }

    // The rows under a subsystem, set one by one.
    for (const key of SUBSYSTEM_ITEM_KEYS) {
      const row = detail.levels.items[key];
      if (!row) continue;
      for (const level of [row.levels.at(-1)!, 'none']) {
        await save({ items: { [key]: level } });
        expect([key, detail.levels.items[key]!.level]).toEqual([key, level]);
      }
    }

    await save({
      types: { quotation: { actions: ['view', 'create', 'export'] } },
    });
    expect(detail.levels.types.quotation!.actions).toEqual([
      'view',
      'create',
      'export',
    ]);

    const bad = await admin.fetch(
      url,
      send(
        {
          expectedRevision: detail.revision,
          types: { quotation: { actions: ['create'] } },
        },
        'PUT',
      ),
    );
    expect(bad.status).toBe(400);
    const stale = await admin.fetch(
      url,
      send({ expectedRevision: 'x', items: { audit: 'view' } }, 'PUT'),
    );
    expect(stale.status).toBe(409);
    const anonymous = await testApp.fetch(
      new Request(
        `http://localhost${testApp.publicBasePath}/api${url}`,
        send({ expectedRevision: detail.revision }, 'PUT'),
      ),
    );
    expect(anonymous.status).toBe(401);

    // A manager of roles hands out what they hold and nothing more.
    const name = `rp${randomUUID().slice(0, 8)}`;
    const password = `Rp-${randomUUID()}`;
    const user = await admin.fetch(
      '/users',
      send({ name, username: name, email: `${name}@example.com`, password }),
    );
    const userId = ((await user.json()) as { data: { id: string } }).data.id;
    const plain = await signIn(testApp, { username: name, password });
    expect(
      (await plain.fetch(url, send({ expectedRevision: 'x' }, 'PUT'))).status,
    ).toBe(403);
    const authz = app.container.resolve(authorizationToken);
    await authz.permissionSets.create({
      key: 'role_keeper',
      grants: [
        {
          resource: { type: 'settings', id: 'authorization.permission-sets' },
          actions: [{ action: 'read' }, { action: 'update' }],
        },
        {
          resource: { type: 'settings', id: 'numbering.series' },
          actions: [{ action: 'read' }],
        },
      ],
    } as never);
    await authz.permissionSets.assign({
      permissionSet: 'role_keeper',
      subject: { type: 'user', id: userId },
    });
    const own = await plain.fetch(
      url,
      send(
        { expectedRevision: detail.revision, items: { numbering: 'view' } },
        'PUT',
      ),
    );
    expect(own.status).toBe(200);
    detail = ((await own.json()) as { data: Detail }).data;
    for (const body of [
      { items: { numbering: 'edit' } },
      { subsystems: { purchasing: all('view') } },
    ])
      expect(
        (
          await plain.fetch(
            url,
            send({ expectedRevision: detail.revision, ...body }, 'PUT'),
          )
        ).status,
      ).toBe(403);
  });

  test('PUT levels: who receives a module is saved with the levels, or nothing is', async ({
    app,
    testApp,
  }) => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const made = await admin.fetch(
      '/erp/permissions/roles',
      send({ key: 'driver', title: 'Driver' }),
    );
    let detail = ((await made.json()) as { data: Detail }).data;
    const name = `dr${randomUUID().slice(0, 8)}`;
    const user = await admin.fetch(
      '/users',
      send({
        name,
        username: name,
        email: `${name}@example.com`,
        password: `Dr-${randomUUID()}`,
      }),
    );
    const userId = ((await user.json()) as { data: { id: string } }).data.id;
    await app.container.resolve(authorizationToken).permissionSets.assign({
      permissionSet: 'driver',
      subject: { type: 'user', id: userId },
    });

    const delivery = async () => {
      const reply = await admin.fetch('/work/receivers?role=driver');
      const view = (await reply.json()) as {
        data: {
          modules: {
            type: string;
            version: number;
            receiver: null | {
              roleKey: string;
              mode: string;
              assignee: null | { id: string };
            };
          }[];
        };
      };
      return view.data.modules.find((item) => item.type === 'deliveryNote')!;
    };
    const save = (body: object) =>
      admin.fetch(
        '/erp/permissions/roles/driver/levels',
        send({ expectedRevision: detail.revision, ...body }, 'PUT'),
      );
    const on = async (mode: string, version: number, assigneeId?: string) => {
      const reply = await save({
        subsystems: { stock: all('work') },
        receivers: [
          {
            type: 'deliveryNote',
            on: true,
            version,
            mode,
            assigneeId: assigneeId ?? null,
          },
        ],
      });
      if (reply.status === 200)
        detail = ((await reply.json()) as { data: Detail }).data;
      return reply.status;
    };

    expect(await on('pool', 0)).toBe(200);
    expect((await delivery()).receiver).toMatchObject({
      roleKey: 'driver',
      mode: 'pool',
    });
    const { version } = await delivery();

    // Somebody else's version: refused, and the level sent with it is not written either.
    const stale = await save({
      subsystems: { stock: all('manage') },
      receivers: [
        { type: 'deliveryNote', on: true, version: 0, mode: 'dispatch' },
      ],
    });
    expect(stale.status).toBe(409);
    const read = await admin.fetch('/erp/permissions/roles/driver');
    const now = ((await read.json()) as { data: Detail }).data;
    expect(now.levels.subsystems.stock).toMatchObject({ level: 'work' });
    expect(now.revision).toBe(detail.revision);

    // One person: only somebody who holds the role.
    expect(await on('direct', version, 'nobody')).toBe(400);
    expect(await on('direct', version, userId)).toBe(200);
    expect((await delivery()).receiver).toMatchObject({
      mode: 'direct',
      assignee: { id: userId },
    });

    // A role that receives a module stays able to make its records.
    const lower = await save({ subsystems: { stock: all('view') } });
    expect(lower.status).toBe(400);
    expect((await delivery()).receiver?.mode).toBe('direct');
  });

  test('a row two tables share, Dừng/đóng, and Lập with Nhân bản are saved, read back and said in the trail', async ({
    app,
    testApp,
  }) => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const made = await admin.fetch(
      '/erp/permissions/roles',
      send({ key: 'shared_role', title: 'Shared' }),
    );
    expect(made.status).toBe(201);
    let detail = ((await made.json()) as { data: Detail }).data;
    const save = async (body: object) => {
      const reply = await admin.fetch(
        '/erp/permissions/roles/shared_role/levels',
        send({ expectedRevision: detail.revision, ...body }, 'PUT'),
      );
      expect(reply.status).toBe(200);
      detail = ((await reply.json()) as { data: Detail }).data;
    };
    await save({
      subsystems: {
        sales: all('view'),
        purchasing: all('view'),
        money: { ...all('view'), sides: ['collect', 'pay'] },
      },
    });

    // "Bảng giá" stands under Bán hàng and Mua hàng, "Hình thức thanh toán" under Thu tiền and Trả tiền: one type,
    // one set of rights, whichever table changed it.
    for (const type of ['priceList', 'modeOfPayment']) {
      await save({
        types: { [type]: { actions: ['view', 'create', 'update'] } },
      });
      expect([...detail.levels.types[type]!.actions].sort()).toEqual([
        'create',
        'update',
        'view',
      ]);
      await save({ types: { [type]: { actions: ['view'] } } });
      expect(detail.levels.types[type]!.actions).toEqual(['view']);
    }

    // Dừng/đóng is every stopping action the type has.
    const stopping = app.container
      .resolve(documentRegistryToken)
      .list()
      .find((type) => type.key === 'salesOrder')!
      .actions.map((action) => action.name)
      .filter((name) => ['pause', 'resume', 'close'].includes(name));
    expect(stopping.length).toBeGreaterThan(0);
    await save({ types: { salesOrder: { actions: ['view', ...stopping] } } });
    expect([...detail.levels.types.salesOrder!.actions].sort()).toEqual(
      ['view', ...stopping].sort(),
    );
    await save({ types: { salesOrder: { actions: ['view'] } } });
    expect(detail.levels.types.salesOrder!.actions).toEqual(['view']);

    // Lập gives Nhân bản with it, and both go together.
    await save({
      types: { quotation: { actions: ['view', 'create', 'duplicate'] } },
    });
    expect([...detail.levels.types.quotation!.actions].sort()).toEqual([
      'create',
      'duplicate',
      'view',
    ]);
    await save({ types: { quotation: { actions: ['view'] } } });
    expect(detail.levels.types.quotation!.actions).toEqual(['view']);

    // The trail says the level and whose records as the screen showed them.
    await save({
      subsystems: { sales: { level: 'work', scope: 'erp.personal' } },
    });
    const log = await admin.fetch(
      '/erp/permissions/log?role=shared_role&pageSize=1',
    );
    const [row] = (
      (await log.json()) as {
        data: { changes: { details: { levels: unknown[] } } }[];
      }
    ).data;
    expect(row!.changes.details.levels).toContainEqual({
      column: 'sales',
      from: { level: 'view', scope: 'erp.all' },
      to: { level: 'work', scope: 'erp.personal' },
    });
  });
});

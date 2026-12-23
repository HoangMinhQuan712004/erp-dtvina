// @vitest-environment node
import { randomUUID } from 'node:crypto';

import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { createAppTest } from '@nocobase/app-testing/server';
import { describe, expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import {
  applyLevels,
  deriveLevels,
  LEVEL_SUBSYSTEMS,
  LEVELS,
  type LevelSubsystem,
  type SubsystemLevel,
} from '../../server/permissions/levels.js';
import type { StoredGrant } from '../../server/permissions/matrix.js';
import { createStandaloneServer } from '../../server/standalone.js';

/** The four levels of a role in each subsystem (server/permissions/levels.ts) over the application's own types. */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const SCOPES = ['erp.personal', 'erp.unit', 'erp.all'] as const;

const stateOf = (
  key: LevelSubsystem,
  level: SubsystemLevel['level'],
  scope: (typeof SCOPES)[number],
  sides: readonly ('collect' | 'pay')[] = ['collect', 'pay'],
): SubsystemLevel => ({
  level,
  scope: level === 'none' ? null : scope,
  ...(key === 'money' ? { sides: level === 'none' ? [] : sides } : {}),
});

const actionsOf = (grants: readonly StoredGrant[], type: string) =>
  (
    grants.find((grant) => grant.resource.id === `doc.${type}`)?.actions ?? []
  ).map((item) => item.action);

describe('role levels', () => {
  test('a level applied to a role reads back as that level, and grants it nowhere else', async ({
    app,
  }) => {
    const types = app.container.resolve(documentRegistryToken).list();
    for (const key of LEVEL_SUBSYSTEMS)
      for (const level of LEVELS)
        for (const scope of SCOPES) {
          const grants = applyLevels(
            types,
            [],
            {
              prices: { sell: true, buy: false },
              subsystems: { [key]: stateOf(key, level, scope) },
            },
            'r',
          );
          const { subsystems } = deriveLevels(types, grants);
          for (const other of LEVEL_SUBSYSTEMS)
            expect(
              [other, subsystems[other].level, subsystems[other].differing],
            ).toEqual([other, other === key ? level : 'none', []]);
          if (level !== 'none')
            expect(subsystems[key].scope).toBe(scope);
        }
  });

  test('levels of all subsystems together read back, whatever types they share', async ({
    app,
  }) => {
    const types = app.container.resolve(documentRegistryToken).list();
    let seed = 7;
    const pick = <T>(list: readonly T[]) => {
      seed = (seed * 48271) % 2147483647;
      return list[seed % list.length]!;
    };
    for (let round = 0; round < 150; round++) {
      const prices = {
        sell: pick([true, false]),
        buy: pick([true, false]),
      };
      const subsystems = Object.fromEntries(
        LEVEL_SUBSYSTEMS.map((key) => [
          key,
          stateOf(
            key,
            pick(LEVELS),
            pick(SCOPES),
            pick([['collect'], ['pay'], ['collect', 'pay']] as const),
          ),
        ]),
      );
      const grants = applyLevels(types, [], { prices, subsystems }, 'r');
      const read = deriveLevels(types, grants);
      for (const key of LEVEL_SUBSYSTEMS)
        expect(
          [key, read.subsystems[key].level, read.subsystems[key].differing],
        ).toEqual([key, subsystems[key]!.level, []]);
    }
  });

  test('a storekeeper sees no price; the table of "Làm" and "Quản lý" is what was agreed', async ({
    app,
  }) => {
    const types = app.container.resolve(documentRegistryToken).list();
    const none = { sell: false, buy: false };
    const work = applyLevels(
      types,
      [],
      {
        prices: none,
        subsystems: { stock: stateOf('stock', 'work', 'erp.all') },
      },
      'r',
    );
    expect(actionsOf(work, 'stockEntry').sort()).toEqual(
      ['create', 'duplicate', 'submit', 'update', 'view'].sort(),
    );
    expect(actionsOf(work, 'item')).toEqual(['view']);
    expect(actionsOf(work, 'salesOrder')).toEqual(['view']);
    expect(actionsOf(work, 'batch').sort()).toEqual(
      ['create', 'update', 'view'].sort(),
    );
    expect(
      work.flatMap((grant) =>
        grant.actions.filter((item) => item.action.startsWith('group.')),
      ),
    ).toEqual([]);

    const manage = applyLevels(
      types,
      work,
      { subsystems: { stock: stateOf('stock', 'manage', 'erp.all') } },
      'r',
    );
    for (const action of ['cancel', 'delete', 'export', 'import', 'changeOwner'])
      expect(actionsOf(manage, 'stockEntry')).toContain(action);
    expect(actionsOf(manage, 'salesOrder')).toEqual(['view']);
  });

  test('grants off the table read as custom, and reading never names more than is held', async ({
    app,
  }) => {
    const types = app.container.resolve(documentRegistryToken).list();
    const base = applyLevels(
      types,
      [],
      {
        prices: { sell: true, buy: true },
        subsystems: { sales: stateOf('sales', 'work', 'erp.personal') },
      },
      'r',
    );
    const edit = (
      type: string,
      change: (
        actions: StoredGrant['actions'],
      ) => StoredGrant['actions'],
    ) =>
      base.map((grant) =>
        grant.resource.id === `doc.${type}`
          ? { ...grant, actions: change(grant.actions) }
          : grant,
      );

    const extra = deriveLevels(
      types,
      edit('salesOrder', (actions) => [
        ...actions,
        {
          action: 'cancel',
          policy: { type: 'composite', scopes: { records: 'erp.personal' } },
        },
      ]),
    ).subsystems.sales;
    expect([extra.level, extra.base, extra.differing]).toEqual([
      'custom',
      'work',
      ['salesOrder'],
    ]);

    // "Xem cả công ty nhưng chỉ sửa của mình": never read as the wider scope.
    const mixed = deriveLevels(
      types,
      edit('salesOrder', (actions) =>
        actions.map((item) =>
          item.action === 'view'
            ? {
                ...item,
                policy: {
                  type: 'composite',
                  scopes: { records: 'erp.all' },
                },
              }
            : item,
        ),
      ),
    ).subsystems.sales;
    expect(mixed.level).toBe('custom');

    const less = deriveLevels(
      types,
      edit('quotation', (actions) =>
        actions.filter((item) => item.action !== 'submit'),
      ),
    ).subsystems.sales;
    // One action short is still "Làm", with that one type of its own (the role page's "Làm, 1 riêng").
    expect([less.level, less.base, less.differing]).toEqual([
      'custom',
      'work',
      ['quotation'],
    ]);

    // Changing only the prices leaves the actions of a custom subsystem as they are.
    const custom = edit('quotation', (actions) =>
      actions.filter((item) => item.action !== 'submit'),
    );
    const unpriced = applyLevels(
      types,
      custom,
      { prices: { sell: false, buy: false } },
      'r',
    );
    expect(actionsOf(unpriced, 'quotation').sort()).toEqual(
      actionsOf(custom, 'quotation')
        .filter((action) => !action.startsWith('group.'))
        .sort(),
    );
    expect(actionsOf(unpriced, 'salesOrder')).not.toContain('group.price.edit');

    // Phiếu nhận hàng is shared: what Kho alone lacks on it does not make Mua hàng "Riêng", also after saving Mua hàng.
    const both = applyLevels(
      types,
      [],
      {
        subsystems: {
          stock: stateOf('stock', 'work', 'erp.all'),
          purchasing: stateOf('purchasing', 'view', 'erp.all'),
        },
      },
      'r',
    );
    const receipt = both.map((grant) =>
      grant.resource.id === 'doc.purchaseReceipt'
        ? {
            ...grant,
            actions: grant.actions.filter((item) => item.action === 'view'),
          }
        : grant,
    );
    const saved = applyLevels(
      types,
      receipt,
      { subsystems: { purchasing: stateOf('purchasing', 'view', 'erp.all') } },
      'r',
    );
    for (const grants of [receipt, saved]) {
      const read = deriveLevels(types, grants).subsystems;
      expect([read.stock.level, read.purchasing.level]).toEqual([
        'custom',
        'view',
      ]);
    }
  });

  test('PUT /erp/permissions/roles/{key}/levels: an administrator, a person without the right, nobody', async ({
    testApp,
  }) => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const send = (body: unknown, method: string) => ({
      method,
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost',
        'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
      },
      body: JSON.stringify(body),
    });
    const made = await admin.fetch(
      '/erp/permissions/roles',
      send({ key: 'levels_role', title: 'Levels' }, 'POST'),
    );
    expect(made.status).toBe(201);
    const role = (await made.json()) as { data: { revision: string } };
    // A session's paths are under /api; the anonymous request names it.
    const url = '/erp/permissions/roles/levels_role/levels';
    const body = {
      expectedRevision: role.data.revision,
      prices: { sell: false, buy: true },
      subsystems: {
        purchasing: { level: 'work', scope: 'erp.unit' },
        money: { level: 'work', scope: 'erp.all', sides: ['pay'] },
      },
    };
    const saved = await admin.fetch(url, send(body, 'PUT'));
    expect(saved.status).toBe(200);
    const detail = (await saved.json()) as {
      data: {
        levels: {
          prices: unknown;
          subsystems: Record<string, { level: string; sides?: string[] }>;
        };
      };
    };
    expect(detail.data.levels.prices).toEqual({ sell: false, buy: true });
    expect(detail.data.levels.subsystems.purchasing!.level).toBe('work');
    expect(detail.data.levels.subsystems.sales!.level).toBe('none');
    expect(detail.data.levels.subsystems.money!.sides).toEqual(['pay']);

    expect((await admin.fetch(url, send(body, 'PUT'))).status).toBe(409);
    expect(
      (
        await admin.fetch(
          url,
          send(
            {
              expectedRevision: 'x',
              subsystems: { money: { level: 'view', scope: 'erp.all' } },
            },
            'PUT',
          ),
        )
      ).status,
    ).toBe(400);
    const anonymous = await testApp.fetch(
      new Request(
        `http://localhost${testApp.publicBasePath}/api${url}`,
        send(body, 'PUT'),
      ),
    );
    expect(anonymous.status).toBe(401);

    const name = `lv${randomUUID().slice(0, 8)}`;
    const password = `Lv-${randomUUID()}`;
    const user = await admin.fetch(
      '/users',
      send(
        { name, username: name, email: `${name}@example.com`, password },
        'POST',
      ),
    );
    expect(user.status).toBeLessThan(300);
    const plain = await signIn(testApp, { username: name, password });
    expect((await plain.fetch(url, send(body, 'PUT'))).status).toBe(403);
  });
});

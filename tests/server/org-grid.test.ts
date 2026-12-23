// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect, vi } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';

import { createStandaloneServer } from '../../server/standalone.js';

/** `/api/org/grid`, the Tổ chức table: one read, one save in one transaction. */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    notification: { channels: { inbox: { type: 'in-app' } } },
  },
});

const send = (body: unknown, method = 'POST') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});

interface Grid {
  version: number;
  can: { edit: boolean; roles: boolean };
  units: {
    id: string;
    parentId: string | null;
    head: { id: string } | null;
    members: { id: string }[];
    titles: Record<string, string>;
  }[];
  users: { id: string; open: number }[];
}

test('reads the table and saves changed cells together or not at all', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const password = 'Member-test-123!';
  const made = await admin.fetch(
    '/users',
    send({
      name: 'Lan',
      username: 'gridlan',
      email: 'gridlan@example.com',
      password,
    }),
  );
  expect(made.status).toBeLessThan(300);
  const lan = ((await made.json()) as { data: { id: string } }).data.id;
  expect(
    (await admin.fetch('/org/units', send({ id: 'kho', title: 'Kho' }))).status,
  ).toBe(201);

  const read = async () =>
    ((await (await admin.fetch('/org/grid')).json()) as { data: Grid }).data;
  const save = async (body: unknown) =>
    (await admin.fetch('/org/grid', send(body, 'PUT'))).status;

  const first = await read();
  expect(first.can).toEqual({ edit: true, roles: true });
  // People and the head in one save.
  expect(
    await save({
      version: first.version,
      units: [{ unitId: 'kho', add: [lan], headId: lan }],
    }),
  ).toBe(200);
  const second = await read();
  const kho = second.units.find((unit) => unit.id === 'kho')!;
  expect(kho.head?.id).toBe(lan);
  expect(kho.members.map((member) => member.id)).toEqual([lan]);

  // A job title goes with the membership, saved in the same way.
  expect(
    await save({
      version: second.version,
      units: [
        { unitId: 'kho', titles: [{ userId: lan, title: 'Thủ kho chính' }] },
      ],
    }),
  ).toBe(200);
  const titled = await read();
  expect(
    titled.units.find((unit) => unit.id === 'kho')!.titles,
  ).toEqual({ [lan]: 'Thủ kho chính' });
  expect(titled.users.find((user) => user.id === lan)?.open).toBe(0);

  // A stale organisation version is refused and nothing moves.
  expect(
    await save({
      version: first.version,
      units: [{ unitId: 'kho', remove: [lan] }],
    }),
  ).toBe(409);
  expect((await read()).version).toBe(titled.version);

  // "Trực thuộc" is saved the same way; a circle is refused and nothing is written.
  expect(
    (await admin.fetch('/org/units', send({ id: 'to', title: 'Tổ' }))).status,
  ).toBe(201);
  const parentOf = async (id: string) =>
    (await read()).units.find((unit) => unit.id === id)!.parentId;
  const under = async (unitId: string, parentId: string | null) =>
    save({
      version: (await read()).version,
      units: [{ unitId, parentId }],
    });
  expect(await under('to', 'kho')).toBe(200);
  expect(await parentOf('to')).toBe('kho');
  expect(await under('kho', 'to')).toBe(400);
  expect(await parentOf('kho')).toBeNull();
  expect(await under('to', null)).toBe(200);
  expect(await parentOf('to')).toBeNull();

  const stranger = await testApp.request('/org/grid');
  expect(stranger.status).toBe(401);
  const member = await signIn(testApp, {
    username: 'gridlan',
    password,
  });
  expect((await member.fetch('/org/grid')).status).toBe(403);
  expect(
    (
      await member.fetch(
        '/org/grid',
        send({ version: titled.version, units: [] }, 'PUT'),
      )
    ).status,
  ).toBe(403);
});

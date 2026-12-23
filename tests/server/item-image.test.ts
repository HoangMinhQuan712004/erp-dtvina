// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { driveManagerToken } from '@nocobase/app-server/drive';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  send,
  type Session,
} from './accounting-fx-world.js';

/**
 * The picture of an item (chủ dự án 2026-12-22): one file the item names, changed and taken off in place; the right to
 * change it is the item's `update`, to see it the item's `view`.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const ORIGIN = 'http://localhost';
const PASSWORD = 'Member-test-123!';
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3,
]);
const png = (tail = 0) =>
  new File([new Uint8Array([...PNG, tail])], 'anh.png', { type: 'image/png' });

const upload = (file: File, key = `${Date.now()}.${randomUUID()}`) => {
  const body = new FormData();
  body.append('file', file);
  return {
    method: 'POST',
    headers: { origin: ORIGIN, 'Idempotency-Key': key },
    body,
  };
};
const path = (id: string) => `/documents/item/records/${id}/image`;

interface World {
  admin: Session;
  viewer: Session;
  outsider: Session;
  item: string;
  itemGroup: string;
  uom: string;
}
let built: Promise<World> | undefined;

function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
): Promise<World> {
  built ??= (async () => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const itemGroup = await create(admin, 'itemGroup', { name: 'Nhóm ảnh' });
    const uom = await create(admin, 'uom', { name: 'Cái ảnh' });
    const item = await create(admin, 'item', {
      name: 'Sơn có ảnh',
      uom,
      itemGroup,
    });
    const authz = app.container.resolve(authorizationToken);
    await authz.permissionSets.create({
      key: 'photoViewer',
      grants: [
        {
          resource: { type: 'composite', id: 'doc.item' },
          actions: [
            {
              action: 'view',
              policy: {
                type: 'composite',
                scopes: { records: 'erp.all' },
              },
            },
          ],
        },
      ] as never,
    });
    const person = async (name: string, set?: string) => {
      const username = `${name}${randomUUID().slice(0, 6)}`;
      const made = await call(
        admin,
        '/users',
        send({
          name,
          username,
          email: `${username}@example.test`,
          password: PASSWORD,
        }),
      );
      expect(made.status).toBe(201);
      if (set)
        await authz.permissionSets.assign({
          permissionSet: set,
          subject: {
            type: 'user',
            id: (made.body as { data: { id: string } }).data.id,
          },
        });
      return signIn(testApp, { username, password: PASSWORD });
    };
    return {
      admin,
      viewer: await person('viewer', 'photoViewer'),
      outsider: await person('outsider'),
      item,
      itemGroup,
      uom,
    };
  })();
  return built;
}

const record = async (session: Session, id: string) =>
  (await call(session, `/documents/item/records/${id}`)).body.data as {
    imageFileId: string | null;
  };

async function files(app: Application, id: string) {
  return connectionOf(app)
    .query.selectFrom('recordAttachments')
    .select(['id', 'type', 'disk', 'key'])
    .where('recordId', '=', id)
    .execute<{ id: string; type: string; disk: string; key: string }>();
}

test('a picture is set, seen by whoever views the item, and replaced with its file', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  expect((await testApp.request(path(w.item), upload(png()))).status).toBe(401);
  expect((await w.viewer.fetch(path(w.item), upload(png()))).status).toBe(403);
  expect([403, 404]).toContain(
    (await w.outsider.fetch(path(w.item), upload(png()))).status,
  );

  const key = `${Date.now()}.${randomUUID()}`;
  const first = await w.admin.fetch(path(w.item), upload(png(1), key));
  expect(first.status).toBe(201);
  const { imageFileId } = (
    (await first.json()) as { data: { imageFileId: string } }
  ).data;
  // The same upload under its key stores one file.
  const again = await w.admin.fetch(path(w.item), upload(png(1), key));
  expect(again.status).toBe(201);
  expect(await files(app, w.item)).toHaveLength(1);
  expect((await record(w.viewer, w.item)).imageFileId).toBe(imageFileId);

  // A list and a picker carry it too: no request per row.
  const listed = await call(w.viewer, '/documents/item/records');
  expect(
    (listed.body.data as unknown as { items: { imageFileId: string }[] })
      .items[0]!.imageFileId,
  ).toBe(imageFileId);

  const seen = await w.viewer.fetch(`${path(w.item)}/${imageFileId}`);
  expect(seen.status).toBe(200);
  expect(seen.headers.get('content-type')).toContain('image/png');
  expect([403, 404]).toContain(
    (await w.outsider.fetch(`${path(w.item)}/${imageFileId}`)).status,
  );

  const [old] = await files(app, w.item);
  const second = await w.admin.fetch(path(w.item), upload(png(2)));
  expect(second.status).toBe(201);
  const now = await files(app, w.item);
  expect(now).toHaveLength(1);
  expect(now[0]!.id).not.toBe(imageFileId);
  const drive = app.container.resolve(driveManagerToken);
  expect(await drive.use(old!.disk).exists(old!.key)).toBe(false);
  expect(
    (await w.viewer.fetch(`${path(w.item)}/${imageFileId}`)).status,
  ).toBe(404);

  expect(
    (
      await w.viewer.fetch(path(w.item), {
        method: 'DELETE',
        headers: { origin: ORIGIN },
      })
    ).status,
  ).toBe(403);
  const removed = await w.admin.fetch(path(w.item), {
    method: 'DELETE',
    headers: { origin: ORIGIN },
  });
  expect(removed.status).toBe(204);
  expect((await record(w.admin, w.item)).imageFileId).toBeFalsy();
  expect(await files(app, w.item)).toEqual([]);
});

test('only a PNG, JPG or WebP file is a picture', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const reason = async (file: File) => {
    const response = await w.admin.fetch(path(w.item), upload(file));
    return {
      status: response.status,
      reason: ((await response.json()) as { error?: { reason?: string } }).error
        ?.reason,
    };
  };
  const refused = { status: 400, reason: 'FILE_TYPE_NOT_ALLOWED' };
  await expect(
    reason(new File(['%PDF-1.4'], 'a.pdf', { type: 'application/pdf' })),
  ).resolves.toEqual(refused);
  // A name that says PNG over other bytes.
  await expect(
    reason(new File(['<svg/>'], 'a.png', { type: 'image/png' })),
  ).resolves.toEqual(refused);
  expect(await files(app, w.item)).toEqual([]);
});

test("deleting an item deletes its picture's file", async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await create(w.admin, 'item', {
    name: 'Sẽ xoá',
    uom: w.uom,
    itemGroup: w.itemGroup,
  });
  expect((await w.admin.fetch(path(item), upload(png()))).status).toBe(201);
  const [stored] = await files(app, item);
  const gone = await w.admin.fetch(`/documents/item/records/${item}`, {
    method: 'DELETE',
    headers: {
      origin: ORIGIN,
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
  });
  expect(gone.status).toBeLessThan(300);
  expect(await files(app, item)).toEqual([]);
  expect(
    await app.container
      .resolve(driveManagerToken)
      .use(stored!.disk)
      .exists(stored!.key),
  ).toBe(false);
});

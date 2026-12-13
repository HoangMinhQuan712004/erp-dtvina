// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';

import {
  AVATAR_MAX_BYTES,
  avatarProblem,
} from '../../server/routes/me-profile-edit.js';
import { createStandaloneServer } from '../../server/standalone.js';

/** `PATCH /api/me/profile`: a person edits their own name and picture (ca-nhan-v4, 05-ho-so). */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const PASSWORD = 'Member-test-123!';
const json = (body: unknown, method = 'POST') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});

type TestApp = Parameters<typeof signIn>[0];
type Session = Awaited<ReturnType<typeof signIn>>;

async function person(testApp: TestApp, admin: Session, label: string) {
  const name = `${label}${randomUUID().replaceAll('-', '').slice(0, 8)}`;
  const created = await admin.fetch(
    '/users',
    json({
      name,
      username: name,
      email: `${name}@example.test`,
      password: PASSWORD,
    }),
  );
  expect(created.status).toBe(201);
  const id = ((await created.json()) as { data: { id: string } }).data.id;
  const session = await signIn(testApp, { username: name, password: PASSWORD });
  return { id, name, session };
}

interface Own {
  self: { name: string; image: string | null; version: string };
  absence: { active: boolean; until: string | null };
}
const own = async (session: Session): Promise<Own> =>
  ((await (await session.fetch('/me/profile')).json()) as { data: Own }).data;

// A one-pixel PNG, the smallest real picture.
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test('signed out is refused', async ({ testApp }) => {
  const response = await testApp.request('/me/profile', {
    ...json({ version: 'x', name: 'A' }, 'PATCH'),
  });
  expect(response.status).toBe(401);
});

test('a person changes their own name and picture, it is audited, and a second save of the old version is 409', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const lan = await person(testApp, admin, 'lan');
  const before = await own(lan.session);
  expect(before.self.name).toBe(lan.name);
  expect(before.self.image).toBeNull();
  expect(before.absence).toEqual({ active: false, until: null });

  const saved = await lan.session.fetch(
    '/me/profile',
    json(
      { version: before.self.version, name: '  Lan Mới  ', image: PNG },
      'PATCH',
    ),
  );
  expect(saved.status).toBe(200);
  const result = ((await saved.json()) as { data: Own['self'] }).data;
  expect(result.name).toBe('Lan Mới');
  // `user.image` is a short address, never the picture itself.
  expect(result.image).toMatch(
    /\/api\/me\/avatars\/[^/?]+\?v=[0-9a-f]{16}\.png$/u,
  );
  expect(result.image).not.toContain('data:');
  expect(result.version).not.toBe(before.self.version);

  const after = await own(lan.session);
  expect(after.self).toEqual(result);

  // The address serves the stored bytes with an ETag; a matching If-None-Match is 304; another signed-in person may
  // read it; signed out may not.
  const path = new URL(result.image!, 'http://localhost').pathname.replace(
    /^.*?\/api/u,
    '',
  );
  const query = new URL(result.image!, 'http://localhost').search;
  const picture = await lan.session.fetch(`${path}${query}`);
  expect(picture.status).toBe(200);
  expect(picture.headers.get('content-type')).toBe('image/png');
  expect(picture.headers.get('cache-control')).toContain('max-age');
  expect(Buffer.from(await picture.arrayBuffer()).toString('base64')).toBe(
    PNG.split(',')[1],
  );
  const etag = picture.headers.get('etag')!;
  expect(etag).toBeTruthy();
  const again = await lan.session.fetch(`${path}${query}`, {
    headers: { 'if-none-match': etag },
  });
  expect(again.status).toBe(304);
  const viewer = await person(testApp, admin, 'xem');
  expect((await viewer.session.fetch(path)).status).toBe(200);
  expect((await testApp.request(path)).status).toBe(401);

  // Neither the session nor a user list carries a picture: no `data:` anywhere.
  for (const url of ['/auth/get-session', '/users?pageSize=50']) {
    const response = await admin.fetch(url);
    expect(response.status).toBe(200);
    expect(await response.text()).not.toContain('data:image');
  }
  const mine = await lan.session.fetch('/auth/get-session');
  const mineText = await mine.text();
  expect(mineText).not.toContain('data:image');
  expect(mineText).toContain('/api/me/avatars/');

  // The same stale version again (a second tab) is a conflict, and changes nothing.
  const stale = await lan.session.fetch(
    '/me/profile',
    json({ version: before.self.version, name: 'Khác' }, 'PATCH'),
  );
  expect(stale.status).toBe(409);
  expect(
    ((await stale.json()) as { error: { reason: string } }).error.reason,
  ).toBe('VERSION_CONFLICT');
  expect((await own(lan.session)).self.name).toBe('Lan Mới');

  // Removing the picture goes back to the initials.
  const removed = await lan.session.fetch(
    '/me/profile',
    json({ version: result.version, image: null }, 'PATCH'),
  );
  expect(removed.status).toBe(200);
  expect((await own(lan.session)).self.image).toBeNull();
  expect((await viewer.session.fetch(path)).status).toBe(404);

  // The trail names the change.
  const trail = await admin.fetch(
    `/audit/events?objectType=user&objectId=${lan.id}&action=user.profileUpdate`,
  );
  expect(trail.status).toBe(200);
  const text = JSON.stringify(await trail.json());
  expect(text.match(/user\.profileUpdate/gu)?.length).toBeGreaterThanOrEqual(2);
});

test('only the name and picture can be sent, a bad picture is refused, and nobody else is touched', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const lan = await person(testApp, admin, 'lan');
  const nam = await person(testApp, admin, 'nam');
  const v = (await own(lan.session)).self.version;

  // Email, roles and any other field are not in the body: 400.
  for (const extra of [
    { email: 'x@example.test' },
    { username: 'x' },
    { roles: ['admin'] },
    { id: nam.id },
    { userId: nam.id },
  ]) {
    const response = await lan.session.fetch(
      '/me/profile',
      json({ version: v, name: 'A', ...extra }, 'PATCH'),
    );
    expect(response.status).toBe(400);
  }
  // Empty body, empty name and a missing version.
  for (const body of [
    { version: v },
    { version: v, name: '   ' },
    { name: 'A' },
  ])
    expect(
      (await lan.session.fetch('/me/profile', json(body, 'PATCH'))).status,
    ).toBe(400);
  // A picture that is not a PNG, JPEG or WebP, or whose bytes are not the type it names, or that is too large.
  const notImage = `data:image/png;base64,${Buffer.from('hello world, not a png').toString('base64')}`;
  const svg = `data:image/svg+xml;base64,${Buffer.from('<svg/>').toString('base64')}`;
  for (const image of [notImage, svg, 'https://example.test/a.png'])
    expect(
      (
        await lan.session.fetch(
          '/me/profile',
          json({ version: v, image }, 'PATCH'),
        )
      ).status,
    ).toBe(415);
  const big = `data:image/png;base64,${Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47]),
    Buffer.alloc(AVATAR_MAX_BYTES + 10),
  ]).toString('base64')}`;
  expect(
    (
      await lan.session.fetch(
        '/me/profile',
        json({ version: v, image: big }, 'PATCH'),
      )
    ).status,
  ).toBe(413);

  // Someone else's record is never reachable: Nam keeps their own name whatever Lan sent.
  expect((await own(nam.session)).self.name).toBe(nam.name);
  expect((await own(lan.session)).self.name).toBe(lan.name);
});

describe('avatarProblem', () => {
  it('accepts a real picture and names why it refuses the rest', () => {
    expect(avatarProblem(PNG)).toBeNull();
    expect(avatarProblem('data:image/gif;base64,R0lGODlh')).toBe('TYPE');
    expect(avatarProblem('data:image/png;base64,AAAA')).toBe('TYPE');
    expect(avatarProblem('not a data url')).toBe('TYPE');
  });
});

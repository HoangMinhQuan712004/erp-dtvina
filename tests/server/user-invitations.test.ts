// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';

import { createStandaloneServer } from '../../server/standalone.js';

/**
 * `GET /api/erp/users/invitations` (build-decisions.md, "Mời người dùng", 2026-11-21): the Users plugin's open
 * invitations plus the ones accepted or revoked lately, never a token; the plugin's `invite` action guards it.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  scope: 'test',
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
const PASSWORD = 'Member-test-123!';

interface Row {
  readonly id: string;
  readonly email: string;
  readonly status: string;
  readonly delivery: string;
  readonly invitedBy: { readonly id: string; readonly name: string };
  readonly roleScopes: Record<string, unknown>;
  readonly acceptedUser: { readonly id: string; readonly name: string } | null;
  readonly acceptedAt: string | null;
  readonly closedAt: string | null;
}

test('lists open and closed invitations to holders of invite only, without tokens', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const username = `u${randomUUID().replaceAll('-', '').slice(0, 10)}`;
  const created = await admin.fetch(
    '/users',
    send({
      name: 'Thường',
      username,
      email: `${username}@example.test`,
      password: PASSWORD,
    }),
  );
  expect(created.status).toBe(201);
  const plain = await signIn(testApp, { username, password: PASSWORD });

  expect((await testApp.request('/erp/users/invitations')).status).toBe(401);
  expect((await plain.fetch('/erp/users/invitations')).status).toBe(403);

  const tag = randomUUID().slice(0, 8);
  const emails = ['keep', 'revoke', 'accept'].map(
    (name) => `${name}-${tag}@example.test`,
  );
  const invited = await admin.fetch(
    '/users/invitations',
    send({ emails, roleScopes: { app: ['member'] } }),
  );
  expect(invited.status).toBe(201);
  const results = (
    (await invited.json()) as {
      data: { email: string; invitationId: string; inviteUrl?: string }[];
    }
  ).data;
  const byEmail = new Map(results.map((row) => [row.email, row]));

  const revoked = byEmail.get(emails[1])!;
  expect(
    (
      await admin.fetch(
        `/users/invitations/${revoked.invitationId}`,
        send(undefined, 'DELETE'),
      )
    ).status,
  ).toBe(204);
  const token = byEmail.get(emails[2])!.inviteUrl!.split('/invite/')[1];
  const accepted = await testApp.request(
    '/users/invitations/accept',
    send({ token, name: 'Người nhận', password: PASSWORD }),
  );
  expect(accepted.status).toBe(200);

  const response = await admin.fetch('/erp/users/invitations');
  expect(response.status).toBe(200);
  const text = await response.text();
  // Neither the token nor a link ever leaves through this list.
  expect(text).not.toContain(token);
  expect(text).not.toContain('/invite/');
  const rows = (JSON.parse(text) as { data: Row[] }).data.filter((row) =>
    row.email.endsWith(`-${tag}@example.test`),
  );
  const of = (email: string) => rows.find((row) => row.email === email)!;
  expect(of(emails[0])).toMatchObject({
    status: 'pending',
    invitedBy: { id: admin.user.id },
    roleScopes: { app: ['member'] },
    acceptedUser: null,
    closedAt: null,
  });
  // No mailer in the test configuration: the email is not delivered, the link is the way.
  expect(['notSent', 'failed']).toContain(of(emails[0]).delivery);
  expect(of(emails[1])).toMatchObject({
    status: 'revoked',
    acceptedUser: null,
  });
  expect(of(emails[1]).closedAt).toEqual(expect.any(String));
  expect(of(emails[2])).toMatchObject({
    status: 'accepted',
    acceptedUser: { name: 'Người nhận' },
  });
  expect(of(emails[2]).acceptedAt).toEqual(of(emails[2]).closedAt);
  // Open ones come first, as the plugin lists them; closed ones after.
  expect(rows.map((row) => row.status)).toEqual([
    'pending',
    expect.stringMatching(/accepted|revoked/u),
    expect.stringMatching(/accepted|revoked/u),
  ]);
});

// @vitest-environment node
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  addMembers,
  holder,
  json,
  ORG_READ,
  person,
  send,
  tag,
  units,
} from './org-fixture.js';

/**
 * `POST /api/org/members/resolve` (organization-ui.md, "Phiên T-S" 4): the pasted list of usernames or addresses,
 * matched without case, each person once, with the lines that match nobody, repeat a person, name a member already or
 * a disabled account.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  scope: 'file',
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

interface Resolution {
  matched: { line: string; id: string }[];
  unknown: string[];
  duplicate: { line: string; id: string }[];
  alreadyMember: { line: string; id: string }[];
  disabled: { line: string; id: string }[];
}

test('matches pasted lines to people and sorts out the rest', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const t = tag();
  const [an, binh, chi, off] = [
    await person(admin, `An ${t}`),
    await person(admin, `Bình ${t}`),
    await person(admin, `Chí ${t}`),
    await person(admin, `Khoá ${t}`),
  ];
  const unit = `r${t}`;
  await units(admin, [{ id: unit, title: `Phòng ${t}` }]);
  await addMembers(admin, unit, [chi.id]);
  expect(
    (await admin.fetch(`/users/${off.id}/disable`, send(undefined))).status,
  ).toBe(200);

  const path = '/org/members/resolve';
  const body = { lines: [an.username], unitId: unit };
  expect((await testApp.request(path, send(body))).status).toBe(401);
  const reader = await holder(app, testApp, admin, `Xem ${t}`, [ORG_READ]);
  expect((await reader.fetch(path, send(body))).status).toBe(403);
  expect((await admin.fetch(path, send({ lines: [] }))).status).toBe(400);
  expect(
    (
      await admin.fetch(
        path,
        send({ lines: Array.from({ length: 201 }, (_, i) => `x${i}`) }),
      )
    ).status,
  ).toBe(400);
  expect(
    (await admin.fetch(path, send({ lines: ['a'], extra: 1 }))).status,
  ).toBe(400);
  expect(
    (await admin.fetch(path, send({ lines: ['a'], unitId: `nope${t}` })))
      .status,
  ).toBe(400);

  const answer = await admin.fetch(
    path,
    send({
      unitId: unit,
      lines: [
        `  ${an.username.toUpperCase()}  `,
        '',
        binh.email,
        an.email,
        `ghost${t}`,
        chi.username,
        off.email,
      ],
    }),
  );
  expect(answer.status).toBe(200);
  const result = (await json<{ data: Resolution }>(answer)).data;
  expect(result.matched).toEqual([
    expect.objectContaining({ line: an.username.toUpperCase(), id: an.id }),
    expect.objectContaining({ line: binh.email, id: binh.id }),
  ]);
  expect(result.duplicate).toEqual([
    expect.objectContaining({ line: an.email, id: an.id }),
  ]);
  expect(result.unknown).toEqual([`ghost${t}`]);
  expect(result.alreadyMember).toEqual([
    expect.objectContaining({ line: chi.username, id: chi.id }),
  ]);
  expect(result.disabled).toEqual([
    expect.objectContaining({ line: off.email, id: off.id }),
  ]);
});

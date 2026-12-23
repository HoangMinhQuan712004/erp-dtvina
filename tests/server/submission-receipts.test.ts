// @vitest-environment node
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';

import { pruneExpiredReceipts } from '../../server/providers/submission.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { registerFakeTypes } from './documents-fixture.js';
import { keyed, keyedUpload, operationKey } from './submission-fixture.js';

/**
 * The submission receipt of the documents' own write routes, their attachments and the numbering patterns
 * (`.agents/rules/architecture.md`, section 5; documents.md, files.md, numbering.md, "Submission keys"): the same key
 * twice runs once and answers the same, a new key is a second operation, and no key is refused before anything runs.
 * Approval, work and Excel have theirs in their own files.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
type Session = Awaited<ReturnType<typeof signIn>>;

let built: Promise<Session> | undefined;
function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
  database: DatabaseManager,
): Promise<Session> {
  built ??= (async () => {
    await registerFakeTypes(app, database);
    return signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  })();
  return built;
}

const titled = (connection: DatabaseConnection, title: string) =>
  connection.query
    .selectFrom('testDocA')
    .select(['id', 'status'])
    .where('title', '=', title)
    .execute<{ id: string; status: string }>();

const auditOf = (connection: DatabaseConnection, objectId: string) =>
  connection.query
    .selectFrom('auditEvents')
    .select(['action'])
    .where('objectId', '=', objectId)
    .execute<{ action: string }>();

test('creating, editing, duplicating and deleting a record runs once per key', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const admin = await world(app, testApp, database);
  const records = '/documents/A/records';

  // No key: refused, nothing written.
  const bare = await keyed(admin, records, { values: { title: 'R0' } }, null);
  expect([bare.status, bare.body.error?.reason]).toEqual([
    400,
    'OPERATION_KEY_REQUIRED',
  ]);
  expect(await titled(connection, 'R0')).toEqual([]);

  // The same key twice: one record, the same answer, the second marked replayed.
  const key = operationKey();
  const first = await keyed(admin, records, { values: { title: 'R1' } }, key);
  const again = await keyed(admin, records, { values: { title: 'R1' } }, key);
  expect([first.status, first.replayed]).toEqual([201, null]);
  expect([again.status, again.replayed]).toEqual([201, 'true']);
  expect(again.body).toEqual(first.body);
  expect(await titled(connection, 'R1')).toHaveLength(1);
  // Another request under that key is refused; a new key is a second record with its own number.
  const changed = await keyed(admin, records, { values: { title: 'R2' } }, key);
  expect([changed.status, changed.body.error?.reason]).toEqual([
    409,
    'OPERATION_CONFLICT',
  ]);
  const other = await keyed(
    admin,
    records,
    { values: { title: 'R1' } },
    operationKey(),
  );
  expect(other.status).toBe(201);
  expect(await titled(connection, 'R1')).toHaveLength(2);
  const id = (first.body.data as { id: string }).id;
  const number = (first.body.data as { number: string }).number;
  expect((other.body.data as { number: string }).number).not.toBe(number);

  // An edit retried writes one audit row.
  const edit = operationKey();
  const path = `${records}/${id}`;
  const edited = await keyed(
    admin,
    path,
    { values: { title: 'R1 sửa' } },
    edit,
    'PATCH',
  );
  const reEdited = await keyed(
    admin,
    path,
    { values: { title: 'R1 sửa' } },
    edit,
    'PATCH',
  );
  expect([edited.status, reEdited.status, reEdited.replayed]).toEqual([
    200,
    200,
    'true',
  ]);
  expect(reEdited.body).toEqual(edited.body);
  const updates = (await auditOf(connection, id)).filter(
    (row) => row.action === 'record.update',
  );
  expect(updates).toHaveLength(1);

  // A duplicate retried is one copy, even though the source changed between the two attempts.
  const copy = operationKey();
  const copied = await keyed(admin, `${path}/duplicate`, {}, copy);
  expect(copied.status).toBe(201);
  expect(
    (
      await keyed(
        admin,
        path,
        { values: { title: 'R1 lại' } },
        operationKey(),
        'PATCH',
      )
    ).status,
  ).toBe(200);
  const recopied = await keyed(admin, `${path}/duplicate`, {}, copy);
  expect([recopied.status, recopied.replayed]).toEqual([201, 'true']);
  expect(recopied.body).toEqual(copied.body);
  expect(await titled(connection, 'R1 sửa')).toHaveLength(1);
  expect(
    (await keyed(admin, `${path}/duplicate`, {}, null)).body.error?.reason,
  ).toBe('OPERATION_KEY_REQUIRED');

  // Deleting the copy: the retry answers 204 again; a new key finds nothing.
  const copyId = (copied.body.data as { id: string }).id;
  const removal = operationKey();
  const removed = await keyed(
    admin,
    `${records}/${copyId}`,
    undefined,
    removal,
    'DELETE',
  );
  const reRemoved = await keyed(
    admin,
    `${records}/${copyId}`,
    undefined,
    removal,
    'DELETE',
  );
  expect([removed.status, reRemoved.status, reRemoved.replayed]).toEqual([
    204,
    204,
    'true',
  ]);
  expect(
    (
      await keyed(
        admin,
        `${records}/${copyId}`,
        undefined,
        operationKey(),
        'DELETE',
      )
    ).status,
  ).toBe(404);
  const deletes = (await auditOf(connection, copyId)).filter(
    (row) => row.action === 'record.delete',
  );
  expect(deletes).toHaveLength(1);
});

test('a step and a cancellation run once per key; the step keeps the key as its request id', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const admin = await world(app, testApp, database);
  const created = async (title: string) => {
    const reply = await keyed(
      admin,
      '/documents/A/records',
      { values: { title } },
      operationKey(),
    );
    expect(reply.status).toBe(201);
    return (reply.body.data as { id: string }).id;
  };

  // Gửi duyệt twice under one key: one step, the same answer; the audit trail grows only once.
  const sent = await created('S1');
  const submit = `/documents/A/records/${sent}/transitions/submit`;
  expect((await keyed(admin, submit, {}, null)).status).toBe(400);
  const key = operationKey();
  const first = await keyed(admin, submit, {}, key);
  expect(first.status).toBe(200);
  const rows = (await auditOf(connection, sent)).length;
  const again = await keyed(admin, submit, {}, key);
  expect([again.status, again.replayed]).toEqual([200, 'true']);
  expect(again.body).toEqual(first.body);
  expect((await auditOf(connection, sent)).length).toBe(rows);
  // A new key is a second Gửi duyệt, which the status no longer allows.
  expect((await keyed(admin, submit, {}, operationKey())).status).toBe(400);

  // Huỷ through its own route and through the cancel step: each key cancels once and answers again.
  const cancelled = await created('S2');
  // A draft cannot be cancelled (document.py:1809): it is sent for approval first.
  expect((await keyed(admin, `/documents/A/records/${cancelled}/transitions/submit`, {}, operationKey())).status).toBe(200);
  const cancel = `/documents/A/records/${cancelled}/cancel`;
  const reason = { reason: 'Nhập nhầm' };
  const once = operationKey();
  expect((await keyed(admin, cancel, reason, once)).status).toBe(204);
  const replay = await keyed(admin, cancel, reason, once);
  expect([replay.status, replay.replayed]).toEqual([204, 'true']);
  expect((await titled(connection, 'S2'))[0]!.status).toBe('cancelled');
  expect((await keyed(admin, cancel, reason, operationKey())).status).toBe(400);
  const stepped = await created('S3');
  expect((await keyed(admin, `/documents/A/records/${stepped}/transitions/submit`, {}, operationKey())).status).toBe(200);
  const step = `/documents/A/records/${stepped}/transitions/cancel`;
  const stepKey = operationKey();
  const stepFirst = await keyed(admin, step, reason, stepKey);
  const stepAgain = await keyed(admin, step, reason, stepKey);
  expect([stepFirst.status, stepAgain.status, stepAgain.replayed]).toEqual([
    200,
    200,
    'true',
  ]);
  expect(stepAgain.body).toEqual(stepFirst.body);
  const cancels = (await auditOf(connection, stepped)).filter((row) =>
    row.action.endsWith('cancel'),
  );
  expect(cancels).toHaveLength(1);
});

test('an upload retried stores one file; a numbering pattern retried is added once', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const admin = await world(app, testApp, database);
  const made = await keyed(
    admin,
    '/documents/A/records',
    { values: { title: 'F1' } },
    operationKey(),
  );
  const id = (made.body.data as { id: string }).id;
  const target = `/documents/A/records/${id}/commentFiles`;
  const file = () =>
    new File(['Biên bản'], 'bien-ban.txt', { type: 'text/plain' });
  const stored = () =>
    connection.query
      .selectFrom('recordAttachments')
      .select(['id'])
      .where('recordId', '=', id)
      .execute<{ id: string }>();

  const bare = await keyedUpload(admin, target, file(), null);
  expect([bare.status, bare.body.error?.reason]).toEqual([
    400,
    'OPERATION_KEY_REQUIRED',
  ]);
  const key = operationKey();
  const first = await keyedUpload(admin, target, file(), key);
  const again = await keyedUpload(admin, target, file(), key);
  expect([first.status, again.status, again.replayed]).toEqual([
    201,
    201,
    'true',
  ]);
  expect(again.body).toEqual(first.body);
  expect(await stored()).toHaveLength(1);
  // Another file under the same key is refused; a new key attaches a second file.
  const changed = await keyedUpload(
    admin,
    target,
    new File(['Khác hẳn'], 'khac.txt', { type: 'text/plain' }),
    key,
  );
  expect(changed.status).toBe(409);
  // The same name and size with other bytes is another file, not a retry of the first.
  const lookalike = await keyedUpload(
    admin,
    target,
    new File(['Biên bạn'], 'bien-ban.txt', { type: 'text/plain' }),
    key,
  );
  expect(new TextEncoder().encode('Biên bạn').length).toBe(
    new TextEncoder().encode('Biên bản').length,
  );
  expect([lookalike.status, lookalike.body.error?.reason]).toEqual([
    409,
    'OPERATION_CONFLICT',
  ]);
  // A malformed key is refused before the body is read: nothing stored.
  const malformed = await keyedUpload(admin, target, file(), 'not-a-key');
  expect([malformed.status, malformed.body.error?.reason]).toEqual([
    400,
    'INVALID_OPERATION_KEY',
  ]);
  const expired = await keyedUpload(
    admin,
    target,
    file(),
    `${Date.now() - 25 * 60 * 60 * 1000}.${operationKey().split('.')[1]}`,
  );
  expect(expired.body.error?.reason).toBe('OPERATION_EXPIRED');
  expect(await stored()).toHaveLength(1);
  expect(
    (await keyedUpload(admin, target, file(), operationKey())).status,
  ).toBe(201);
  expect(await stored()).toHaveLength(2);

  // A numbering pattern: the retry answers the same pattern; a new key is refused as the same prefix.
  const series = '/numbering/types/A/series';
  const pattern = {
    pattern: 'RK-{####}',
    reset: 'never',
    conditions: [{ field: 'title', op: 'eq', value: 'rk' }],
  };
  expect((await keyed(admin, series, pattern, null)).status).toBe(400);
  const added = operationKey();
  const one = await keyed(admin, series, pattern, added);
  const two = await keyed(admin, series, pattern, added);
  expect([one.status, two.status, two.replayed]).toEqual([201, 201, 'true']);
  expect(two.body).toEqual(one.body);
  const patterns = await connection.query
    .selectFrom('numberingSeries')
    .select(['id'])
    .where('pattern', '=', 'RK-{####}')
    .execute();
  expect(patterns).toHaveLength(1);
  const taken = await keyed(admin, series, pattern, operationKey());
  expect([taken.status, taken.body.error?.reason]).toEqual([
    400,
    'NUMBERING_PREFIX_TAKEN',
  ]);
});

test('the hourly cleanup removes every expired receipt in batches and keeps the live ones', async ({
  connection,
}) => {
  const past = new Date(Date.now() - 60_000);
  const future = new Date(Date.now() + 60 * 60_000);
  const rows = Array.from({ length: 7 }, (_, index) => ({
    id: `prune-test-${index}`,
    digest: 'x',
    result: null,
    expiresAt: index < 5 ? past : future,
  }));
  await connection.query.insertInto('mutationReceipts').values(rows).execute();
  // Batches of 2: three statements for five expired rows, not one batch an hour.
  expect(await pruneExpiredReceipts(connection, { batch: 2 })).toBe(5);
  const left = await connection.query
    .selectFrom('mutationReceipts')
    .select(['id'])
    .where('id', 'like', 'prune-test-%')
    .execute<{ id: string }>();
  expect(left.map((row) => row.id).sort()).toEqual([
    'prune-test-5',
    'prune-test-6',
  ]);
  // A pass stops at its time budget and leaves the rest to the next hour.
  await connection.query
    .insertInto('mutationReceipts')
    .values(
      Array.from({ length: 4 }, (_, index) => ({
        id: `prune-late-${index}`,
        digest: 'x',
        result: null,
        expiresAt: past,
      })),
    )
    .execute();
  expect(
    await pruneExpiredReceipts(connection, { batch: 1, budgetMs: 0 }),
  ).toBe(1);
  expect(await pruneExpiredReceipts(connection, { batch: 1 })).toBe(3);
});

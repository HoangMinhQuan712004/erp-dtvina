// @vitest-environment node
import { expect } from 'vitest';

import {
  anonymous,
  approvedJournal,
  call,
  test,
  world,
} from './accounting-b12-world.js';

/**
 * B12 screens (U11-B12): the three choice routes the repost form and the ledger merge form read. Each answers 401 without a
 * session and 403 without the permission; the voucher list holds approved vouchers of the type only; the account list follows
 * the rule of ERPNext's `get_accounts` (same root type, same group flag, same account type, not the ones already taken).
 */
test('the repost types route names the types that post and the ones the settings allow', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const url = '/accounting/repost/types';
  expect((await anonymous(testApp, url)).status).toBe(401);
  expect((await call(w.stranger, url)).status).toBe(403);
  const reply = await call(w.admin, url);
  expect(reply.status).toBe(200);
  expect(reply.body.data.postable).toEqual(
    expect.arrayContaining(['journalEntry', 'paymentEntry', 'salesInvoice', 'purchaseInvoice']),
  );
  expect(reply.body.data.allowed).toEqual(
    expect.arrayContaining(['journalEntry']),
  );
});

test('the voucher choices hold the approved vouchers of one type and refuse a stranger', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const id = await approvedJournal(w, '2026-02-03', [
    ['111', 10, 0],
    ['31', 0, 10],
  ]);
  const url = '/accounting/repost/voucherChoices?type=journalEntry';
  expect((await anonymous(testApp, url)).status).toBe(401);
  expect((await call(w.stranger, url)).status).toBe(403);
  const reply = await call(w.admin, url);
  expect(reply.status).toBe(200);
  expect(reply.body.data.map((row: { id: string }) => row.id)).toContain(id);
  // Searching by the number must work on every dialect (ILIKE is not SQLite): a number found, a stranger's text finds nothing.
  const number = reply.body.data.find((row: { id: string }) => row.id === id).number as string;
  const found = await call(w.admin, `${url}&search=${encodeURIComponent(number.toLowerCase())}`);
  expect(found.status).toBe(200);
  expect(found.body.data.map((row: { id: string }) => row.id)).toContain(id);
  const missing = await call(w.admin, `${url}&search=${encodeURIComponent('zz%_no')}`);
  expect(missing.status).toBe(200);
  expect(missing.body.data).toEqual([]);
  const none = await call(w.admin, '/accounting/repost/voucherChoices?type=uom');
  expect(none.body.data).toEqual([]);
});

test('the merge account choices follow the root type, the group flag and the account type', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const base = '/accounting/ledgerMerges/accountChoices?rootType=asset';
  expect((await anonymous(testApp, base)).status).toBe(401);
  expect((await call(w.stranger, base)).status).toBe(403);
  type Choice = { id: string; rootType: string; isGroup: boolean; accountType: string | null };
  const all = await call(w.admin, base);
  expect(all.status).toBe(200);
  const rows = all.body.data as Choice[];
  expect(rows.length).toBeGreaterThan(1);
  expect(rows.every((row) => row.rootType === 'asset')).toBe(true);
  const leaf = rows.find((row) => !row.isGroup && row.accountType)!;
  const same = await call(
    w.admin,
    `${base}&isGroup=false&accountType=${encodeURIComponent(leaf.accountType!)}`,
  );
  const sameRows = same.body.data as Choice[];
  expect(sameRows.map((row) => row.id)).toContain(leaf.id);
  expect(sameRows.every((row) => !row.isGroup && row.accountType === leaf.accountType)).toBe(true);
  const without = await call(
    w.admin,
    `${base}&isGroup=false&accountType=${encodeURIComponent(leaf.accountType!)}&exclude=${leaf.id}`,
  );
  expect((without.body.data as Choice[]).map((row) => row.id)).not.toContain(leaf.id);
  const groups = await call(w.admin, `${base}&isGroup=true`);
  const groupRows = groups.body.data as Choice[];
  expect(groupRows.length).toBeGreaterThan(0);
  expect(groupRows.every((row) => row.isGroup)).toBe(true);
});

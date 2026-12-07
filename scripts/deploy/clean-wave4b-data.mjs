#!/usr/bin/env node
/**
 * The wave 4b cut of `clean-test-data.mjs` (same steps and flags, same order of deletes): it matches ONLY text that starts with
 * "[e2e] wave4b" and never the two baseline records of the payment screens. Read the original's notes below.
 *
 * Removes the test data that Playwright runs, the smoke test and hand checks leave on a Docker environment.
 *
 *   node scripts/deploy/clean-test-data.mjs [staging] [--apply] [--keep-ledger] [--json <file>]
 *
 * Dry run by default: it only prints what it would do. `--apply` does it. Safe to run again: with nothing left it
 * prints 0 and exits 0.
 *
 * What counts as test data (nothing else is touched):
 *   1. a record of a document type or catalog (GET /api/documents) with a text field that starts with "[e2e]" or
 *      "[smoke]" (the prefix every test writes), and
 *   2. a document that names such a catalog record in one of its header fields (a test invoice for a test customer
 *      whose own fields carry no prefix), and
 *   3. a print template, saved financial report run, custom report or Inbox message of the signed-in account whose
 *      name or title starts with the prefix.
 * Lines are not read: a real document whose lines name a test item is kept, and the item stays ("in use").
 *
 * It goes through the application like a person: `POST .../cancel` for a submitted document (that posts the reversing
 * ledger entries), then `DELETE /api/documents/:type/records/:id` for a draft, returned or cancelled document and for a
 * catalog record (the cancelled-document delete is ERPNext's `on_trash`, `.agents/rules/accounting.md`). Nothing is
 * written to the database by SQL. Deleting a record removes its attachments and their objects in the bucket through the
 * same service. Passes repeat until one deletes nothing, because a record can only go after the records that name it
 * (a catalog record after the documents that name it).
 *
 * Accounts Settings `deleteLinkedLedgerEntries` decides whether deleting a cancelled voucher also deletes its general
 * ledger, payment ledger and advance rows. `--apply` turns it ON for the run, so the test entries leave the ledger with
 * their documents, and puts the value it found back when the run ends (also when it fails or is interrupted); with
 * `--keep-ledger` it leaves the setting as it is. It stops before deleting anything when the ledger is immutable
 * (`enableImmutableLedger`: a cancelled document cannot be deleted then).
 *
 * Sign-in: SMOKE_USERNAME / SMOKE_PASSWORD, or E2E_EMAIL / E2E_PASSWORD (both from the environment, never printed).
 * The account must hold the delete and cancel actions (the test account is a super administrator).
 */
import { readFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const keepLedger = args.includes('--keep-ledger');
const jsonIndex = args.indexOf('--json');
const jsonFile = jsonIndex >= 0 ? args[jsonIndex + 1] : undefined;
const envName =
  args.find((arg, index) => !arg.startsWith('--') && index !== jsonIndex + 1) ??
  'staging';
const envDir = process.env.ENV_DIR ?? `/srv/erp/${envName}`;
const envFile = Object.fromEntries(
  readFileSync(`${envDir}/.env`, 'utf8')
    .split('\n')
    .filter((line) => /^[A-Z_0-9]+=/u.test(line))
    .map((line) => [
      line.slice(0, line.indexOf('=')),
      line.slice(line.indexOf('=') + 1),
    ]),
);
const root = new URL(
  process.env.APP_URL ??
    `${envFile.APP_PUBLIC_ORIGIN || `http://127.0.0.1:${envFile.APP_PORT}`}${envFile.APP_BASE_PATH ?? '/main'}`,
);
const base = root.href.replace(/\/$/u, '');
const origin = root.origin;

/** The prefix the wave 4b tests write: only what carries it goes, no other test data and no `[e2e] audit` record. */
const TEST_PREFIX = /^\s*\[e2e\] wave4b(?! baseline)/iu;
/** The two records the payment baseline images are taken from stay (`tests/playwright/payment-baseline.test.ts`). */
const KEEP_IDS = new Set([
  '5b415d60-1f80-4164-8c12-374b1844892b',
  'a86117da-11f3-4fbe-8d74-842b736cb4b6',
]);
const isTestText = (value) =>
  typeof value === 'string' && TEST_PREFIX.test(value);

// --- HTTP with a cookie jar ---------------------------------------------------------------------------------------
let cookie = '';
async function http(url, init = {}, attempt = 0) {
  const headers = { origin, ...(cookie ? { cookie } : {}), ...init.headers };
  const response = await fetch(
    url.startsWith('http') ? url : `${base}/api${url}`,
    { ...init, headers },
  );
  const set = response.headers.getSetCookie?.() ?? [];
  if (set.length) {
    const jar = new Map(
      cookie
        .split('; ')
        .filter(Boolean)
        .map((pair) => pair.split(/=(.*)/su).slice(0, 2)),
    );
    for (const line of set) {
      const [pair] = line.split(';');
      const [name, value] = pair.split(/=(.*)/su);
      jar.set(name, value);
    }
    cookie = [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
  }
  if (response.status === 429 && attempt < 6) {
    const wait = Number(response.headers.get('retry-after')) || 2 ** attempt;
    await new Promise((resolve) => setTimeout(resolve, wait * 1000));
    return http(url, init, attempt + 1);
  }
  return response;
}
async function json(url, { method = 'GET', body } = {}) {
  const response = await http(url, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(method === 'GET'
        ? {}
        : { 'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}` }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let parsed = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { raw: text.slice(0, 200) };
  }
  return { status: response.status, data: parsed.data, error: parsed.error };
}

const username = process.env.SMOKE_USERNAME ?? process.env.E2E_EMAIL;
const password = process.env.SMOKE_PASSWORD ?? process.env.E2E_PASSWORD;
if (!username || !password) {
  console.error(
    'Set SMOKE_USERNAME and SMOKE_PASSWORD (or E2E_EMAIL and E2E_PASSWORD).',
  );
  process.exit(2);
}
const signIn = await json('/auth/sign-in/username', {
  method: 'POST',
  body: { username, password },
});
if (signIn.status !== 200) {
  console.error(`Sign-in failed: HTTP ${signIn.status}`);
  process.exit(2);
}

// --- Read everything ----------------------------------------------------------------------------------------------
async function listAll(type) {
  const items = [];
  for (let offset = 0; ; offset += 200) {
    const reply = await json(
      `/documents/${type}/records?limit=200&offset=${offset}&includeCancelled=true`,
    );
    if (reply.status !== 200)
      return {
        items,
        error: `HTTP ${reply.status} ${reply.error?.reason ?? ''}`,
      };
    items.push(...reply.data.items);
    if (!reply.data.hasMore) return { items };
  }
}

const typesReply = await json('/documents');
if (typesReply.status !== 200) {
  console.error(`Cannot list the document types: HTTP ${typesReply.status}`);
  process.exit(2);
}
const typeKeys = typesReply.data.map((type) => type.key);

/** Test records found, by type: { id, label, status, reason, isCatalog }. */
async function inventory() {
  const found = new Map();
  const testIds = new Set();
  const records = new Map();
  for (const type of typeKeys) {
    const { items, error } = await listAll(type);
    if (error) console.log(`skip ${type}: ${error}`);
    records.set(type, items);
    for (const item of items) {
      if (Object.values(item).some(isTestText)) testIds.add(item.id);
    }
  }
  for (const [type, items] of records) {
    for (const item of items) {
      const own = Object.entries(item).find(([, value]) => isTestText(value));
      let reason = own ? `${own[0]} starts with the test prefix` : undefined;
      if (!reason) {
        const named = Object.entries(item).find(
          ([key, value]) =>
            typeof value === 'string' &&
            value !== item.id &&
            key !== 'id' &&
            testIds.has(value),
        );
        if (named) reason = `${named[0]} names a test record`;
      }
      if (!reason || KEEP_IDS.has(item.id)) continue;
      const list = found.get(type) ?? [];
      list.push({
        type,
        id: item.id,
        label: item.number ?? item.code ?? item.name ?? item.id,
        status: item.status ?? (item.active === false ? 'off' : 'catalog'),
        isCatalog: item.status === undefined,
        reason,
      });
      found.set(type, list);
    }
  }
  return found;
}

const summary = {
  apply,
  env: envName,
  deleted: {},
  cancelled: {},
  stay: {},
  extras: {},
};
const bump = (table, key, n = 1) => {
  table[key] = (table[key] ?? 0) + n;
};

const found = await inventory();
const total = [...found.values()].flat().length;
console.log(`${apply ? 'APPLY' : 'DRY RUN'} on ${envName} (${base})`);
for (const [type, list] of found) {
  const byStatus = {};
  for (const record of list) bump(byStatus, record.status);
  console.log(
    `  ${type}: ${list.length} (${Object.entries(byStatus)
      .map(([s, n]) => `${s} ${n}`)
      .join(', ')})`,
  );
}

// --- Extras outside the document service ---------------------------------------------------------------------------
async function extras() {
  const out = [];
  const templates = await json('/print/templates');
  for (const row of templates.data?.items ?? templates.data ?? [])
    if (isTestText(row.name) || isTestText(row.title))
      out.push({
        kind: 'printTemplate',
        id: row.id,
        label: row.name ?? row.title,
        path: `/print/templates/${row.id}`,
      });
  const runs = await json('/accounting/financial/runs');
  for (const row of runs.data?.items ?? runs.data ?? [])
    if (isTestText(row.name) || isTestText(row.title))
      out.push({
        kind: 'financialRun',
        id: row.id,
        label: row.name ?? row.title,
        path: `/accounting/financial/runs/${row.id}`,
      });
  const reports = await json('/accounting/customReports');
  for (const row of reports.data?.items ?? reports.data ?? [])
    if (isTestText(row.name))
      out.push({
        kind: 'customReport',
        id: row.id,
        label: row.name,
        path: `/accounting/customReports/${row.id}`,
      });
  const inbox = await json('/notificationInApp/messages?limit=200');
  for (const row of inbox.data?.items ?? inbox.data ?? [])
    if (isTestText(row.title) || isTestText(row.subject))
      out.push({
        kind: 'inboxMessage',
        id: row.id,
        label: row.title ?? row.subject,
        path: `/notificationInApp/messages/${row.id}`,
      });
  return out;
}
const extraRows = await extras();
for (const row of extraRows) bump(summary.extras, row.kind);
if (extraRows.length) console.log(`  other: ${JSON.stringify(summary.extras)}`);

if (!apply) {
  console.log(
    `Would handle ${total + extraRows.length} records.${total + extraRows.length ? ' Run again with --apply.' : ''}`,
  );
  if (jsonFile)
    writeFileSync(
      jsonFile,
      JSON.stringify({ ...summary, found: Object.fromEntries(found) }, null, 1),
    );
  process.exit(0);
}

// --- Apply ---------------------------------------------------------------------------------------------------------
// The setting that makes deleting a cancelled voucher delete its ledger rows too: on for the run, put back at the end.
const SETTINGS = '/accounting/settings';
const before = await json(SETTINGS);
if (before.status !== 200) {
  console.error(`Cannot read the accounting settings: HTTP ${before.status}`);
  process.exit(2);
}
if (before.data.enableImmutableLedger === true) {
  console.error(
    'The ledger is immutable: the application does not delete cancelled documents then. Nothing was changed.',
  );
  process.exit(2);
}
const ledgerWas = before.data.deleteLinkedLedgerEntries === true;
let ledgerSwitched = false;
async function putLedger(value) {
  const reply = await json(SETTINGS, {
    method: 'PUT',
    body: { deleteLinkedLedgerEntries: value },
  });
  if (reply.status >= 300)
    throw new Error(`deleteLinkedLedgerEntries=${value}: HTTP ${reply.status}`);
}
async function restoreLedger() {
  if (!ledgerSwitched) return;
  ledgerSwitched = false;
  await putLedger(ledgerWas);
  console.log(`deleteLinkedLedgerEntries put back to ${ledgerWas}`);
}
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    void restoreLedger().finally(() => process.exit(130));
  });
if (!keepLedger && !ledgerWas) {
  await putLedger(true);
  ledgerSwitched = true;
  console.log('deleteLinkedLedgerEntries turned on for this run (it was off)');
}

let pending = [...found.values()].flat();
const stay = new Map(); // `${type}:${id}` -> reason
try {
  for (let pass = 1; pending.length && pass <= 60; pass += 1) {
    let progress = 0;
    const next = [];
    for (const record of pending) {
      const where = `/documents/${record.type}/records/${record.id}`;
      if (
        !record.isCatalog &&
        !['draft', 'returned', 'cancelled'].includes(record.status)
      ) {
        const cancelled = await json(`${where}/cancel`, {
          method: 'POST',
          body: { reason: 'Test data cleanup' },
        });
        if (cancelled.status < 300) {
          bump(summary.cancelled, record.type);
          progress += 1;
          // Deleted in the next pass: the documents below it go first.
          record.status = 'cancelled';
        } else {
          record.lastError = `cancel HTTP ${cancelled.status} ${cancelled.error?.reason ?? ''}`;
        }
        next.push(record);
        continue;
      }
      const reply = await json(where, { method: 'DELETE' });
      if (reply.status === 204 || reply.status === 404) {
        bump(summary.deleted, record.type);
        progress += 1;
      } else {
        next.push(record);
        record.lastError = `delete HTTP ${reply.status} ${reply.error?.reason ?? ''}`;
      }
    }
    pending = next;
    console.log(`pass ${pass}: ${progress} done, ${pending.length} waiting`);
    if (!progress) break;
  }
} finally {
  await restoreLedger();
}
for (const record of pending)
  stay.set(`${record.type}:${record.id}`, {
    record,
    why: record.lastError ?? 'not removed',
  });

for (const row of extraRows) {
  const reply = await json(row.path, { method: 'DELETE' });
  if (reply.status < 300 || reply.status === 404)
    bump(summary.deleted, row.kind);
  else
    stay.set(`${row.kind}:${row.id}`, {
      record: row,
      why: `HTTP ${reply.status} ${reply.error?.reason ?? ''}`,
    });
}

for (const { record, why } of stay.values())
  bump(summary.stay, `${record.type ?? record.kind}: ${why}`);
console.log('deleted:', JSON.stringify(summary.deleted));
console.log('cancelled first:', JSON.stringify(summary.cancelled));
console.log('stay:', JSON.stringify(summary.stay));
if (jsonFile) writeFileSync(jsonFile, JSON.stringify(summary, null, 1));

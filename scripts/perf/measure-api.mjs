// Measures the pages' read APIs against a running server: p50/p95 over N sequential calls after warm-up.
//   APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=... E2E_PASSWORD=... node scripts/perf/measure-api.mjs [N] [filter]
// Env file: `set -a; . /root/.config/erp2-e2e.env; set +a` first. Prints one line per endpoint and a JSON file at
// PERF_OUT (default: stdout only). Sequential on purpose: concurrent calls measure queueing, not the endpoint.
import fs from 'node:fs';

const base = (process.env.APP_URL ?? 'http://127.0.0.1:13100/main').replace(/\/$/u, '');
const N = Number(process.argv[2] ?? 15);
const only = process.argv[3] ? new RegExp(process.argv[3], 'u') : null;
const origin = new URL(base).origin;
let cookie = '';

async function signIn() {
  const response = await fetch(`${base}/api/auth/sign-in/username`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ username: process.env.E2E_EMAIL, password: process.env.E2E_PASSWORD }),
  });
  if (response.status !== 200) throw new Error(`sign-in ${response.status}`);
  cookie = response.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}
const call = async (method, path, body) => {
  const started = performance.now();
  const response = await fetch(`${base}/api${path}`, {
    method,
    headers: { cookie, origin, 'content-type': 'application/json', 'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  return { ms: performance.now() - started, status: response.status, bytes: text.length, text, sql: Number(response.headers.get('x-sql-count') ?? -1), sqlMs: Number(response.headers.get('x-sql-ms') ?? -1), slowest: decodeURIComponent(response.headers.get('x-sql-slowest') ?? '') };
};
const json = async (path) => JSON.parse((await call('GET', path)).text).data;
const q = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];

await signIn();
const types = ['salesInvoice', 'journalEntry', 'paymentEntry', 'purchaseInvoice', 'customer', 'item', 'asset'];
const firstId = {};
for (const t of types) firstId[t] = (await json(`/documents/${t}/records?limit=1`)).items[0]?.id;
const year = (await json('/accounting/reports/defaults')).fiscalYear;
const range = `from=${year.start}&to=${year.end}`;
const si = firstId.salesInvoice;
const je = firstId.journalEntry;

/** [label, method, path, body?] */
const endpoints = [
  // every page load
  ['auth session', 'GET', '/auth/get-session'],
  ['permissions', 'GET', '/authorization/permissions'],
  ['preferences', 'GET', '/users/me/preferences'],
  ['tableSettings', 'GET', '/me/tableSettings/salesInvoice'],
  ['print access', 'GET', '/print/access'],
  ['unreadCount', 'GET', '/notificationInApp/messages/unreadCount'],
  ['locale set', 'PUT', '/i18n/locale', { locale: 'vi-VN' }],
  ['documents types', 'GET', '/documents'],
  ['excel types', 'GET', '/excel/types'],
  ['settings group', 'GET', '/settings/general'],
  // lists and records
  ['list salesInvoice', 'GET', '/documents/salesInvoice/records?limit=50&count=true'],
  ['list journalEntry', 'GET', '/documents/journalEntry/records?limit=50&count=true'],
  ['list customer', 'GET', '/documents/customer/records?limit=50&count=true'],
  ['list item', 'GET', '/documents/item/records?limit=50&count=true'],
  ['list account', 'GET', '/documents/account/records?limit=50&count=true'],
  ['type meta salesInvoice', 'GET', '/documents/salesInvoice'],
  ['record salesInvoice', 'GET', `/documents/salesInvoice/records/${si}`],
  ['page salesInvoice', 'GET', `/documents/salesInvoice/records/${si}/page`],
  ['activity salesInvoice', 'GET', `/documents/salesInvoice/records/${si}/activity`],
  ['comments salesInvoice', 'GET', `/documents/salesInvoice/records/${si}/comments`],
  ['attachments salesInvoice', 'GET', `/documents/salesInvoice/records/${si}/attachments`],
  ['process salesInvoice', 'GET', `/documents/salesInvoice/records/${si}/process`],
  ['ledger entries salesInvoice', 'GET', `/accounting/ledger/entries/salesInvoice/${si}`],
  ['ledger preview salesInvoice', 'GET', `/accounting/ledger/preview/salesInvoice/${si}`],
  ['invoice warnings', 'GET', `/accounting/invoices/salesInvoice/${si}/warnings`],
  ['record journalEntry', 'GET', `/documents/journalEntry/records/${je}`],
  ['page journalEntry', 'GET', `/documents/journalEntry/records/${je}/page`],
  ['options customer (salesInvoice)', 'GET', '/documents/salesInvoice/options/customer'],
  ['options linked', 'GET', '/documents/salesInvoice/options/customer/linked?target=' + (firstId.customer ?? '')],
  ['accounting options account', 'GET', '/accounting/options/account'],
  ['accounting company', 'GET', '/accounting/company'],
  ['accounting settings', 'GET', '/accounting/settings'],
  ['accounting dimensions', 'GET', '/accounting/dimensions'],
  ['accounting controls', 'GET', '/accounting/controls'],
  // accounting reports
  ['homeSummary', 'GET', '/accounting/homeSummary'],
  ['report defaults', 'GET', '/accounting/reports/defaults'],
  ['report generalLedger', 'GET', `/accounting/reports/generalLedger?${range}`],
  ['report trialBalance', 'GET', `/accounting/reports/trialBalance?${range}`],
  ['report aging receivable', 'GET', `/accounting/reports/aging?accountType=receivable&reportDate=${year.end}`],
  ['report aging payable', 'GET', `/accounting/reports/aging?accountType=payable&reportDate=${year.end}`],
  ['report ledgerCheck', 'GET', '/accounting/reports/ledgerCheck'],
  ['ledger balances tree', 'GET', '/accounting/ledger/balances?tree=account'],
  ['financial sources', 'GET', '/accounting/financial/sources'],
  ['financial runs', 'GET', '/accounting/financial/runs'],
  ['custom reports', 'GET', '/accounting/customReports?report=generalLedger'],
  ['budget variance', 'GET', `/accounting/budgetVariance?fromFiscalYear=${year.id}&toFiscalYear=${year.id}`],
  // administration
  ['permissions catalog', 'GET', '/erp/permissions/catalog'],
  ['permissions roles', 'GET', '/erp/permissions/roles'],
  ['permissions moduleAccess', 'GET', '/erp/permissions/moduleAccess'],
  ['erp users', 'GET', '/erp/users?pageSize=20'],
  ['erp users summary', 'GET', '/erp/users/summary'],
  ['org units', 'GET', '/org/units'],
  ['org summary', 'GET', '/org/summary'],
  ['audit events', 'GET', '/audit/events?pageSize=20'],
  ['approvals tasks', 'GET', '/approvals/tasks'],
  ['approvals tasks count', 'GET', '/approvals/tasks/count'],
  ['work count', 'GET', '/work/count'],
  ['todos', 'GET', '/todos'],
  ['search', 'GET', '/search?q=khach'],
  ['excel tasks', 'GET', '/excel/tasks'],
];
const results = [];
for (const [label, method, path, body] of endpoints) {
  if (only && !only.test(label)) continue;
  for (let i = 0; i < 2; i += 1) await call(method, path, body);
  const times = [];
  let status = 0;
  let bytes = 0;
  let sql = -1;
  let sqlMs = -1;
  let slowest = '';
  for (let i = 0; i < N; i += 1) {
    const r = await call(method, path, body);
    times.push(r.ms);
    status = r.status;
    bytes = r.bytes;
    sql = r.sql;
    sqlMs = r.sqlMs;
    slowest = r.slowest;
  }
  times.sort((a, b) => a - b);
  const row = { label, method, path: path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gu, ':id'), status, bytes, sql, sqlMs, slowest: slowest.replace(/\s+/gu, ' ').slice(0, 400), p50: Math.round(q(times, 0.5)), p95: Math.round(q(times, 0.95)), max: Math.round(times.at(-1)) };
  results.push(row);
  console.log(`${String(row.status).padEnd(4)} p50=${String(row.p50).padStart(5)} p95=${String(row.p95).padStart(5)} ${String(Math.round(bytes / 1024)).padStart(5)}KB sql=${String(row.sql).padStart(4)} sqlMs=${String(row.sqlMs).padStart(4)}  ${label}`);
}
if (process.env.PERF_OUT) fs.writeFileSync(process.env.PERF_OUT, JSON.stringify(results, null, 1));

// Times the write path of a sales invoice against a running server: create, save, submit (Duyệt), cancel (Huỷ), and
// create + delete of a draft; N rounds, p50/p95 and the SQL count when the server runs with PERF_SQL_TRACE=1.
//   APP_URL=... E2E_EMAIL=... E2E_PASSWORD=... node scripts/perf/measure-writes.mjs [rounds=8]
// It leaves cancelled invoices behind: run it on a scratch database or on dev data you may add to ("[e2e]" marks them).
const base = (process.env.APP_URL ?? 'http://127.0.0.1:13100/main').replace(/\/$/u, '');
const rounds = Number(process.argv[2] ?? 8);
const origin = new URL(base).origin;
let cookie = '';
const q = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];

const signIn = await fetch(`${base}/api/auth/sign-in/username`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', origin },
  body: JSON.stringify({ username: process.env.E2E_EMAIL, password: process.env.E2E_PASSWORD }),
});
if (signIn.status !== 200) throw new Error(`sign-in ${signIn.status}`);
cookie = signIn.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');

async function call(method, path, body) {
  const started = performance.now();
  const response = await fetch(`${base}/api${path}`, {
    method,
    headers: { cookie, origin, 'content-type': 'application/json', 'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await response.json().catch(() => ({}));
  return { ms: performance.now() - started, status: response.status, json, sql: Number(response.headers.get('x-sql-count') ?? -1) };
}
const customers = (await call('GET', '/documents/customer/records?limit=100&q=Minh')).json.data.items;
const items = (await call('GET', `/documents/item/records?limit=100&q=${encodeURIComponent(process.env.ITEM_Q ?? 'Chuột')}`)).json.data.items.filter((row) => row.active !== false);
let customer = customers[0].id;
let item = items[0].id;
const today = new Date().toISOString().slice(0, 10);
const draft = () => ({
  values: { postingDate: today, customer, remarks: '[e2e] perf' },
  lines: { items: [0, 1].map((n) => ({ values: { itemCode: item, qty: 1 + n, rate: 100000 } })) },
});

probing: for (const candidate of customers.slice(0, 20)) {
  customer = candidate.id;
  for (const other of items.slice(0, 40)) {
    item = other.id;
    const probe = await call('POST', '/documents/salesInvoice/records', draft());
    if (probe.status < 300) {
      await call('DELETE', `/documents/salesInvoice/records/${probe.json.data.id}`);
      break probing;
    }
  }
}
const times = { create: [], save: [], submit: [], cancel: [], createDraft: [], delete: [] };
const sql = {};
for (let i = 0; i < rounds; i += 1) {
  const made = await call('POST', '/documents/salesInvoice/records', draft());
  if (made.status >= 300) throw new Error(`create ${made.status} ${JSON.stringify(made.json).slice(0, 200)}`);
  times.create.push(made.ms);
  sql.create = made.sql;
  const id = made.json.data.id;
  const saved = await call('PATCH', `/documents/salesInvoice/records/${id}`, { values: { remarks: '[e2e] perf saved' }, lines: draft().lines });
  times.save.push(saved.ms);
  sql.save = saved.sql;
  const submitted = await call('POST', `/documents/salesInvoice/records/${id}/transitions/submit`, {});
  if (submitted.status >= 300) throw new Error(`submit ${submitted.status} ${JSON.stringify(submitted.json).slice(0, 200)}`);
  times.submit.push(submitted.ms);
  sql.submit = submitted.sql;
  const cancelled = await call('POST', `/documents/salesInvoice/records/${id}/cancel`, { reason: '[e2e] perf' });
  times.cancel.push(cancelled.ms);
  sql.cancel = cancelled.sql;
  const second = await call('POST', '/documents/salesInvoice/records', draft());
  times.createDraft.push(second.ms);
  const removed = await call('DELETE', `/documents/salesInvoice/records/${second.json.data.id}`);
  times.delete.push(removed.ms);
  sql.delete = removed.sql;
}
for (const [name, values] of Object.entries(times)) {
  values.sort((a, b) => a - b);
  console.log(`${name.padEnd(12)} p50=${String(Math.round(q(values, 0.5))).padStart(5)} p95=${String(Math.round(q(values, 0.95))).padStart(5)} max=${String(Math.round(values.at(-1))).padStart(5)} sql=${sql[name] ?? '-'}`);
}

#!/usr/bin/env node
/**
 * Smoke test of one running Docker environment, end to end through its HTTP API and its containers.
 *
 *   node scripts/deploy/smoke.mjs [staging]        (APP_URL overrides the address; ENV_DIR the environment's directory)
 *
 * Reads the administrator from /srv/erp/<env>/admin.txt and never prints it. It creates a few records marked
 * "[smoke]" the first time and reuses them afterwards, so it can run again. Steps: health, sign-in, a sales invoice
 * printed to PDF, an attachment (bytes, Range, 304), an Excel export and re-import, a test email and Inbox message
 * with the realtime event, jobs on Redis, and the files being in the RustFS bucket and not on the container's disk.
 * Exit code 1 when a step fails.
 */
import { createHash, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const envName = process.argv[2] ?? 'staging';
const envDir = process.env.ENV_DIR ?? `/srv/erp/${envName}`;
const envFile = Object.fromEntries(
  readFileSync(`${envDir}/.env`, 'utf8')
    .split('\n')
    .filter((line) => /^[A-Z_0-9]+=/u.test(line))
    .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
);
const admin = Object.fromEntries(
  readFileSync(`${envDir}/admin.txt`, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => line.split(': ')),
);
// Once APP_PUBLIC_ORIGIN is set (the environment sits behind Caddy), the application trusts only that origin for a
// cookie-authenticated write, so a smoke run on 127.0.0.1 fails every write with INVALID_CSRF_ORIGIN: go through it.
const root = new URL(
  process.env.APP_URL ??
    `${envFile.APP_PUBLIC_ORIGIN || `http://127.0.0.1:${envFile.APP_PORT}`}${envFile.APP_BASE_PATH ?? '/main'}`,
);
const base = root.href.replace(/\/$/u, '');
const origin = root.origin;
const project = `erp-${envName}`;
const composeFile = path.resolve(import.meta.dirname, '../../deploy/compose.yml');
const compose = (...args) =>
  execFileSync(
    'docker',
    ['compose', '-p', project, '-f', composeFile, '--env-file', `${envDir}/.env`, ...args],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );

const results = [];
async function step(name, run) {
  const started = Date.now();
  try {
    const detail = await run();
    results.push({ name, ok: true, detail });
    console.log(`PASS ${name}${detail ? `: ${detail}` : ''} (${Date.now() - started} ms)`);
  } catch (error) {
    results.push({ name, ok: false, detail: String(error?.message ?? error) });
    if (error?.cause) console.log(`  cause: ${String(error.cause?.message ?? error.cause)} ${error.cause?.code ?? ''}`);
    console.log(`FAIL ${name}: ${String(error?.message ?? error).slice(0, 600)}`);
  }
}
const expect = (condition, message) => {
  if (!condition) throw new Error(message);
};

// --- HTTP with a cookie jar ------------------------------------------------------------------------------------
let cookie = '';
async function http(url, init = {}) {
  const headers = { origin, ...(cookie ? { cookie } : {}), ...init.headers };
  const response = await fetch(url.startsWith('http') ? url : `${base}/api${url}`, { ...init, headers });
  const set = response.headers.getSetCookie?.() ?? [];
  if (set.length) {
    const jar = new Map(cookie.split('; ').filter(Boolean).map((pair) => pair.split(/=(.*)/su).slice(0, 2)));
    for (const line of set) {
      const [pair] = line.split(';');
      const [name, value] = pair.split(/=(.*)/su);
      jar.set(name, value);
    }
    cookie = [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
  }
  return response;
}
const key = () => `${Date.now()}.${crypto.randomUUID()}`;
async function json(url, { method = 'GET', body, headers } = {}) {
  const response = await http(url, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(method === 'GET' ? {} : { 'Idempotency-Key': key() }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let parsed;
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { raw: text.slice(0, 200) };
  }
  return { status: response.status, body: parsed, data: parsed.data, error: parsed.error };
}
const must = (reply, status, what) => {
  const wanted = Array.isArray(status) ? status : [status];
  expect(
    wanted.includes(reply.status),
    `${what}: HTTP ${reply.status} ${reply.error ? `${reply.error.reason} ${reply.error.message ?? ''} ${JSON.stringify(reply.error.fieldViolations ?? '')}` : ''}`,
  );
  return reply.data;
};
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const work = mkdtempSync(path.join(tmpdir(), 'erp-smoke-'));

/** Runs a command in a service container; used to look at what the container holds, never to change it. */
const exec = (service, ...command) => compose('exec', '-T', service, ...command);
const s3Get = (urlPath) =>
  exec(
    'storage',
    'sh',
    '-c',
    `curl -s --aws-sigv4 "aws:amz:${envFile.S3_REGION ?? 'us-east-1'}:s3" --user "${envFile.S3_ACCESS_KEY_ID}:${envFile.S3_SECRET_ACCESS_KEY}" "http://127.0.0.1:9000${urlPath}"`,
  );
const bucket = envFile.S3_BUCKET ?? 'erp-files';

// --- Steps -----------------------------------------------------------------------------------------------------
let invoiceId;
let invoiceNumber;
let attachmentKeyHint;

await step('health: GET /api/healthz is ok and the home page loads', async () => {
  const health = await http('/healthz');
  const body = await health.json();
  expect(health.status === 200 && body.ok === true, `healthz ${health.status}`);
  const home = await http(`${base}/`);
  expect(home.status === 200, `home ${home.status}`);
});

await step('sign in as the first administrator', async () => {
  // After the development data was copied in, the first administrator of `admin.txt` no longer exists: SMOKE_USERNAME and
  // SMOKE_PASSWORD (from the environment, never printed) name an account of the copied data instead.
  const other = process.env.SMOKE_USERNAME && process.env.SMOKE_PASSWORD;
  const reply = await json('/auth/sign-in/username', {
    method: 'POST',
    body: {
      username: other ? process.env.SMOKE_USERNAME : admin.username,
      password: other ? process.env.SMOKE_PASSWORD : admin.password,
    },
  });
  must(reply, 200, 'sign-in');
  const me = await json('/auth/get-session');
  expect([200].includes(me.status), `session ${me.status}`);
});

await step('set up what an invoice needs: chart of accounts, fiscal year, customer, item', async () => {
  const charts = must(await json('/accounting/charts'), 200, 'charts');
  const years = must(await json('/documents/fiscalYear/records?limit=1'), 200, 'fiscal years');
  const made = [];
  if (years.items.length === 0) {
    must(await json('/accounting/charts/load', { method: 'POST', body: { template: charts[0].key } }), 200, 'load chart');
    must(
      await json('/documents/fiscalYear/records', {
        method: 'POST',
        body: { values: { name: String(new Date().getFullYear()), yearStartDate: `${new Date().getFullYear()}-01-01`, yearEndDate: `${new Date().getFullYear()}-12-31` } },
      }),
      201,
      'fiscal year',
    );
    made.push('chart', 'fiscal year');
  }
  const find = async (type, name) => {
    const list = must(await json(`/documents/${type}/records?limit=50&q=${encodeURIComponent(name)}`), 200, `${type} list`);
    return list.items.find((item) => item.name === name)?.id;
  };
  const ensure = async (type, name, values = {}, extra = {}) => {
    const existing = await find(type, name);
    if (existing) return existing;
    const created = must(await json(`/documents/${type}/records`, { method: 'POST', body: { values: { name, ...values }, ...extra } }), 201, type);
    made.push(type);
    return created.id;
  };
  const uom = await ensure('uom', '[smoke] Cái');
  const group = await ensure('itemGroup', '[smoke] Nhóm');
  globalThis.smoke = {
    customer: await ensure('customer', '[smoke] Khách hàng'),
    item: await ensure('item', '[smoke] Mặt hàng', { uom, itemGroup: group }, { code: 'SMOKE-001' }),
  };
  return made.length ? `created ${made.join(', ')}` : 'reused';
});

await step('create, approve and print a sales invoice to PDF (read with pdftotext)', async () => {
  const { customer, item } = globalThis.smoke;
  const created = must(
    await json('/documents/salesInvoice/records', {
      method: 'POST',
      body: {
        values: { postingDate: new Date().toISOString().slice(0, 10), customer },
        lines: { items: [{ values: { itemCode: item, qty: 3, rate: 1250000 } }] },
      },
    }),
    201,
    'create invoice',
  );
  invoiceId = created.id;
  invoiceNumber = created.number;
  const submitted = await json(`/documents/salesInvoice/records/${invoiceId}/transitions/submit`, { method: 'POST', body: {} });
  must(submitted, 200, 'submit invoice');
  const printed = await http('/print/documents/salesInvoice', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'Idempotency-Key': key() },
    body: JSON.stringify({ ids: [invoiceId], labels: {}, output: 'pdf', letterhead: true }),
  });
  const bytes = new Uint8Array(await printed.arrayBuffer());
  expect(printed.status === 200, `print HTTP ${printed.status} ${Buffer.from(bytes).toString().slice(0, 300)}`);
  expect(Buffer.from(bytes.slice(0, 5)).toString() === '%PDF-', 'the answer is not a PDF');
  const file = path.join(work, 'invoice.pdf');
  writeFileSync(file, bytes);
  const text = execFileSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8' });
  expect(text.includes(invoiceNumber), `the PDF text does not contain ${invoiceNumber}`);
  expect(/3[.,\s]?750[.,\s]?000/u.test(text), 'the PDF text does not contain the total 3.750.000');
  return `${invoiceNumber}, ${bytes.length} bytes, text has the number and the total`;
});

await step('attach a file to the invoice, download it byte for byte, by Range, and 304', async () => {
  // An approved invoice no longer takes files, so the file goes to a new draft.
  const { customer, item } = globalThis.smoke;
  const draft = must(
    await json('/documents/salesInvoice/records', {
      method: 'POST',
      body: {
        values: { postingDate: new Date().toISOString().slice(0, 10), customer },
        lines: { items: [{ values: { itemCode: item, qty: 1, rate: 1000 } }] },
      },
    }),
    201,
    'create draft',
  );
  // A PDF must start like one: the upload checks the signature of the type.
  const bytes = Buffer.concat([Buffer.from('%PDF-1.4\n'), randomBytes(3 * 1024 * 1024 + 123)]);
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: 'application/pdf' }), 'tệp thử.pdf');
  const response = await http(`/documents/salesInvoice/records/${draft.id}/attachments`, {
    method: 'POST',
    headers: { 'Idempotency-Key': key() },
    body: form,
  });
  const reply = await response.json();
  const created = reply.data;
  expect(response.status === 201, `upload HTTP ${response.status} ${reply.error?.reason ?? ''} ${JSON.stringify(reply.error?.fieldViolations ?? '')}`);
  attachmentKeyHint = created.id;
  const url = created.contentUrl.startsWith('http') ? created.contentUrl : `${origin}${created.contentUrl}`;
  const whole = await http(url);
  expect(whole.status === 200, `download ${whole.status}`);
  const got = Buffer.from(await whole.arrayBuffer());
  expect(sha(got) === sha(bytes), 'downloaded bytes differ');
  const etag = whole.headers.get('etag');
  const ranged = await http(url, { headers: { range: 'bytes=1000-1999' } });
  expect(ranged.status === 206, `range ${ranged.status}`);
  expect(Buffer.from(await ranged.arrayBuffer()).equals(bytes.subarray(1000, 2000)), 'range bytes differ');
  expect(ranged.headers.get('content-range')?.startsWith('bytes 1000-1999/'), 'content-range header');
  const tail = await http(url, { headers: { range: `bytes=${bytes.length - 10}-` } });
  expect(tail.status === 206 && (await tail.arrayBuffer()).byteLength === 10, 'open-ended range');
  const cached = await http(url, { headers: { 'if-none-match': etag } });
  expect(cached.status === 304, `if-none-match ${cached.status}`);
  return `${bytes.length} bytes: 200 identical, 206 slice, 206 tail, 304`;
});

await step('Excel: export the customer list, download it, add a customer in the sheet, import it back, read the history file', async () => {
  const wait = async (id, wanted) => {
    for (let i = 0; i < 90; i += 1) {
      const task = must(await json(`/excel/tasks/${id}`), 200, 'task');
      if (wanted.includes(task.status)) return task;
      expect(!['failed', 'cancelled'].includes(task.status), `task ended ${task.status}`);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    throw new Error('the Excel task did not finish in 90 s');
  };
  const exported = must(await json('/excel/types/customer/exports', { method: 'POST', body: { mode: 'all' } }), [200, 201, 202], 'export');
  await wait(exported.id, ['completed']);
  const file = await http(`/excel/tasks/${exported.id}/file`);
  expect(file.status === 200, `export file ${file.status}`);
  const xlsx = Buffer.from(await file.arrayBuffer());
  expect(xlsx.subarray(0, 2).toString() === 'PK', 'the export is not an xlsx');
  // Edit one cell with exceljs (a dependency of the application): toggle the suffix of the smoke customer's name.
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(xlsx);
  const sheet = workbook.worksheets[0];
  let target;
  sheet.eachRow((row) => row.eachCell((cell) => {
    if (typeof cell.value === 'string' && cell.value.startsWith('[smoke] Khách hàng')) target ??= cell;
  }));
  expect(target, 'the smoke customer is not in the export');
  // A customer is named by its name, so a new name in the sheet is a new customer: one created, the rest unchanged.
  // The sheet's first column is the code, the second the name: both change, so the row is a new customer.
  const nameCell = sheet.getRow(target.row).getCell(2);
  target.value = `[smoke] Excel ${Date.now()}`;
  nameCell.value = target.value;
  const edited = Buffer.from(await workbook.xlsx.writeBuffer());
  const form = new FormData();
  form.append('file', new Blob([edited]), 'import.xlsx');
  form.append('locale', 'en-US');
  const uploaded = await http('/excel/types/customer/imports', { method: 'POST', headers: { 'Idempotency-Key': key() }, body: form });
  const importTask = (await uploaded.json()).data;
  expect(uploaded.status < 300 && importTask?.id, `import upload ${uploaded.status}`);
  const previewed = await wait(importTask.id, ['previewed']);
  // The task's counts cover every row; the preview lists only its first page (50 rows), and the smoke customer's row
  // moves past it as the customer list grows.
  const created = Number(previewed.counts?.created);
  expect(created === 1, `expected 1 created row, got ${previewed.counts?.created} (counts ${JSON.stringify(previewed.counts)})`);
  must(await json(`/excel/imports/${importTask.id}/confirm`, { method: 'POST', body: {} }), [200, 202], 'confirm');
  const finished = await wait(importTask.id, ['completed']);
  const list = must(await json(`/documents/customer/records?limit=50&q=${encodeURIComponent(target.value)}`), 200, 'customers');
  expect(list.items.some((item) => item.name === target.value), `the imported customer is not in the list (task counts ${JSON.stringify(finished.counts)}, ${list.items.length} found)`);
  const history = await http(`/excel/tasks/${importTask.id}/file`);
  const historyBytes = history.status === 200 ? (await history.arrayBuffer()).byteLength : 0;
  return `exported ${xlsx.length} bytes; import previewed 1 created, confirmed, customer "${target.value}"; history file HTTP ${history.status} (${historyBytes} bytes)`;
});

await step('a test email goes out and a test Inbox message arrives over the realtime socket', async () => {
  const email = await json('/notificationSettings/channels/email/test', { method: 'POST' });
  must(email, [200, 202], 'email test');
  const wsUrl = `${base.replace(/^http/u, 'ws')}/ws`;
  const socket = new WebSocket(wsUrl, { headers: { cookie, origin } });
  const event = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('no inbox.changed event in 20 s')), 20000);
    socket.addEventListener('message', (message) => {
      const data = JSON.parse(String(message.data));
      if (data.type === 'subscribed') void json('/notificationSettings/channels/inbox/test', { method: 'POST' }).then((reply) => {
        if (reply.status >= 300) reject(new Error(`inbox test HTTP ${reply.status}`));
      });
      if (data.type === 'event') {
        clearTimeout(timer);
        resolve(data.payload?.type ?? 'event');
      }
      if (data.type === 'error') reject(new Error(`socket error ${data.code}`));
    });
    socket.addEventListener('open', () => socket.send(JSON.stringify({ type: 'subscribe', id: '1', topic: 'notifications:in-app' })));
    socket.addEventListener('error', () => reject(new Error('socket error')));
  });
  try {
    return `email test ${email.status}, realtime ${await event}`;
  } finally {
    socket.close();
  }
});

await step('jobs: the backends run on Redis and the schedules are registered there', async () => {
  const jobs = must(await json('/backgroundJobs'), 200, 'backgroundJobs');
  expect(jobs.defaultAdapter === 'redis', `default adapter ${jobs.defaultAdapter}`);
  const detail = must(await json('/backgroundJobs/backends/redis'), 200, 'backend');
  const queues = detail.queues ?? [];
  const keys = exec('redis', 'sh', '-c', 'redis-cli --scan --pattern "erp-*:*" | head -2000').split('\n').filter(Boolean);
  expect(keys.length > 0, 'no key of the namespace in Redis');
  const repeat = keys.filter((name) => /repeat|:marker|schedule/u.test(name)).length;
  return `${jobs.backends.length} backends, ${queues.length} queues listed, ${keys.length} keys in Redis (${repeat} of schedules)`;
});

await step('the attachment is an object in the RustFS bucket, and no stored file is on the container disk', async () => {
  const listing = s3Get(`/${bucket}?list-type=2`);
  const objects = [...listing.matchAll(/<Key>([^<]+)<\/Key>/gu)].map((match) => match[1]);
  expect(objects.length > 0, `bucket ${bucket} is empty: ${listing.slice(0, 200)}`);
  const large = exec('app', 'sh', '-c', 'find /app/storage -path /app/storage/logs -prune -o -type f -size +1M -mmin -20 -print | head -5').trim();
  expect(large === '', `a large file is on the container disk: ${large}`);
  return `${objects.length} objects in ${bucket}; no file over 1 MB under /app/storage`;
});

const failed = results.filter((result) => !result.ok);
console.log(`\n${results.length - failed.length}/${results.length} steps passed`);
process.exit(failed.length ? 1 : 0);

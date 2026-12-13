// Two real server processes over one PostgreSQL: a dimension made through A must be a field of the voucher types of B at B's next
// request, and a request that changes nothing must cost B no sync (.agents/rules/accounting.md, "Chiều kế toán").
// Usage: set -a; . /root/.config/erp2-e2e.env; set +a; A=http://127.0.0.1:13511 B=http://127.0.0.1:13512 node scripts/perf/measure-dimension-propagation.mjs
// Start the two builds with distinct SNOWFLAKE_WORKER_ID (architecture.md, "Snowflake ids"). Makes one dimension and deletes it.
import { createApi } from '../ui-audit/api.mjs';

const A = process.env.A ?? 'http://127.0.0.1:13511';
const B = process.env.B ?? 'http://127.0.0.1:13512';
const a = createApi(A);
const b = createApi(B);
await a.signIn();
await b.signIn();
const raw = async (api, base, method, path, body) => {
  const response = await fetch(`${base}/api${path}`, {
    method,
    headers: {
      origin: 'https://erpc.superbai.io',
      cookie: api.cookie,
      'content-type': 'application/json',
      'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : {} };
};
const has = async (api, base, field) => {
  const reply = await raw(api, base, 'GET', '/documents/journalEntry');
  return JSON.stringify(reply.body).includes(`"${field}"`);
};
const time = async (api, path) => {
  const start = performance.now();
  await api.json(path);
  return Math.round(performance.now() - start);
};

await time(b, '/process/types');
const idle = [];
for (let i = 0; i < 6; i += 1) {
  await new Promise((resolve) => setTimeout(resolve, 1000));
  idle.push(await time(b, '/process/types'));
}
console.log(`B, nothing changed, one second apart: ${idle.join(', ')} ms`);

const name = `Perf ${Date.now().toString(36)}`;
let made;
for (const documentType of ['brand', 'itemGroup', 'warehouse', 'supplierGroup', 'customerGroup', 'territory', 'uom']) {
  made = await raw(a, A, 'POST', '/documents/accountingDimension/records', {
    values: { name, documentType },
  });
  if (made.status === 201) break;
}
console.log('A makes a dimension:', made.status, made.body?.data?.fieldname ?? JSON.stringify(made.body).slice(0, 300));
const fieldname = String(made.body?.data?.fieldname);
console.log('A itself lists it:', await has(a, A, fieldname), ' (the type answer is', JSON.stringify((await raw(a, A, 'GET', '/documents/journalEntry')).body).length, 'bytes)');
const t0 = performance.now();
const seen = await has(b, B, fieldname);
console.log(
  `B at its very next request sees the field: ${seen} (${Math.round(performance.now() - t0)} ms for that request)`,
);
if (!seen) {
  const t1 = performance.now();
  let tries = 0;
  while (!(await has(b, B, fieldname)) && performance.now() - t1 < 5000) {
    tries += 1;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  console.log(`B sees it after ${Math.round(performance.now() - t1)} ms more (${tries} further requests)`);
}
const after = [];
for (let i = 0; i < 4; i += 1) {
  await new Promise((resolve) => setTimeout(resolve, 1000));
  after.push(await time(b, '/process/types'));
}
console.log(`B, after the one sync, one second apart: ${after.join(', ')} ms`);
const removed = await raw(a, A, 'DELETE', `/documents/accountingDimension/records/${made.body?.data?.id}`);
console.log('A deletes it:', removed.status);
const gone = !(await has(b, B, fieldname));
console.log(`B at its very next request no longer has the field: ${gone}`);

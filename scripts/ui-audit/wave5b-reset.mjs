// wave5b: put the e2e account's saved column choices of the report tables back to the default (a failed flow can leave one hidden).
import { createApi } from './api.mjs';
const api = createApi(); await api.signIn();
const base = 'https://erpc.superbai.io/main/api';
for (const id of process.argv.slice(2)) {
  const r = await fetch(`${base}/me/tableSettings/${id}`, { method: 'DELETE', headers: { origin: 'https://erpc.superbai.io', cookie: api.cookie, 'Idempotency-Key': crypto.randomUUID() } });
  console.log(id, r.status);
}

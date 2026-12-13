// Each API called back to back and then one second apart: a cost paid before the route runs (a middleware job with a
// one-second trust window, a cache that expires) shows only in the second column (.agents/rules/performance.md, item 12).
// Usage: set -a; . /root/.config/erp2-e2e.env; set +a; APP_BASE=http://127.0.0.1:13511 node scripts/perf/measure-spaced.mjs [path ...]
import { createApi } from '../ui-audit/api.mjs';

const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const api = createApi(BASE);
await api.signIn();
const paths = process.argv.slice(2).length
  ? process.argv.slice(2)
  : [
      '/approvals/types/purchaseInvoice/flow',
      '/approvals/types/purchaseInvoice/fields',
      '/process/types/purchaseInvoice',
      '/process/types',
      '/process/types/purchaseInvoice/roleHolders',
      '/users/options',
      '/authorization/permissions',
      '/auth/get-session',
    ];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const timed = async (path) => {
  const start = performance.now();
  const response = await api.json(path);
  return { ms: Math.round(performance.now() - start), status: response.status };
};
console.log('path: back to back median/max, one second apart median/max (ms), status');
for (const path of paths) {
  await timed(path);
  const quick = [];
  for (let i = 0; i < 8; i += 1) quick.push((await timed(path)).ms);
  const apart = [];
  let status = 0;
  for (let i = 0; i < 8; i += 1) {
    await sleep(1000);
    const one = await timed(path);
    status = one.status;
    apart.push(one.ms);
  }
  console.log(
    `${path}: ${median(quick)}/${Math.max(...quick)}, ${median(apart)}/${Math.max(...apart)}, ${status}`,
  );
}

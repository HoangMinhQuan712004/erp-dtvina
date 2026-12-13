// Time to open the approval flow page of one type, and the time of every API call the page makes
// (docs/design/luong-duyet-dag.md; .agents/rules/performance.md).
// Usage: set -a; . /root/.config/erp2-e2e.env; set +a; APP_BASE=http://127.0.0.1:13510 node scripts/perf/measure-flow-open.mjs [type] [rounds]
// Prints: first open in a new browser (cold), reload with the browser cache warm, and the in-app open (click on the
// type in the list) for each round, each as "click → first card painted"; then the API calls by median and maximum.
import { chromium } from '@playwright/test';
import { createApi } from '../ui-audit/api.mjs';

const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const type = process.argv[2] ?? 'purchaseInvoice';
const rounds = Number(process.argv[3] ?? 6);
const api = createApi(BASE);
await api.signIn();
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(
  api.cookies().map(({ name, value }) => ({
    name,
    value,
    domain: new URL(BASE).hostname,
    path: '/',
    secure: true,
    httpOnly: true,
  })),
);
const page = await ctx.newPage();
const calls = new Map();
page.on('requestfinished', (request) => {
  const url = new URL(request.url());
  if (!url.pathname.includes('/api/')) return;
  const timing = request.timing();
  const ms = timing.responseEnd - timing.requestStart;
  const key = `${request.method()} ${url.pathname.replace(/^.*\/api\//u, '/')}`;
  calls.set(key, [...(calls.get(key) ?? []), Math.round(ms)]);
});
const card = '[data-node-id]';
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const flowUrl = `${BASE}/settings/process/definitions/${type}`;

let t = Date.now();
await page.goto(flowUrl, { waitUntil: 'commit' });
await page.locator(card).first().waitFor();
console.log(`cold, new browser: ${Date.now() - t} ms`);
await page.waitForTimeout(1500);
const reloads = [];
for (let i = 0; i < 3; i += 1) {
  t = Date.now();
  await page.reload({ waitUntil: 'commit' });
  await page.locator(card).first().waitFor();
  reloads.push(Date.now() - t);
  await page.waitForTimeout(800);
}
console.log(`reload, cache warm: ${reloads.join(', ')} ms`);

const opens = [];
await page.goto(`${BASE}/settings/process/definitions`, { waitUntil: 'networkidle' });
for (let i = 0; i < rounds; i += 1) {
  const row = page
    .getByRole('row')
    .filter({ hasText: process.env.ROW_TEXT ?? 'Hoá đơn mua' })
    .first();
  await row.waitFor();
  await page.waitForTimeout(600);
  t = Date.now();
  const trace = [];
  const onDone = (request) => {
    if (request.url().includes('/api/'))
      trace.push(`${Date.now() - t} ${request.url().replace(/^.*\/api\//u, '')}`);
  };
  const onStart = (request) => {
    const url = request.url().replace(/^.*\/\/[^/]+/u, '');
    if (/\/api\/|\.js|\.css/u.test(url))
      trace.push(`${Date.now() - t} start ${url.slice(0, 70)}`);
  };
  page.on('request', onStart);
  page.on('requestfinished', onDone);
  const prof = process.env.PROFILE && i === rounds - 1 ? await ctx.newCDPSession(page) : null;
  if (prof) {
    await prof.send('Profiler.enable');
    await prof.send('Profiler.start');
  }
  await row.click();
  await page.locator(card).first().waitFor();
  if (prof) {
    const { profile } = await prof.send('Profiler.stop');
    const self = new Map();
    const dt = profile.timeDeltas;
    const byId = new Map(profile.nodes.map((n) => [n.id, n]));
    profile.samples.forEach((id, k) => {
      const f = byId.get(id).callFrame;
      const key = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber}`;
      self.set(key, (self.get(key) ?? 0) + (dt[k] ?? 0) / 1000);
    });
    console.log('top self time (ms):');
    for (const [k, v] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 14))
      console.log(`  ${Math.round(v)} ${k}`);
  }
  opens.push(Date.now() - t);
  if (process.env.TRACE && i === rounds - 1)
    console.log(`trace of the last open (ms after the click):\n  ${trace.join('\n  ')}\n  card painted ${opens.at(-1)}`);
  page.off('requestfinished', onDone);
  page.off('request', onStart);
  await page.waitForTimeout(600);
  await page.goBack();
}
console.log(
  `open from the list (click to first card): ${opens.join(', ')} ms; first ${opens[0]}, later median ${median(opens.slice(1))}`,
);
console.log('API calls (ms, median / max / count):');
for (const [key, list] of [...calls].sort((a, b) => Math.max(...b[1]) - Math.max(...a[1])))
  console.log(`  ${key}: ${median(list)} / ${Math.max(...list)} / ${list.length}`);
await browser.close();

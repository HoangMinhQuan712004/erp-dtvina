// CPU profile of one reload of a page (warm cache), written as a .cpuprofile and summarised: self time by script file, by
// time bucket (what the main thread did in each 100 ms of the load), and the heaviest functions.
//   BASE=https://127.0.0.1:13480/main ADMIN_FILE=/srv/erp/staging/admin.txt PATH_=/ OUT=/tmp/x.cpuprofile node scripts/perf/profile-load.mjs
// Function names are the minified ones unless the build has source maps (`APP_BUILD_SOURCEMAP=1`).
import crypto from 'node:crypto';
import fs from 'node:fs';
import tls from 'node:tls';
import { chromium } from '@playwright/test';
import { loadAdmin } from './creds.mjs';

const BASE = process.env.BASE ?? 'https://127.0.0.1:13480/main';
const PATH_ = process.env.PATH_ ?? '/';
const OUT = process.env.OUT ?? '/tmp/load.cpuprofile';
const TOP = Number(process.env.TOP ?? 30);
// FROM and TO (ms from the start of the profile) keep only what ran in that window, e.g. FROM=300 TO=900 for the entry script's run.
const FROM = Number(process.env.FROM ?? 0) * 1000;
const TO = Number(process.env.TO ?? 1e9) * 1000;
const admin = loadAdmin();
// MAPS=<vite outDir>/assets: the build's source maps (made with APP_BUILD_SOURCEMAP=1), so each function is named by its source.
const MAPS = process.env.MAPS;
const TRACE_MAPPING = new URL('../../node_modules/.pnpm/@jridgewell+trace-mapping@0.3.31/node_modules/@jridgewell/trace-mapping/dist/trace-mapping.mjs', import.meta.url).href;
const tracers = new Map();
const tracerFor = async (file) => {
  if (!tracers.has(file)) {
    const mapFile = `${MAPS}/${file}.map`;
    if (!fs.existsSync(mapFile)) tracers.set(file, null);
    else {
      const { TraceMap } = await import(TRACE_MAPPING);
      tracers.set(file, new TraceMap(JSON.parse(fs.readFileSync(mapFile, 'utf8'))));
    }
  }
  return tracers.get(file);
};
const sourceName = (s) => {
  const pkg = /node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?((?:@[^/]+\/)[^/]+|[^/]+)/u.exec(s)?.[1];
  return pkg ? `pkg:${pkg}` : s.replace(/^(\.\.\/)+/u, '').replace(/^.*?\/erp2\//u, '');
};
const spkiOf = (url) =>
  new Promise((resolve, reject) => {
    const { hostname, port } = new URL(url);
    const socket = tls.connect({ host: hostname, port: Number(port) || 443, rejectUnauthorized: false }, () => {
      const key = socket.getPeerX509Certificate().publicKey.export({ type: 'spki', format: 'der' });
      socket.end();
      resolve(crypto.createHash('sha256').update(key).digest('base64'));
    });
    socket.on('error', reject);
  });
const args = BASE.startsWith('https:') ? [`--ignore-certificate-errors-spki-list=${await spkiOf(BASE)}`] : [];
const browser = await chromium.launch({ args });
try {
  const context = await browser.newContext({ locale: 'vi-VN', viewport: { width: 1440, height: 900 } });
  const login = await context.newPage();
  await login.goto(`${BASE}/login`);
  await login.locator('input[name=identifier]').fill(admin.username);
  await login.locator('input[name=password]').fill(admin.password);
  await login.locator('button[type=submit]').click();
  await login.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 90000 });
  await login.waitForLoadState('networkidle');
  await login.goto(`${BASE}${PATH_}`);
  await login.waitForLoadState('networkidle');
  await login.close();
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
  await cdp.send('Profiler.start');
  await page.goto(`${BASE}${PATH_}`);
  await page.waitForFunction(() => (document.querySelector('main')?.querySelectorAll('*').length ?? 0) >= 100, undefined, { timeout: 30000 });
  await page.waitForTimeout(300);
  const { profile } = await cdp.send('Profiler.stop');
  fs.writeFileSync(OUT, JSON.stringify(profile));
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  let t = 0;
  const bucket = new Map();
  const file = new Map();
  const fn = new Map();
  let total = 0;
  profile.samples.forEach((id, i) => {
    const dt = profile.timeDeltas[i] ?? 0;
    t += dt;
    const { functionName, url, lineNumber, columnNumber } = byId.get(id).callFrame;
    if (functionName === '(idle)') return;
    total += dt;
    const key = Math.floor(t / 100000) * 100;
    const b = bucket.get(key) ?? new Map();
    const f = url ? url.replace(/^.*\/(assets\/)?/u, '') : functionName;
    b.set(f, (b.get(f) ?? 0) + dt);
    bucket.set(key, b);
    file.set(f, (file.get(f) ?? 0) + dt);
    const name = `${functionName || '(anon)'} ${f}:${lineNumber + 1}:${columnNumber + 1}`;
    fn.set(name, (fn.get(name) ?? 0) + dt);
  });
  if (MAPS) {
    const { originalPositionFor } = await import(TRACE_MAPPING);
    const bySource = new Map();
    const self = new Map();
    let clock = 0;
    profile.samples.forEach((id, i) => {
      clock += profile.timeDeltas[i] ?? 0;
      if (clock >= FROM && clock <= TO) self.set(id, (self.get(id) ?? 0) + (profile.timeDeltas[i] ?? 0));
    });
    for (const [id, dt] of self) {
      const { functionName, url, lineNumber, columnNumber } = byId.get(id).callFrame;
      if (functionName === '(idle)') continue;
      let key = functionName.startsWith('(') ? functionName : url ? url.replace(/^.*\//u, '') : '(native)';
      const file = url ? url.replace(/^.*\/assets\//u, '') : '';
      const tracer = file ? await tracerFor(file) : null;
      if (tracer) {
        const o = originalPositionFor(tracer, { line: lineNumber + 1, column: columnNumber });
        if (o.source) key = sourceName(o.source);
      }
      bySource.set(key, (bySource.get(key) ?? 0) + dt);
    }
    const byFn = new Map();
    for (const [id, dt] of self) {
      const { functionName, url, lineNumber, columnNumber } = byId.get(id).callFrame;
      if (!url) continue;
      const tracer = await tracerFor(url.replace(/^.*\/assets\//u, ''));
      if (!tracer) continue;
      const o = originalPositionFor(tracer, { line: lineNumber + 1, column: columnNumber });
      if (!o.source) continue;
      const key = `${o.name ?? functionName ?? '(anon)'} ${sourceName(o.source)}:${o.line}`;
      byFn.set(key, (byFn.get(key) ?? 0) + dt);
    }
    console.log('--- by original function');
    [...byFn].sort((a, b) => b[1] - a[1]).slice(0, TOP).forEach(([k, v]) => console.log(`${String(Math.round(v / 1000)).padStart(5)} ms  ${k}`));
    console.log('--- by original source (self time of functions defined there)');
    [...bySource].sort((a, b) => b[1] - a[1]).slice(0, 40).forEach(([k, v]) => console.log(`${String(Math.round(v / 1000)).padStart(5)} ms  ${k}`));
  }
  const ms = (v) => String(Math.round(v / 1000)).padStart(5);
  console.log(`busy ${Math.round(total / 1000)} ms of ${Math.round(t / 1000)} ms`);
  console.log('--- by script');
  [...file].sort((a, b) => b[1] - a[1]).slice(0, 15).forEach(([k, v]) => console.log(`${ms(v)} ms  ${k}`));
  console.log('--- by 100 ms bucket (busy ms: top scripts)');
  [...bucket].sort((a, b) => a[0] - b[0]).forEach(([k, m]) => {
    const sum = [...m.values()].reduce((x, y) => x + y, 0);
    const top = [...m].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([f, v]) => `${f} ${Math.round(v / 1000)}`).join('; ');
    console.log(`${String(k).padStart(5)}  ${ms(sum)} ms  ${top}`);
  });
  console.log('--- by function');
  [...fn].sort((a, b) => b[1] - a[1]).slice(0, TOP).forEach(([k, v]) => console.log(`${ms(v)} ms  ${k}`));
} finally {
  await browser.close();
}

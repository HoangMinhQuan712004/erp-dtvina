#!/usr/bin/env node
/* global document */
// Finds the screens that exist on the running application and writes `scripts/ui-audit/screens.generated.json`:
//   lists:     every list or report page reachable from the module menus, the settings home and the inbox (read from the live navigation, so it
//              is what a person can reach; `client/routes.ts`, `client/pages/settings/routes.ts` and the routes beside them declare the same paths);
//   typeRoutes: for each document type or catalog that has a record, the list path its record drawer opens over (found by following the
//              application's own `/records/:type/:id` forward), so a record screen is `<list path>/<id>`.
// Read only. Run again when a module is added: `flock /tmp/erp2-heavy.lock node scripts/ui-audit/discover.mjs`.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

import { createApi, DEFAULT_BASE } from './api.mjs';

const base = (process.env.APP_URL_AUDIT ?? DEFAULT_BASE).replace(/\/$/u, '');
const api = createApi(base);
await api.signIn();
const types = (await api.json('/documents')).data ?? [];

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  ignoreHTTPSErrors: true,
});
await context.addCookies(api.cookies());
const page = await context.newPage();

const UUID = /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const lists = new Map();
const modules = [
  '',
  '/sales',
  '/stock',
  '/accounting',
  '/purchasing',
  '/settings',
  '/inbox',
];
for (const module of modules) {
  await page.goto(`${base}${module}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2200);
  for (let round = 0; round < 3; round += 1) {
    for (const button of (await page.$$('[aria-expanded=false]')).slice(0, 40))
      await button.click({ timeout: 500 }).catch(() => {});
    await page.waitForTimeout(250);
  }
  const links = await page.evaluate(() =>
    [...document.querySelectorAll('a[href]')].map((a) => ({
      href: a.getAttribute('href') ?? '',
      text: (a.textContent || '').replace(/\s+/g, ' ').trim(),
    })),
  );
  for (const link of links) {
    const href = link.href.split('?')[0].split('#')[0];
    if (!href.startsWith('/main/')) continue;
    const route = href.slice('/main'.length);
    if (
      UUID.test(route) ||
      route.endsWith('/new') ||
      route === '' ||
      route.startsWith('/account/')
    )
      continue;
    const entry = lists.get(route) ?? { path: route, title: '' };
    // The shortest text is the menu label; the longer ones are cards with a description.
    if (link.text && (!entry.title || link.text.length < entry.title.length))
      entry.title = link.text;
    lists.set(route, entry);
  }
}

// Which list path does each type's record drawer open over? Follow the application's own forward.
const typeRoutes = {};
for (const type of types) {
  const reply = await api.json(
    `/documents/${type.key}/records?limit=1&offset=0`,
  );
  const record = reply.data?.items?.[0];
  if (!record) {
    typeRoutes[type.key] = { path: null, records: 0 };
    continue;
  }
  await page
    .goto(`${base}/records/${type.key}/${record.id}`, {
      waitUntil: 'domcontentloaded',
    })
    .catch(() => {});
  await page
    .waitForURL((url) => !url.pathname.includes('/records/'), { timeout: 8000 })
    .catch(() => {});
  const p = new URL(page.url()).pathname.replace(/^\/main/u, '');
  typeRoutes[type.key] = {
    path: p.replace(UUID, ''),
    records: reply.data?.total ?? 1,
    kind: undefined,
  };
  console.log(`${type.key} -> ${typeRoutes[type.key].path}`);
}
await browser.close();

const detail = {};
for (const type of types) {
  const reply = await api.json(`/documents/${type.key}`);
  detail[type.key] = {
    kind: reply.data?.kind,
    fields: reply.data?.fields?.length ?? 0,
    title: reply.data?.title,
  };
  if (typeRoutes[type.key]) typeRoutes[type.key].kind = reply.data?.kind;
  if (typeRoutes[type.key])
    typeRoutes[type.key].fields = reply.data?.fields?.length ?? 0;
}
const file = path.resolve(import.meta.dirname, 'screens.generated.json');
fs.writeFileSync(
  file,
  JSON.stringify(
    {
      base,
      lists: [...lists.values()].sort((a, b) => a.path.localeCompare(b.path)),
      typeRoutes,
    },
    null,
    1,
  ),
);
console.log(
  `${lists.size} trang danh sách, ${Object.keys(typeRoutes).length} loại, ghi ${file}`,
);

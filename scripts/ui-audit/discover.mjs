#!/usr/bin/env node
/* global document */
// Finds the screens that exist on the running application and writes `scripts/ui-audit/screens.generated.json`:
//   lists:     every list or report page reachable from the module menus, the settings home and the inbox (read from the live navigation, so it
//              is what a person can reach; `client/routes.ts`, `client/pages/settings/routes.ts` and the routes beside them declare the same paths);
//   typeRoutes: for each document type or catalog that has a record, the list path its record drawer opens over (found by following the
//              application's own `/records/:type/:id` forward), so a record screen is `<list path>/<id>`.
// Read only; it MERGES into the existing file (see the end of this file). Run again when a module is added: `flock /tmp/erp2-heavy.lock node scripts/ui-audit/discover.mjs`.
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
// Merge, never replace (2026-12-12): on the dev server the menus load slowly and the database is nearly empty, so a walk there
// finds fewer lists and no record for most types, and writing only what it found threw away the staging walk's 216 entries.
// What the old file holds stays; a list found now is added or takes the shorter title; a type with no record now keeps its old
// route. `--replace` writes exactly what this walk found.
const old =
  !process.argv.includes('--replace') && fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, 'utf8'))
    : { base: undefined, lists: [], typeRoutes: {} };
const mergedLists = new Map(old.lists.map((item) => [item.path, item]));
for (const item of lists.values()) {
  const had = mergedLists.get(item.path);
  mergedLists.set(item.path, {
    path: item.path,
    title:
      had?.title && (!item.title || had.title.length <= item.title.length)
        ? had.title
        : item.title,
  });
}
const mergedTypes = { ...old.typeRoutes };
for (const [key, now] of Object.entries(typeRoutes)) {
  if (now.path || !mergedTypes[key]) mergedTypes[key] = now;
}
fs.writeFileSync(
  file,
  JSON.stringify(
    {
      // The base of the first walk stays: the file describes the routes, which are the same on every server.
      base: old.base ?? base,
      lists: [...mergedLists.values()].sort((a, b) =>
        a.path.localeCompare(b.path),
      ),
      typeRoutes: mergedTypes,
    },
    null,
    1,
  ),
);
console.log(
  `${mergedLists.size} trang danh sách (${lists.size} tìm thấy lần này), ${Object.keys(mergedTypes).length} loại, ghi ${file}`,
);

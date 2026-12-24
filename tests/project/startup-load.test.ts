import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getLocaleLabel, I18nRuntime } from '@nocobase/i18n';
import { describe, expect, it } from 'vitest';

import { shareDictionaries } from '../../client/lib/shared-dictionaries.ts';

import {
  INVOICE_KINDS,
  kindOfType,
} from '../../client/pages/accounting/invoices/kind-defs.ts';
import {
  PAYMENT_PATH,
  PAYMENT_TYPE,
} from '../../client/pages/accounting/payments/kind-defs.ts';
import { rebrand } from '../../client/locales/rebrand.ts';

// .agents/rules/performance.md, "Tải lại trang" (perf-load, 2026-12-14): what keeps the entry chunk small and the start-up cheap.
const root = resolve(import.meta.dirname, '../..');
const read = (file: string) => readFileSync(resolve(root, file), 'utf8');

describe('start-up load', () => {
  it('keeps the route definitions free of heavy screens', () => {
    // Each of these files is imported by a `routes.ts` the entry chunk holds, so a static import of a screen here brings the
    // data table, the date picker and the document form into the entry chunk (about 480 KB before gzip).
    expect(read('client/pages/catalogs/form-model.ts')).not.toMatch(
      /from '#components\/data-table(\/index)?(\.js)?'/u,
    );
    for (const file of [
      'client/pages/accounting/repost/lazy-fields.ts',
      'client/pages/accounting/ledger-merge/screens.ts',
    ])
      expect(read(file)).toMatch(/lazy\(\(\) =>\s*import\('\.\/fields\.js'\)/u);
    expect(read('client/pages/accounting/invoices/routes.ts')).toContain(
      './kind-defs.js',
    );
    expect(read('client/pages/accounting/payments/routes.ts')).toContain(
      "from './kind-defs.js'",
    );
  });

  it('asks beside the bundle for what every signed-in page asks first, once', () => {
    const page = read('index.html');
    for (const path of [
      "'/authorization/permissions'",
      "'/features'",
      "'/work/badge'",
      "'/users/me/preferences?expectedUserId='",
    ])
      expect(page.split(path)).toHaveLength(2);
    // The brand is fetched here and handed to the client, not asked a second time.
    expect(page).toContain("window.__erp2Brand = fetch(api + '/public/brand'");
    expect(read('client/lib/brand-theme.ts')).toContain('__erp2Brand');
    expect(read('client/routing/features-provider.tsx')).toContain(
      "'erp2.lastUserId'",
    );
  });

  it('keeps the kinds in their light modules, re-exported by the old ones', () => {
    expect(read('client/pages/accounting/invoices/kinds.ts')).toMatch(
      /export \{[^}]*INVOICE_KINDS[^}]*\} from|export \{ INVOICE_KINDS/u,
    );
    expect(read('client/pages/accounting/payments/kinds.ts')).toContain(
      'PAYMENT_PATH',
    );
    expect(Object.keys(INVOICE_KINDS)).toEqual(['sales', 'purchase']);
    expect(kindOfType('salesInvoice')?.key).toBe('sales');
    expect(PAYMENT_TYPE).toBeTruthy();
    expect(PAYMENT_PATH.startsWith('/')).toBe(true);
  });

  it('rebrands only what holds the old name and shares the rest', () => {
    const source = {
      a: { b: 'NocoBase one', c: 'plain' },
      d: ['x', 'NocoBase'],
      e: { f: 'plain' },
    };
    const result = rebrand(source);
    expect(result.a.b).toBe('Quốc Thắng ERP one');
    expect(result.d).toEqual(['x', 'Quốc Thắng ERP']);
    expect(result.e).toBe(source.e);
    expect(source.a.b).toBe('NocoBase one');
    const plain = { a: { b: 'plain' } };
    expect(rebrand(plain)).toBe(plain);
  });

  it('keeps the memo of react-router patterns attached to the line it replaces', () => {
    const chunks = readFileSync(
      resolve(root, 'node_modules/react-router/package.json'),
      'utf8',
    );
    expect(chunks).toContain('"name": "react-router"');
    const dir = resolve(root, 'node_modules/react-router/dist/development');
    const holding = readdirSync(dir)
      .filter((name) => /^chunk-.*\.mjs$/u.test(name))
      .filter((name) =>
        readFileSync(resolve(dir, name), 'utf8').includes(
          'function compilePath(path, caseSensitive = false, end = true) {',
        ),
      );
    // A react-router upgrade that renames the function leaves the build without the memo; change vite.config.ts then.
    expect(holding).toHaveLength(1);
    expect(read('vite.config.ts')).toContain('memoizeRouterPaths()');
  });

  // perf-load round 2 (2026-12-14): the dictionaries reach i18next without a copy and the language list is built once.
  it('hands the dictionaries to i18next without a copy and describes the languages once', async () => {
    shareDictionaries();
    const resource = { hello: 'Xin chào', nested: { a: 'một' } };
    const runtime = new I18nRuntime({
      defaultLocale: 'vi-VN',
      locales: ['en-US', 'vi-VN', 'zh-CN'],
    });
    runtime.registerApplicationNamespace('app', {
      'vi-VN': async () => ({ default: resource }),
      'en-US': async () => ({ default: { hello: 'Hello' } }),
    } as never);
    await runtime.init('vi-VN');
    expect(runtime.i18n.t('hello', { ns: 'app' })).toBe('Xin chào');
    // The store holds the module's own object: no JSON copy of the whole dictionary.
    expect(runtime.i18n.getResourceBundle('vi-VN', 'app').nested).toBe(
      resource.nested,
    );
    const definitions = runtime.getLocaleDefinitions();
    expect(runtime.getLocaleDefinitions()).toBe(definitions);
    // The written names are what the browser's own answer is.
    expect(definitions.map(({ locale, label }) => [locale, label])).toEqual(
      ['en-US', 'vi-VN', 'zh-CN'].map((locale) => [
        locale,
        getLocaleLabel(locale, ['en-US', 'vi-VN', 'zh-CN']),
      ]),
    );
  });

  it('keeps the navigation builders and the settings shell answering once per input', async () => {
    const { buildRouteNavigation, buildPageNavigation, buildSettingsCatalog } =
      await import('../../client/routing/route-navigation.ts');
    const routes = [] as never;
    const denied = new Set<string>();
    expect(buildRouteNavigation(routes, denied)).toBe(
      buildRouteNavigation(routes, denied),
    );
    expect(buildPageNavigation(routes, denied)).toBe(
      buildPageNavigation(routes, denied),
    );
    expect(buildSettingsCatalog(routes, denied)).toBe(
      buildSettingsCatalog(routes, denied),
    );
    expect(buildRouteNavigation(routes, new Set())).not.toBe(
      buildRouteNavigation(routes, denied),
    );
  });
});

// B14 screens: the journal entry template, auto repeat, subscription plan and subscription catalogs, their words in three
// languages, the three subscription settings, and the "Lặp định kỳ" menu entry of the two repeatable documents.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import enUS from '../../client/locales/en-US.ts';
import viVN from '../../client/locales/vi-VN.ts';
import zhCN from '../../client/locales/zh-CN.ts';
import { CATALOG_CONFIGS } from '../../client/pages/catalogs/config.js';
import { CATALOG_PARTS } from '../../client/pages/catalogs/parts.js';
import { CATALOG_PLACES } from '../../client/pages/catalogs/modules.js';
import { SETTINGS_GROUPS } from '../../client/pages/settings/accounting/fields.js';

const KEYS = [
  'journalEntryTemplate',
  'autoRepeat',
  'subscriptionPlan',
  'subscription',
] as const;

const dig = (tree: unknown, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>(
      (node, part) =>
        node && typeof node === 'object'
          ? (node as Record<string, unknown>)[part]
          : undefined,
      tree,
    );

function sourcesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory()
      ? sourcesUnder(path)
      : /\.tsx?$/u.test(name)
        ? [path]
        : [];
  });
}

describe('the B14 catalogs', () => {
  it.each(KEYS)('%s has a config, a place and its screen words', (key) => {
    expect(CATALOG_CONFIGS[key]).toBeDefined();
    expect(CATALOG_PLACES.some((place) => place.key === key)).toBe(true);
    for (const locale of [viVN, enUS, zhCN])
      for (const word of [
        'title',
        'description',
        'new',
        'newTitle',
        'emptyTitle',
        'emptyText',
      ])
        expect(typeof dig(locale, `catalogs.${key}.${word}`)).toBe('string');
    for (const locale of [viVN, enUS, zhCN])
      expect(typeof dig(locale, `catalogs.types.${key}`)).toBe('string');
  });

  it('gives the auto repeat and the subscription their record tabs and actions', () => {
    expect(CATALOG_PARTS.autoRepeat?.tabs).toBeDefined();
    // "Create now" is not in ERPNext (auto_repeat.js has only "View <doctype>").
    expect(CATALOG_PARTS.autoRepeat?.Actions).toBeUndefined();
    expect(CATALOG_PARTS.subscription?.tabs).toBeDefined();
    expect(CATALOG_PARTS.subscription?.Actions).toBeDefined();
    expect(CATALOG_PARTS.journalEntryTemplate?.Lines).toBeDefined();
  });

  it('takes the source of an auto repeat from the link of the menu entry', () => {
    expect(CATALOG_CONFIGS.autoRepeat?.fromParams).toEqual([
      'referenceDoctype',
      'referenceDocument',
    ]);
  });

  it('writes every group title the forms name', () => {
    for (const key of KEYS)
      for (const group of CATALOG_CONFIGS[key]?.form ?? []) {
        if (!group.title) continue;
        for (const locale of [viVN, enUS, zhCN])
          expect(typeof dig(locale, group.title)).toBe('string');
      }
  });
});

describe('the words of the recurring screens', () => {
  it('finds every literal key the screens ask for, in three languages', () => {
    const files = [
      ...sourcesUnder('client/pages/accounting/recurring'),
      'client/pages/accounting/journal/template-fill.tsx',
      'client/pages/accounting/payment-request/fields.tsx',
    ];
    const keys = new Set<string>();
    for (const file of files)
      for (const match of readFileSync(file, 'utf8').matchAll(
        /['"`](accounting\.recurring\.[A-Za-z.]+)['"`]/gu,
      ))
        keys.add(match[1] ?? '');
    expect(keys.size).toBeGreaterThan(40);
    const missing: string[] = [];
    for (const key of keys)
      for (const [name, locale] of [
        ['vi', viVN],
        ['en', enUS],
        ['zh', zhCN],
      ] as const)
        if (typeof dig(locale, key) !== 'string')
          missing.push(`${name}:${key}`);
    expect(missing).toEqual([]);
  });

  it('writes no ellipsis in a menu or button label', () => {
    for (const locale of [viVN, enUS, zhCN]) {
      const recurring = dig(locale, 'accounting.recurring') as Record<
        string,
        Record<string, unknown>
      >;
      for (const value of [
        recurring.repeatMenu?.add,
        recurring.repeatMenu?.view,
        recurring.template?.button,
        recurring.repeatDialog?.ok,
        recurring.repeatDialog?.created,
        recurring.runs?.runAll,
      ])
        expect(String(value)).not.toMatch(/…|\.\.\./u);
    }
  });
});

describe('the subscription settings', () => {
  it('has one group of three rows, each with a label, a hint and keywords', () => {
    const group = SETTINGS_GROUPS.find((item) => item.id === 'subscription');
    expect(group?.rows).toEqual([
      'subscriptionGracePeriod',
      'subscriptionCancelAfterGrace',
      'subscriptionProrate',
    ]);
    for (const locale of [viVN, enUS, zhCN]) {
      expect(
        typeof dig(locale, 'accounting.settings.groups.subscription'),
      ).toBe('string');
      for (const row of group?.rows ?? []) {
        expect(typeof dig(locale, `accounting.settings.labels.${row}`)).toBe(
          'string',
        );
        expect(typeof dig(locale, `accounting.settings.rowHints.${row}`)).toBe(
          'string',
        );
        expect(typeof dig(locale, `accounting.search.keywords.${row}`)).toBe(
          'string',
        );
      }
    }
  });
});

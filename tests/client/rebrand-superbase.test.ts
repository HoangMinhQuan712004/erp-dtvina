import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import viVN from '../../client/locales/vi-VN.js';
import zhCN from '../../client/locales/zh-CN.js';

/**
 * Owner order 2026-12-22: the product a person sees is "Quốc Thắng ERP", never "NocoBase".
 * Technical identifiers stay (`@nocobase/*`, `nocobase-runner`, `nocobase-check/`, Skill names `nocobase-app-plugin-*`,
 * the CLI id `nocobase-cli`): they are commands, packages and folders a person copies, not words they read.
 */
const KEPT_TOKENS = [
  /@nocobase\/[\w./-]+/g,
  /nocobase-runner/g,
  /nocobase-check\//g,
  /nocobase-app-[\w-]+/g,
  /nocobase-cli/g,
  /docs\.nocobase\.com/g,
];

function leaks(text: string): string[] {
  let rest = text;
  for (const token of KEPT_TOKENS) rest = rest.replace(token, ' ');
  return /noco/i.test(rest) ? [text.slice(0, 120)] : [];
}

function walk(value: unknown, path: string[], out: string[]): void {
  if (typeof value === 'string') {
    for (const text of leaks(value)) out.push(`${path.join('.')}: ${text}`);
  } else if (value && typeof value === 'object') {
    // `overrides` keys are package names (`@nocobase/...`), identifiers: only their values are read.
    for (const [key, child] of Object.entries(value)) {
      walk(child, [...path, key], out);
    }
  }
}

describe('product name on screen', () => {
  for (const [name, locale] of [
    ['en-US', enUS],
    ['vi-VN', viVN],
    ['zh-CN', zhCN],
  ] as const) {
    it(`${name} words never read NocoBase`, () => {
      const found: string[] = [];
      walk(locale, [], found);
      expect(found).toEqual([]);
    });
  }

  it('index.html shows Quốc Thắng ERP in the title, description and loading label', () => {
    const html = readFileSync('index.html', 'utf8');
    expect(html).toContain('<title>Quốc Thắng ERP</title>');
    // Identifiers such as the CSS class `nocobase-loading-orbit` and `nocobase-runtime-config` are not shown.
    const shown = [
      ...html.matchAll(/<title>([^<]*)<\/title>/g),
      ...html.matchAll(/(?:content|aria-label)="([^"]*)"/g),
    ].map((match) => match[1]);
    for (const text of shown) expect(text).not.toMatch(/noco/i);
  });

  it('the example configs name the application Quốc Thắng ERP', () => {
    for (const file of ['config.example.yml', 'deploy/config.example.yml']) {
      expect(readFileSync(file, 'utf8')).toMatch(/^\s+title: Quốc Thắng ERP$/m);
    }
  });

  it('every plugin string that says NocoBase has an override in all three languages', async () => {
    const packages = [
      'app-plugin-agents',
      'app-plugin-authentication',
      'app-plugin-file',
      'app-plugin-knowledge',
      'app-plugin-mail',
      'app-plugin-notification',
    ];
    const missing: string[] = [];
    for (const [language, locale] of [
      ['en-US', enUS],
      ['vi-VN', viVN],
      ['zh-CN', zhCN],
    ] as const) {
      const overrides = (locale as { overrides: Record<string, unknown> })
        .overrides;
      for (const pkg of packages) {
        const file = join(
          process.cwd(),
          'node_modules/@nocobase',
          pkg,
          'dist/client/locales',
          `${language}.js`,
        );
        const plugin = (await import(pathToFileURL(file).href)).default;
        const check = (shipped: unknown, mine: unknown, path: string[]) => {
          if (typeof shipped === 'string') {
            if (!/NocoBase/.test(shipped)) return;
            if (typeof mine !== 'string' || /NocoBase/.test(mine)) {
              missing.push(`${language} ${pkg} ${path.join('.')}`);
            }
          } else if (shipped && typeof shipped === 'object') {
            for (const [key, child] of Object.entries(shipped)) {
              check(
                child,
                (mine as Record<string, unknown> | undefined)?.[key],
                [...path, key],
              );
            }
          }
        };
        check(plugin, overrides[`@nocobase/${pkg}`], []);
      }
    }
    expect(missing).toEqual([]);
  });
});

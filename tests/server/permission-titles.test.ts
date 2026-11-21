import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import enUS from '../../client/locales/en-US.ts';
import viVN from '../../client/locales/vi-VN.ts';
import zhCN from '../../client/locales/zh-CN.ts';
import { AUDIT_SETTINGS } from '../../server/providers/audit.ts';
import { NUMBERING_SETTINGS } from '../../server/providers/documents.ts';
import { PROCESS_SETTINGS } from '../../server/providers/process.ts';

/**
 * The role page's permission matrix titles its sections, settings items and actions with `appText(key)`, which the
 * client resolves in the application namespace from `client/locales/*.ts`. A key missing there shows up humanized
 * ("Approval Flows", "Section") instead of translated, so every key the server names must exist in every locale.
 */
const serverDirectory = path.resolve(import.meta.dirname, '../../server');
const locales = { 'en-US': enUS, 'vi-VN': viVN, 'zh-CN': zhCN } as Record<
  string,
  Record<string, unknown>
>;

function lookup(resource: Record<string, unknown>, key: string) {
  return key
    .split('.')
    .reduce<unknown>(
      (value, part) =>
        value && typeof value === 'object'
          ? (value as Record<string, unknown>)[part]
          : undefined,
      resource,
    );
}

function sourceFiles(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(entryPath);
    return /\.ts$/u.test(entry.name) ? [entryPath] : [];
  });
}

/** Every literal `appText('a.b.c')` key in the server sources. */
const literalKeys = [
  ...new Set(
    sourceFiles(serverDirectory).flatMap((file) =>
      [
        ...fs
          .readFileSync(file, 'utf8')
          .matchAll(/\bappText\(\s*'([^']+)'\s*\)/gu),
      ].map((match) => match[1]),
    ),
  ),
];

/** The keys the providers complete at runtime from their settings declarations. */
const declaredKeys = [
  `numbering.permissions.${NUMBERING_SETTINGS.id}`,
  ...NUMBERING_SETTINGS.actions.map(
    (name) => `numbering.permissions.actions.${name}`,
  ),
  ...PROCESS_SETTINGS.actions.map(
    (name) => `process.permissions.actions.${name}`,
  ),
  ...Object.values(AUDIT_SETTINGS).flatMap((item) => [
    `audit.permissions.${item.id}`,
    ...item.actions.map((name) => `audit.permissions.actions.${name}`),
  ]),
];

describe('permission matrix titles', () => {
  it('finds the server keys it checks', () => {
    expect(literalKeys).toEqual(
      expect.arrayContaining([
        'process.permissions.section',
        'process.permissions.process',
        'numbering.permissions.section',
      ]),
    );
    expect(PROCESS_SETTINGS.actions).toEqual(
      expect.arrayContaining(['approvalFlows', 'delegations', 'assignment']),
    );
  });

  for (const [locale, resource] of Object.entries(locales)) {
    it(`translates every appText key in ${locale}`, () => {
      const missing = [...literalKeys, ...declaredKeys].filter(
        (key) => typeof lookup(resource, key) !== 'string',
      );
      expect(missing).toEqual([]);
    });
  }
});

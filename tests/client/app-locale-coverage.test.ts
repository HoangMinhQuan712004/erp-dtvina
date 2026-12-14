import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import enUS from '../../client/locales/en-US.ts';
import viVN from '../../client/locales/vi-VN.ts';
import zhCN from '../../client/locales/zh-CN.ts';
import { allAuditActions } from '../../client/pages/settings/audit/model.ts';

const clientDirectory = path.resolve(import.meta.dirname, '../../client');

/** Every addressable key of a locale, as the dot-separated path `t()` is called with. */
function translationKeys(
  resource: Record<string, unknown>,
  prefix = '',
): string[] {
  return Object.entries(resource).flatMap(([key, value]) => {
    if (!prefix && key === 'overrides') return [];
    const keyPath = prefix ? prefix + '.' + key : key;
    return value && typeof value === 'object'
      ? translationKeys(value as Record<string, unknown>, keyPath)
      : [keyPath.replace(/_(?:zero|one|two|few|many|other)$/u, '')];
  });
}

function sourceFiles(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(entryPath);
    return /\.tsx?$/u.test(entry.name) &&
      !entryPath.includes(`${path.sep}locales${path.sep}`)
      ? [entryPath]
      : [];
  });
}

const english = new Set(translationKeys(enUS as Record<string, unknown>));
const chinese = new Set(translationKeys(zhCN as Record<string, unknown>));
/** The literal first argument of `t()`: `t('projects.title')`, but not the prefix of `t('appearance.' + mode)`. */
const calledKey = /\bt\(\s*'([^'$]+)'(?!\s*\+)/gu;
/** A key completed by concatenation, `t('appearance.' + mode)`: only its prefix is static. */
const concatenatedKey = /\bt\(\s*'([^']+)'\s*\+/gu;
/** A key a route or registry names for later translation: `navigation: { title: 'navigation.projects' }`. */
const namedKey =
  /\b(?:title|labelKey):\s*'([a-zA-Z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9]+)+)'/gu;
/** A key the code completes at runtime, such as ``t(`projects.status.${status}`)``: only its prefix is static. */
const interpolatedKey = /\bt\(\s*\x60([^\x60]*?)\x24\{/gu;
/** `useTranslation('@nocobase/app-plugin-file')`: the file translates in a plugin's namespace, not the application's. */
const pluginNamespace = /\buseTranslation\(\s*'/u;

interface References {
  readonly file: string;
  readonly keys: readonly string[];
  readonly prefixes: readonly string[];
}

/**
 * The keys and key prefixes one source file references. Comment lines are skipped, and the rest is scanned as one
 * text, so a `t(` call that Prettier wrapped onto several lines is still read.
 */
function scan(source: string): {
  readonly keys: Set<string>;
  readonly prefixes: Set<string>;
} {
  const code = source
    .split('\n')
    .filter((line) => !/^\s*(?:\/\/|\*)/u.test(line))
    .join('\n');
  const keys = new Set<string>();
  const prefixes = new Set<string>();
  for (const match of code.matchAll(calledKey)) keys.add(match[1]);
  for (const match of code.matchAll(namedKey)) keys.add(match[1]);
  for (const match of code.matchAll(interpolatedKey)) prefixes.add(match[1]);
  for (const match of code.matchAll(concatenatedKey)) prefixes.add(match[1]);
  return { keys, prefixes };
}

function referencedKeys(): References[] {
  return sourceFiles(clientDirectory).flatMap((file) => {
    const source = fs.readFileSync(file, 'utf8');
    if (pluginNamespace.test(source)) return [];
    const { keys, prefixes } = scan(source);
    return [
      {
        file: path.relative(clientDirectory, file),
        keys: [...keys].sort(),
        prefixes: [...prefixes].sort(),
      },
    ];
  });
}

describe('application translations', () => {
  const references = referencedKeys();

  const missing = (written: ReadonlySet<string>): string[] =>
    references.flatMap(({ file, keys }) =>
      keys
        .filter((key) => !written.has(key))
        .map((key) => key + ' (' + file + ')'),
    );
  const missingFamilies = (written: ReadonlySet<string>): string[] =>
    references.flatMap(({ file, prefixes }) =>
      prefixes
        .filter((prefix) => ![...written].some((key) => key.startsWith(prefix)))
        .map((prefix) => prefix + '… (' + file + ')'),
    );

  it('reads the keys the application uses', () => {
    // Guards the scan itself: a regex that quietly stops matching would turn this suite into a no-op.
    expect(
      references.reduce((total, { keys }) => total + keys.length, 0),
    ).toBeGreaterThan(10);
  });

  it('reads a t() call that Prettier wrapped onto several lines', () => {
    expect([
      ...scan("t(\n  'projects.delete.title',\n  { name },\n)").keys,
    ]).toEqual(['projects.delete.title']);
  });

  it('translates every key the application uses into English', () => {
    expect(missing(english)).toEqual([]);
  });

  it('translates every key the application uses into Chinese', () => {
    expect(missing(chinese)).toEqual([]);
  });

  it('translates the key families the application completes at runtime', () => {
    expect(missingFamilies(english)).toEqual([]);
    expect(missingFamilies(chinese)).toEqual([]);
  });
});

/**
 * The audit trail shows every action by its name, never its code (docs/design/audit.md, "Bảng"). Its "Action" filter
 * lists the codes of `AUDIT_ACTIONS`; this reads the codes the server writes from its source, so a new code without a
 * place in that list or without a name fails here rather than showing as a code.
 */
describe('audit action names', () => {
  const serverDirectory = path.resolve(import.meta.dirname, '../../server');
  /** Literals with an action's namespace that are not actions: object types, permission ids and field paths. */
  const notActions = new Set([
    'approval.delegation',
    'approval.flow',
    // The agents plugin action name of the approval tools (server/agents/approval-provider.ts), not an audit code.
    'approval.flows',
    'audit.events',
    'audit.retention',
    'numbering.series',
    'process.parameters',
    'org.deputy',
    'org.head',
    'org.unit',
    'org.units',
    'user.disabledAt',
    'user.email',
    'user.id',
  ]);
  const actionLiteral =
    /'((?:auth|access|audit|org|permission|record|user|apiKey|authorization|numbering|process|approval)\.[A-Za-z*]+)'/gu;
  const serverFiles = (directory: string): string[] =>
    fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
      const entryPath = path.join(directory, entry.name);
      if (entry.isDirectory()) return serverFiles(entryPath);
      return /\.ts$/u.test(entry.name) && !entry.name.endsWith('.test.ts')
        ? [entryPath]
        : [];
    });
  const written = [
    ...new Set(
      serverFiles(serverDirectory).flatMap((file) =>
        [...fs.readFileSync(file, 'utf8').matchAll(actionLiteral)]
          .map((match) => match[1])
          .filter((code) => !notActions.has(code)),
      ),
    ),
  ].sort();
  const named = (resource: Record<string, unknown>, code: string) => {
    let node: unknown = (resource.audit as Record<string, unknown>).actions;
    for (const part of code.split('.'))
      node = (node as Record<string, unknown> | undefined)?.[part];
    return typeof node === 'string' && node.length > 0;
  };

  it('reads the codes the server writes', () => {
    expect(written).toContain('auth.signIn');
    expect(written).toContain('permission.roleDelete');
  });

  it('lists every code the server writes in the action filter', () => {
    const listed = new Set(allAuditActions());
    expect(written.filter((code) => !listed.has(code))).toEqual([]);
  });

  it('names every listed action in English, Chinese and Vietnamese', () => {
    for (const [language, resource] of [
      ['en-US', enUS],
      ['zh-CN', zhCN],
      ['vi-VN', viVN],
    ] as const)
      expect({
        language,
        unnamed: allAuditActions().filter(
          (code) => !named(resource as Record<string, unknown>, code),
        ),
      }).toEqual({ language, unnamed: [] });
  });
});

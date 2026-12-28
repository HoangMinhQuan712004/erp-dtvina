import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { problemsOf } from '../../scripts/dtv-known-failures.mjs';

/**
 * The step of the CI (.github/workflows/dtv.yml) that tells a failure of ours from one the core brought along. It must
 * be red for anything new, and red when the list no longer describes the core, so that the list cannot hide a defect.
 */
const root = '/work/app';
const KNOWN = {
  file: 'tests/client/map.test.ts',
  test: 'the map > has five rows',
  message: 'AssertionError: expected 6 to be 5',
  reason: 'The core added a row and not its test.',
};

const passed = (title: string) => ({
  ancestorTitles: ['the map'],
  title,
  status: 'passed',
  failureMessages: [],
});
const failed = (title: string, message: string) => ({
  ancestorTitles: ['the map'],
  title,
  status: 'failed',
  failureMessages: [`${message}\n    at tests/client/map.test.ts:3:1`],
});
const fileOf = (tests: readonly unknown[], extra: object = {}) => ({
  name: `${root}/${KNOWN.file}`,
  status: 'passed',
  message: '',
  assertionResults: tests,
  ...extra,
});
const asKnown = failed('has five rows', KNOWN.message);

const judge = (
  testResults: readonly unknown[],
  extra: { known?: readonly object[]; output?: string; exitCode?: number } = {},
): string[] =>
  problemsOf({
    report: { testResults },
    known: [KNOWN],
    output: '',
    exitCode: 1,
    root,
    ...extra,
  });

describe('the failures the core brought along', () => {
  it('pass when they are exactly the ones listed', () => {
    expect(judge([fileOf([asKnown, passed('opens')])])).toEqual([]);
  });

  it('pass with no list and no failure', () => {
    expect(
      judge([fileOf([passed('opens')])], { known: [], exitCode: 0 }),
    ).toEqual([]);
  });

  it('are red beside a failure that is not listed', () => {
    const found = judge([
      fileOf([asKnown, failed('opens', 'Error: it is shut')]),
    ]);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('the map > opens');
    expect(found[0]).toContain('Error: it is shut');
  });

  it('are red when a listed test fails in another way: something of ours broke inside it', () => {
    const found = judge([
      fileOf([failed('has five rows', 'AssertionError: expected 7 to be 5')]),
    ]);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('expected 7 to be 5');
    expect(found[0]).toContain('expected 6 to be 5');
  });

  it.each([
    ['passes now', [fileOf([passed('has five rows')])]],
    [
      'is skipped',
      [fileOf([{ ...passed('has five rows'), status: 'skipped' }])],
    ],
    ['is gone', [fileOf([passed('opens')])]],
  ])('are red when a listed test %s', (_how, results) => {
    const found = judge(results, { exitCode: 0 });
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('the map > has five rows');
  });

  it('do not excuse the same words in another file', () => {
    const found = judge([
      fileOf([asKnown]),
      fileOf([asKnown], { name: `${root}/tests/client/other.test.ts` }),
    ]);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('tests/client/other.test.ts');
  });

  it('are red when a file could not be loaded, which has no failed test in it', () => {
    const found = judge([
      fileOf([asKnown]),
      {
        name: `${root}/tests/client/broken.test.ts`,
        status: 'failed',
        message: 'Cannot find module',
        assertionResults: [],
      },
    ]);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('Cannot find module');
  });

  it('are red for an error outside every test, which the report does not carry', () => {
    const found = judge([fileOf([asKnown])], {
      output: 'x\n\u001b[31mVitest caught 2 unhandled errors\u001b[39m during',
    });
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('unhandled');
  });

  it('are red when Vitest failed and no test says why', () => {
    expect(judge([fileOf([passed('opens')])], { known: [] })).toHaveLength(1);
  });

  it('are red when no test ran', () => {
    expect(judge([], { known: [], exitCode: 0 })).toHaveLength(1);
  });

  it('are red when an entry does not say why, or is there twice', () => {
    const run = [fileOf([asKnown])];
    expect(judge(run, { known: [{ ...KNOWN, reason: ' ' }] })).toHaveLength(1);
    expect(judge(run, { known: [KNOWN, KNOWN] })).toHaveLength(1);
  });
});

describe('the list and the command', () => {
  const folders: string[] = [];
  afterEach(() => {
    for (const folder of folders.splice(0))
      rmSync(folder, { recursive: true, force: true });
  });

  const listed = JSON.parse(
    readFileSync('tests/dtv-known-failures.json', 'utf8'),
  ) as (typeof KNOWN)[];

  /** Runs the command the workflow runs, over a report of exactly the listed failures and what `extra` adds. */
  const run = (extra: readonly unknown[] = []) => {
    const folder = mkdtempSync(path.join(tmpdir(), 'dtv-known-'));
    folders.push(folder);
    const testResults = listed.map((entry) => ({
      name: path.resolve(entry.file),
      status: 'failed',
      message: '',
      assertionResults: [
        {
          ancestorTitles: entry.test.split(' > ').slice(0, -1),
          title: entry.test.split(' > ').at(-1),
          status: 'failed',
          failureMessages: [entry.message],
        },
      ],
    }));
    const report = path.join(folder, 'report.json');
    const output = path.join(folder, 'output.log');
    writeFileSync(
      report,
      JSON.stringify({ testResults: [...testResults, ...extra] }),
    );
    writeFileSync(output, '');
    return spawnSync(
      process.execPath,
      ['scripts/dtv-known-failures.mjs', report, output, '1'],
      { encoding: 'utf8' },
    );
  };

  it('ends well over the listed failures alone', () => {
    const result = run();
    expect(result.stdout + result.stderr).toContain(
      `${listed.length} known failures`,
    );
    expect(result.status).toBe(0);
  });

  it('ends badly over one more', () => {
    const result = run([fileOf([failed('opens', 'Error: it is shut')])]);
    expect(result.stdout).toContain('::error');
    expect(result.status).toBe(1);
  });

  it('ends badly when Vitest wrote no report', () => {
    const result = spawnSync(
      process.execPath,
      ['scripts/dtv-known-failures.mjs', 'no-such.json', 'no-such.log', '1'],
      { encoding: 'utf8' },
    );
    expect(result.status).not.toBe(0);
  });
});

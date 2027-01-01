import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  problemsOf,
  rewritten,
  warningsOf,
} from '../../scripts/dtv-known-failures.mjs';

/**
 * The step of the CI (.github/workflows/dtv.yml) that tells a failure of ours from one the core brought along. It must
 * be red for anything new, for anything that did not run, and when the list no longer describes the core, so that the
 * list cannot hide a defect.
 */
const root = '/work/app';
const FILE = 'tests/client/map.test.ts';
const DIFF = [
  '- Expected',
  '+ Received',
  '  Array [',
  '    "name": "orders",',
  '-   "authorizedAs": "a",',
  '+   "authorizedAs": "b",',
];
const KNOWN = {
  file: FILE,
  test: 'the map > has five rows',
  message: 'AssertionError: expected [ …(6) ] to deeply equal [ …(5) ]',
  difference: DIFF,
  reason: 'The core added a row and not its test.',
};
const ERROR = {
  name: 'AssertionError',
  message: 'expected [ …(6) ] to deeply equal [ …(5) ]',
  diff: `\u001b[32m- Expected\u001b[39m\n+ Received\n\n@@ -7,3 +7,3 @@\n${DIFF.slice(2).join('\n')}`,
};
const thrown = (message: string, extra: object = {}) => ({
  name: 'Error',
  message,
  ...extra,
});

interface Test {
  readonly test: string;
  readonly state: string;
  readonly errors: readonly object[];
}
const passed = (title: string): Test => ({
  test: `the map > ${title}`,
  state: 'passed',
  errors: [],
});
const left = (title: string, state = 'skipped'): Test => ({
  ...passed(title),
  state,
});
const failed = (title: string, error: object): Test => ({
  test: `the map > ${title}`,
  state: 'failed',
  errors: [error],
});
const fileOf = (tests: readonly Test[], extra: object = {}) => ({
  file: FILE,
  errors: [],
  suites: [],
  tests,
  ...extra,
});
const asKnown = failed('has five rows', ERROR);

const judge = (
  files: readonly { readonly file: string }[],
  extra: {
    known?: readonly object[];
    files?: readonly string[];
    unhandled?: readonly object[];
    exitCode?: number;
    dialect?: string;
    tmp?: string;
  } = {},
): string[] => {
  const { unhandled = [], ...rest } = extra;
  return problemsOf({
    report: { files, unhandled },
    known: [KNOWN],
    files: files.map((one) => one.file),
    exitCode: 1,
    root,
    ...rest,
  });
};
/** One problem, and it says this. */
const only = (found: readonly string[], ...words: readonly string[]) => {
  expect(found).toHaveLength(1);
  for (const word of words) expect(found[0]).toContain(word);
};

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
    only(
      judge([fileOf([asKnown, failed('opens', thrown('it is shut'))])]),
      'the map > opens',
      'Error: it is shut',
    );
  });

  it('are red when a listed test fails in another way: something of ours broke inside it', () => {
    only(
      judge([fileOf([failed('has five rows', thrown('expected 7 to be 5'))])]),
      'expected 7 to be 5',
      '…(6)',
    );
  });

  it('of a test that is red by the day it is run on: any day will do, a green one too, and nothing else', () => {
    const entry = {
      ...KNOWN,
      message: 'Error: No fiscal year contains <day>.',
      difference: ['- "error": undefined', '+ "error": "<day>"'],
      byDay: true,
    };
    const on = (day: string, said = 'No fiscal year contains') =>
      failed(
        'has five rows',
        thrown(`${said} ${day}.`, {
          diff: `- "error": undefined\n+ "error": "${day}"`,
        }),
      );
    const known = [entry];
    for (const day of ['2026-12-31', '2027-11-22'])
      expect(judge([fileOf([on(day)])], { known })).toEqual([]);
    expect(
      judge([fileOf([passed('has five rows')])], { known, exitCode: 0 }),
    ).toEqual([]);
    only(
      judge([fileOf([on('2026-12-31', 'The period is closed on')])], { known }),
      'Fails in another way',
    );
    // Gone, or renamed: the list no longer describes the core.
    only(
      judge([fileOf([passed('opens')])], { known, exitCode: 0 }),
      'No longer fails',
    );
    // A day of any other entry is compared as it stands.
    only(
      judge([fileOf([on('2026-12-31')])], {
        known: [{ ...entry, byDay: undefined }],
      }),
      'Fails in another way',
    );
    expect(
      rewritten({
        report: { files: [fileOf([on('2027-01-05')])], unhandled: [] },
        known: [{ ...entry, message: 'old', difference: ['old'] }],
        root,
      }),
    ).toEqual([entry]);
  });

  it('are red when only the difference changed and the first line reads the same', () => {
    // The right of one page moved: "[ …(6) ]" says nothing of it.
    const diff = ERROR.diff.replace(
      '+   "authorizedAs": "b"',
      '+   "authorizedAs": null',
    );
    only(
      judge([fileOf([failed('has five rows', { ...ERROR, diff })])]),
      'another difference',
      '"authorizedAs": null',
      '"authorizedAs": "b"',
    );
  });

  it('are red when the same change is on another page: the lines around it count', () => {
    const diff = ERROR.diff.replace('"orders"', '"payments"');
    only(
      judge([fileOf([failed('has five rows', { ...ERROR, diff })])]),
      'payments',
    );
  });

  it('are red when a line is added to the difference, or the difference is gone', () => {
    only(
      judge([
        fileOf([
          failed('has five rows', {
            ...ERROR,
            diff: `${ERROR.diff}\n+   "more"`,
          }),
        ]),
      ]),
      'more',
    );
    only(
      judge([fileOf([failed('has five rows', { ...ERROR, diff: undefined })])]),
      'nothing',
    );
  });

  it('pass when only the places, the colours, the folder of the run or a random id differ', () => {
    const known = [
      { ...KNOWN, difference: [...DIFF, '+   "client/a.ts" of <id>'] },
    ];
    const diff = `${ERROR.diff.replace('@@ -7,3 +7,3 @@', '@@ -90,3 +91,3 @@')}\n+   "${root}/client/a.ts" of 9d8c8b7a-f0ff-4919-9564-219d7ce4d3a7`;
    expect(
      judge([fileOf([failed('has five rows', { ...ERROR, diff })])], { known }),
    ).toEqual([]);
  });

  it.each([
    ['passes now', [passed('has five rows')]],
    ['is gone', [passed('opens')]],
  ])('are red when a listed test %s', (_how, tests) => {
    only(judge([fileOf(tests)], { exitCode: 0 }), 'the map > has five rows');
  });

  it('are not asked of a file another job runs', () => {
    expect(
      judge(
        [fileOf([passed('opens')], { file: 'tests/client/other.test.ts' })],
        {
          exitCode: 0,
        },
      ),
    ).toEqual([]);
  });

  it('are of one database when the entry says so', () => {
    const known = [
      { ...KNOWN, on: 'postgres' },
      { ...KNOWN, on: 'sqlite', difference: ['+ another'] },
    ];
    const run = [fileOf([asKnown])];
    expect(judge(run, { known, dialect: 'postgres' })).toEqual([]);
    only(judge(run, { known }), 'another difference');
    only(judge(run, { known: known.slice(0, 1) }), 'New failure');
  });

  it('keep an amount of eight digits, which is no id', () => {
    const known = [{ ...KNOWN, message: 'Error: Hàng <id> costs 11000000' }];
    const run = (message: string) => [
      fileOf([failed('has five rows', { ...ERROR, name: 'Error', message })]),
    ];
    expect(judge(run('Hàng 198440ea costs 11000000'), { known })).toEqual([]);
    only(judge(run('Hàng 19844012 costs 12000000'), { known }), '12000000');
  });

  it('do not excuse the same words in another file', () => {
    only(
      judge([
        fileOf([asKnown]),
        fileOf([asKnown], { file: 'tests/client/other.test.ts' }),
      ]),
      'tests/client/other.test.ts',
    );
  });

  it('are red when an entry does not say why, or is there twice', () => {
    const run = [fileOf([asKnown])];
    expect(judge(run, { known: [{ ...KNOWN, reason: ' ' }] })).toHaveLength(1);
    expect(judge(run, { known: [KNOWN, KNOWN] })).toHaveLength(1);
  });
});

describe('a test that did not run', () => {
  it.each(['skipped', 'pending', 'todo'])('is red: %s', (state) => {
    only(judge([fileOf([asKnown, left('opens', state)])]), state, 'opens');
  });

  it('is red when the listed failure itself is skipped', () => {
    const found = judge([fileOf([left('has five rows')])], { exitCode: 0 });
    expect(found.join('\n')).toContain('Did not run');
  });

  it('passes when the list says the core leaves it out, and is red once it runs', () => {
    const known = [
      {
        file: FILE,
        test: 'the map > on PostgreSQL',
        skipped: true,
        reason: 'The core runs it on PostgreSQL only.',
      },
    ];
    expect(
      judge([fileOf([left('on PostgreSQL')])], { known, exitCode: 0 }),
    ).toEqual([]);
    only(
      judge([fileOf([passed('on PostgreSQL')])], { known, exitCode: 0 }),
      'No longer left out',
    );
    // Listed as left out is no excuse to fail.
    expect(
      judge([fileOf([failed('on PostgreSQL', thrown('broken'))])], {
        known,
      })[0],
    ).toContain('New failure');
  });

  it('is red with the hook that stopped it, in a file that has a known failure', () => {
    const found = judge([
      fileOf([asKnown, left('opens')], {
        suites: [{ suite: 'the map', errors: [thrown('no database')] }],
      }),
    ]);
    expect(found).toHaveLength(2);
    expect(found.join('\n')).toContain('A hook failed');
    expect(found.join('\n')).toContain('no database');
  });

  it('is red for a hook that failed after every test had passed', () => {
    only(
      judge([
        fileOf([asKnown], {
          suites: [{ suite: 'the map', errors: [thrown('not cleaned')] }],
        }),
      ]),
      'not cleaned',
    );
  });

  it('is red for a file that could not be loaded', () => {
    only(
      judge([
        fileOf([asKnown]),
        fileOf([], {
          file: 'tests/client/broken.test.ts',
          errors: [thrown('Cannot find module')],
        }),
      ]),
      'broken.test.ts',
      'Cannot find module',
    );
  });

  it('is red for a file asked for that gave no result, an empty one and one nobody asked for', () => {
    only(
      judge([fileOf([asKnown])], { files: [FILE, 'tests/a/gone.test.ts'] }),
      'Gave no result',
      'gone.test.ts',
    );
    only(
      judge([fileOf([asKnown]), fileOf([], { file: 'tests/a/empty.test.ts' })]),
      'empty.test.ts',
    );
    only(
      judge([fileOf([passed('opens')])], { files: ['x'], exitCode: 0 }).slice(
        0,
        1,
      ),
      FILE,
    );
  });

  it('is red for an error outside every test', () => {
    only(
      judge([fileOf([asKnown])], { unhandled: [thrown('lost promise')] }),
      'lost promise',
    );
  });

  it('is red when Vitest failed and no test says why, and when nothing was asked for', () => {
    expect(judge([fileOf([passed('opens')])], { known: [] })).toHaveLength(1);
    expect(judge([], { known: [], exitCode: 0 })).toHaveLength(1);
  });
});

/** The folder of the application under test is deleted while the server still writes its last file. */
describe('a folder of the test application that could not be deleted', () => {
  const tmp = '/tmp';
  const FOLDER = '/tmp/nocobase-test-app-GhonqE/storage/print/templates';
  const busy = (extra: object = {}) =>
    thrown(`ENOTEMPTY: directory not empty, rmdir '${FOLDER}'`, {
      code: 'ENOTEMPTY',
      path: FOLDER,
      ...extra,
    });
  const run = (tests: readonly Test[], ...errors: readonly object[]) => {
    const files = [fileOf(tests, { errors })];
    return {
      problems: judge(files, { known: [], tmp }),
      warnings: warningsOf({ report: { files, unhandled: [] }, root, tmp }),
    };
  };
  const green = [passed('opens'), passed('shuts')];

  it.each([
    ['ENOTEMPTY', FOLDER],
    ['EBUSY', FOLDER],
    ['EBUSY', '/tmp/nocobase-test-app-GhonqE'],
  ])('is a warning when every test passed: %s at %s', (code, path) => {
    const { problems, warnings } = run(green, busy({ code, path }));
    expect(problems).toEqual([]);
    only(warnings, FILE, 'ENOTEMPTY');
  });

  it('is a warning on Windows too, where the path is written the other way', () => {
    const files = [
      fileOf(green, {
        errors: [
          busy({
            code: 'EBUSY',
            path: 'E:\\tmp\\nocobase-test-app-a1\\writes.sqlite',
          }),
        ],
      }),
    ];
    expect(judge(files, { known: [], tmp: 'E:\\tmp' })).toEqual([]);
  });

  it.each([
    ['another code', { code: 'EACCES' }],
    ['no code', { code: undefined }],
    ['no path', { path: undefined }],
    ['another folder', { path: '/tmp/other/storage' }],
    ['a folder of ours', { path: '/work/app/nocobase-test-app-a1/x' }],
    ['a way out of it', { path: '/tmp/nocobase-test-app-a1/../../work' }],
  ])('is red with %s', (_what, extra) => {
    const { problems, warnings } = run(green, busy(extra));
    only(problems, 'Could not be loaded', FILE);
    expect(warnings).toEqual([]);
  });

  it.each([
    ['no test ran', []],
    ['a test was skipped', [...green, left('locks')]],
    ['a test never started', [...green, left('locks', 'pending')]],
    ['a test failed', [...green, failed('locks', thrown('no key'))]],
  ])('is red when %s', (_what, tests) => {
    const { problems, warnings } = run(tests, busy());
    expect(problems.join('\n')).toContain('Could not be loaded');
    expect(warnings).toEqual([]);
  });

  it('is red when a test failed that the list knows: not every one passed', () => {
    const files = [fileOf([asKnown], { errors: [busy()] })];
    only(judge(files, { tmp }), 'Could not be loaded');
  });

  it('does not excuse another error of the file, of a group of it or of the run', () => {
    only(run(green, busy(), thrown('no database')).problems, 'no database');
    only(
      judge(
        [
          fileOf(green, {
            suites: [{ suite: 'the map', errors: [busy()] }],
          }),
        ],
        { known: [], tmp },
      ),
      'A hook failed',
    );
    only(
      judge([fileOf(green, { errors: [busy()] })], {
        known: [],
        tmp,
        unhandled: [thrown('lost promise')],
      }),
      'lost promise',
    );
  });
});

describe('writing the list again', () => {
  it('takes the words and the difference of the run, keeps the reason and adds no test', () => {
    const report = {
      files: [fileOf([asKnown, failed('opens', thrown('it is shut'))])],
      unhandled: [],
    };
    expect(
      rewritten({
        report,
        known: [{ ...KNOWN, message: 'old', difference: ['old'] }],
        root,
      }),
    ).toEqual([KNOWN]);
  });

  it('leaves an entry of a file that did not run as it is', () => {
    expect(
      rewritten({ report: { files: [], unhandled: [] }, known: [KNOWN], root }),
    ).toEqual([KNOWN]);
  });
});

/** Vitest itself over small files, so that the shape of its report is what the check reads. */
describe('the command over a real run', () => {
  const folders: string[] = [];
  afterEach(() => {
    for (const folder of folders.splice(0))
      rmSync(folder, { recursive: true, force: true });
  });

  const listed = JSON.parse(
    readFileSync('tests/dtv-known-failures.json', 'utf8'),
  ) as { file: string; test: string }[];

  const run = (source: string) => {
    // Inside the repository, so that `vitest` resolves; the name keeps it out of every pattern of the real suites.
    const folder = mkdtempSync(path.resolve('tests/project/.dtv-run-'));
    folders.push(folder);
    const file = path.join(folder, 'small.test.ts');
    const config = path.join(folder, 'vitest.config.mjs');
    writeFileSync(
      config,
      `export default { test: { root: ${JSON.stringify(process.cwd())} } };\n`,
    );
    const report = path.join(folder, 'report.json');
    const files = path.join(folder, 'files.txt');
    writeFileSync(
      file,
      `import { afterAll, beforeAll, describe, expect, it } from 'vitest';\n${source}`,
    );
    writeFileSync(
      files,
      `${path.relative(process.cwd(), file).replaceAll('\\', '/')}\n`,
    );
    const { VITEST: _v, VITEST_WORKER_ID: _w, ...env } = process.env;
    const vitest = spawnSync(
      process.execPath,
      [
        'node_modules/vitest/vitest.mjs',
        'run',
        `--dir=${folder}`,
        `--config=${config}`,
        '--maxWorkers=1',
        `--reporter=${path.resolve('scripts/dtv-report.mjs')}`,
      ],
      { encoding: 'utf8', env: { ...env, DTV_REPORT: report } },
    );
    const check = spawnSync(
      process.execPath,
      ['scripts/dtv-known-failures.mjs', report, files, String(vitest.status)],
      { encoding: 'utf8' },
    );
    return {
      status: check.status,
      output: check.stdout + check.stderr + vitest.stdout + vitest.stderr,
    };
  };

  it('ends well over a green file, and badly over a skipped test, a broken hook and a failure', () => {
    const green = run(`it('opens', () => { expect(1).toBe(1); });`);
    expect(green.output).toContain('1 test files; 0 known failures');
    expect(green.status).toBe(0);

    const red = run(`
      it('opens', () => { expect([1, 2, 3]).toEqual([1, 2, 4]); });
      it.skip('closes', () => {});
      describe('the door', () => {
        beforeAll(() => { throw new Error('no key'); });
        it('turns', () => {});
      });
      describe('the window', () => {
        afterAll(() => { throw new Error('not cleaned'); });
        it('turns', () => {});
      });
    `);
    expect(red.status).toBe(1);
    for (const words of [
      'New failure',
      'Did not run (skipped)',
      'no key',
      'not cleaned',
      'the door > turns',
    ])
      expect(red.output).toContain(words);
  }, 120_000);

  it('ends well, with a warning, when only the folder of the application stayed behind', () => {
    const stays = (test: string) => `
      import { tmpdir } from 'node:os';
      import { join } from 'node:path';
      afterAll(() => {
        const path = join(tmpdir(), 'nocobase-test-app-a1', 'storage');
        throw Object.assign(new Error('ENOTEMPTY: not empty'), {
          code: 'ENOTEMPTY',
          path,
        });
      });
      ${test}`;
    const green = run(stays(`it('opens', () => { expect(1).toBe(1); });`));
    expect(green.output).toContain('::warning::');
    expect(green.output).toContain('1 test files; 0 known failures');
    expect(green.status).toBe(0);

    const red = run(
      stays(`it('opens', () => {}); it.skip('closes', () => {});`),
    );
    expect(red.output).toContain('Could not be loaded');
    expect(red.status).toBe(1);
  }, 120_000);

  it('ends badly when Vitest wrote no report', () => {
    const result = spawnSync(
      process.execPath,
      ['scripts/dtv-known-failures.mjs', 'no-such.json', 'no-such.txt', '1'],
      { encoding: 'utf8' },
    );
    expect(result.status).not.toBe(0);
  });

  it('has a list that names files that are there', () => {
    expect(listed.length).toBeGreaterThan(0);
    for (const entry of listed)
      expect(() => readFileSync(entry.file)).not.toThrow();
  });
});

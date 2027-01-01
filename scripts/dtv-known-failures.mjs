#!/usr/bin/env node
/**
 * DT Vina: tells a test we broke from one that was already red in the core we were copied from
 * (tests/dtv-known-failures.json, .agents/rules/project.md). The CI runs it after Vitest:
 *
 *   node scripts/dtv-known-failures.mjs <report of dtv-report.mjs> <file of test file names> <Vitest's exit code>
 *
 * It fails for a failure that is not listed; for a listed test that fails with other words or another difference
 * (something of ours broke inside it); for a listed test of these files that is green or gone, so that the list always
 * describes the core; for a test that did not run, unless the list says the core leaves it out; for a hook that failed;
 * and for a file that was asked for and gave no result. The one thing it only warns of is a folder of the application under
 * test that could not be deleted at the end of a file whose every test passed (`stayedBehind`).
 *
 * An entry with `"on": "postgres"` (or `"sqlite"`) is of the runs on that database only: the same test can fail with
 * another difference on each.
 *
 * An entry with `"byDay": true` is of a test of the core that is red on some days of the year only, for it writes days of its
 * own: every January it uses days of the year before, which has no fiscal year. Days are left out of what is compared, and
 * it may pass as well; that it ran is still asked.
 *
 * With `--write` it writes the words and the differences of this run into the list, for the tests already in it. Read the
 * change with `git diff` before it is committed: only what was meant may be there.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { pathToFileURL } from 'node:url';

const LIST = 'tests/dtv-known-failures.json';

const keyOf = (file, test) => `${file} > ${test}`;
/** An id made at random, and the eight signs the tests of the core put behind the names they make ("Hàng 198440ea"). */
const RANDOM_ID =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\b(?=\d*[a-f])[0-9a-f]{8}\b|(?<=Hàng )\d{8}\b/giu;
/** Without what differs from one run to the next: the colours, the folder of the run and the ids made at random. */
const plain = (text, root) =>
  stripVTControlCharacters(String(text ?? ''))
    .replaceAll('\\', '/')
    .replaceAll(`${root.replaceAll('\\', '/')}/`, '')
    .replace(RANDOM_ID, '<id>');

/** The first line of an error, as Vitest prints it. */
export const wordsOf = (error, root) =>
  `${error.name}: ${plain(error.message, root).split('\n')[0].trim()}`;

/** The whole difference of a comparison, a line an entry. The places (`@@`) move with every line above, so they are left out. */
export const differenceOf = (error, root) =>
  error.diff
    ? plain(error.diff, root)
        .split('\n')
        .map((line) => line.trimEnd())
        .filter((line) => line && !line.startsWith('@@'))
    : undefined;

/** Without the days, for an entry that is red by the day it is run on. */
const undated = (text) => text.replace(/\b\d{4}-\d{2}-\d{2}\b/gu, '<day>');
const wordsFor = (entry, error, root) =>
  entry.byDay ? undated(wordsOf(error, root)) : wordsOf(error, root);
const differenceFor = (entry, error, root) => {
  const lines = differenceOf(error, root);
  return entry.byDay ? lines?.map(undated) : lines;
};

const sameLines = (a = [], b = []) =>
  a.length === b.length && a.every((line, index) => line === b[index]);

/** The first line where two differences part, for the message of the job. */
function partingOf(found = [], listed = []) {
  const at = found.findIndex((line, index) => line !== listed[index]);
  const index = at < 0 ? found.length : at;
  return `line ${index + 1}: "${found[index] ?? 'nothing'}", and the list says "${listed[index] ?? 'nothing'}"`;
}

/**
 * The server of a test may still write a file while its folder is deleted: the error is of the file, after its last test, and
 * says nothing of what was tested. Only for these two codes, only inside that folder, and only when every test of the file
 * ran and passed.
 */
const stayedBehind = (error, tests, tmp) => {
  if (!['ENOTEMPTY', 'EBUSY'].includes(error.code) || !error.path) return false;
  const slashes = (text) =>
    path.posix.normalize(String(text).replaceAll('\\', '/'));
  return (
    slashes(error.path).startsWith(`${slashes(tmp)}/nocobase-test-app-`) &&
    tests.length > 0 &&
    tests.every(({ state }) => state === 'passed')
  );
};

/** What the job says and does not fail for. */
export const warningsOf = ({ report, root, tmp = tmpdir() }) =>
  report.files.flatMap(({ file, errors, tests }) =>
    errors
      .filter((error) => stayedBehind(error, tests, tmp))
      .map(
        (error) =>
          `Every test passed, and its folder could not be deleted: ${file}: ${wordsOf(error, root)}`,
      ),
  );

const isOn = (entry, dialect) => !entry.on || entry.on === dialect;

/** What is wrong with a run, in words; nothing when only the listed failures are there. */
export function problemsOf({
  report,
  known,
  files,
  exitCode,
  root,
  dialect = 'sqlite',
  tmp = tmpdir(),
}) {
  const problems = [];
  const listed = new Map();
  for (const entry of known.filter((one) => isOn(one, dialect))) {
    const key = keyOf(entry.file, entry.test);
    if (listed.has(key)) problems.push(`Listed twice: ${key}`);
    if (!entry.reason?.trim()) problems.push(`Listed without a reason: ${key}`);
    listed.set(key, entry);
  }

  let explained = false;
  const met = new Set();
  const ranFiles = new Set();
  for (const { file, errors, suites, tests } of report.files) {
    ranFiles.add(file);
    if (!files.includes(file)) problems.push(`Ran and was not asked: ${file}`);
    if (!tests.length && !errors.length)
      problems.push(`No test in it ran: ${file}`);
    for (const error of errors) {
      explained = true;
      if (stayedBehind(error, tests, tmp)) continue;
      problems.push(`Could not be loaded: ${file}: ${wordsOf(error, root)}`);
    }
    for (const { suite, errors: broken } of suites)
      for (const error of broken) {
        explained = true;
        problems.push(
          `A hook failed: ${keyOf(file, suite)}: ${wordsOf(error, root)}`,
        );
      }
    for (const { test, state, errors: thrown } of tests) {
      const key = keyOf(file, test);
      const entry = listed.get(key);
      if (state === 'passed') {
        if (entry?.byDay) met.add(key);
        continue;
      }
      if (state !== 'failed') {
        if (entry?.skipped) met.add(key);
        else problems.push(`Did not run (${state}): ${key}`);
        continue;
      }
      explained = true;
      const [error = { name: 'Error', message: 'no error given' }] = thrown;
      if (!entry || entry.skipped) {
        problems.push(`New failure: ${key}: ${wordsOf(error, root)}`);
        continue;
      }
      met.add(key);
      const words = wordsFor(entry, error, root);
      const difference = differenceFor(entry, error, root);
      if (words !== entry.message)
        problems.push(
          `Fails in another way: ${key}: "${words}", and the list says "${entry.message}"`,
        );
      else if (!sameLines(difference, entry.difference))
        problems.push(
          `Fails with another difference: ${key}: ${partingOf(difference, entry.difference)}`,
        );
    }
  }
  for (const file of files)
    if (!ranFiles.has(file)) problems.push(`Gave no result: ${file}`);
  // Only of the files of this run: another job answers for the others.
  for (const [key, entry] of listed)
    if (files.includes(entry.file) && !met.has(key))
      problems.push(
        `No longer ${entry.skipped ? 'left out' : 'fails'}, take it off ${LIST}: ${key}`,
      );

  for (const error of report.unhandled)
    problems.push(`Thrown outside every test: ${wordsOf(error, root)}`);
  if (exitCode !== 0 && !explained && !report.unhandled.length)
    problems.push(`Vitest ended with ${exitCode} and no failed test says why`);
  if (!files.length) problems.push('No test file was asked for');
  return problems;
}

/** The list with the words and the differences this run gave to the failures already in it. */
export function rewritten({ report, known, root, dialect = 'sqlite' }) {
  const found = new Map();
  for (const { file, tests } of report.files)
    for (const { test, state, errors } of tests)
      if (state === 'failed' && errors[0])
        found.set(keyOf(file, test), errors[0]);
  return known.map(({ difference: _old, ...entry }) => {
    const error = isOn(entry, dialect)
      ? found.get(keyOf(entry.file, entry.test))
      : undefined;
    if (!error) return _old ? { ...entry, difference: _old } : entry;
    const difference = differenceFor(entry, error, root);
    return {
      ...entry,
      message: wordsFor(entry, error, root),
      ...(difference ? { difference } : {}),
    };
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const write = process.argv.includes('--write');
  const [reportFile, filesFile, exitCode] = process.argv
    .slice(2)
    .filter((argument) => argument !== '--write');
  const report = JSON.parse(readFileSync(reportFile, 'utf8'));
  const files = readFileSync(filesFile, 'utf8').split('\n').filter(Boolean);
  const known = JSON.parse(readFileSync(LIST, 'utf8'));
  const root = process.cwd();
  const dialect = process.env.NOCOBASE_TEST_DB_DIALECT || 'sqlite';
  if (write)
    writeFileSync(
      LIST,
      `${JSON.stringify(rewritten({ report, known, root, dialect }), null, 2)}\n`,
    );
  else {
    const problems = problemsOf({
      report,
      known,
      files,
      exitCode: Number(exitCode),
      root,
      dialect,
    });
    for (const warning of warningsOf({ report, root }))
      console.log(`::warning::${warning}`);
    // `::error` puts the line on the summary page of the run.
    for (const problem of problems) console.log(`::error::${problem}`);
    const here = known.filter(
      (entry) => files.includes(entry.file) && isOn(entry, dialect),
    ).length;
    if (problems.length) process.exitCode = 1;
    else
      console.log(
        `${files.length} test files; ${here} known failures of the core, and no other.`,
      );
  }
}

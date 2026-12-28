#!/usr/bin/env node
/**
 * DT Vina: tells a test we broke from one that was already red in the core we were copied from
 * (tests/dtv-known-failures.json, .agents/rules/project.md). The CI runs it after Vitest:
 *
 *   node scripts/dtv-known-failures.mjs <Vitest's JSON report> <its output> <its exit code>
 *
 * It fails for a failure that is not listed, for a listed test that fails with other words (something of ours broke
 * inside it), and for a listed test that is green, skipped or gone, so that the list always describes the core.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { pathToFileURL } from 'node:url';

const LIST = 'tests/dtv-known-failures.json';

const keyOf = (file, test) => `${file} > ${test}`;
const firstLine = (text) =>
  String(text ?? '')
    .split('\n')[0]
    .trim();

/** What is wrong with a run, in words; nothing when only the listed failures are there. */
export function problemsOf({ report, known, output, exitCode, root }) {
  const problems = [];
  const listed = new Map();
  for (const entry of known) {
    const key = keyOf(entry.file, entry.test);
    if (listed.has(key)) problems.push(`Listed twice: ${key}`);
    if (!entry.reason?.trim()) problems.push(`Listed without a reason: ${key}`);
    listed.set(key, entry);
  }

  let ran = 0;
  let explained = false;
  const stillRed = new Set();
  for (const result of report.testResults) {
    const file = path.relative(root, result.name).replaceAll('\\', '/');
    const failures = result.assertionResults.filter(
      (test) => test.status === 'failed',
    );
    ran += result.assertionResults.length;
    if (result.status === 'failed' && !failures.length) {
      explained = true;
      problems.push(
        `Could not be loaded: ${file}: ${firstLine(result.message)}`,
      );
    }
    for (const test of failures) {
      explained = true;
      const key = keyOf(file, [...test.ancestorTitles, test.title].join(' > '));
      const message = firstLine(test.failureMessages[0]);
      const entry = listed.get(key);
      if (!entry) {
        problems.push(`New failure: ${key}: ${message}`);
        continue;
      }
      stillRed.add(key);
      if (message !== entry.message)
        problems.push(
          `Fails in another way: ${key}: "${message}", and the list says "${entry.message}"`,
        );
    }
  }
  for (const key of listed.keys())
    if (!stillRed.has(key))
      problems.push(`No longer fails, take it off ${LIST}: ${key}`);

  // Vitest's report has no word of an error thrown outside every test, and known failures already make it end badly.
  const unhandled = /caught \d+ unhandled errors?/iu.exec(
    stripVTControlCharacters(output),
  );
  if (unhandled) problems.push(`Vitest ${unhandled[0]}`);
  else if (exitCode !== 0 && !explained)
    problems.push(`Vitest ended with ${exitCode} and no failed test says why`);
  if (!ran && !problems.length) problems.push('No test ran');
  return problems;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [reportFile, outputFile, exitCode] = process.argv.slice(2);
  const report = JSON.parse(readFileSync(reportFile, 'utf8'));
  const known = JSON.parse(readFileSync(LIST, 'utf8'));
  const problems = problemsOf({
    report,
    known,
    output: readFileSync(outputFile, 'utf8'),
    exitCode: Number(exitCode),
    root: process.cwd(),
  });
  // `::error` puts the line on the summary page of the run.
  for (const problem of problems) console.log(`::error::${problem}`);
  if (problems.length) process.exitCode = 1;
  else console.log(`${known.length} known failures of the core, and no other.`);
}

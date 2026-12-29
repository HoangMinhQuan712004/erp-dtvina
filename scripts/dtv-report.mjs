/**
 * DT Vina: a Vitest reporter for the CI (`--reporter=./scripts/dtv-report.mjs`), read by dtv-known-failures.mjs. Vitest's
 * own JSON report leaves out what that check needs: the whole difference of a failed comparison (it keeps the first line,
 * where a list of 600 pages reads "[ Array(617) ]"), the error of a hook, and the errors thrown outside every test.
 *
 * Writes the file named by DTV_REPORT.
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';

const errorOf = (error) => ({
  message: String(error?.message ?? error),
  name: String(error?.name ?? 'Error'),
  ...(error?.diff ? { diff: String(error.diff) } : {}),
  // Of an error of the file system.
  ...(error?.code ? { code: String(error.code) } : {}),
  ...(error?.path ? { path: String(error.path) } : {}),
});

const titleOf = (task) =>
  task.parent.type === 'module'
    ? task.name
    : `${titleOf(task.parent)} > ${task.name}`;

/** What the run was, as plain data. */
export function reportOf(modules, unhandled, root) {
  return {
    files: modules.map((file) => ({
      file: path.relative(root, file.moduleId).replaceAll('\\', '/'),
      // Of the file itself: it could not be loaded, or a hook outside every `describe` failed.
      errors: file.errors().map(errorOf),
      suites: [...file.children.allSuites()].flatMap((suite) =>
        suite.errors().length
          ? [{ suite: titleOf(suite), errors: suite.errors().map(errorOf) }]
          : [],
      ),
      tests: [...file.children.allTests()].map((test) => {
        const result = test.result();
        return {
          test: titleOf(test),
          state: result.state,
          errors: (result.errors ?? []).map(errorOf),
        };
      }),
    })),
    unhandled: unhandled.map(errorOf),
  };
}

export default class DtvReport {
  onInit(vitest) {
    this.root = vitest.config.root;
  }

  onTestRunEnd(modules, unhandled) {
    writeFileSync(
      process.env.DTV_REPORT,
      JSON.stringify(reportOf(modules, unhandled, this.root)),
    );
  }
}

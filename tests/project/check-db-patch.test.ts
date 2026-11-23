import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const appRoot = path.resolve(
  fileURLToPath(new URL('.', import.meta.url)),
  '../..',
);

const run = (...args: string[]) =>
  spawnSync(process.execPath, ['scripts/check-db-patch.mjs', ...args], {
    cwd: appRoot,
    encoding: 'utf8',
  });

/** `scripts/check-db-patch.mjs` (.agents/rules/database.md, "Upgrading `@nocobase/db`"). */
describe('check-db-patch', () => {
  it('applies every hunk on the unpatched version it was made for', () => {
    const result = run('1.0.0-beta.29');
    expect(result.stdout).toContain('Every hunk applies.');
    expect(result.status).toBe(0);
  }, 60_000);

  // The installed package already carries the patch, so no hunk applies to it. It sits inside this repository's work
  // tree, where `git apply` used to skip every path it could not resolve from the root and report "ok".
  it('checks a package inside the work tree for real', () => {
    const result = run('--dir', 'node_modules/@nocobase/db');
    expect(result.stdout).toMatch(/FAIL {2}dist\/src\/collection\/registry/u);
    expect(result.stdout).not.toContain('Every hunk applies.');
    expect(result.status).toBe(1);
  }, 60_000);

  it('refuses a directory without a package', () => {
    const result = run('--dir', path.join(appRoot, 'no-such-package'));
    expect(result.status).toBe(2);
  });
});

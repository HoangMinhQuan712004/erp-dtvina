#!/usr/bin/env node
/**
 * Checks the application's `@nocobase/db` patch against another version before upgrading (.agents/rules/database.md,
 * "Upgrading `@nocobase/db`"; docs/design/perf-database.md section 8). It changes nothing in the application:
 *
 * 1. takes the unpatched package of that version (`pnpm patch --ignore-existing --edit-dir`, which reads the store or
 *    the configured registry), or a directory given with `--dir`, always into a temporary directory of its own: run
 *    inside a git work tree, `git apply` resolves paths from the work tree's root and silently skips every file it
 *    does not find there, so a package checked in place (say under `node_modules/`) would report every hunk as
 *    applying. `GIT_CEILING_DIRECTORIES` also keeps git from finding a repository above the temporary directory;
 * 2. checks every hunk of the patch on it with `git apply --check`, and prints each hunk that no longer applies with
 *    the lines around its place in the new file;
 * 3. prints how the new version builds a transaction's `CollectionRegistry`, for step 1 of the upgrade rule: if it
 *    hands the registry a cache from the root connection, upstream may share resolutions itself and the patch may go.
 *
 * Usage: `node scripts/check-db-patch.mjs <version>` or `node scripts/check-db-patch.mjs --dir <unpacked package>`.
 * Exits 1 when a hunk fails. The new file the patch adds (`shared-resolutions.js`) always applies; the hooks on
 * upstream files are what may need re-doing by hand.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const dirAt = args.indexOf('--dir');
const version = dirAt === -1 ? args[0] : undefined;
if (!version && dirAt === -1) {
  console.error(
    'Usage: node scripts/check-db-patch.mjs <version> | --dir <unpacked package>',
  );
  process.exit(2);
}

// The patch the workspace declares for @nocobase/db.
const workspace = readFileSync(path.join(root, 'pnpm-workspace.yaml'), 'utf8');
const declared = workspace.match(
  /^\s*'@nocobase\/db@[^']+':\s*(\S+)\s*$/mu,
)?.[1];
if (!declared) {
  console.error('pnpm-workspace.yaml declares no patch for @nocobase/db.');
  process.exit(2);
}
const patchFile = path.join(root, declared);
const patch = readFileSync(patchFile, 'utf8');

const work = realpathSync(mkdtempSync(path.join(tmpdir(), 'check-db-patch-')));
// git never looks for a repository at or above the temporary directory.
const gitEnv = { ...process.env, GIT_CEILING_DIRECTORIES: work };
let failed = 0;
let usage = false;
try {
  const packageDir = path.join(work, 'package');
  if (dirAt !== -1) {
    const given = path.resolve(args[dirAt + 1] ?? '');
    if (existsSync(path.join(given, 'package.json')))
      cpSync(realpathSync(given), packageDir, {
        recursive: true,
        dereference: true,
      });
  } else
    execFileSync(
      'pnpm',
      [
        'patch',
        '--ignore-existing',
        '--edit-dir',
        packageDir,
        `@nocobase/db@${version}`,
      ],
      { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] },
    );
  if (!existsSync(path.join(packageDir, 'package.json'))) {
    console.error(
      `No package at ${dirAt !== -1 ? path.resolve(args[dirAt + 1] ?? '') : packageDir}.`,
    );
    usage = true;
    throw new Error('no package');
  }
  const target = JSON.parse(
    readFileSync(path.join(packageDir, 'package.json'), 'utf8'),
  ).version;
  console.log(`Patch ${declared} against @nocobase/db ${target}\n`);

  // One small patch per hunk, with its file header, so each is checked on its own.
  const files = patch
    .split(/^(?=diff --git )/mu)
    .filter((part) => part.startsWith('diff --git'));
  for (const file of files) {
    const [header, ...hunks] = file.split(/^(?=@@ )/mu);
    const name = header.match(/^\+\+\+ b\/(.+)$/mu)?.[1] ?? '?';
    for (const hunk of hunks) {
      const one = path.join(work, 'hunk.patch');
      writeFileSync(one, header + hunk);
      const check = spawnSync('git', ['apply', '--check', '--recount', one], {
        cwd: packageDir,
        encoding: 'utf8',
        env: gitEnv,
      });
      const title = hunk.split('\n', 1)[0];
      if (check.status === 0) {
        console.log(`  ok    ${name} ${title}`);
        continue;
      }
      failed += 1;
      console.log(`  FAIL  ${name} ${title}`);
      // Where the hunk should go: the first context line it expects, found in the new file.
      const context = hunk
        .split('\n')
        .slice(1)
        .find((line) => line.startsWith(' ') && line.trim().length > 8)
        ?.slice(1);
      const source = path.join(packageDir, name);
      if (context && existsSync(source)) {
        const lines = readFileSync(source, 'utf8').split('\n');
        const at = lines.findIndex((line) => line === context);
        console.log(
          at === -1
            ? `        its context "${context.trim()}" is no longer in the file`
            : lines
                .slice(Math.max(0, at - 3), at + 6)
                .map(
                  (line, index) =>
                    `        ${Math.max(0, at - 3) + index + 1}: ${line}`,
                )
                .join('\n'),
        );
      }
    }
  }

  // Step 1 of the upgrade rule: how a transaction's registry is built in the new version.
  const connection = path.join(
    packageDir,
    'dist/src/database/internal/knex/connection.js',
  );
  if (existsSync(connection)) {
    const text = readFileSync(connection, 'utf8');
    const at = text.indexOf('new CollectionRegistry(');
    console.log(
      '\nHow the new version builds a CollectionRegistry (look for a cache handed from the root connection):',
    );
    console.log(
      at === -1
        ? '  not found'
        : text.slice(at, text.indexOf('});', at) + 3).replace(/^/gmu, '  '),
    );
  }
  console.log(
    failed
      ? `\n${failed} hunk(s) no longer apply: re-make the patch as .agents/rules/database.md describes.`
      : '\nEvery hunk applies.',
  );
} catch (error) {
  if (!usage) throw error;
} finally {
  rmSync(work, { recursive: true, force: true });
}
process.exit(usage ? 2 : failed ? 1 : 0);

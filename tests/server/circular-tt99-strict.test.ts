import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Thông tư 99/2025/TT-BTC, exactly (the owner's order of 2026-12-09: "cấm thừa, cấm thiếu"). The script compares the chart of accounts,
 * the four statement templates (visible rows, names, codes, headings, formulas) and the six statutory print templates with the
 * fixtures of the circular's text (`tests/fixtures/circulars/tt99/`) and prints each difference; `--strict` exits 1 on any that has no
 * recorded reason. The same script serves Thông tư 133 by `CIRCULAR_FIXTURES=<its directory>`. A hidden row (a check or a helper that
 * never shows on screen, print, Excel or an AI answer) is exempt only through the list at the top of the script, with a reason each.
 */
const ROOT = path.resolve(import.meta.dirname, '../..');

describe('Circular 99 against the application', () => {
  it('has no extra and no missing item in the chart, the statements and the print templates', () => {
    const run = spawnSync(
      process.execPath,
      ['--no-warnings', 'scripts/circulars/tt99-compare.mjs', '--strict'],
      { cwd: ROOT, encoding: 'utf8', timeout: 120_000 },
    );
    expect(run.status, `${run.stdout}\n${run.stderr}`).toBe(0);
  });

  // Every "lấy số" signal (an account the guidance names that erp2 does not sum, or the other way round) has a recorded verdict in
  // `tests/fixtures/circulars/<tt99|tt133>/howto-verdicts.json`; a missing, a `lệch` or an orphan verdict makes the script exit 1.
  it('has a verdict for every how-to signal of Circular 133 too', () => {
    const run = spawnSync(
      process.execPath,
      ['--no-warnings', 'scripts/circulars/tt99-compare.mjs', '--strict'],
      {
        cwd: ROOT,
        encoding: 'utf8',
        timeout: 120_000,
        env: { ...process.env, CIRCULAR_PROFILE: 'tt133' },
      },
    );
    expect(run.status, `${run.stdout}\n${run.stderr}`).toBe(0);
  });
});

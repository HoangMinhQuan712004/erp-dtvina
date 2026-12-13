import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Owner rule (2026-12-12): never separate pieces of information with "·". A status line is a main text and a status
// label of its own ("Còn 5 ngày" and the chip "Sắp hết hạn"), or a second line. UI audit 2026-12-13 found "Còn 5 ngày ·
// Sắp hết hạn" on the API key screen; this guards the screens of System settings (technical, AI, database explorer,
// system status) and their copy against the dot coming back.
const ROOT = join(import.meta.dirname, '../..');
const SCREENS = [
  'client/pages/settings/technical',
  'client/pages/settings/ai',
  'client/pages/settings/database-explorer',
  'client/pages/settings/system-status',
  'client/locales/technical',
  'client/locales/cai-dat-gon',
  'client/locales/system-status',
];

function filesOf(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap(
    (entry) =>
      entry.isDirectory()
        ? filesOf(join(dir, entry.name))
        : /\.(ts|tsx)$/u.test(entry.name)
          ? [join(dir, entry.name)]
          : [],
  );
}

/** The lines of a file that carry "·" in code or copy: comment lines and code that only strips or splits it are out. */
function dotLines(file: string): string[] {
  return readFileSync(join(ROOT, file), 'utf8')
    .split('\n')
    .map((line, index) => ({ line: line.trim(), number: index + 1 }))
    .filter(
      ({ line }) =>
        line.includes('·') &&
        !/^(\/\/|\/\*|\*)/u.test(line) &&
        !/\.(split|replace|replaceAll)\(/u.test(line),
    )
    .map(({ line, number }) => `${file}:${number}: ${line.slice(0, 100)}`);
}

describe('System settings screens', () => {
  it('never put "·" between pieces of information', () => {
    expect(SCREENS.flatMap(filesOf).flatMap(dotLines)).toEqual([]);
  });
});

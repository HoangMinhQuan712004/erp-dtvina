import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * DT Vina (.agents/rules/project.md): this repository was copied from the edition of another customer. Nothing the
 * application runs or shows may still carry that customer's name; a comment may, and so may the old migration
 * `202612310100_*`, which is history.
 */
const OLD_NAME = 'Quốc Thắng';
const TEXT_FILE = /\.(?:tsx?|mts|mjs|css|html|json|svg|ya?ml|md|txt)$/u;

const filesUnder = (directory: string): string[] =>
  readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && TEXT_FILE.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name));

/** A line that is only a comment: `//`, the lines of a block comment, `#` in YAML, an HTML comment on one line. */
const isComment = (line: string): boolean =>
  /^\s*(?:\/\/|\/\*|\*|#|<!--.*-->\s*$)/u.test(line);

const linesNaming = (name: string, file: string): string[] =>
  readFileSync(file, 'utf8')
    .split(/\r?\n/u)
    .flatMap((line, index) =>
      line.includes(name) && !isComment(line)
        ? [`${file.replaceAll('\\', '/')}:${index + 1}: ${line.trim()}`]
        : [],
    );

describe('the name of the customer this repository was copied from', () => {
  it('is on no line of code, page or example configuration', () => {
    const files = [
      ...filesUnder('client'),
      ...filesUnder('server'),
      ...filesUnder('public'),
      'index.html',
      'config.example.yml',
      'deploy/config.example.yml',
    ];
    // The scan really reads the sources: these held the name before.
    expect(files.length).toBeGreaterThan(1000);
    expect(files.flatMap((file) => linesNaming(OLD_NAME, file))).toEqual([]);
  });

  it('is caught in code and passed over in a comment', () => {
    expect(isComment(`    title: '${OLD_NAME} ERP',`)).toBe(false);
    expect(isComment(`    <title>${OLD_NAME} ERP</title>`)).toBe(false);
    expect(isComment(`  // the product was ${OLD_NAME} ERP`)).toBe(true);
    expect(isComment(` * the product was ${OLD_NAME} ERP`)).toBe(true);
    expect(isComment(`  # the product was ${OLD_NAME} ERP`)).toBe(true);
  });
});

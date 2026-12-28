import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * DT Vina (.agents/rules/project.md): this repository was copied from the edition of another customer, whose name may
 * not come back, a comment included: telling comments from code by their look let a name through beside one. The only
 * file left out is the old migration, which is history and never edited.
 */
const HISTORY = /^database\/main\/migrations\/202612310100_/u;
const BINARY = /\.(?:docx|gif|ico|jpe?g|pdf|png|ttf|webp|woff2?|xlsx)$/iu;
const PLACES = [
  'cli',
  'client',
  'database',
  'deploy',
  'ops',
  'packages',
  'public',
  'scripts',
  'server',
  'config.example.yml',
  'index.html',
  'package.json',
];

/**
 * With its accents in any case and form, or without them, the words apart, joined, or tied as in a key. Not folded to
 * plain letters first: "toàn quốc tháng 5" would then be the name too.
 */
const OLD_NAME = /quốc[\s_-]*thắng|quoc[\s_-]*thang/iu;
const namesOldCustomer = (text: string): boolean =>
  OLD_NAME.test(text.normalize('NFC'));

const filesOf = (place: string): string[] => {
  if (statSync(place).isFile()) return [place];
  return readdirSync(place, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === 'node_modules' || entry.name === 'dist') return [];
    const inside = path.posix.join(place, entry.name);
    if (entry.isDirectory()) return filesOf(inside);
    return entry.isFile() ? [inside] : [];
  });
};

const linesNaming = (file: string): string[] =>
  BINARY.test(file)
    ? []
    : readFileSync(file, 'utf8')
        .split(/\r?\n/u)
        .flatMap((line, index) =>
          namesOldCustomer(line)
            ? [`${file}:${index + 1}: ${line.trim().slice(0, 160)}`]
            : [],
        );

describe('the name of the customer this repository was copied from', () => {
  it('is in no file the application is made of, nor in the name of one', () => {
    for (const place of PLACES) expect(existsSync(place), place).toBe(true);
    const files = PLACES.flatMap(filesOf).filter((file) => !HISTORY.test(file));
    // The scan really reads the sources.
    expect(files.length).toBeGreaterThan(3000);
    expect(files.filter(namesOldCustomer)).toEqual([]);
    expect(files.flatMap(linesNaming)).toEqual([]);
  });

  it.each([
    ['as written', 'Quốc Thắng ERP'],
    ['in capitals', 'QUỐC THẮNG'],
    ['with its accents apart', 'Quốc Thắng'.normalize('NFD')],
    ['without accents, as a key', 'quoc-thang'],
    ['joined', 'https://quocthang.example'],
    ['in code after a comment', `/* a */ const t = 'Quốc Thắng';`],
    ['in a heading of a document', '# Quốc Thắng'],
    ['in a comment', '// Quốc Thắng'],
  ])('is caught %s', (_how, text) => {
    expect(namesOldCustomer(text)).toBe(true);
  });

  it('is not seen in ordinary words', () => {
    expect(namesOldCustomer('Doanh số toàn quốc tháng 5')).toBe(false);
    expect(namesOldCustomer('DT Vina ERP')).toBe(false);
  });
});

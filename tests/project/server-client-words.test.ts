import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import { expect, test } from 'vitest';

import { clientWord } from '../../server/shared/client-words.js';

/**
 * The server names document types in notices with the client's words (`clientWord`). A built application has no
 * `#…` package imports, so one such import in the locale files fails the whole load and every notice shows type keys.
 */
const root = path.resolve(import.meta.dirname, '../..');

const filesUnder = (folder: string): string[] =>
  readdirSync(folder).flatMap((name) => {
    const file = path.join(folder, name);
    if (statSync(file).isDirectory()) return filesUnder(file);
    return /\.tsx?$/u.test(name) ? [file] : [];
  });

test('the locale files the server reads import by relative path only', () => {
  const folders = [
    path.join(root, 'client/locales'),
    ...readdirSync(path.join(root, 'client/extensions'))
      .map((name) => path.join(root, 'client/extensions', name, 'locales'))
      .filter((folder) => statSync(folder, { throwIfNoEntry: false })),
  ];
  const wrong = folders
    .flatMap(filesUnder)
    .filter((file) =>
      /(?:from|import)\s*\(?\s*'#/u.test(readFileSync(file, 'utf8')),
    )
    .map((file) => path.relative(root, file));
  expect(wrong).toEqual([]);
});

test('the types of work notices have Vietnamese names', async () => {
  const titles = [
    'manufacturing.docs.workOrder.title',
    'manufacturing.docs.manufactureEntry.title',
    'sales.docs.deliveryNote.title',
    'purchasingDocs.receipt.title',
  ];
  for (const key of titles)
    expect(await clientWord('vi-VN', key)).toBeTruthy();
});

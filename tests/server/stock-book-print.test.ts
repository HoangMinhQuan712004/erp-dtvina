// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

import {
  STOCK_BOOK_TARGETS,
  stockBookTags,
} from '../../server/print/stock-book-data.js';
import { REPORT_TARGETS, reportTags } from '../../server/print/report-data.js';

/**
 * The three stock books on the Ministry's forms (K3): every word of each built template is in the fixture copied from the circular, and
 * every tag the template holds is one the server fills (`stockBookTags`).
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATES = path.join(HERE, '../../server/print/templates');
const FIXTURE = JSON.parse(
  readFileSync(
    path.join(HERE, '../fixtures/circulars/kho/so-kho-forms.json'),
    'utf8',
  ),
) as Record<string, Record<string, unknown>>;

const FILES: Record<string, string> = {
  'tt99.s12dn': 'the-kho-s12-dn.docx',
  'tt133.s08dnn': 'the-kho-s08-dnn.docx',
  'tt99.s10dn': 'so-chi-tiet-s10-dn.docx',
  'tt133.s06dnn': 'so-chi-tiet-s06-dnn.docx',
  'tt99.s11dn': 'bang-tong-hop-s11-dn.docx',
  'tt133.s07dnn': 'bang-tong-hop-s07-dnn.docx',
};

const flat = (value: unknown): string[] =>
  typeof value === 'string'
    ? [value]
    : Array.isArray(value)
      ? value.flatMap(flat)
      : value && typeof value === 'object'
        ? Object.values(value).flatMap(flat)
        : [];
const squeeze = (text: string): string => text.replace(/\s+/gu, ' ').trim();

function textOf(file: string): string {
  const xml = execFileSync(
    'unzip',
    ['-p', path.join(TEMPLATES, file), 'word/document.xml'],
    { maxBuffer: 16 * 1024 * 1024 },
  ).toString('utf8');
  return squeeze(
    xml
      .replace(/<\/w:p>/gu, ' ')
      .replace(/<w:tab\/>/gu, ' ')
      .replace(/<[^>]+>/gu, '')
      .replace(/&amp;/gu, '&')
      .replace(/&lt;/gu, '<')
      .replace(/&gt;/gu, '>')
      .replace(/&quot;/gu, '"')
      .replace(/&apos;/gu, "'"),
  );
}

describe('the stock book templates', () => {
  test('the six books are report targets of the stock kind, read with the stock ledger', () => {
    for (const key of Object.keys(FILES)) {
      expect(STOCK_BOOK_TARGETS.some((target) => target.key === key)).toBe(
        true,
      );
      expect(REPORT_TARGETS.find((target) => target.key === key)).toMatchObject(
        {
          kind: 'stock',
        },
      );
      expect(reportTags(key)).toEqual(stockBookTags(key));
    }
  });

  for (const [key, file] of Object.entries(FILES)) {
    const regime = key.startsWith('tt99') ? 'tt99' : 'tt133';
    const kind = /s12|s08/u.test(key)
      ? 'card'
      : /s10|s06/u.test(key)
        ? 'book'
        : 'summary';
    test(`${key}: the words of the form are in the template, and only the tags the server fills`, () => {
      const text = textOf(file);
      const circular = FIXTURE[regime]!;
      const words = flat([circular[kind], circular.corner, circular.signedDate])
        .map(squeeze)
        // A hint to the signer and a run of dots are layout, not words of the form.
        .filter((word) => /\p{L}/u.test(word))
        // The month's total line is written by the server (the description of that row), not by the form.
        .filter((word) => word !== 'Cộng tháng');
      const missing = words.filter((word) => !text.includes(word));
      expect(missing).toEqual([]);
      const used = [...text.matchAll(/\{(d\.[A-Za-z0-9_.[\]+]+)/gu)].map(
        (match) => match[1]!,
      );
      expect(used.length).toBeGreaterThan(0);
      const bare = (tag: string): string =>
        tag.replace(/[{}]/gu, '').replace(/\[(?:i|i\+1)\]/gu, '[]');
      const known = new Set(reportTags(key).map((entry) => bare(entry.tag)));
      // A loop's closing row repeats the tags of the one before it.
      // The lines every print has (the company, who printed and when) come from the service, not from the book.
      expect(
        used.filter(
          (tag) =>
            !known.has(bare(tag)) && !/^d\.(company|print|header)\./u.test(tag),
        ),
      ).toEqual([]);
    });
  }
});

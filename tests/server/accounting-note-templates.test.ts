// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { expect, test } from 'vitest';

import { NOTE_FORMS } from '../../server/accounting/notes/note-forms.js';
import { noteReportKey } from '../../server/accounting/notes/note-types.js';
import { shippedTemplate } from '../../server/print/seeds.js';

/**
 * The Word template of every Thuyết minh prints every line of words of its form: the headings, the parts, the table titles and the
 * headings and labels inside a table ("a) Bất động sản đầu tư cho thuê", "Nguyên giá").
 */
const FILES: Record<string, string> = {
  b09dnn: 'b09-dnn.docx',
  b09dnnklt: 'b09-dnnklt.docx',
  b09dnsn: 'b09-dnsn.docx',
  b09dn: 'b09-dn.docx',
  b09dnklt: 'b09-dnklt.docx',
  b09a: 'b09a-dn.docx',
};
const WORDS_ONLY = [
  'section',
  'part',
  'text',
  'tableTitle',
  'tableGroup',
  'tableLabel',
];

const flat = (text: string): string => text.replace(/\s+/gu, '');
function wordsOf(docx: Buffer): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'note-template-'));
  try {
    const file = path.join(dir, 'file.docx');
    writeFileSync(file, docx);
    return flat(
      execFileSync('unzip', ['-p', file, 'word/document.xml'], {
        encoding: 'utf8',
        maxBuffer: 32 * 1024 * 1024,
      })
        .replace(/<[^>]+>/gu, '')
        .replace(/&quot;/gu, '"')
        .replace(/&apos;/gu, "'")
        .replace(/&lt;/gu, '<')
        .replace(/&gt;/gu, '>')
        .replace(/&amp;/gu, '&'),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test.each(NOTE_FORMS.map((form) => [form.key, form] as const))(
  'the Word template of %s prints every line of words of the form',
  (key, form) => {
    const words = wordsOf(shippedTemplate(FILES[noteReportKey(key)]!));
    // In the order of the form, so a heading cannot be satisfied by the same words elsewhere ("Nguyên giá" comes back many times).
    let from = 0;
    const missing: string[] = [];
    for (const row of form.rows) {
      if (!WORDS_ONLY.includes(row.type) || !row.name) continue;
      const at = words.indexOf(flat(row.name), from);
      if (at < 0) missing.push(`${row.order} ${row.type} ${row.name}`);
      else from = at + flat(row.name).length;
    }
    expect(missing).toEqual([]);
  },
);

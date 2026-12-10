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
 * headings and labels inside a table ("a) Bất động sản đầu tư cho thuê", "Nguyên giá"). Their bold and italic are the official
 * gazette's.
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
function documentXml(docx: Buffer): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'note-template-'));
  try {
    const file = path.join(dir, 'file.docx');
    writeFileSync(file, docx);
    return execFileSync('unzip', ['-p', file, 'word/document.xml'], {
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const plain = (xml: string): string =>
  flat(
    xml
      .replace(/<[^>]+>/gu, '')
      .replace(/&quot;/gu, '"')
      .replace(/&apos;/gu, "'")
      .replace(/&lt;/gu, '<')
      .replace(/&gt;/gu, '>')
      .replace(/&amp;/gu, '&'),
  );
const wordsOf = (docx: Buffer): string => plain(documentXml(docx));

/** The face ("", "b", "i", "bi") of the first run that holds exactly these words. */
function faceOf(file: string, words: string): string | null {
  for (const [run] of documentXml(shippedTemplate(file)).matchAll(
    /<w:r>.*?<\/w:r>/gsu,
  )) {
    if (plain(run) !== flat(words)) continue;
    return (
      (run.includes('<w:b/>') ? 'b' : '') + (run.includes('<w:i/>') ? 'i' : '')
    );
  }
  return null;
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

// Read by eye on the gazette's pages: Công báo 1105 + 1106 of 2016 (Thông tư 133), 1577 to 1580 of 2025 (Thông tư 99).
test.each([
  ['b09-dnn.docx', 'I. Đặc điểm hoạt động của doanh nghiệp', 'b'],
  ['b09-dnn.docx', '1. Hình thức sở hữu vốn.', ''],
  [
    'b09-dnn.docx',
    '(Áp dụng cho doanh nghiệp đáp ứng giả định hoạt động liên tục)',
    'b',
  ],
  [
    'b09-dnklt.docx',
    '(Áp dụng cho doanh nghiệp không đáp ứng giả định hoạt động liên tục)',
    'i',
  ],
  ['b09-dn.docx', '1. Hình thức sở hữu vốn.', ''],
  ['b09-dn.docx', '5. Tài sản thiếu chờ xử lý ', 'bi'],
  ['b09-dn.docx', '(Chi tiết từng loại tài sản thiếu)', 'i'],
])('%s sets "%s" as the gazette does', (file, words, face) => {
  expect(faceOf(file, words)).toBe(face);
});

test('the period and the line under it are those of the circular', () => {
  const words = wordsOf(shippedTemplate('b09-dnklt.docx'));
  const period = words.indexOf(flat('Kỳ kế toán từ ngày {d.period.startText}'));
  expect(period).toBeGreaterThan(0);
  expect(words.indexOf(flat('(Áp dụng cho doanh nghiệp'))).toBeGreaterThan(
    period,
  );
});

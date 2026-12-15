// @vitest-environment node
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  linesIn,
  textWidth,
  wrapLines,
} from '../../server/accounting/reports/output/text-width.js';

// The measure of a report row's height (`.agents/rules/import-export.md`, "Mẫu xuất báo cáo"): its line counts are compared with
// what LibreOffice drew for 1 554 strings in columns 8 to 55 wide (regular, bold, italic, size 12, indents 1 and 2).
const { rows } = JSON.parse(
  readFileSync(
    new URL('./fixtures/report-text-lines.json', import.meta.url),
    'utf8',
  ),
) as { rows: [number, number, 'r' | 'b' | 'i', number, number, string][] };

describe('text width of the report frame', () => {
  it('guesses the LibreOffice line count of the measured strings', () => {
    let same = 0;
    for (const [width, size, style, indent, lines, text] of rows) {
      const guess = linesIn(text, width, size, style, indent);
      // never more than one line away (a column of 8 holding a word longer than itself is cut where LibreOffice likes: not counted)
      if (width >= 10) expect(Math.abs(guess - lines)).toBeLessThanOrEqual(1);
      if (guess === lines) same += 1;
    }
    expect(same / rows.length).toBeGreaterThan(0.97);
  });

  it('measures a Vietnamese letter as its base letter, and bold wider than regular', () => {
    expect(textWidth('ệ', 11)).toBeCloseTo(textWidth('e', 11), 5);
    expect(textWidth('Đ', 11)).toBeGreaterThan(textWidth('D', 11) - 0.01);
    expect(textWidth('Giám đốc', 11, 'b')).toBeGreaterThan(
      textWidth('Giám đốc', 11),
    );
  });

  it('keeps the words that sit on one line together and breaks only where a line is full', () => {
    // the cell of the VAT return that was drawn twice as high: "Tính theo chỉ tiêu khác" in a 20 wide column is one line
    expect(linesIn('Tính theo chỉ tiêu khác', 20)).toBe(1);
    expect(linesIn('Nhập tay', 20)).toBe(1);
    expect(linesIn('Lập, ngày ... tháng ... năm ...', 14, 11, 'i')).toBe(2);
    expect(wrapLines('a\nb\nc', 100, 11)).toBe(3);
  });
});

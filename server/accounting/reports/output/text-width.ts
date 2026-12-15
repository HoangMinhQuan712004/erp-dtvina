/**
 * Real text width for the report frame (`.agents/rules/import-export.md`, "Mẫu xuất báo cáo", row heights): how many lines a
 * text takes in a cell, measured with the glyph widths of Times New Roman. Liberation Serif, the font LibreOffice uses when a machine
 * has no Times, has the same advance widths, so one table serves Excel and the PDF.
 *
 * The widths below are Liberation Serif's advance widths in 1/1000 em for U+0020..U+007E and a few more characters, read from the
 * font files in /usr/share/fonts/truetype/liberation (Regular, Bold, Italic, Bold Italic). A Vietnamese letter is measured as its base
 * letter: NFD splits off the tone marks and they have no width (the letters đ, Đ stay as they are).
 * `COLUMN_POINT` and `CELL_PAD` were fitted against LibreOffice (tests/server/fixtures/report-text-lines.json: 1554 strings, 98 % of them the same line count as LibreOffice); refit them
 * when the font changes.
 */

export type TextStyle = 'r' | 'b' | 'i' | 'bi';

const ASCII: Record<TextStyle, readonly number[]> = {
  r: [
    250, 333, 408, 500, 500, 833, 778, 180, 333, 333, 500, 564, 250, 333, 250,
    278, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 278, 278, 564, 564,
    564, 444, 921, 722, 667, 667, 722, 611, 556, 722, 722, 333, 389, 722, 611,
    889, 722, 722, 556, 722, 667, 556, 611, 722, 722, 944, 722, 722, 611, 333,
    278, 333, 469, 500, 333, 444, 500, 444, 500, 444, 333, 500, 500, 278, 278,
    500, 278, 778, 500, 500, 500, 500, 333, 389, 278, 500, 500, 722, 500, 500,
    444, 480, 200, 480, 541,
  ],
  b: [
    250, 333, 555, 500, 500, 1000, 833, 278, 333, 333, 500, 570, 250, 333, 250,
    278, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 333, 333, 570, 570,
    570, 500, 930, 722, 667, 722, 722, 667, 611, 778, 778, 389, 500, 778, 667,
    944, 722, 778, 611, 778, 722, 556, 667, 722, 722, 1000, 722, 722, 667, 333,
    278, 333, 581, 500, 333, 500, 556, 444, 556, 444, 333, 500, 556, 278, 333,
    556, 278, 833, 556, 500, 556, 556, 444, 389, 333, 556, 500, 722, 500, 500,
    444, 394, 220, 394, 520,
  ],
  i: [
    250, 333, 420, 500, 500, 833, 778, 214, 333, 333, 500, 675, 250, 333, 250,
    278, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 333, 333, 675, 675,
    675, 500, 920, 611, 611, 667, 722, 611, 611, 722, 722, 333, 444, 667, 556,
    833, 667, 722, 611, 722, 611, 500, 556, 722, 611, 833, 611, 556, 556, 389,
    278, 389, 422, 500, 333, 500, 500, 444, 500, 444, 278, 500, 500, 278, 278,
    444, 278, 722, 500, 500, 500, 500, 389, 389, 278, 500, 444, 667, 444, 444,
    389, 400, 275, 400, 541,
  ],
  bi: [
    250, 389, 555, 500, 500, 833, 778, 278, 333, 333, 500, 570, 250, 333, 250,
    278, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 333, 333, 570, 570,
    570, 500, 832, 667, 667, 667, 722, 667, 667, 722, 778, 389, 500, 667, 611,
    889, 722, 722, 611, 722, 667, 556, 611, 722, 667, 889, 667, 611, 611, 333,
    278, 333, 570, 500, 333, 500, 500, 444, 500, 444, 333, 500, 556, 278, 278,
    500, 278, 778, 556, 500, 500, 500, 389, 389, 278, 556, 444, 667, 500, 444,
    389, 348, 220, 348, 570,
  ],
};

const EXTRA: Record<TextStyle, Readonly<Record<number, number>>> = {
  r: {
    160: 250,
    176: 400,
    177: 549,
    178: 300,
    179: 300,
    183: 250,
    215: 564,
    272: 722,
    273: 500,
    8211: 500,
    8212: 1000,
    8216: 333,
    8217: 333,
    8220: 444,
    8221: 444,
    8226: 350,
    8230: 1000,
    8363: 365,
    8804: 549,
    8805: 549,
  },
  b: {
    160: 250,
    176: 400,
    177: 549,
    178: 300,
    179: 300,
    183: 250,
    215: 570,
    272: 722,
    273: 556,
    8211: 500,
    8212: 1000,
    8216: 333,
    8217: 333,
    8220: 500,
    8221: 500,
    8226: 350,
    8230: 1000,
    8363: 365,
    8804: 549,
    8805: 549,
  },
  i: {
    160: 250,
    176: 400,
    177: 549,
    178: 300,
    179: 300,
    183: 250,
    215: 675,
    272: 722,
    273: 500,
    8211: 500,
    8212: 889,
    8216: 333,
    8217: 333,
    8220: 556,
    8221: 556,
    8226: 350,
    8230: 889,
    8363: 365,
    8804: 549,
    8805: 549,
  },
  bi: {
    160: 250,
    176: 400,
    177: 549,
    178: 300,
    179: 300,
    183: 250,
    215: 675,
    272: 722,
    273: 500,
    8211: 500,
    8212: 889,
    8216: 333,
    8217: 333,
    8220: 556,
    8221: 556,
    8226: 350,
    8230: 889,
    8363: 365,
    8804: 549,
    8805: 549,
  },
};

/** The width of a glyph the table does not hold (Liberation Serif draws a fallback box of about this width). */
const FALLBACK = 365;

const glyph = (code: number, style: TextStyle): number => {
  if (code >= 32 && code <= 126) return ASCII[style][code - 32] ?? FALLBACK;
  // Combining marks (tones, horn, breve, circumflex) take no room of their own.
  if (code >= 0x300 && code <= 0x36f) return 0;
  return EXTRA[style][code] ?? FALLBACK;
};

/** The width of `text` (one line) in points at `size` points. */
export function textWidth(
  text: string,
  size: number,
  style: TextStyle = 'r',
): number {
  let total = 0;
  for (const char of text.normalize('NFD'))
    total += glyph(char.codePointAt(0) ?? 0, style);
  return (total * size) / 1000;
}

/** Points a column of Excel width `chars` gives to the text, less the cell's inner margin. */
export const COLUMN_POINT = 6.73;
export const CELL_PAD = 1.75;
/** Points of one Excel indent step. */
export const INDENT_POINT = 9.5;
export const columnRoom = (chars: number, indent = 0): number =>
  chars * COLUMN_POINT - CELL_PAD - indent * INDENT_POINT;

/**
 * How many lines `text` takes in a wrapped cell `room` points wide: the pieces fill a line one after the other (a line breaks at a
 * space, or just after a hyphen inside a word, as LibreOffice does; a piece longer than a line is cut where it stands), and every
 * `\n` starts a new line.
 */
export function wrapLines(
  text: string,
  room: number,
  size: number,
  style: TextStyle = 'r',
): number {
  const space = textWidth(' ', size, style);
  let lines = 0;
  for (const paragraph of text.split('\n')) {
    let used = 0;
    let count = 1;
    for (const word of paragraph.split(' ').filter((part) => part !== '')) {
      // The pieces of one word: cut after each hyphen that has a letter or digit after it.
      const pieces = word.split(/(?<=-)(?=[^\s-])/u);
      pieces.forEach((piece, at) => {
        let width = textWidth(piece, size, style);
        const gap = used === 0 ? 0 : at === 0 ? space : 0;
        if (used > 0 && used + gap + width <= room) {
          used += gap + width;
          return;
        }
        if (used > 0) count += 1;
        while (width > room && room > 0) {
          // a piece wider than the line is cut: take what fits
          count += 1;
          width -= room;
        }
        used = width;
      });
    }
    lines += count;
  }
  return Math.max(1, lines);
}

/** Lines of a text in a column of Excel width `chars` (`indent` Excel indents), at `size` points. */
export const linesIn = (
  text: string,
  chars: number,
  size = 11,
  style: TextStyle = 'r',
  indent = 0,
): number => wrapLines(text, columnRoom(chars, indent), size, style);

/** Points of a row holding `lines` lines of `size` text. */
export const rowHeightFor = (lines: number, size = 11): number =>
  lines * size * 1.11 + 2.8;

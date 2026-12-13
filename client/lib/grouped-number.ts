/**
 * Typing a number with thousands separators (docs/design/lam-lai-chung-tu.md, mục 2.2): "1000000" shows as "1.000.000"
 * in Vietnamese ("1,000,000" in English) as the keys go in, while the value kept is a plain number.
 */
export interface NumberMarks {
  readonly group: string;
  readonly decimal: string;
}

export function marksFor(language: string): NumberMarks {
  return language.toLowerCase().startsWith('vi')
    ? { group: '.', decimal: ',' }
    : { group: ',', decimal: '.' };
}

/** The text a person types, cleaned and grouped; keeps a trailing decimal mark so "12," can go on to "12,5". */
export function groupTyped(text: string, marks: NumberMarks): string {
  const negative = text.trim().startsWith('-') ? '-' : '';
  const cleaned = text.replaceAll(marks.group, '').replace(/[^\d,.]/gu, '');
  // Only the language's own decimal mark counts as a decimal point; the other one is a typing slip and is dropped.
  const decimalAt = cleaned.indexOf(marks.decimal);
  const whole = (decimalAt < 0 ? cleaned : cleaned.slice(0, decimalAt)).replace(
    /[,.]/gu,
    '',
  );
  const fraction =
    decimalAt < 0 ? '' : cleaned.slice(decimalAt + 1).replace(/[,.]/gu, '');
  const grouped = whole
    .replace(/^0+(?=\d)/u, '')
    .replace(/\B(?=(\d{3})+(?!\d))/gu, marks.group);
  return `${negative}${grouped}${decimalAt < 0 ? '' : marks.decimal}${fraction}`;
}

/** The number a typed text means; the text itself while nothing numeric is there. */
export function parseTyped(text: string, marks: NumberMarks): number | string {
  const plain = text
    .replaceAll(marks.group, '')
    .replace(marks.decimal, '.')
    .trim();
  if (plain === '' || plain === '-' || Number.isNaN(Number(plain)))
    return plain === '' ? '' : text;
  return Number(plain);
}

/** A stored number shown the way it is typed. */
export function showNumber(
  value: number | string | undefined,
  marks: NumberMarks,
): string {
  if (value === undefined || value === '') return '';
  return groupTyped(String(value).replace('.', marks.decimal), marks);
}

const SHORTHAND =
  /^\s*(-?[\d.,]+)\s*(k|nghìn|nghin|ngàn|ngan|tr|triệu|trieu|m|tỷ|ty|tỉ|ti|b)\s*$/iu;

/**
 * "500tr", "1,5ty", "20k": a number with a unit word, the way people say money aloud (tr, triệu and m are millions;
 * tỷ, ty and b are billions; k and nghìn are thousands). Null when the text is not of that shape.
 */
export function parseShorthand(
  text: string,
  marks: NumberMarks,
): number | null {
  const found = SHORTHAND.exec(text);
  if (!found) return null;
  const base = parseTyped(found[1], marks);
  if (typeof base !== 'number') return null;
  const unit = found[2].toLowerCase();
  const factor =
    unit === 'k' || unit.startsWith('ngh') || unit.startsWith('ng')
      ? 1e3
      : unit === 'tr' || unit === 'm' || unit.startsWith('tri')
        ? 1e6
        : 1e9;
  return Math.round(base * factor * 100) / 100;
}

/** True while the text carries a unit word, so it is kept as typed until the field is left. */
export const isShorthand = (text: string): boolean => /[^\d.,\s-]/u.test(text);

/** "500 triệu", "1,5 tỷ": a round amount the way it is said aloud; any other number grouped in full. */
export function amountWords(
  value: number,
  locale: string,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  const short = (n: number): string | null =>
    Math.abs(Math.round(n * 100) - n * 100) < 1e-6
      ? n.toLocaleString(locale, { maximumFractionDigits: 2 })
      : null;
  if (Math.abs(value) >= 1e9) {
    const n = short(value / 1e9);
    if (n) return t('conditionEditor.billion', { n });
  }
  if (Math.abs(value) >= 1e6) {
    const n = short(value / 1e6);
    if (n) return t('conditionEditor.million', { n });
  }
  return value.toLocaleString(locale);
}

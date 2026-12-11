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

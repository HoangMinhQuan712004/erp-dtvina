import { moneyInWords } from '@erp2/accounting-calc';

const ONES = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
] as const;
const TENS = [
  '',
  '',
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
] as const;
const GROUPS = ['', 'thousand', 'million', 'billion', 'trillion'] as const;

function hundreds(value: number): string {
  const words: string[] = [];
  if (value >= 100) words.push(`${ONES[Math.floor(value / 100)]} hundred`);
  const rest = value % 100;
  if (rest >= 20)
    words.push(
      `${TENS[Math.floor(rest / 10)]}${rest % 10 ? `-${ONES[rest % 10]}` : ''}`,
    );
  else if (rest) words.push(ONES[rest]);
  return words.join(' ');
}

/** "One million two hundred thousand Vietnamese dong", for the English contract. Whole đồng, below 10^15. */
export function dongInEnglish(amount: number): string {
  let rest = Math.round(Math.abs(amount));
  const parts: string[] = [];
  for (let group = 0; rest > 0; group += 1) {
    const three = rest % 1000;
    if (three)
      parts.unshift([hundreds(three), GROUPS[group]].filter(Boolean).join(' '));
    rest = Math.floor(rest / 1000);
  }
  const words = parts.join(' ') || ONES[0];
  return `${words.charAt(0).toUpperCase()}${words.slice(1)} Vietnamese dong`;
}

/** The amount in the words of each contract. */
export const amountInWords = (
  amount: number,
): { readonly vi: string; readonly en: string } => ({
  vi: moneyInWords(amount, 'VND'),
  en: dongInEnglish(amount),
});

/**
 * Shared by the server (which stores `inWords`) and the invoice form (which shows it while the total is typed).
 *
 * An amount in Vietnamese words (ERPNext's `money_in_words`, for `total_amount_in_words` of a journal entry): "Một triệu hai trăm
 * nghìn đồng chẵn". Whole units only for VND; other currencies read the cents after "phẩy" is not used: they are read as a second
 * number of the sub-unit ("và năm mươi xu").
 */
const DIGITS = [
  'không',
  'một',
  'hai',
  'ba',
  'bốn',
  'năm',
  'sáu',
  'bảy',
  'tám',
  'chín',
] as const;
const GROUPS = ['', 'nghìn', 'triệu', 'tỷ'] as const;

/** 0 to 999 in words; `full` keeps the leading hundred ("không trăm") for a group that is not the first. */
function threeDigits(value: number, full: boolean): string {
  const hundreds = Math.floor(value / 100);
  const tens = Math.floor((value % 100) / 10);
  const ones = value % 10;
  const words: string[] = [];
  if (hundreds > 0 || full) words.push(`${DIGITS[hundreds]} trăm`);
  if (tens > 1) {
    words.push(`${DIGITS[tens]} mươi`);
    if (ones === 1) words.push('mốt');
    else if (ones === 5) words.push('lăm');
    else if (ones > 0) words.push(DIGITS[ones]);
  } else if (tens === 1) {
    words.push('mười');
    if (ones === 5) words.push('lăm');
    else if (ones > 0) words.push(DIGITS[ones]);
  } else if (ones > 0) {
    if (hundreds > 0 || full) words.push('lẻ');
    words.push(DIGITS[ones]);
  }
  return words.join(' ');
}

/** A whole number from 0 up to 10^15 in words. */
export function wholeNumberInWords(value: number): string {
  const whole = Math.floor(Math.abs(value));
  if (whole === 0) return DIGITS[0];
  const groups: number[] = [];
  let rest = whole;
  while (rest > 0) {
    groups.push(rest % 1000);
    rest = Math.floor(rest / 1000);
  }
  const parts: string[] = [];
  for (let index = groups.length - 1; index >= 0; index -= 1) {
    const group = groups[index];
    if (group === 0) continue;
    // A group after a higher non-empty one reads its hundreds ("không trăm lẻ năm"); the first one does not.
    const full = index < groups.length - 1 && parts.length > 0;
    const unit = GROUPS[index % GROUPS.length];
    // Past a billion the groups repeat (nghìn tỷ, triệu tỷ).
    const extra = Math.floor(index / GROUPS.length);
    const unitText = [unit, ...Array.from({ length: extra }, () => 'tỷ')]
      .filter(Boolean)
      .join(' ');
    parts.push([threeDigits(group, full), unitText].filter(Boolean).join(' '));
  }
  return parts.join(' ');
}

const capital = (text: string): string =>
  text ? text.charAt(0).toUpperCase() + text.slice(1) : text;

/** "Một triệu đồng chẵn" for 1 000 000 VND; the sub-unit of another currency is read as its own number. */
export function moneyInWords(amount: number, currency: string): string {
  const negative = amount < 0;
  const absolute = Math.abs(amount);
  const unit = currency.toUpperCase() === 'VND' ? 'đồng' : currency;
  const whole = Math.floor(absolute);
  const cents = Math.round((absolute - whole) * 100);
  const words = [wholeNumberInWords(whole), unit];
  if (cents > 0) words.push('và', wholeNumberInWords(cents), 'xu');
  else words.push('chẵn');
  return capital(`${negative ? 'âm ' : ''}${words.join(' ')}`);
}

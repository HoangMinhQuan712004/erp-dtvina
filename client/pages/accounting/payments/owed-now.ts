import { amountOf } from './calc.js';

/**
 * The colour of "Hiện còn X" follows what it means: paid in full (0) is green, a smaller balance than when the entry was
 * made is neutral (progress, not a warning), and only a balance larger than it was is amber. Never red: this line is
 * never an error.
 */
export function owedNowTone(
  now: number,
  atEntry: string | undefined,
): 'paid' | 'less' | 'more' {
  if (now === 0) return 'paid';
  return now > amountOf(atEntry) ? 'more' : 'less';
}
export const OWED_NOW_CLASS = {
  paid: 'font-medium text-tone-green-foreground',
  less: 'text-muted-foreground',
  more: 'font-medium text-tone-amber-foreground',
} as const;

import type { useTranslation } from '@nocobase/i18n/client';

import type { SystemCheck, SystemLevel } from '#hooks/use-system-status';

import type { Formatters } from './format.js';

type Translate = ReturnType<typeof useTranslation>['t'];

/** The text colour of a status word: Tốt green, Cần xem orange, Hỏng red (tokens, readable in dark mode). */
export const LEVEL_TEXT: Readonly<Record<SystemLevel, string>> = {
  ok: 'text-tone-green-foreground',
  warn: 'text-tone-amber-foreground',
  down: 'text-tone-rose-foreground',
};

/** The fill of the small square beside a status word and of the conclusion. */
export const LEVEL_FILL: Readonly<Record<SystemLevel, string>> = {
  ok: 'bg-tone-green',
  warn: 'bg-tone-amber',
  down: 'bg-tone-rose',
};

/** The sentence of a finding: why it is good, worth a look or broken, in the viewer's language. */
export function checkSentence(
  t: Translate,
  format: Pick<Formatters, 'dateTime'>,
  check: SystemCheck,
): string {
  const at = check.params?.at;
  return t(`systemStatus.details.${check.key}.${check.code}`, {
    ...check.params,
    ...(typeof at === 'string' ? { at: format.dateTime(at) } : {}),
  });
}

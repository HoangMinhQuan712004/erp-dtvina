/** "Tồn sau khi giao" of a line: what is held, what stays or lacks, and a thin bar of the share taken (red when short). */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

export function ShortStock({
  onHand,
  qty,
  short,
}: {
  /** What the warehouse holds for this line, in the line's unit. */
  readonly onHand: number;
  /** What the line takes. */
  readonly qty: number;
  /** What it takes beyond what is held; 0 when there is enough. */
  readonly short: number;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const figure = (value: number): string =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 3 }).format(
      value,
    );
  const share =
    short > 0
      ? qty > 0
        ? onHand / qty
        : 0
      : onHand > 0
        ? qty / onHand
        : 0;
  return (
    <span data-short-stock data-lacks={short > 0 || undefined}>
      <span>
        <span>{t('shortForms.request.held', { qty: figure(onHand) })}</span>
        <b>
          {short > 0
            ? t('shortForms.request.lacks', { qty: figure(short) })
            : t('shortForms.request.stays', {
                qty: figure(Math.max(onHand - qty, 0)),
              })}
        </b>
      </span>
      <i aria-hidden>
        <i style={{ width: `${Math.min(100, Math.max(0, share * 100))}%` }} />
      </i>
    </span>
  );
}

/** The same two figures as words, for the line under a name on a phone ("tồn 6.500, thiếu 3.500", red when short). */
export function stockWords(
  t: (key: string, options?: Record<string, unknown>) => string,
  language: string,
  stock: { readonly onHand: number; readonly qty: number; readonly short: number },
): { readonly text: string; readonly tone?: 'danger' } {
  const figure = (value: number): string =>
    new Intl.NumberFormat(language, { maximumFractionDigits: 3 }).format(value);
  const low = (words: string): string =>
    words.charAt(0).toLocaleLowerCase(language) + words.slice(1);
  const held = low(t('shortForms.request.held', { qty: figure(stock.onHand) }));
  return stock.short > 0
    ? {
        text: `${held}, ${low(t('shortForms.request.lacks', { qty: figure(stock.short) }))}`,
        tone: 'danger',
      }
    : {
        text: `${held}, ${low(t('shortForms.request.stays', { qty: figure(Math.max(stock.onHand - stock.qty, 0)) }))}`,
      };
}

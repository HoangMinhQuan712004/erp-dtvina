import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, useMemo } from 'react';

import { useMediaQuery } from '#components/list-detail/layout';

import { shortParty } from '../../work/model.js';
import { isMoney, kindOf, type Kind, type WorkRow } from './model.js';

/** How the page writes a number and an amount of money in the company's currency. */
export function useWords(currency: string): {
  readonly number: (value: number) => string;
  readonly money: (value: number) => string;
} {
  const { i18n } = useTranslation();
  return useMemo(() => {
    const plain = new Intl.NumberFormat(i18n.language, {
      maximumFractionDigits: 3,
    });
    const whole = new Intl.NumberFormat(i18n.language, {
      maximumFractionDigits: 0,
    });
    return {
      number: (value) => plain.format(value),
      // The dong is written as the sign the people of the company write; another currency by its code.
      money: (value) =>
        `${whole.format(value)} ${currency === 'VND' ? 'đ' : currency}`,
    };
  }, [i18n.language, currency]);
}

/** What a row says: the line that names the work, the line under it and what stands at its right. */
export function useRowText(currency: string): (row: WorkRow) => {
  readonly kind: Kind;
  readonly title: string;
  readonly sub: string;
  /** The goods or the money the work is about, for the big card. */
  readonly figure: string;
} {
  const { t } = useTranslation();
  const words = useWords(currency);
  return useCallback(
    (row) => {
      const kind = kindOf(row);
      const party = row.party ? shortParty(row.party) : '';
      const name = row.item?.name ?? row.number;
      const goods =
        row.qty === null
          ? ''
          : t(
              party
                ? kind === 'receive' || kind === 'request'
                  ? 'homeFactory.qty.from'
                  : 'homeFactory.qty.for'
                : 'homeFactory.qty.plain',
              {
                qty: words.number(row.qty),
                uom: row.uom ?? '',
                party,
              },
            ).trim();
      const more = row.item?.more
        ? t('homeFactory.qty.more', { count: row.item.more })
        : '';
      const money = row.amount === undefined ? '' : words.money(row.amount);
      if (isMoney(kind))
        return {
          kind,
          title: t(`homeFactory.what.${kind}`, {
            who: party || row.number,
          }),
          sub: money || row.number,
          figure: money || row.number,
        };
      if (kind === 'other') {
        // A paper with no item (a stock count): where it is and how far it has gone.
        const where = [
          row.warehouse,
          row.received && !row.item
            ? t('homeFactory.count.progress', {
                done: row.received.done,
                of: row.received.of,
              })
            : '',
        ]
          .filter(Boolean)
          .join(', ');
        return {
          kind,
          title: name,
          sub:
            [goods, more].filter(Boolean).join(', ') ||
            (row.item ? row.number : where || row.number),
          figure: goods || row.number,
        };
      }
      return {
        kind,
        title: t(`homeFactory.what.${kind}`, { what: name }),
        sub:
          (kind === 'expired' || kind === 'expiring') && goods
            ? t('homeFactory.qty.lot', { qty: goods, lot: row.number })
            : [goods || row.number, more].filter(Boolean).join(', '),
        figure: goods || row.number,
      };
    },
    [t, words],
  );
}

/** Beside the picture a row is 50 px; under it, on a tablet or a phone, 60 px with a larger picture (mau-trang-chu/ve-5b.mjs). */
export function useRoomy(): boolean {
  return !useMediaQuery('(min-width: 1024px)');
}

/** The frame every row of the panel shares: one line of name, one line under it, what stands at the right. */
export const ROW =
  'flex h-12.5 items-center gap-2.5 px-3 outline-none hover:bg-hover focus-visible:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset max-lg:h-15 max-lg:px-4 pointer-coarse:max-lg:h-16';

import { useTranslation } from '@nocobase/i18n/client';
import { useMemo } from 'react';

/**
 * How the whole home page writes an amount of money: in millions with one decimal ("5.099,3", "186,4"), the way the approved
 * sketch does (`storage/ui-workflow/vong-3/trang-chu/p2/4-hang-ngay-1440.png`). The word "triệu" is written only where
 * a figure stands alone (`withUnit`: the card "làm trước", the notes of a row) or in the title of a block (`unit`); a figure
 * beside such a title is `figure`. A company that keeps its books in another currency gets the plain amount and its code.
 */
export interface MoneyFormat {
  /** `triệu`, or the currency code. */
  readonly unit: string;
  /** `5.099,3`: the amount alone. */
  readonly figure: (value: number) => string;
  /** `5.099,3 triệu`: the amount with its unit. */
  readonly withUnit: (value: number) => string;
}

export function moneyFormat(
  language: string,
  currency: string,
  millionWord: string,
): MoneyFormat {
  const whole = currency === 'VND';
  const format = new Intl.NumberFormat(language, {
    minimumFractionDigits: whole ? 1 : 0,
    maximumFractionDigits: whole ? 1 : 2,
  });
  const figure = (value: number): string =>
    format.format(whole ? value / 1e6 : value);
  const unit = whole ? millionWord : currency;
  return { unit, figure, withUnit: (value) => `${figure(value)} ${unit}` };
}

/** `moneyFormat` for the person's language, in the unit word of their locale. */
export function useMoney(currency = 'VND'): MoneyFormat {
  const { t, i18n } = useTranslation();
  const word = t('homeDashboard.finance.units.million');
  return useMemo(
    () => moneyFormat(i18n.language, currency, word),
    [i18n.language, currency, word],
  );
}

/**
 * The ways the home page writes a number: whole counts, money through `useMoney`
 * above; this hook keeps the counts and the whole balance of a title.
 */
export function useFormats() {
  const { i18n } = useTranslation();
  return useMemo(() => {
    const language = i18n.language;
    return {
      number: new Intl.NumberFormat(language),
    };
  }, [i18n.language]);
}

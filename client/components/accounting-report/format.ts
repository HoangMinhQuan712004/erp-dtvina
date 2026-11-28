import { useTranslation } from '@nocobase/i18n/client';
import { useMemo } from 'react';

/** How the accounting reports write a day, an amount and a balance (docs/design/accounting-ui.md, "Quy ước chung"). */
export interface ReportFormat {
  /** An amount, thousands grouped by the language's separator, no currency word (the column head says "(VND)"). */
  readonly money: (value: number) => string;
  /** A zero as a dash, for a cell that is empty rather than nought. */
  readonly moneyOrDash: (value: number) => string;
  /** A balance as its size and its side ("Nợ" or "Có"): a minus sign never stands for the side. */
  readonly balance: (value: number) => { text: string; side: '' | 'debit' | 'credit' };
  /** The balance as one string, "16.200.000 Nợ". */
  readonly balanceText: (value: number) => string;
  readonly date: (value: string) => string;
}

export function useReportFormat(): ReportFormat {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  return useMemo(() => {
    const number = new Intl.NumberFormat(language, {
      maximumFractionDigits: 2,
    });
    const dayFormat = new Intl.DateTimeFormat(language, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'UTC',
    });
    // `-0` and tiny rounding noise read as nought.
    const clean = (value: number) => (Math.abs(value) < 0.005 ? 0 : value);
    const money = (value: number) => number.format(clean(value));
    const balance = (value: number) => {
      const v = clean(value);
      return {
        text: number.format(Math.abs(v)),
        side: v > 0 ? ('debit' as const) : v < 0 ? ('credit' as const) : ('' as const),
      };
    };
    return {
      money,
      moneyOrDash: (value) => (clean(value) === 0 ? '–' : money(value)),
      balance,
      balanceText: (value) => {
        const { text, side } = balance(value);
        return side
          ? `${text} ${t(side === 'debit' ? 'accountingReports.debit' : 'accountingReports.credit')}`
          : text;
      },
      date: (value) => {
        const [y, m, d] = value.slice(0, 10).split('-').map(Number);
        return y ? dayFormat.format(new Date(Date.UTC(y, m - 1, d))) : '';
      },
    };
  }, [language, t]);
}

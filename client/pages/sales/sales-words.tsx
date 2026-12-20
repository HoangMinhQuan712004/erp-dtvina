import { useTranslation } from '@nocobase/i18n/client';
import { useContext, useMemo, type ReactElement, type ReactNode } from 'react';
import { I18nContext, I18nextProvider } from 'react-i18next';

/**
 * The words of Kế toán's report screens that name "đối tượng" (a party of either kind) said for a customer, under Bán hàng
 * only: the screens stay the accountants' (`ReportsBase`), and a seller reads "Khách hàng". Each entry maps a key the shared
 * screens ask for to a key of `client/locales/sales`; every other key is answered as before. The i18n instance the screens
 * read through is a view of the real one, so nothing else (and no Kế toán screen) changes.
 */
const SALES_WORDS: Readonly<Record<string, string>> = {
  'accountingReports.aging.sliceCountSummary': 'sales.report.sliceCountSummary',
  'accountingReports.aging.backToSummary': 'sales.report.backToSummary',
  'accountingReports.aging.cols.party': 'sales.report.customer',
  'accountingReports.aging.filters.groupByPartyTitle':
    'sales.report.groupByTitle',
  'accountingReports.aging.filters.groupByParty': 'sales.report.groupBy',
  'accountingReports.columns.party': 'sales.report.customer',
  'accountingReports.filters.party': 'sales.report.customer',
  'accountingReports.filters.parties': 'sales.report.parties',
  'accountingReports.filters.groupParty': 'sales.report.groupParty',
  'analysis.partySummary.emptyText': 'sales.report.emptyText',
  'analysis.partySummary.pageOf': 'sales.report.pageOf',
  'analysis.partySummary.hideZeroHint': 'sales.report.hideZeroHint',
};

export function SalesWords({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  const { i18n } = useTranslation();
  const outer = useContext(I18nContext) as
    { readonly defaultNS?: string | readonly string[] } | undefined;
  const view = useMemo(
    () =>
      new Proxy(i18n, {
        get(target, property) {
          const value: unknown = Reflect.get(target, property, target);
          if (property === 'getFixedT')
            return (...args: Parameters<typeof target.getFixedT>) => {
              const fixed = target.getFixedT(...args);
              return (key: unknown, ...rest: unknown[]) =>
                (fixed as unknown as (...all: unknown[]) => unknown)(
                  typeof key === 'string' && SALES_WORDS[key]
                    ? SALES_WORDS[key]
                    : key,
                  ...rest,
                );
            };
          return typeof value === 'function'
            ? (value as (...all: unknown[]) => unknown).bind(target)
            : value;
        },
      }),
    [i18n],
  );
  return (
    <I18nextProvider
      i18n={view}
      defaultNS={outer?.defaultNS as string | string[] | undefined}
    >
      {children}
    </I18nextProvider>
  );
}

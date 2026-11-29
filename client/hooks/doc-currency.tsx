import { useTranslation } from '@nocobase/i18n/client';
import { createContext, useContext, type ReactNode } from 'react';

/**
 * The currency a document's amounts are in (B17). A form of a foreign currency voucher wraps its body in the provider, and every
 * amount box and amount reading under it names that currency ("USD") where it would name the company's ("VND"). Left out, the
 * company's currency is meant: a voucher in VND reads and draws exactly as before.
 */
const DocCurrency = createContext<string | undefined>(undefined);

export function DocCurrencyProvider({
  currency,
  children,
}: {
  readonly currency: string | undefined;
  readonly children: ReactNode;
}): ReactNode {
  return <DocCurrency value={currency || undefined}>{children}</DocCurrency>;
}

/** The unit word of an amount: the document's currency when it has one, else the company's ("VND"). */
export function useMoneyUnit(): string {
  const { t } = useTranslation();
  return useContext(DocCurrency) ?? t('catalogs.common.currency');
}

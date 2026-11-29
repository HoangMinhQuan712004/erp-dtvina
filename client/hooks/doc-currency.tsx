import type { ReactNode } from 'react';

import { DocCurrency } from './doc-currency-context.js';

/**
 * A form of a foreign currency voucher wraps its body in the provider, and every amount box and amount reading under it names that
 * currency ("USD") where it would name the company's ("VND") (`useMoneyUnit`). Left out, the company's currency is meant: a voucher in
 * VND reads and draws exactly as before.
 */
export function DocCurrencyProvider({
  currency,
  children,
}: {
  readonly currency: string | undefined;
  readonly children: ReactNode;
}): ReactNode {
  return <DocCurrency value={currency || undefined}>{children}</DocCurrency>;
}

import { createContext, useContext } from 'react';

/**
 * Where a report screen reads: Kế toán's own routes (`/api/accounting/…`) or Bán hàng's (`/api/sales/…`), which stay open with
 * Kế toán off and answer the receivable side only, with no account, cost centre, dimension or finance book
 * (`server/routes/sales.ts`). The sales pages wrap the shared screens in a provider with `'sales'`; everything else keeps the
 * accounting base.
 */
export type ReportsBase = 'accounting' | 'sales';

const ReportsBaseContext = createContext<ReportsBase>('accounting');

export const ReportsBaseProvider = ReportsBaseContext.Provider;

export const useReportsBase = (): ReportsBase => useContext(ReportsBaseContext);

/** The path of a report or option list under the base the screen reads from: `accounting/…` becomes `sales/…`. */
export function pathUnder(base: ReportsBase, path: string): string {
  return base === 'sales' ? path.replace(/^accounting\//u, 'sales/') : path;
}

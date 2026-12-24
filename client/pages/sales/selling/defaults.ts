import { COMPANY_CURRENCY } from '#hooks/use-currencies';
import { useListData } from '#hooks/use-list-data';

export interface SalesDefaults {
  readonly companyCurrency: string;
  readonly roundingMethod: string;
  /** The company's delivery warehouse, for a new order's head. */
  readonly defaultWarehouse: string | null;
}

/** What the sales forms read of the company and the settings (`GET /api/sales/formSettings`), open with Kế toán off. */
export function useSalesDefaults(): SalesDefaults {
  const read = useListData<{
    data: {
      settings: { roundingMethod?: string };
      company: { defaultCurrency?: string; defaultWarehouse?: string | null };
    };
  }>('sales/formSettings', { remember: true });
  return {
    companyCurrency:
      read.data?.data.company.defaultCurrency ?? COMPANY_CURRENCY,
    roundingMethod: read.data?.data.settings.roundingMethod ?? 'bankers',
    defaultWarehouse: read.data?.data.company.defaultWarehouse ?? null,
  };
}

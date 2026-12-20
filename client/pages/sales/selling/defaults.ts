import { COMPANY_CURRENCY } from '#hooks/use-currencies';
import { useListData } from '#hooks/use-list-data';

export interface SalesDefaults {
  readonly companyCurrency: string;
  readonly roundingMethod: string;
}

/** What the sales forms read of the company and the settings (`GET /api/sales/formSettings`), open with Kế toán off. */
export function useSalesDefaults(): SalesDefaults {
  const read = useListData<{
    data: {
      settings: { roundingMethod?: string };
      company: { defaultCurrency?: string };
    };
  }>('sales/formSettings', { remember: true });
  return {
    companyCurrency:
      read.data?.data.company.defaultCurrency ?? COMPANY_CURRENCY,
    roundingMethod: read.data?.data.settings.roundingMethod ?? 'bankers',
  };
}

import { useListData } from '#hooks/use-list-data';

export interface PaySource {
  readonly id: string;
  readonly name: string | null;
  readonly accountNo: string | null;
  readonly currency: string;
}

/** Cash and the company's bank accounts, as the person who buys may see them. */
export function usePaySources(active = true): readonly PaySource[] {
  return (
    useListData<{ data: readonly PaySource[] }>(
      'purchasing/invoices/paymentSources',
      { active, remember: true },
    ).data?.data ?? []
  );
}

export function sourceName(source: PaySource, cash: string): string {
  if (source.id === 'cash') return cash;
  return [source.name, source.accountNo].filter(Boolean).join(' ');
}

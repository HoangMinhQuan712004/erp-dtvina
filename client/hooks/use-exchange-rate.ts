import type { useApiClient } from '@nocobase/app-client';

/**
 * The rate of `from` to the company's currency on a day (`GET /api/accounting/exchangeRate`, ERPNext's `get_exchange_rate`): 0 when
 * the books have none for the day (the server answers 0, and a failed read counts as none), so the cell stays empty and says so.
 * `side` narrows to a rate entered for buying or for selling; `forType` is the document type being made (its view right).
 */
export async function fetchRate(
  api: ReturnType<typeof useApiClient>,
  options: {
    readonly from: string;
    readonly to: string;
    readonly date: string;
    readonly forType: string;
    readonly side?: 'forBuying' | 'forSelling';
  },
): Promise<number> {
  try {
    const answer = await api.request<{ data: { rate: number | string } }>({
      path: 'accounting/exchangeRate',
      query: {
        from: options.from,
        to: options.to,
        date: options.date,
        forType: options.forType,
        ...(options.side ? { side: options.side } : {}),
      },
    });
    return Number(answer.data.rate) || 0;
  } catch {
    return 0;
  }
}

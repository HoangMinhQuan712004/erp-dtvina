import { useListData } from '#hooks/use-list-data';

/** The tab badges: how many rows each tab holds. */
export function useCustomerTabCounts(
  customerId: string,
  active: boolean,
): { goods?: number; papers?: number } {
  const id = encodeURIComponent(customerId);
  const goods = useListData<{ data: { total: number } }>(
    `sales/customers/${id}/soldItems?limit=1`,
    {
      active,
      scopes: ['documents/salesInvoice'],
    },
  );
  const papers = useListData<{ data: { total: number } }>(
    `sales/customers/${id}/papers?limit=1`,
    {
      active,
      scopes: [
        'documents/salesOrder',
        'documents/salesInvoice',
        'documents/paymentEntry',
      ],
    },
  );
  return { goods: goods.data?.data.total, papers: papers.data?.data.total };
}

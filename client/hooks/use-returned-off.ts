import { useListData } from '#hooks/use-list-data';

/**
 * What returns took off an invoice's debt (#263): money the invoice no longer owes and nobody paid. "" asks nothing.
 */
export function useReturnedOff(type: string, id: string): number {
  const read = useListData<{ data: { amount: number } }>(
    `documents/${type}/records/${encodeURIComponent(id)}/returnedOff`,
    { active: Boolean(id), scopes: [`documents/${type}`] },
  );
  return (id && read.data?.data.amount) || 0;
}

import { periodRange } from '#components/data-table/date-periods';
import { buildListPath, useListData } from '#hooks/use-list-data';
import { companyDate } from '#lib/company-day';

import { INVOICE_KEY } from './goods-model.js';

type Condition = {
  readonly field: string;
  readonly op: string;
  readonly value: unknown;
};

function useCount(conditions: readonly Condition[], active: boolean): number {
  const { data } = useListData<{ data: unknown; meta?: unknown }>(
    buildListPath(`documents/${INVOICE_KEY}/records`, {
      filter: JSON.stringify(conditions),
      limit: 1,
      count: 'true',
    }),
    { active, scopes: [`documents/${INVOICE_KEY}`] },
  );
  return (data as { data?: { total?: number } } | undefined)?.data?.total ?? 0;
}

/** The numbers on the tabs of the purchase invoice list that call for work (mock `hoa-don-list`). */
export function useInvoiceTabCounts(active: boolean): {
  readonly overdue: number;
  readonly dueWeek: number;
  readonly awaiting: number;
} {
  const week = periodRange('thisWeek', companyDate());
  return {
    overdue: useCount(
      [{ field: 'paymentStatus', op: 'in', value: ['overdue'] }],
      active,
    ),
    dueWeek: useCount(
      [
        { field: 'dueDate', op: 'gte', value: week.from },
        { field: 'dueDate', op: 'lte', value: week.to },
        { field: 'paymentStatus', op: 'in', value: ['unpaid', 'partlyPaid'] },
      ],
      active,
    ),
    awaiting: useCount(
      [{ field: 'awaitingAdjustment', op: 'eq', value: true }],
      active,
    ),
  };
}

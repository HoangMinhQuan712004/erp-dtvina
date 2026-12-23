/** Under a line taken from a material request: the work order it was asked for (noi-2). */
import { createContext, use, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import { useListData } from '#hooks/use-list-data';

interface Found {
  readonly item: string;
  readonly workOrder: string;
  readonly number: string;
  readonly open: boolean;
}

const WorkOrders = createContext<ReadonlyMap<string, Found>>(new Map());

/** Reads the work orders of the request lines once, for every tag under it. */
export function RequestWorkOrders({
  items,
  children,
}: {
  readonly items: readonly string[];
  readonly children: ReactNode;
}): ReactElement {
  const ids = [...new Set(items.filter(Boolean))].sort().join(',');
  const read = useListData<{ data: Found[] }>(
    `purchasing/requestWorkOrders?items=${encodeURIComponent(ids)}`,
    { active: ids !== '', scopes: ['documents/materialRequest'] },
  );
  const found = new Map((read.data?.data ?? []).map((one) => [one.item, one]));
  return <WorkOrders value={found}>{children}</WorkOrders>;
}

export function WorkOrderTag({
  item,
}: {
  readonly item: string | undefined;
}): ReactElement | null {
  const found = use(WorkOrders).get(item ?? '');
  if (!found) return null;
  return found.open ? (
    <Link
      to={`/manufacturing/work-orders/${encodeURIComponent(found.workOrder)}`}
      className='w-fit text-13 font-medium text-primary pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
    >
      {found.number}
    </Link>
  ) : (
    <span className='text-13 text-muted-foreground'>{found.number}</span>
  );
}

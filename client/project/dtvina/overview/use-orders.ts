import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

import { beforeOf, orderFilter, type OrderRow, type Span } from './model.js';

const PAGE = 200;
/** Orders read for one period and the one before it; past it the page says it counted the newest only. */
const PAGES = 10;

export interface OrdersAnswer {
  readonly rows?: readonly OrderRow[];
  /** There are older orders than the ones read. */
  readonly more?: boolean;
  readonly error?: unknown;
}

/** The confirmed orders of a period and of the one before it, newest first, from the list the core answers. */
export function useOrders(
  span: Span | undefined,
  active: boolean,
  attempt: number,
): OrdersAnswer {
  const api = useApiClient();
  const filter =
    active && span
      ? orderFilter({ from: beforeOf(span).from, to: span.to })
      : '';
  const [answer, setAnswer] = useState<OrdersAnswer & { filter: string }>({
    filter: '',
  });
  useEffect(() => {
    if (!filter) return;
    const controller = new AbortController();
    const { signal } = controller;
    const read = async () => {
      const rows: OrderRow[] = [];
      let more = true;
      for (let page = 0; more && page < PAGES; page += 1) {
        const { data } = await api.request<{
          data: { items: OrderRow[]; hasMore: boolean };
        }>({
          path: 'documents/salesOrder/records',
          query: {
            filter,
            sort: '-transactionDate',
            limit: String(PAGE),
            offset: String(page * PAGE),
            count: 'false',
          },
          signal,
        });
        rows.push(...data.items);
        more = data.hasMore;
      }
      return { rows, more };
    };
    read().then(
      (found) => {
        if (!signal.aborted) setAnswer({ filter, ...found });
      },
      (error: unknown) => {
        if (!signal.aborted) setAnswer({ filter, error });
      },
    );
    return () => controller.abort();
  }, [api, filter, attempt]);
  return answer.filter === filter ? answer : {};
}

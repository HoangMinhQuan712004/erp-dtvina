import { useListData } from '#hooks/use-list-data';

import { numberOf } from '../../purchasing/model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';

/** The lines of the box of a customer over the limit (`server/sales/credit-detail.ts`). */
export interface CreditDetail {
  readonly ledger: number;
  readonly orders: readonly { id: string; number: string; amount: number }[];
  readonly deliveries: number;
  readonly overdue: { count: number; amount: number };
}

export interface CreditStatus {
  readonly detail?: CreditDetail;
  /** The names of the people who hold the credit controller role. */
  readonly controllers?: readonly string[];
  readonly limit: number;
  readonly outstanding: number;
  /** Confirmed papers only, net of returns and advances: "Khách đang nợ", the figure of "Công nợ phải thu". */
  readonly owed: number;
  readonly available: number | null;
  readonly over: number;
  readonly controller: boolean;
  /** Counted at delivery and invoice, not at the order. */
  readonly bypass?: boolean;
}

/** What the customer owes against the limit (`GET /api/sales/creditStatus`); nothing while the customer has no limit, unless asked. */
export function useCreditStatus(
  customer: string,
  exclude: string | undefined,
  active: boolean,
  /** The debt of a customer with no limit too, for the card of a view. */
  unlimited = false,
): CreditStatus | undefined {
  const query = new URLSearchParams({ customer });
  if (exclude) query.set('exclude', exclude);
  // The server answers this to who may view sales orders and the customer; anybody else is not asked.
  const orders = useDocumentCan('salesOrder', 'view').can;
  const may = useDocumentCan('customer', 'view').can && orders;
  const read = useListData<{ data: CreditStatus }>(
    `sales/creditStatus?${query.toString()}`,
    { active: may && active && Boolean(customer), keepPreviousData: true },
  );
  const found = customer ? read.data?.data : undefined;
  // Without the right to the price the answer carries no figure at all.
  return found?.outstanding !== undefined &&
    (unlimited || numberOf(found.limit) > 0)
    ? found
    : undefined;
}

/** Ordered or delivered and not yet invoiced: what the server adds to the confirmed debt. */
export const unbilledOf = (status: CreditStatus): number =>
  Math.max(
    0,
    Math.round((numberOf(status.outstanding) - numberOf(status.owed)) * 100) /
      100,
  );

/** Whether the order, with what it adds, goes over the limit. */
export function goesOver(
  status: CreditStatus | undefined,
  adds: number,
): boolean {
  return (
    Boolean(status) &&
    numberOf(status!.outstanding) + adds > numberOf(status!.limit)
  );
}

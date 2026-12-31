import type { DocumentStatus } from '#components/document-status';
import { useListData } from '#hooks/use-list-data';
import { matchesSearch } from '#lib/search-text';

/** `server/project/dtvina/contract/order-routes.ts`: worth, collected with deposits, still to collect. */
export interface ContractMoney {
  readonly total: number;
  readonly paid: number;
  readonly owed: number;
}
export interface ContractRow {
  readonly id: string;
  readonly number: string | null;
  readonly title: string;
  readonly customerId: string | null;
  readonly customerName: string;
  readonly signDate: string | null;
  readonly endDate: string | null;
  readonly status: string;
  readonly orders: number;
  /** Left out for who may not see it. */
  readonly money?: ContractMoney;
}
export interface ContractOrder {
  readonly id: string;
  readonly number: string | null;
  readonly date: string | null;
  readonly status: DocumentStatus;
  readonly delivered: number;
  readonly money?: ContractMoney;
}
export interface ContractOrders {
  readonly orders: readonly ContractOrder[];
  readonly hidden: number;
  readonly money?: ContractMoney;
  readonly ordered?: number;
}
export interface NamedContract {
  readonly id: string;
  readonly number: string | null;
  readonly title: string;
}
export interface ContractOfOrderAnswer {
  readonly contract: NamedContract | null;
  readonly canChange: boolean;
  readonly choices: readonly NamedContract[];
}

export const CONTRACTS_API = 'dtv/contracts';
/** What moves the figures: the contract, its orders, the goods given and the money taken. */
export const MONEY_SCOPES = [
  CONTRACTS_API,
  'documents/dtvContract',
  'documents/salesOrder',
  'documents/dtvGoodsIssue',
  'documents/paymentEntry',
];

export const useContractOrders = (id: string) =>
  useListData<{ data: ContractOrders }>(
    `${CONTRACTS_API}/${encodeURIComponent(id)}/orders`,
    { active: id !== '', scopes: MONEY_SCOPES },
  );

export const MONEY_STATES = ['owing', 'paid'] as const;
export type MoneyState = (typeof MONEY_STATES)[number];

export interface ContractFilter {
  readonly q: string;
  readonly customer: string;
  readonly status: string;
  /** Only signed contracts owe. */
  readonly money: string;
}

export const contractsShown = (
  rows: readonly ContractRow[],
  { q, customer, status, money }: ContractFilter,
): ContractRow[] =>
  rows.filter(
    (row) =>
      (status ? row.status === status : row.status !== 'cancelled') &&
      (!customer || row.customerId === customer) &&
      (!money ||
        (row.status === 'approved' &&
          row.money !== undefined &&
          (money === 'owing' ? row.money.owed > 0 : row.money.owed <= 0))) &&
      (!q.trim() ||
        matchesSearch(
          `${row.number ?? ''} ${row.title} ${row.customerName}`,
          q,
        )),
  );

/** The sums of what is shown; nothing for who may not see the money. */
export const sumOf = (
  rows: readonly ContractRow[],
): ContractMoney | undefined =>
  rows.some((row) => row.money)
    ? rows.reduce(
        (sum, { money }) => ({
          total: sum.total + (money?.total ?? 0),
          paid: sum.paid + (money?.paid ?? 0),
          owed: sum.owed + (money?.owed ?? 0),
        }),
        { total: 0, paid: 0, owed: 0 },
      )
    : undefined;

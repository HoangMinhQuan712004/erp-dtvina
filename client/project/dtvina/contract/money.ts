import type { DocumentStatus } from '#components/document-status';
import { useListData } from '#hooks/use-list-data';
import { matchesSearch } from '#lib/search-text';

/** Worth, collected with deposits, still to collect (`server/project/dtvina/contract/order-routes.ts`). */
export interface OrderMoney {
  readonly total: number;
  readonly paid: number;
  readonly owed: number;
}
/** Nothing is owed on a contract that is not signed, or is cancelled: null. */
export interface ContractMoney extends Omit<OrderMoney, 'owed'> {
  readonly owed: number | null;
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
  /** Left out while the order is not confirmed too. */
  readonly money?: OrderMoney;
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
        (row.money !== undefined &&
          row.money.owed !== null &&
          (money === 'owing' ? row.money.owed > 0 : row.money.owed <= 0))) &&
      (!q.trim() ||
        matchesSearch(
          `${row.number ?? ''} ${row.title} ${row.customerName}`,
          q,
        )),
  );

export const isSigned = (row: ContractRow): boolean =>
  row.status === 'approved';

/** The sums of the signed contracts among those shown; nothing for who may not see the money. */
export const sumOf = (
  rows: readonly ContractRow[],
): ContractMoney | undefined => {
  if (!rows.some((row) => row.money)) return undefined;
  const signed = rows.filter(isSigned);
  const add = (key: keyof ContractMoney): number =>
    signed.reduce((sum, { money }) => sum + (money?.[key] ?? 0), 0);
  return {
    total: add('total'),
    paid: add('paid'),
    owed: signed.length ? add('owed') : null,
  };
};

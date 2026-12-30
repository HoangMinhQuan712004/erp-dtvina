import { COLLECT_PATH, PAY_PATH, PAYMENT } from './paths.js';

/** What `GET /api/dtv/cash/owed` answers (`server/project/dtvina/cash/owed.ts`). */
export interface Owed {
  readonly side: 'collect' | 'pay';
  readonly party: string | null;
  readonly invoice: string | null;
  readonly total?: number;
  readonly paid?: number;
  readonly owed?: number;
}

export const owedPath = (type: string, id: string): string =>
  `dtv/cash/owed?${new URLSearchParams({ type, id }).toString()}`;

/** The form of money filled in with who owes and the slip it is for. */
export function moneyPath({ side, party, invoice }: Owed): string {
  const query = new URLSearchParams({
    ...(party ? { [side === 'collect' ? 'customer' : 'supplier']: party } : {}),
    ...(invoice ? { invoice } : {}),
  });
  return `${side === 'collect' ? COLLECT_PATH : PAY_PATH}/new?${query.toString()}`;
}

/** What `GET /api/dtv/cash/book` answers (`server/project/dtvina/cash/book.ts`). */
export interface Fund {
  readonly id: string;
  readonly name: string | null;
  readonly accountNo: string | null;
  readonly opening: number;
  readonly in: number;
  readonly out: number;
  readonly closing: number;
}
export interface BookLine {
  readonly key: string;
  readonly date: string;
  readonly fund: string;
  readonly voucherType: string;
  readonly voucherId: string;
  readonly number: string | null;
  readonly partyType: string | null;
  readonly party: string | null;
  readonly papers: readonly string[];
  readonly remarks: string | null;
  readonly in: number;
  readonly out: number;
  readonly balance: number;
}
export interface CashBook {
  readonly funds: readonly Fund[];
  readonly lines: readonly BookLine[];
  readonly more: boolean;
}

/** The paper a line opens; only receipts and payments have a page here. */
export const linePath = (line: BookLine): string | undefined =>
  line.voucherType === PAYMENT
    ? `${line.partyType === 'supplier' ? PAY_PATH : COLLECT_PATH}/${encodeURIComponent(line.voucherId)}`
    : undefined;

export const sumOf = (funds: readonly Fund[]) => ({
  opening: funds.reduce((sum, fund) => sum + fund.opening, 0),
  in: funds.reduce((sum, fund) => sum + fund.in, 0),
  out: funds.reduce((sum, fund) => sum + fund.out, 0),
  closing: funds.reduce((sum, fund) => sum + fund.closing, 0),
});

export const PERIODS = ['month', 'last', 'year', 'range'] as const;
export type Period = (typeof PERIODS)[number];

const isDay = (value: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/u.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

/** The days of a period; nothing while a chosen range is not one. */
export function spanOf(
  period: Period,
  today: string,
  from: string,
  to: string,
): { readonly from: string; readonly to: string } | undefined {
  if (period === 'range')
    return isDay(from) && isDay(to) && from <= to ? { from, to } : undefined;
  if (period === 'year')
    return { from: `${today.slice(0, 4)}-01-01`, to: today };
  const first = `${today.slice(0, 7)}-01`;
  if (period === 'month') return { from: first, to: today };
  const last = new Date(Date.parse(`${first}T00:00:00Z`) - 86_400_000)
    .toISOString()
    .slice(0, 10);
  return { from: `${last.slice(0, 7)}-01`, to: last };
}

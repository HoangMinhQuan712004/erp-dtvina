/**
 * The figures of Tổng quan kinh doanh, worked out from the rows of the core's report tabs with the arithmetic of the report page
 * itself (`client/pages/reports/specs.ts`), and a card opens the papers it adds up: the reports have no page here.
 */
import { num, type Fact, type Value } from '../../../pages/reports/model.js';
import { SPECS } from '../../../pages/reports/specs.js';

export const PERIODS = [
  'month',
  'months3',
  'months6',
  'year',
  'range',
] as const;
export type Period = (typeof PERIODS)[number];
/** What the page opens with, as in the demo. */
export const FIRST_PERIOD: Period = 'months6';

export interface Span {
  readonly from: string;
  readonly to: string;
}

const DAY = 86_400_000;
const at = (day: string): number => Date.parse(`${day}T00:00:00Z`);
export const addDays = (day: string, days: number): string =>
  new Date(at(day) + days * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string): number =>
  Math.round((at(to) - at(from)) / DAY);
/** `yyyy-mm` of the month `step` months after the one of `day`. */
const monthOf = (day: string, step = 0): string => {
  const total = Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1;
  const month = total + step;
  return `${String(Math.floor(month / 12)).padStart(4, '0')}-${String((month % 12) + 1).padStart(2, '0')}`;
};

/** A day the address holds that is a real one. */
const isDay = (value: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/u.test(value) &&
  !Number.isNaN(at(value)) &&
  addDays(value, 0) === value;

/** The days of a period, whole months up to today; nothing while a chosen range is not one. */
export function spanOf(
  period: Period,
  today: string,
  from = '',
  to = '',
): Span | undefined {
  if (period === 'range')
    return isDay(from) && isDay(to) && from <= to ? { from, to } : undefined;
  if (period === 'year')
    return { from: `${today.slice(0, 4)}-01-01`, to: today };
  const back = { month: 0, months3: 2, months6: 5 }[period];
  return { from: `${monthOf(today, -back)}-01`, to: today };
}

/** As many days just before, which is what the reports compare a range with (`server/reports/common.ts`, `spans`). */
export const beforeOf = ({ from, to }: Span): Span => ({
  from: addDays(from, -daysBetween(from, to) - 1),
  to: addDays(from, -1),
});

/** The part of a month (`yyyy-mm`) inside the period. */
export function monthSpan(month: string, span: Span): Span {
  const first = `${month}-01`;
  const last = addDays(`${monthOf(first, 1)}-01`, -1);
  return {
    from: first < span.from ? span.from : first,
    to: last > span.to ? span.to : last,
  };
}

export const monthsOf = ({ from, to }: Span): string[] => {
  const months = [from.slice(0, 7)];
  while (months[months.length - 1] < to.slice(0, 7))
    months.push(monthOf(`${months[months.length - 1]}-01`, 1));
  return months;
};

const known = (value: Value | undefined): number | null =>
  typeof value === 'number' ? value : null;
const text = (value: unknown): string =>
  typeof value === 'string' ? value : '';

/** The figures the report page itself works out for these rows; none for no rows. */
const add = (
  tab: 'sales-profit' | 'sales-debt' | 'sales-orders',
  facts: readonly Fact[],
): Readonly<Record<string, Value | undefined>> =>
  facts.length ? SPECS[tab].figures(facts) : {};

const split = (
  facts: readonly Fact[],
  key: (fact: Fact) => string,
): Map<string, Fact[]> => {
  const parts = new Map<string, Fact[]>();
  for (const fact of facts) {
    const part = parts.get(key(fact));
    if (part) part.push(fact);
    else parts.set(key(fact), [fact]);
  }
  return parts;
};

export interface Named {
  readonly id: string;
  readonly name: string;
  readonly amount: number;
}
export interface Month {
  readonly month: string;
  readonly amount: number;
  /** Null when no line of the month has a cost, or the person may not see it. */
  readonly profit: number | null;
}
export interface Sales {
  readonly amount: number;
  readonly before: number | null;
  readonly profit: number | null;
  /** Gross profit over the sales whose cost is known. */
  readonly rate: number | null;
  /** Sold in each unit, the most first: pieces and kilograms do not add up. */
  readonly quantities: readonly {
    readonly uom: string;
    readonly qty: number;
  }[];
  readonly months: readonly Month[];
  readonly groups: readonly Named[];
  readonly customers: readonly Named[];
}

/** The rows of `reports/sales-profit` for `span`. */
export function salesOf(facts: readonly Fact[], span: Span): Sales {
  const figures = (rows: readonly Fact[]) => add('sales-profit', rows);
  const total = figures(facts);
  const current = facts.filter((fact) => fact.current === true);
  const byMonth = split(current, (fact) => text(fact.month));
  const named = (id: string, name: string): Named[] =>
    [...split(current, (fact) => text(fact[id]))]
      .map(([key, rows]) => ({
        id: key,
        name: text(rows[0][name]),
        amount: known(figures(rows).amount) ?? 0,
      }))
      .sort((a, b) => b.amount - a.amount);
  return {
    amount: known(total.amount) ?? 0,
    before: known(total.beforeAmount),
    profit: known(total.profit),
    rate: known(total.rate),
    quantities: [...split(current, (fact) => text(fact.uom))]
      .map(([uom, rows]) => ({ uom, qty: num(figures(rows).qty) }))
      .filter(({ qty }) => qty !== 0)
      .sort((a, b) => b.qty - a.qty),
    months: monthsOf(span).map((month) => {
      const { amount, profit } = figures(byMonth.get(month) ?? []);
      return { month, amount: known(amount) ?? 0, profit: known(profit) };
    }),
    groups: named('group', 'group'),
    customers: named('customer', 'customerName'),
  };
}

/** The largest groups by name and the rest as one, whose name is empty: a ring reads no more than a few parts. */
export function largest(groups: readonly Named[], count: number): Named[] {
  if (groups.length <= count) return [...groups];
  const rest = groups.slice(count);
  return [
    ...groups.slice(0, count),
    {
      id: '',
      name: '',
      amount: rest.reduce((total, one) => total + one.amount, 0),
    },
  ];
}

export interface Debt {
  readonly owed: number;
  readonly late: number;
  readonly customers: number;
}

/** What customers owe today: the rows of `reports/sales-debt` for a period that ends today. */
export function debtOf(facts: readonly Fact[]): Debt {
  const total = add('sales-debt', facts);
  return {
    owed: num(total.owed),
    late: num(total.d30) + num(total.d60) + num(total.d90) + num(total.over),
    customers: [...split(facts, (fact) => text(fact.customer)).values()].filter(
      (rows) => num(add('sales-debt', rows).owed) > 0,
    ).length,
  };
}

/** What customers paid in the days of the report, deposits and refunds included. */
export const collectedOf = (facts: readonly Fact[]): number =>
  num(add('sales-debt', facts).paid);

export interface OrderRow {
  readonly transactionDate?: unknown;
  /** Before VAT, in the company's money; not sent to a person who may not see prices. */
  readonly baseNetTotal?: unknown;
}
export interface Orders {
  readonly count: number;
  readonly before: number;
  readonly average: number | null;
}

export function ordersOf(rows: readonly OrderRow[], span: Span): Orders {
  const mine = rows.filter(
    (row) => text(row.transactionDate).slice(0, 10) >= span.from,
  );
  const priced = mine.every(
    (row) => row.baseNetTotal !== undefined && row.baseNetTotal !== null,
  );
  const value = mine.reduce(
    (total, row) => total + Number(row.baseNetTotal),
    0,
  );
  return {
    count: mine.length,
    before: rows.length - mine.length,
    average: mine.length && priced ? value / mine.length : null,
  };
}

export interface Due {
  readonly id: string;
  readonly number: string;
  readonly customer: string;
  readonly due: string;
  /** What is still to be delivered, before VAT. */
  readonly value: number | null;
}

/** The orders behind the rows of `reports/sales-orders`, the first to be delivered on top. */
export function dueOf(facts: readonly Fact[]): Due[] {
  return [...split(facts, (fact) => text(fact.doc))]
    .map(([id, rows]) => ({
      id,
      number: text(rows[0].number),
      customer: text(rows[0].customerName),
      due:
        rows
          .map((row) => text(row.due))
          .filter(Boolean)
          .sort()[0] ?? '',
      value: known(add('sales-orders', rows).value),
    }))
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
}

/** The conditions of the orders counted, as the list of orders and its address take them. */
export const orderFilter = ({ from, to }: Span): string =>
  JSON.stringify([
    {
      field: 'status',
      op: 'in',
      value: ['approved', 'active', 'paused', 'completed', 'closed'],
    },
    { field: 'transactionDate', op: 'gte', value: from },
    { field: 'transactionDate', op: 'lte', value: to },
  ]);

/** The confirmed issue slips behind what was sold on these days, of one customer when one is named. */
export const slipsPath = ({ from, to }: Span, customer?: string): string =>
  `/stock/goods-issues?${new URLSearchParams({
    filter: JSON.stringify([
      {
        field: 'status',
        op: 'in',
        value: ['approved', 'active', 'completed'],
      },
      { field: 'postingDate', op: 'gte', value: from },
      { field: 'postingDate', op: 'lte', value: to },
      ...(customer
        ? [{ field: 'customerId', op: 'in', value: [customer] }]
        : []),
    ]),
  }).toString()}`;

/** The orders not delivered in full. */
export const OPEN_ORDERS_FILTER = JSON.stringify([
  { field: 'status', op: 'in', value: ['approved', 'active'] },
]);

/** A large amount in a few characters: "1,25 tỷ", "850 triệu", "1.25B". The whole amount is on hover. */
export function shortMoney(value: number, language: string): string {
  const size = Math.abs(value);
  if (!language.startsWith('vi'))
    return new Intl.NumberFormat(language, {
      notation: 'compact',
      maximumFractionDigits: 2,
    }).format(value);
  const write = (amount: number, digits: number) =>
    new Intl.NumberFormat(language, { maximumFractionDigits: digits }).format(
      amount,
    );
  // 999.96 million is written as a thousand million, so it is one billion.
  if (size >= 999_950_000) return `${write(value / 1e9, 2)} tỷ`;
  if (size >= 1e6) return `${write(value / 1e6, 1)} triệu`;
  return write(value, 0);
}

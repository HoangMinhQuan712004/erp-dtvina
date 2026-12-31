import { matchesSearch } from '#lib/search-text';

import type {
  Clash,
  MaterialState,
  PlanMaterial,
  PlanOrder as Planned,
  WaitingLine,
} from '../../../../server/project/dtvina/plan/read.js';
import type { PlanOperation } from '../../../../server/project/dtvina/plan/store.js';
import type { MaterialNeed } from '../order/model.js';

export type { MaterialState, PlanMaterial, WaitingLine };
export type PlanOrder = Planned & { readonly canEdit: boolean };
export type Operation = PlanOperation & { readonly clashes: readonly Clash[] };
/** `GET /api/dtv/plan/orders/:id`. */
export interface PlanDetail {
  readonly operations: readonly Operation[];
  readonly materials: readonly MaterialNeed[];
  readonly stations: readonly { readonly id: string; readonly name: string }[];
  readonly people: readonly string[];
}

export const PLAN_PATH = '/manufacturing/plan';
export const PLAN_LINES = 'dtv/plan/lines';
export const PLAN_ORDERS = 'dtv/plan/orders';
export const planOrder = (id: string): string =>
  `${PLAN_ORDERS}/${encodeURIComponent(id)}`;
/** The plan open on one work order. */
export const planHref = (id: string): string =>
  `${PLAN_PATH}?${new URLSearchParams({ tab: 'orders', order: id }).toString()}`;

export const TABS = ['lines', 'orders', 'calendar'] as const;
export type Tab = (typeof TABS)[number];
export const FILTERS = ['short', 'late'] as const;
export type Filter = (typeof FILTERS)[number];

export const isShort = ({ material }: PlanOrder): boolean =>
  material?.state === 'missing' || material?.state === 'waits';

/**
 * The orders of the tab: those to release; with "Thiếu nguyên liệu" or "Trễ hạn" those at work too, because an order the workshop
 * already has is as late as any. The one opened by a link is there whatever it is.
 */
export const ordersShown = (
  orders: readonly PlanOrder[],
  filter: Filter | undefined,
  opened = '',
): readonly PlanOrder[] =>
  orders.filter(
    (order) =>
      order.id === opened ||
      (filter === 'short'
        ? isShort(order)
        : filter === 'late'
          ? order.late !== null
          : !order.released),
  );

/** The four figures over the page, each what pressing it leaves on screen. */
export const countsOf = (
  lines: readonly WaitingLine[],
  orders: readonly PlanOrder[],
): Readonly<Record<'lines' | 'orders' | Filter, number>> => ({
  lines: lines.length,
  orders: ordersShown(orders, undefined).length,
  short: ordersShown(orders, 'short').length,
  late: ordersShown(orders, 'late').length,
});

const named = (
  orders: readonly {
    readonly number: string | null;
    readonly customerName: string | null;
  }[],
): string =>
  orders
    .map(({ number, customerName }) => `${number ?? ''} ${customerName ?? ''}`)
    .join(' ');
export const lineMatches = (line: WaitingLine, typed: string): boolean =>
  !typed.trim() ||
  matchesSearch(`${named([line.order])} ${line.itemName}`, typed);
export const orderMatches = (order: PlanOrder, typed: string): boolean =>
  !typed.trim() ||
  matchesSearch(
    `${order.number ?? ''} ${order.itemName} ${named(order.orders)} ${order.assignee ?? ''}`,
    typed,
  );

/** What of a line a work order can still be made for. */
export const makeable = ({
  toMake,
  beyond,
}: Pick<WaitingLine, 'toMake' | 'beyond'>): number =>
  Math.max(toMake - (beyond?.qty ?? 0), 0);

/** What the box of work orders opens with: the first order, and how much of each chosen line to make. */
export function boxOf(lines: readonly WaitingLine[]):
  | {
      readonly orderId: string;
      readonly first: Readonly<Record<string, number>>;
    }
  | undefined {
  const own = lines.filter(
    (line) => line.bom.state === 'ready' && line.order.id && makeable(line) > 0,
  );
  const orderId = own[0]?.order.id;
  return orderId
    ? {
        orderId,
        first: Object.fromEntries(
          own.map((line) => [line.lineId, makeable(line)]),
        ),
      }
    : undefined;
}

const AHEAD = 7 * 3_600_000;
/** A moment on the clock of the company, as the boxes of a day and a time hold it. */
export function clockOf(moment: string | null): {
  readonly day: string;
  readonly time: string;
} {
  if (!moment) return { day: '', time: '' };
  const [day, time] = new Date(Date.parse(moment) + AHEAD)
    .toISOString()
    .split('T');
  return { day, time: time.slice(0, 5) };
}
/** The moment of the two boxes; the workshop opens at 07:30. */
export const momentOf = (day: string, time: string): string =>
  `${day}T${time || '07:30'}:00+07:00`;

/** "11 giờ 30 phút", in parts for the sentence. */
export const hoursOf = (
  minutes: number,
): { readonly hours: number; readonly rest: number } => {
  const whole = Math.round(minutes);
  return { hours: Math.floor(whole / 60), rest: whole % 60 };
};

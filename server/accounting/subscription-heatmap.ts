import { addDays, addMonths, firstDayOfMonth, lastDayOfMonth } from './date-math.js';
import {
  currentInvoiceEnd,
  type Cycle,
  type PeriodState,
} from './subscription.js';

/**
 * The billing heatmap of a subscription (`get_billing_heatmap` of ERPNext's subscription.py 876 to 990, drawn by
 * `render_billing_heatmap`, subscription.js 105 and 142 to 228): one cell for each day of twelve months from the first day of the
 * month the subscription starts in, coloured by the state of the billing period the day falls in. Pure; the route reads the invoices.
 */

export const HEATMAP_STATUSES = [
  'paid',
  'unpaid',
  'overdue',
  'cancelled',
  'refunded',
  'planned',
] as const;
export type HeatmapStatus = (typeof HEATMAP_STATUSES)[number];

export interface HeatmapInvoice {
  readonly id: string;
  readonly fromDate: string | null;
  readonly toDate: string | null;
  /** The approval step of the invoice (`cancelled` is ERPNext's docstatus 2). */
  readonly lifecycle: string;
  readonly paymentStatus: string | null;
  readonly dueDate: string | null;
  readonly grandTotal: number;
  readonly isReturn: boolean;
  readonly returnAgainst: string | null;
}

export interface HeatmapPeriod {
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly invoice: string | null;
  readonly amount: number;
  readonly status: HeatmapStatus;
}

export interface HeatmapCell extends Partial<HeatmapPeriod> {
  readonly date: string;
  readonly status: HeatmapStatus;
}

/** `_heatmap_status`: cancelled, then credited by an approved return, then paid, then late, then unpaid. */
export function heatmapStatus(
  invoice: HeatmapInvoice,
  credited: boolean,
  today: string,
): HeatmapStatus {
  if (invoice.lifecycle === 'cancelled') return 'cancelled';
  if (credited) return 'refunded';
  if (invoice.paymentStatus === 'paid') return 'paid';
  if (invoice.dueDate && invoice.dueDate < today) return 'overdue';
  return 'unpaid';
}

/** `_billing_periods` without the planned ones: one period for each invoice that is not a return and has its dates. */
export function invoicedPeriods(
  invoices: readonly HeatmapInvoice[],
  today: string,
): HeatmapPeriod[] {
  const credited = new Set(
    invoices
      .filter(
        (invoice) =>
          invoice.isReturn &&
          invoice.lifecycle === 'approved' &&
          invoice.returnAgainst,
      )
      .map((invoice) => invoice.returnAgainst as string),
  );
  return invoices
    .filter((invoice) => !invoice.isReturn && invoice.fromDate && invoice.toDate)
    .map((invoice) => ({
      periodStart: invoice.fromDate as string,
      periodEnd: invoice.toDate as string,
      invoice: invoice.id,
      amount: invoice.grandTotal,
      status: heatmapStatus(invoice, credited.has(invoice.id), today),
    }));
}

/** `_upcoming_periods`: the open billing period and the one right after it, each unless it starts after the end date. */
export function upcomingPeriods(
  state: PeriodState,
  cycle: Cycle | null,
  today: string,
): [string, string][] {
  if (!state.nextBillingPeriodStart || !state.nextBillingPeriodEnd) return [];
  if (state.endDate && state.nextBillingPeriodStart > state.endDate) return [];
  const open: [string, string] = [
    state.nextBillingPeriodStart,
    state.nextBillingPeriodEnd,
  ];
  const afterStart = addDays(state.nextBillingPeriodEnd, 1);
  if (state.endDate && afterStart > state.endDate) return [open];
  const afterEnd = currentInvoiceEnd(
    { ...state, nextBillingPeriodStart: afterStart },
    afterStart,
    cycle,
    today,
  );
  return [open, [afterStart, afterEnd]];
}

/** The twelve months: from the first day of the start month (today's month when there is no start) to the last day of the eleventh after. */
export function heatmapWindow(
  startDate: string | null,
  today: string,
): { start: string; end: string } {
  const start = firstDayOfMonth(startDate ?? today);
  return { start, end: lastDayOfMonth(addMonths(start, 11)) };
}

/** `get_billing_heatmap`. A day that no period covers is `planned` with nothing else. */
export function billingHeatmap(
  state: PeriodState,
  cycle: Cycle | null,
  invoices: readonly HeatmapInvoice[],
  today: string,
): HeatmapCell[] {
  const invoiced = invoicedPeriods(invoices, today);
  const taken = new Set(invoiced.map((p) => `${p.periodStart}|${p.periodEnd}`));
  const planned: HeatmapPeriod[] = upcomingPeriods(state, cycle, today)
    .filter(([start, end]) => start && end && !taken.has(`${start}|${end}`))
    .map(([start, end]) => ({
      periodStart: start,
      periodEnd: end,
      invoice: null,
      amount: 0,
      status: 'planned' as const,
    }));
  const periods = [...invoiced, ...planned];
  const { start, end } = heatmapWindow(state.startDate || null, today);
  const cells: HeatmapCell[] = [];
  for (let day = start; day <= end; day = addDays(day, 1)) {
    const period = periods.find(
      (item) => item.periodStart <= day && day <= item.periodEnd,
    );
    cells.push(
      period
        ? { date: day, ...period }
        : {
            date: day,
            status: 'planned',
            invoice: null,
            amount: 0,
            periodStart: undefined,
            periodEnd: undefined,
          },
    );
  }
  return cells;
}

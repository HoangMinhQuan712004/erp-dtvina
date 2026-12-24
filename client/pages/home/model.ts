/**
 * The home page's data and the rules that do not draw anything (`storage/ui-workflow/vong-3/trang-chu/ghi-chu.md`, "P2 đủ
 * trạng thái"): the shape of `accounting/homeSummary?detail=true`, `homeFinance`, `homeQuickCreate` and `homeWelcome`, the
 * order and groups of the work, the count bar, the near-red brand rule and the figures read off the money block.
 */

export type HomeModule =
  | 'accounting'
  | 'purchasing'
  | 'sales'
  | 'stock'
  | 'fixedAssets'
  | 'manufacturing';
export type HomeGroup = 'overdue' | 'waiting' | 'open';

export interface Person {
  readonly id: string;
  readonly name: string;
  readonly initials: string;
}

export interface Figure {
  readonly count: number;
  readonly capped: boolean;
  readonly amount?: number;
  readonly oldest?: string | null;
  /** The earliest due day (`YYYY-MM-DD`) of the invoices of a row counted by what is owed. */
  readonly oldestDue?: string | null;
  readonly module?: HomeModule;
  readonly group?: HomeGroup;
  readonly urgency?: 'high' | 'medium' | 'low';
  readonly dueToday?: number;
  readonly overdue?: number;
  readonly submitters?: readonly Person[];
  readonly submitterCount?: number;
}

export const WORK_KEYS = [
  'overdueSales',
  'overduePurchase',
  'returned',
  'approvals',
  'assigned',
  'unclaimed',
  'purchaseDueSoon',
  'unallocatedPayments',
  'draftSales',
  'draftPurchase',
  'draftVouchers',
] as const;
export type WorkKey = (typeof WORK_KEYS)[number];

export interface ReturnedBy {
  readonly type: string;
  readonly typeTitle: string;
  readonly recordId: string;
  readonly number: string | null;
  readonly by: Person | null;
  readonly at: string | null;
  readonly reason: string | null;
}

export interface HomeSummary extends Partial<Record<WorkKey, Figure>> {
  /** The person's own documents sent back, with the newest of them. */
  readonly returned?: Figure & { readonly latest?: ReturnedBy };
  readonly currency?: string;
  readonly order?: readonly string[];
  readonly groups?: Readonly<Record<HomeGroup, readonly string[]>>;
  readonly focus?: {
    readonly key: string;
    readonly returnedBy?: ReturnedBy;
  } | null;
}

export interface QuickItem {
  readonly type: string;
  readonly title: string;
  readonly module: HomeModule;
  readonly recent: number;
}

export interface Welcome {
  readonly unit: {
    readonly id: string;
    readonly title: string;
    readonly isHead: boolean;
    readonly head: Person | null;
  } | null;
  readonly modules: readonly {
    readonly module: HomeModule;
    readonly pages: readonly {
      readonly type: string;
      readonly title: string;
      readonly count: number;
      readonly capped: boolean;
    }[];
  }[];
}

export interface Debt {
  readonly outstanding: number;
  readonly overdue: number;
  readonly notDue: number;
  readonly topOverdue: {
    readonly partyType: string;
    readonly party: string;
    readonly name: string;
    readonly amount: number;
  } | null;
}
export interface Balance {
  readonly amount: number;
  readonly accounts: readonly string[];
  readonly monthStart: number;
}
export interface FinanceMonth {
  readonly from: string;
  readonly to: string;
  readonly revenue: number;
  readonly expense: number;
  readonly current: boolean;
  readonly through?: string;
}
export interface BalanceDay {
  readonly date: string;
  readonly balance: number;
}
export interface BalanceDrop {
  readonly date: string;
  readonly amount: number;
  readonly note: string | null;
}
export interface Finance {
  readonly currency: string;
  readonly date: string;
  readonly fiscalYear: {
    readonly name: string;
    readonly start: string;
    readonly end: string;
  };
  readonly cash: Balance;
  readonly bank: Balance;
  readonly receivable: Debt;
  readonly payable: Debt;
  /** Cash plus bank at the end of each of the last 30 days, oldest first. */
  readonly daily?: readonly BalanceDay[];
  /** The day of that series with the largest fall. */
  readonly dropDay?: BalanceDrop | null;
  readonly months: readonly FinanceMonth[];
}

/** The work present in the answer, grouped as the server arranged it; the card "làm trước" is the server's `focus`. */
export interface Arranged {
  readonly focus: WorkKey | null;
  readonly groups: readonly {
    readonly group: HomeGroup;
    readonly keys: readonly WorkKey[];
  }[];
  readonly total: number;
  readonly byGroup: Readonly<Record<HomeGroup, number>>;
}

const GROUPS: readonly HomeGroup[] = ['overdue', 'waiting', 'open'];
const isKey = (key: string): key is WorkKey =>
  (WORK_KEYS as readonly string[]).includes(key);

/**
 * The cards "Cần xử lý": a group with no work is left out. The kind of the card "làm trước" is not repeated in a group
 * (the server already leaves it out of `groups`). `total` counts every kind, the card's included.
 */
export function arrange(summary: HomeSummary | undefined): Arranged {
  const none: Arranged = {
    focus: null,
    groups: [],
    total: 0,
    byGroup: { overdue: 0, waiting: 0, open: 0 },
  };
  if (!summary) return none;
  const focus = summary.focus?.key;
  const count = (key: WorkKey) => summary[key]?.count ?? 0;
  const groups = GROUPS.flatMap((group) => {
    const keys = (summary.groups?.[group] ?? []).filter(
      (key): key is WorkKey => isKey(key) && count(key) > 0,
    );
    return keys.length ? [{ group, keys }] : [];
  });
  const byGroup = { overdue: 0, waiting: 0, open: 0 };
  let total = 0;
  for (const key of WORK_KEYS) {
    const figure = summary[key];
    if (!figure?.count) continue;
    total += figure.count;
    if (figure.group) byGroup[figure.group] += figure.count;
  }
  return {
    focus: focus && isKey(focus) && count(focus) > 0 ? focus : null,
    groups,
    total,
    byGroup,
  };
}

/** How many kinds of work the answer holds. */
export const kindCount = (summary: HomeSummary | undefined): number =>
  WORK_KEYS.filter((key) => summary?.[key]?.count).length;

function parseColor(color: string): [number, number, number] | null {
  const text = color.trim();
  const hex = /^#([0-9a-f]{6})$/iu.exec(text);
  if (hex) {
    const value = parseInt(hex[1], 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  }
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/u.exec(text);
  return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null;
}

/** Hue (0 to 360) of `#rrggbb` or `rgb(r g b)`; null for a grey, which has none. */
export function hueOf(color: string): number | null {
  const rgb = parseColor(color);
  if (!rgb) return null;
  const [r, g, b] = rgb.map((part) => part / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  if (delta < 0.25) return null;
  const hue =
    max === r
      ? ((g - b) / delta) % 6
      : max === g
        ? (b - r) / delta + 2
        : (r - g) / delta + 4;
  return (hue * 60 + 360) % 360;
}

/**
 * The near-red brand rule: when the hue of `--primary` is within 40 degrees of `--status-cancelled` (both vivid enough to
 * have one), "Đang chờ bạn" in the bar and its total could not be told from "Quá hạn", so they turn dark grey. Orange
 * #ea580c is 21 degrees off: on. The default blue is not.
 */
export function primaryNearBad(primary: string, bad: string): boolean {
  const a = hueOf(primary);
  const b = hueOf(bad);
  if (a === null || b === null) return false;
  const gap = Math.abs(a - b);
  return Math.min(gap, 360 - gap) <= 40;
}

/** Cash and bank together. */
export const moneyOnHand = (finance: Finance): number =>
  finance.cash.amount + finance.bank.amount;

/** What is left of the money on hand once everything payable were paid; negative when it would not be enough. */
export const afterPaying = (finance: Finance): number =>
  moneyOnHand(finance) - finance.payable.outstanding;

/** Profit of one month. */
export const profitOf = (month: FinanceMonth): number =>
  month.revenue - month.expense;

/** Profit of the months of the year so far. */
export const yearProfit = (months: readonly FinanceMonth[]): number =>
  months.reduce((sum, month) => sum + profitOf(month), 0);

/**
 * The points of the daily balance line in percent of its box (x from the left, y from the top, the highest balance near the
 * top), one per day. A balance that never changed runs through the middle.
 */
export function balancePoints(
  daily: readonly BalanceDay[],
): readonly { readonly x: number; readonly y: number }[] {
  const values = daily.map((day) => day.balance);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const span = high - low;
  return daily.map((day, at) => ({
    x: daily.length > 1 ? (at / (daily.length - 1)) * 100 : 50,
    y: span > 0 ? 90 - ((day.balance - low) / span) * 80 : 50,
  }));
}

/** Whole days from one `YYYY-MM-DD` to another (negative when the second is earlier). */
export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** The change of a balance since the month began. */
export const sinceMonthStart = (balance: Balance): number =>
  balance.amount - balance.monthStart;

/** The unit a big figure is written in: millions, or billions from a thousand billion. */
export function scaleOf(amount: number): {
  readonly divisor: number;
  readonly unit: 'million' | 'billion';
} {
  return Math.abs(amount) >= 1e12
    ? { divisor: 1e9, unit: 'billion' }
    : { divisor: 1e6, unit: 'million' };
}

/** `morning`, `afternoon` or `evening` by the hour of the day. */
export const dayPart = (hour: number): 'morning' | 'afternoon' | 'evening' =>
  hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';

/** What a person is called: the last word of the name ("Nguyễn Thị Lan" is "Lan"). */
export const givenName = (name: string): string =>
  name.trim().split(/\s+/u).at(-1) ?? '';

/** The bar's segments as percentages of the work, each present group at least 4% wide. */
export function barShares(
  byGroup: Readonly<Record<HomeGroup, number>>,
): readonly { group: HomeGroup; percent: number }[] {
  const present = GROUPS.filter((group) => byGroup[group] > 0);
  const raw = present.map((group) => ({ group, weight: byGroup[group] }));
  const total = raw.reduce((sum, item) => sum + item.weight, 0);
  if (!total) return [];
  const sized = raw.map((item) => ({
    group: item.group,
    percent: Math.max(4, (item.weight / total) * 100),
  }));
  const sum = sized.reduce((s, item) => s + item.percent, 0);
  return sized.map((item) => ({
    ...item,
    percent: (item.percent / sum) * 100,
  }));
}
